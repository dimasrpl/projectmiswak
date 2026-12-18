import { User, signOut } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  DEFAULT_PRODUCTS,
  DEFAULT_STORE_SETTINGS,
  formatDateString,
  resolveAssetUrl,
} from '../data/catalogDefaults';
import {
  Order,
  OrderStatus,
  Product,
  ProductId,
  StockLog,
  StoreSettings,
} from '../types/commerce';
import { AdminApiError, apiUrl, fetchAdminApi } from './adminApi';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

export interface SecurityAuditEvent {
  id: string;
  timestamp: string;
  outcome:
    | 'login_success'
    | 'login_failed'
    | 'captcha_failed'
    | 'bot_honeypot_blocked'
    | 'unauthorized_account'
    | 'unverified_email'
    | 'rate_limited'
    | 'session_expired'
    | 'admin_logout';
  method: 'email' | 'google' | 'captcha' | 'session';
  maskedEmail: string;
  ip: string;
  detail: string;
}

interface AdminSessionResult {
  authorized: boolean;
  code?: string;
  error?: string;
  sessionExpiresAt?: number;
}

interface LoginAttemptResult {
  locked: boolean;
  retryAfterSeconds: number;
  remainingAttempts: number;
  error?: string;
}

let verifiedAdminSessionExpiresAt = 0;

export async function verifyAdminSessionWithServer(
  user: User,
  options: {
    mode: 'login' | 'refresh';
    method?: 'email' | 'google';
    humanGateToken?: string;
    forceTokenRefresh?: boolean;
  },
): Promise<AdminSessionResult> {
  try {
    const result = await fetchAdminApi<AdminSessionResult>(
      '/api/admin/verify-session',
      user,
      {
        method: 'POST',
        body: JSON.stringify({
          mode: options.mode,
          method: options.method,
          humanGateToken: options.humanGateToken,
        }),
      },
      options.forceTokenRefresh,
    );
    verifiedAdminSessionExpiresAt = result.authorized ? result.sessionExpiresAt ?? 0 : 0;
    return result;
  } catch (error) {
    verifiedAdminSessionExpiresAt = 0;
    if (error instanceof AdminApiError) {
      return {
        authorized: false,
        code: error.code,
        error: error.message,
      };
    }
    return {
      authorized: false,
      code: 'SERVER_UNAVAILABLE',
      error: error instanceof Error ? error.message : 'Backend admin tidak dapat dihubungi.',
    };
  }
}

export async function reportFailedLoginAttempt(params: {
  email?: string | null;
  outcome: 'unauthorized_account' | 'unverified_email' | 'login_failed';
  method: 'email' | 'google';
  reason?: string;
}): Promise<LoginAttemptResult> {
  const response = await fetch(apiUrl('/api/auth/login-attempt'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const result = (await response.json().catch(() => ({}))) as Partial<LoginAttemptResult>;
  if (!response.ok && response.status !== 429) {
    throw new Error(result.error || `Pencatatan percobaan login gagal (${response.status}).`);
  }
  return {
    locked: Boolean(result.locked),
    retryAfterSeconds: Number(result.retryAfterSeconds ?? 0),
    remainingAttempts: Number(result.remainingAttempts ?? 0),
    error: result.error,
  };
}

export function getVerifiedAdminSessionExpiresAt(): number {
  return verifiedAdminSessionExpiresAt;
}

export async function performSecureLogout(): Promise<void> {
  const user = auth.currentUser;
  verifiedAdminSessionExpiresAt = 0;
  try {
    if (user) {
      await fetchAdminApi<{ ok: boolean }>('/api/admin/logout', user, { method: 'POST' });
    }
  } catch (error) {
    console.error('Gagal mencabut sesi admin di server:', error);
  } finally {
    await signOut(auth);
  }
}

export async function fetchAdminSecurityLogs(): Promise<{
  events: SecurityAuditEvent[];
  activeLockouts: number;
}> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sesi admin tidak ditemukan. Silakan masuk kembali.');
  }
  return fetchAdminApi('/api/admin/security-logs', user);
}

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).substring(2, 8).toUpperCase();
  const ts = Date.now().toString(36).toUpperCase();
  return `${prefix}-${ts}${rand}`;
}

function generateOrderCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `MSW-${code}`;
}

function sanitizeProduct(raw: Record<string, unknown>, docId: string): Product {
  const fallback = DEFAULT_PRODUCTS.find((p) => p.id === docId) ?? DEFAULT_PRODUCTS[0];
  const rawImage = typeof raw.imageUrl === 'string' ? raw.imageUrl : fallback.imageUrl;
  const resolvedImage = rawImage.startsWith('/src/assets/images/product_')
    ? fallback.imageUrl
    : resolveAssetUrl(rawImage);
  return {
    id: (raw.id as ProductId) ?? fallback.id,
    name: typeof raw.name === 'string' ? raw.name : fallback.name,
    tagline: typeof raw.tagline === 'string' ? raw.tagline : fallback.tagline,
    description: typeof raw.description === 'string' ? raw.description : fallback.description,
    highlights: Array.isArray(raw.highlights)
      ? (raw.highlights as string[]).slice(0, 6)
      : fallback.highlights,
    price: typeof raw.price === 'number' ? raw.price : fallback.price,
    imageUrl: resolvedImage,
    colors: Array.isArray(raw.colors) ? (raw.colors as string[]).slice(0, 10) : fallback.colors,
    stockByColor:
      raw.stockByColor && typeof raw.stockByColor === 'object'
        ? (raw.stockByColor as Record<string, number>)
        : fallback.stockByColor,
    isActive: typeof raw.isActive === 'boolean' ? raw.isActive : true,
    sortOrder: typeof raw.sortOrder === 'number' ? raw.sortOrder : fallback.sortOrder,
    updatedAt: raw.updatedAt,
  };
}

export async function fetchActiveProducts(): Promise<Product[]> {
  const path = 'products';
  try {
    const q = query(collection(db, path), where('isActive', '==', true), limit(20));
    const snapshot = await getDocs(q);
    if (snapshot.empty) {
      return DEFAULT_PRODUCTS;
    }
    const items = snapshot.docs.map((d) => sanitizeProduct(d.data(), d.id));
    return items.sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchPublicWhatsAppNumber(): Promise<string> {
  try {
    const snap = await getDoc(doc(db, 'publicConfig', 'store'));
    if (snap.exists()) {
      const data = snap.data();
      if (
        typeof data.whatsappNumber === 'string' &&
        /^62[0-9]{8,14}$/.test(data.whatsappNumber) &&
        data.whatsappNumber !== '6281234567890'
      ) {
        return data.whatsappNumber;
      }
    }
    return DEFAULT_STORE_SETTINGS.whatsappNumber;
  } catch {
    return DEFAULT_STORE_SETTINGS.whatsappNumber;
  }
}

export interface CreatePublicOrderInput {
  customerName: string;
  city: string;
  product: Product;
  color: string;
  quantity: number;
  notes: string;
}

export async function createPublicOrder(input: CreatePublicOrderInput): Promise<{
  orderId: string;
  orderCode: string;
  unitPrice: number;
  totalPrice: number;
}> {
  const orderId = generateId('ORD');
  const orderCode = generateOrderCode();
  const cleanName = input.customerName.trim().slice(0, 100);
  const cleanCity = input.city.trim().slice(0, 100);
  const cleanNotes = input.notes.trim().slice(0, 500);
  const safeQty = Math.max(1, Math.min(200, Math.floor(input.quantity)));
  const unitPrice = Math.round(input.product.price);
  const totalPrice = unitPrice * safeQty;

  const path = `orders/${orderId}`;
  try {
    await setDoc(doc(db, 'orders', orderId), {
      orderCode,
      customerName: cleanName,
      city: cleanCity,
      productId: input.product.id,
      productName: input.product.name.slice(0, 80),
      color: input.color.slice(0, 40),
      quantity: safeQty,
      unitPrice,
      totalPrice,
      notes: cleanNotes,
      status: 'Menunggu',
      stockDeducted: false,
      isDemo: false,
      orderDate: formatDateString(new Date()),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { orderId, orderCode, unitPrice, totalPrice };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

function isCurrentUserVerifiedAdmin(): boolean {
  const user = auth.currentUser;
  return Boolean(
    user &&
      user.emailVerified &&
      user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase(),
  );
}

export async function ensureInitialCatalogAndSettings(): Promise<void> {
  if (!isCurrentUserVerifiedAdmin()) {
    return;
  }
  try {
    const prodSnap = await getDocs(query(collection(db, 'products'), limit(10)));
    const existingIds = new Set(prodSnap.docs.map((d) => d.id));
    const missingProducts = DEFAULT_PRODUCTS.filter((p) => !existingIds.has(p.id));
    const legacyImageDocs = prodSnap.docs.filter((d) => {
      const img = d.data().imageUrl;
      return typeof img === 'string' && img.startsWith('/src/assets/images/product_');
    });

    if (!isCurrentUserVerifiedAdmin()) return;
    const settingsSnap = await getDoc(doc(db, 'storeSettings', 'config'));
    if (!isCurrentUserVerifiedAdmin()) return;
    const publicConfigSnap = await getDoc(doc(db, 'publicConfig', 'store'));
    const needsSettingsUpgrade =
      !settingsSnap.exists() || settingsSnap.data()?.whatsappNumber === '6281234567890';
    const needsPublicUpgrade =
      !publicConfigSnap.exists() || publicConfigSnap.data()?.whatsappNumber === '6281234567890';

    if (
      missingProducts.length === 0 &&
      legacyImageDocs.length === 0 &&
      !needsSettingsUpgrade &&
      !needsPublicUpgrade
    ) {
      return;
    }

    const batch = writeBatch(db);
    for (const product of missingProducts) {
      batch.set(doc(db, 'products', product.id), {
        id: product.id,
        name: product.name,
        tagline: product.tagline,
        description: product.description,
        highlights: product.highlights,
        price: product.price,
        imageUrl: product.imageUrl,
        colors: product.colors,
        stockByColor: product.stockByColor,
        isActive: product.isActive,
        sortOrder: product.sortOrder,
        updatedAt: serverTimestamp(),
      });
    }

    for (const docSnap of legacyImageDocs) {
      const fallback = DEFAULT_PRODUCTS.find((p) => p.id === docSnap.id);
      if (fallback) {
        batch.update(docSnap.ref, {
          imageUrl: fallback.imageUrl,
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (!settingsSnap.exists()) {
      batch.set(doc(db, 'storeSettings', 'config'), {
        whatsappNumber: DEFAULT_STORE_SETTINGS.whatsappNumber,
        leadTimeDays: DEFAULT_STORE_SETTINGS.leadTimeDays,
        safetyStock: DEFAULT_STORE_SETTINGS.safetyStock,
        updatedAt: serverTimestamp(),
      });
    } else if (needsSettingsUpgrade) {
      batch.update(doc(db, 'storeSettings', 'config'), {
        whatsappNumber: DEFAULT_STORE_SETTINGS.whatsappNumber,
        updatedAt: serverTimestamp(),
      });
    }

    if (!publicConfigSnap.exists()) {
      batch.set(doc(db, 'publicConfig', 'store'), {
        whatsappNumber: DEFAULT_STORE_SETTINGS.whatsappNumber,
        updatedAt: serverTimestamp(),
      });
    } else if (needsPublicUpgrade) {
      batch.update(doc(db, 'publicConfig', 'store'), {
        whatsappNumber: DEFAULT_STORE_SETTINGS.whatsappNumber,
        updatedAt: serverTimestamp(),
      });
    }

    if (!isCurrentUserVerifiedAdmin()) return;
    await batch.commit();
  } catch (error) {
    if (!isCurrentUserVerifiedAdmin()) return;
    handleFirestoreError(error, OperationType.WRITE, 'products/storeSettings');
  }
}

export async function fetchAdminDashboardData(): Promise<{
  products: Product[];
  orders: Order[];
  stockLogs: StockLog[];
  settings: StoreSettings;
}> {
  if (!isCurrentUserVerifiedAdmin()) {
    throw new Error('Sesi admin tidak aktif. Silakan masuk kembali.');
  }
  let products: Product[] = [];
  let orders: Order[] = [];
  let stockLogs: StockLog[] = [];
  let settings: StoreSettings = DEFAULT_STORE_SETTINGS;

  try {
    const prodSnap = await getDocs(query(collection(db, 'products'), limit(20)));
    products = prodSnap.docs
      .map((d) => sanitizeProduct(d.data(), d.id))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (error) {
    if (!isCurrentUserVerifiedAdmin()) {
      throw new Error('Sesi admin berakhir.');
    }
    handleFirestoreError(error, OperationType.LIST, 'products');
  }

  if (!isCurrentUserVerifiedAdmin()) {
    throw new Error('Sesi admin berakhir.');
  }

  try {
    const orderSnap = await getDocs(
      query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(200)),
    );
    orders = orderSnap.docs.map((d) => {
      const raw = d.data();
      return {
        id: d.id,
        orderCode: String(raw.orderCode ?? ''),
        customerName: String(raw.customerName ?? ''),
        city: String(raw.city ?? ''),
        productId: raw.productId as ProductId,
        productName: String(raw.productName ?? ''),
        color: String(raw.color ?? ''),
        quantity: Number(raw.quantity ?? 0),
        unitPrice: Number(raw.unitPrice ?? 0),
        totalPrice: Number(raw.totalPrice ?? 0),
        notes: String(raw.notes ?? ''),
        status: raw.status as OrderStatus,
        stockDeducted: Boolean(raw.stockDeducted),
        isDemo: Boolean(raw.isDemo),
        orderDate: String(raw.orderDate ?? formatDateString()),
        createdAt: raw.createdAt,
        updatedAt: raw.updatedAt,
      };
    });
  } catch (error) {
    if (!isCurrentUserVerifiedAdmin()) {
      throw new Error('Sesi admin berakhir.');
    }
    handleFirestoreError(error, OperationType.LIST, 'orders');
  }

  if (!isCurrentUserVerifiedAdmin()) {
    throw new Error('Sesi admin berakhir.');
  }

  try {
    const logSnap = await getDocs(
      query(collection(db, 'stockLogs'), orderBy('createdAt', 'desc'), limit(200)),
    );
    stockLogs = logSnap.docs.map((d) => {
      const raw = d.data();
      return {
        id: d.id,
        productId: raw.productId as ProductId,
        productName: String(raw.productName ?? ''),
        color: String(raw.color ?? ''),
        type: raw.type as StockLog['type'],
        quantity: Number(raw.quantity ?? 0),
        previousStock: Number(raw.previousStock ?? 0),
        newStock: Number(raw.newStock ?? 0),
        reason: String(raw.reason ?? ''),
        orderCode: String(raw.orderCode ?? ''),
        isDemo: Boolean(raw.isDemo),
        logDate: String(raw.logDate ?? formatDateString()),
        createdAt: raw.createdAt,
      };
    });
  } catch (error) {
    if (!isCurrentUserVerifiedAdmin()) {
      throw new Error('Sesi admin berakhir.');
    }
    handleFirestoreError(error, OperationType.LIST, 'stockLogs');
  }

  if (!isCurrentUserVerifiedAdmin()) {
    throw new Error('Sesi admin berakhir.');
  }

  try {
    const settingSnap = await getDoc(doc(db, 'storeSettings', 'config'));
    if (settingSnap.exists()) {
      const raw = settingSnap.data();
      settings = {
        whatsappNumber: String(raw.whatsappNumber ?? DEFAULT_STORE_SETTINGS.whatsappNumber),
        leadTimeDays: Number(raw.leadTimeDays ?? DEFAULT_STORE_SETTINGS.leadTimeDays),
        safetyStock: Number(raw.safetyStock ?? DEFAULT_STORE_SETTINGS.safetyStock),
        updatedAt: raw.updatedAt,
      };
    }
  } catch (error) {
    if (!isCurrentUserVerifiedAdmin()) {
      throw new Error('Sesi admin berakhir.');
    }
    handleFirestoreError(error, OperationType.GET, 'storeSettings/config');
  }

  return { products, orders, stockLogs, settings };
}

export async function updateOrderStatusWithStock(
  orderId: string,
  targetStatus: OrderStatus,
): Promise<void> {
  if (!isCurrentUserVerifiedAdmin()) {
    throw new Error('Sesi admin tidak aktif. Silakan masuk dengan akun admin terlebih dahulu.');
  }
  const orderRef = doc(db, 'orders', orderId);
  try {
    await runTransaction(db, async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) {
        throw new Error('BUSINESS:Pesanan tidak ditemukan.');
      }
      const order = orderSnap.data() as Omit<Order, 'id'>;
      const productRef = doc(db, 'products', order.productId);
      const productSnap = await tx.get(productRef);

      if (!productSnap.exists()) {
        throw new Error('BUSINESS:Produk terkait pesanan ini belum terdaftar di katalog.');
      }

      const productData = productSnap.data();
      const stockMap = { ...(productData.stockByColor as Record<string, number>) };
      const currentColorStock = Number(stockMap[order.color] ?? 0);
      let nextStockDeducted = Boolean(order.stockDeducted);

      // Kurangi stok HANYA saat dikonfirmasi (dan belum pernah dikurangi)
      if (targetStatus === 'Dikonfirmasi' && !order.stockDeducted) {
        if (currentColorStock < order.quantity) {
          throw new Error(
            `BUSINESS:Stok ${order.productName} warna ${order.color} tersisa ${currentColorStock} pcs, tidak cukup untuk mengonfirmasi ${order.quantity} pcs.`,
          );
        }
        const newStock = currentColorStock - order.quantity;
        stockMap[order.color] = newStock;
        nextStockDeducted = true;

        tx.update(productRef, {
          stockByColor: stockMap,
          updatedAt: serverTimestamp(),
        });

        const logId = generateId('LOG');
        tx.set(doc(db, 'stockLogs', logId), {
          productId: order.productId,
          productName: order.productName,
          color: order.color,
          type: 'Keluar',
          quantity: order.quantity,
          previousStock: currentColorStock,
          newStock,
          reason: `Pesanan ${order.orderCode} dikonfirmasi (${order.customerName})`,
          orderCode: order.orderCode,
          isDemo: Boolean(order.isDemo),
          logDate: formatDateString(new Date()),
          createdAt: serverTimestamp(),
        });
      }

      // Kembalikan stok jika pesanan yang sudah dikurangi stoknya dibatalkan
      if (targetStatus === 'Batal' && order.stockDeducted) {
        const newStock = currentColorStock + order.quantity;
        stockMap[order.color] = newStock;
        nextStockDeducted = false;

        tx.update(productRef, {
          stockByColor: stockMap,
          updatedAt: serverTimestamp(),
        });

        const logId = generateId('LOG');
        tx.set(doc(db, 'stockLogs', logId), {
          productId: order.productId,
          productName: order.productName,
          color: order.color,
          type: 'Kembali',
          quantity: order.quantity,
          previousStock: currentColorStock,
          newStock,
          reason: `Pengembalian stok karena pesanan ${order.orderCode} dibatalkan`,
          orderCode: order.orderCode,
          isDemo: Boolean(order.isDemo),
          logDate: formatDateString(new Date()),
          createdAt: serverTimestamp(),
        });
      }

      tx.update(orderRef, {
        status: targetStatus,
        stockDeducted: nextStockDeducted,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('BUSINESS:')) {
      throw new Error(error.message.replace('BUSINESS:', ''));
    }
    handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
  }
}

export async function addIncomingJapanStock(params: {
  productId: ProductId;
  color: string;
  quantity: number;
  reason: string;
}): Promise<void> {
  if (!isCurrentUserVerifiedAdmin()) {
    throw new Error('Sesi admin tidak aktif. Silakan masuk dengan akun admin terlebih dahulu.');
  }
  const safeQty = Math.max(1, Math.min(10000, Math.floor(params.quantity)));
  const productRef = doc(db, 'products', params.productId);
  try {
    await runTransaction(db, async (tx) => {
      const productSnap = await tx.get(productRef);
      if (!productSnap.exists()) {
        throw new Error('BUSINESS:Produk tidak ditemukan.');
      }
      const productData = productSnap.data();
      const stockMap = { ...(productData.stockByColor as Record<string, number>) };
      const prevStock = Number(stockMap[params.color] ?? 0);
      const newStock = prevStock + safeQty;
      stockMap[params.color] = newStock;

      tx.update(productRef, {
        stockByColor: stockMap,
        updatedAt: serverTimestamp(),
      });

      const logId = generateId('LOG');
      tx.set(doc(db, 'stockLogs', logId), {
        productId: params.productId,
        productName: String(productData.name),
        color: params.color,
        type: 'Masuk',
        quantity: safeQty,
        previousStock: prevStock,
        newStock,
        reason: params.reason.trim().slice(0, 200) || 'Stok masuk impor dari Jepang',
        orderCode: '',
        isDemo: false,
        logDate: formatDateString(new Date()),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('BUSINESS:')) {
      throw new Error(error.message.replace('BUSINESS:', ''));
    }
    handleFirestoreError(error, OperationType.UPDATE, `products/${params.productId}`);
  }
}

export async function updateProductDetails(
  productId: ProductId,
  updates: {
    price: number;
    tagline: string;
    description: string;
    imageUrl: string;
    highlights: string[];
    isActive: boolean;
  },
): Promise<void> {
  if (!isCurrentUserVerifiedAdmin()) {
    throw new Error('Sesi admin tidak aktif. Silakan masuk dengan akun admin terlebih dahulu.');
  }
  const productRef = doc(db, 'products', productId);
  try {
    await updateDoc(productRef, {
      price: Math.max(1000, Math.min(10000000, Math.round(updates.price))),
      tagline: updates.tagline.trim().slice(0, 140),
      description: updates.description.trim().slice(0, 1000),
      imageUrl: updates.imageUrl.trim().slice(0, 500),
      highlights: updates.highlights
        .map((h) => h.trim().slice(0, 160))
        .filter(Boolean)
        .slice(0, 6),
      isActive: updates.isActive,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `products/${productId}`);
  }
}

export async function saveStoreSettings(settings: StoreSettings): Promise<void> {
  if (!isCurrentUserVerifiedAdmin()) {
    throw new Error('Sesi admin tidak aktif. Silakan masuk dengan akun admin terlebih dahulu.');
  }
  const cleanPhone = settings.whatsappNumber.replace(/[^0-9]/g, '');
  const normalizedPhone = cleanPhone.startsWith('62')
    ? cleanPhone
    : cleanPhone.startsWith('0')
      ? `62${cleanPhone.slice(1)}`
      : `62${cleanPhone}`;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'storeSettings', 'config'), {
      whatsappNumber: normalizedPhone,
      leadTimeDays: Math.max(1, Math.min(180, Math.round(settings.leadTimeDays))),
      safetyStock: Math.max(0, Math.min(5000, Math.round(settings.safetyStock))),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'publicConfig', 'store'), {
      whatsappNumber: normalizedPhone,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'storeSettings/config');
  }
}

function daysAgoDateString(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return formatDateString(d);
}

export async function seedDemoData(products: Product[]): Promise<void> {
  if (!isCurrentUserVerifiedAdmin()) {
    throw new Error('Sesi admin tidak aktif. Silakan masuk dengan akun admin terlebih dahulu.');
  }
  try {
    const existingDemo = await getDocs(
      query(collection(db, 'orders'), where('isDemo', '==', true), limit(1)),
    );
    if (!existingDemo.empty) {
      throw new Error('BUSINESS:Data contoh DEMO sudah tersedia.');
    }

    const reg = products.find((p) => p.id === 'miswak-regular') ?? DEFAULT_PRODUCTS[0];
    const smart = products.find((p) => p.id === 'smart-miswak') ?? DEFAULT_PRODUCTS[1];
    const port = products.find((p) => p.id === 'portable-miswak') ?? DEFAULT_PRODUCTS[2];

    const demoOrders = [
      {
        id: generateId('DEMOORD'),
        orderCode: 'MSW-DEMO01',
        customerName: 'DEMO · Siti Aminah',
        city: 'Bandung',
        productId: reg.id,
        productName: reg.name,
        color: reg.colors[0],
        quantity: 6,
        unitPrice: reg.price,
        status: 'Dikirim' as OrderStatus,
        stockDeducted: true,
        orderDate: daysAgoDateString(24),
        notes: 'Contoh pesanan keluarga (DEMO)',
      },
      {
        id: generateId('DEMOORD'),
        orderCode: 'MSW-DEMO02',
        customerName: 'DEMO · Ahmad Fauzi',
        city: 'Jakarta Selatan',
        productId: port.id,
        productName: port.name,
        color: port.colors[0],
        quantity: 8,
        unitPrice: port.price,
        status: 'Dikirim' as OrderStatus,
        stockDeducted: true,
        orderDate: daysAgoDateString(19),
        notes: 'Untuk tim kantor (DEMO)',
      },
      {
        id: generateId('DEMOORD'),
        orderCode: 'MSW-DEMO03',
        customerName: 'DEMO · Nadia Putri',
        city: 'Surabaya',
        productId: smart.id,
        productName: smart.name,
        color: smart.colors[0],
        quantity: 5,
        unitPrice: smart.price,
        status: 'Dikonfirmasi' as OrderStatus,
        stockDeducted: true,
        orderDate: daysAgoDateString(14),
        notes: 'Baru pertama kali coba Mizuha (DEMO)',
      },
      {
        id: generateId('DEMOORD'),
        orderCode: 'MSW-DEMO04',
        customerName: 'DEMO · Hendra Wijaya',
        city: 'Yogyakarta',
        productId: port.id,
        productName: port.name,
        color: port.colors[1] ?? port.colors[0],
        quantity: 12,
        unitPrice: port.price,
        status: 'Dikirim' as OrderStatus,
        stockDeducted: true,
        orderDate: daysAgoDateString(10),
        notes: 'Untuk perlengkapan santri & perjalanan (DEMO)',
      },
      {
        id: generateId('DEMOORD'),
        orderCode: 'MSW-DEMO05',
        customerName: 'DEMO · Rina Kusuma',
        city: 'Semarang',
        productId: reg.id,
        productName: reg.name,
        color: reg.colors[3] ?? reg.colors[0],
        quantity: 4,
        unitPrice: reg.price,
        status: 'Dikirim' as OrderStatus,
        stockDeducted: true,
        orderDate: daysAgoDateString(6),
        notes: 'Pesanan rutin 3 bulanan (DEMO)',
      },
      {
        id: generateId('DEMOORD'),
        orderCode: 'MSW-DEMO06',
        customerName: 'DEMO · Yusuf Pratama',
        city: 'Bekasi',
        productId: smart.id,
        productName: smart.name,
        color: smart.colors[1] ?? smart.colors[0],
        quantity: 7,
        unitPrice: smart.price,
        status: 'Dikonfirmasi' as OrderStatus,
        stockDeducted: true,
        orderDate: daysAgoDateString(2),
        notes: 'Mohon kemas rapi (DEMO)',
      },
      {
        id: generateId('DEMOORD'),
        orderCode: 'MSW-DEMO07',
        customerName: 'DEMO · Dewi Lestari',
        city: 'Malang',
        productId: port.id,
        productName: port.name,
        color: port.colors[0],
        quantity: 3,
        unitPrice: port.price,
        status: 'Menunggu' as OrderStatus,
        stockDeducted: false,
        orderDate: daysAgoDateString(0),
        notes: 'Menunggu konfirmasi admin via WhatsApp (DEMO)',
      },
      {
        id: generateId('DEMOORD'),
        orderCode: 'MSW-DEMO08',
        customerName: 'DEMO · Farhan Hakim',
        city: 'Medan',
        productId: reg.id,
        productName: reg.name,
        color: reg.colors[5] ?? reg.colors[0],
        quantity: 2,
        unitPrice: reg.price,
        status: 'Batal' as OrderStatus,
        stockDeducted: false,
        orderDate: daysAgoDateString(4),
        notes: 'Contoh pesanan batal (DEMO)',
      },
    ];

    const batch = writeBatch(db);
    for (const o of demoOrders) {
      batch.set(doc(db, 'orders', o.id), {
        orderCode: o.orderCode,
        customerName: o.customerName,
        city: o.city,
        productId: o.productId,
        productName: o.productName,
        color: o.color,
        quantity: o.quantity,
        unitPrice: o.unitPrice,
        totalPrice: o.unitPrice * o.quantity,
        notes: o.notes,
        status: o.status,
        stockDeducted: o.stockDeducted,
        isDemo: true,
        orderDate: o.orderDate,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'stockLogs', generateId('DEMOLOG')), {
      productId: reg.id,
      productName: reg.name,
      color: reg.colors[0],
      type: 'Masuk',
      quantity: 30,
      previousStock: 10,
      newStock: 40,
      reason: 'DEMO · Kedatangan Kontainer Osaka Batch #JP-01',
      orderCode: '',
      isDemo: true,
      logDate: daysAgoDateString(25),
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'stockLogs', generateId('DEMOLOG')), {
      productId: port.id,
      productName: port.name,
      color: port.colors[0],
      type: 'Keluar',
      quantity: 8,
      previousStock: 23,
      newStock: 15,
      reason: 'DEMO · Pesanan MSW-DEMO02 dikonfirmasi',
      orderCode: 'MSW-DEMO02',
      isDemo: true,
      logDate: daysAgoDateString(19),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('BUSINESS:')) {
      throw new Error(error.message.replace('BUSINESS:', ''));
    }
    handleFirestoreError(error, OperationType.WRITE, 'orders/stockLogs');
  }
}

export async function clearDemoData(): Promise<number> {
  try {
    const demoOrders = await getDocs(
      query(collection(db, 'orders'), where('isDemo', '==', true), limit(200)),
    );
    const demoLogs = await getDocs(
      query(collection(db, 'stockLogs'), where('isDemo', '==', true), limit(200)),
    );

    const total = demoOrders.size + demoLogs.size;
    if (total === 0) return 0;

    const batch = writeBatch(db);
    demoOrders.docs.forEach((d) => batch.delete(d.ref));
    demoLogs.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    return total;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'orders/stockLogs');
  }
}

export async function checkUserAdminAccess(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) {
    return false;
  }
  return user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();
}
