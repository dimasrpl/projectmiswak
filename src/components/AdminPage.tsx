import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  EyeOff,
  LayoutDashboard,
  LogOut,
  Minus,
  Package,
  PackagePlus,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Store,
  TrendingUp,
  Truck,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  BRAND_LOGO_IMAGE,
  DEFAULT_STORE_SETTINGS,
  PRODUCT_GALLERY_MAP,
  formatDateString,
  formatRupiah,
  getTotalProductStock,
  sanitizeImageUrl,
} from '../data/catalogDefaults';
import { appCheckEnabled, auth } from '../lib/firebase';
import {
  SecurityAuditEvent,
  addIncomingJapanStock,
  ensureInitialCatalogAndSettings,
  fetchAdminDashboardData,
  fetchAdminSecurityLogs,
  getVerifiedAdminSessionExpiresAt,
  performSecureLogout,
  saveStoreSettings,
  seedDemoData,
  updateOrderStatusWithStock,
  updateProductDetails,
  verifyAdminSessionWithServer,
} from '../lib/firestoreService';
import {
  Order,
  OrderStatus,
  Product,
  ProductId,
  StockLog,
  StoreSettings,
} from '../types/commerce';
import { AdminLoginForm } from './AdminLoginForm';
import { AdminSalesChart } from './AdminSalesChart';

interface AdminPageProps {
  onBackToStore: () => void;
  onProductsChanged: () => void;
}

type AdminTab = 'dasbor' | 'pesanan' | 'stok' | 'produk';

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsvFile(filename: string, headers: string[], rows: (string | number | boolean)[][]): void {
  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + csvLines.join('\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const AdminPage: React.FC<AdminPageProps> = ({
  onBackToStore,
  onProductsChanged,
}) => {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [adminAccessChecked, setAdminAccessChecked] = useState(false);
  const [isAuthorizedAdmin, setIsAuthorizedAdmin] = useState(false);
  const [sessionNotice, setSessionNotice] = useState('');
  const lastActivityRef = useRef<number>(Date.now());

  const [activeTab, setActiveTab] = useState<AdminTab>('dasbor');
  const [loading, setLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [stockLogs, setStockLogs] = useState<StockLog[]>([]);
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_STORE_SETTINGS);
  const [securityEvents, setSecurityEvents] = useState<SecurityAuditEvent[]>([]);
  const [activeLockouts, setActiveLockouts] = useState(0);

  // Order filter
  const [statusFilter, setStatusFilter] = useState<OrderStatus | 'Semua'>('Semua');
  const [searchQuery, setSearchQuery] = useState('');

  // Incoming Japan stock form
  const [stockProductId, setStockProductId] = useState<ProductId>('miswak-regular');
  const [stockColor, setStockColor] = useState('Bening');
  const [stockQuantity, setStockQuantity] = useState(20);
  const [stockReason, setStockReason] = useState('Impor Batch Jepang');

  // Product edits state
  const [productDrafts, setProductDrafts] = useState<
    Record<
      string,
      {
        price: number;
        tagline: string;
        description: string;
        imageUrl: string;
        highlightsText: string;
        isActive: boolean;
      }
    >
  >({});

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
      if (!u) {
        setIsAuthorizedAdmin(false);
        setAdminAccessChecked(true);
        setSecurityEvents([]);
        return;
      }
      setAdminAccessChecked(false);
      void verifyAdminSessionWithServer(u, { mode: 'refresh' }).then((res) => {
        if (res.authorized) {
          lastActivityRef.current = Date.now();
          setIsAuthorizedAdmin(true);
          setSessionNotice('');
        } else {
          setIsAuthorizedAdmin(false);
          if (res.code === 'SESSION_EXPIRED') {
            setSessionNotice(
              'Sesi login admin telah kedaluwarsa (batas maksimal 2 jam). Silakan masuk kembali.',
            );
            void performSecureLogout();
          }
        }
        setAdminAccessChecked(true);
      });
    });
    return unsub;
  }, []);

  // Enforce 15-minute idle timeout and 2-hour max session expiration
  useEffect(() => {
    if (!isAuthorizedAdmin) return;
    lastActivityRef.current = Date.now();
    const IDLE_LIMIT_MS = 15 * 60 * 1000;

    const markActivity = () => {
      lastActivityRef.current = Date.now();
    };

    const events: (keyof WindowEventMap)[] = [
      'mousemove',
      'keydown',
      'click',
      'scroll',
      'touchstart',
    ];
    events.forEach((ev) => window.addEventListener(ev, markActivity, { passive: true }));

    const checker = window.setInterval(() => {
      const now = Date.now();
      const idleExpired = now - lastActivityRef.current >= IDLE_LIMIT_MS;
      const serverExp = getVerifiedAdminSessionExpiresAt();
      const sessionExpired = serverExp > 0 && now >= serverExp;

      if (idleExpired || sessionExpired) {
        setIsAuthorizedAdmin(false);
        setSecurityEvents([]);
        setSessionNotice(
          idleExpired
            ? 'Sesi admin berakhir otomatis karena tidak ada aktivitas selama 15 menit.'
            : 'Sesi login admin berakhir (batas maksimal 2 jam). Silakan masuk kembali.',
        );
        void performSecureLogout();
      }
    }, 30000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, markActivity));
      window.clearInterval(checker);
    };
  }, [isAuthorizedAdmin]);

  const syncDraftsFromProducts = useCallback((prods: Product[]) => {
    const next: typeof productDrafts = {};
    prods.forEach((p) => {
      next[p.id] = {
        price: p.price,
        tagline: p.tagline,
        description: p.description,
        imageUrl: p.imageUrl,
        highlightsText: p.highlights.join('\n'),
        isActive: p.isActive,
      };
    });
    setProductDrafts(next);
  }, []);

  const loadDashboard = useCallback(async () => {
    if (!auth.currentUser || !auth.currentUser.emailVerified) {
      return;
    }
    setLoading(true);
    try {
      await ensureInitialCatalogAndSettings();
      if (!auth.currentUser) return;
      const [data, logsData] = await Promise.all([
        fetchAdminDashboardData(),
        fetchAdminSecurityLogs(),
      ]);
      if (!auth.currentUser) return;
      setProducts(data.products);
      setOrders(data.orders);
      setStockLogs(data.stockLogs);
      setSettings(data.settings);
      setSecurityEvents(logsData.events);
      setActiveLockouts(logsData.activeLockouts);
      syncDraftsFromProducts(data.products);
      if (data.products.length > 0) {
        const currentProd = data.products.find((p) => p.id === stockProductId) ?? data.products[0];
        if (currentProd && !currentProd.colors.includes(stockColor)) {
          setStockColor(currentProd.colors[0] ?? 'Bening');
        }
      }
      onProductsChanged();
    } catch (err) {
      if (!auth.currentUser) return;
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memuat data admin.',
      });
    } finally {
      setLoading(false);
    }
  }, [onProductsChanged, stockColor, stockProductId, syncDraftsFromProducts]);

  useEffect(() => {
    if (authReady && adminAccessChecked && isAuthorizedAdmin && user && auth.currentUser) {
      void loadDashboard();
    }
  }, [adminAccessChecked, authReady, isAuthorizedAdmin, loadDashboard, user]);

  const handleLogout = async () => {
    setIsAuthorizedAdmin(false);
    setSecurityEvents([]);
    setSessionNotice('Anda telah keluar secara aman dari sesi admin.');
    await performSecureLogout();
  };

  // --- Computed 30-day metrics & ROP ---
  const thirtyDaysAgoStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return formatDateString(d);
  }, []);

  const sales30Days = useMemo(() => {
    const validOrders = orders.filter(
      (o) =>
        (o.status === 'Dikonfirmasi' || o.status === 'Dikirim') &&
        o.orderDate >= thirtyDaysAgoStr,
    );
    const totalUnits = validOrders.reduce((acc, o) => acc + o.quantity, 0);
    const totalRevenue = validOrders.reduce((acc, o) => acc + o.totalPrice, 0);

    const unitsByProduct: Record<string, number> = {};
    validOrders.forEach((o) => {
      unitsByProduct[o.productId] = (unitsByProduct[o.productId] ?? 0) + o.quantity;
    });

    return { totalUnits, totalRevenue, unitsByProduct };
  }, [orders, thirtyDaysAgoStr]);

  const pendingOrdersCount = useMemo(
    () => orders.filter((o) => o.status === 'Menunggu').length,
    [orders],
  );

  const ropAnalysis = useMemo(() => {
    return products.map((product) => {
      const currentStock = getTotalProductStock(product);
      const sold30d = sales30Days.unitsByProduct[product.id] ?? 0;
      const avgDailySales = sold30d / 30;
      const rop = Math.ceil(avgDailySales * settings.leadTimeDays + settings.safetyStock);
      const needsReorder = currentStock <= rop;
      return {
        product,
        currentStock,
        sold30d,
        avgDailySales,
        rop,
        needsReorder,
      };
    });
  }, [products, sales30Days.unitsByProduct, settings.leadTimeDays, settings.safetyStock]);

  const lowRopProducts = ropAnalysis.filter((item) => item.needsReorder);
  const hasDemoRecords =
    orders.some((o) => o.isDemo) || stockLogs.some((l) => l.isDemo);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      const matchStatus = statusFilter === 'Semua' || o.status === statusFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchSearch =
        !q ||
        o.orderCode.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.city.toLowerCase().includes(q) ||
        o.productName.toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });
  }, [orders, searchQuery, statusFilter]);

  // --- Handlers ---
  const handleStatusChange = async (orderId: string, nextStatus: OrderStatus) => {
    setActionBusy(true);
    setFeedback(null);
    try {
      await updateOrderStatusWithStock(orderId, nextStatus);
      setFeedback({
        type: 'success',
        text: `Status pesanan berhasil diubah ke "${nextStatus}".`,
      });
      await loadDashboard();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memperbarui status pesanan.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleAddJapanStock = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionBusy(true);
    setFeedback(null);
    try {
      await addIncomingJapanStock({
        productId: stockProductId,
        color: stockColor,
        quantity: stockQuantity,
        reason: stockReason,
      });
      setFeedback({
        type: 'success',
        text: `Berhasil menambahkan ${stockQuantity} pcs stok masuk dari Jepang (${stockColor}).`,
      });
      setStockQuantity(20);
      await loadDashboard();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menambah stok masuk.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionBusy(true);
    setFeedback(null);
    try {
      await saveStoreSettings(settings);
      setFeedback({
        type: 'success',
        text: 'Pengaturan ROP (lama impor, stok pengaman) & nomor WhatsApp berhasil disimpan.',
      });
      await loadDashboard();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleSaveProduct = async (productId: ProductId) => {
    const draft = productDrafts[productId];
    if (!draft) return;
    setActionBusy(true);
    setFeedback(null);
    try {
      await updateProductDetails(productId, {
        price: Number(draft.price),
        tagline: draft.tagline,
        description: draft.description,
        imageUrl: draft.imageUrl,
        highlights: draft.highlightsText.split('\n'),
        isActive: draft.isActive,
      });
      setFeedback({
        type: 'success',
        text: `Informasi produk ${productId} berhasil diperbarui.`,
      });
      await loadDashboard();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan produk.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleSeedDemo = async () => {
    setActionBusy(true);
    setFeedback(null);
    try {
      await seedDemoData(products);
      setFeedback({
        type: 'success',
        text: 'Data contoh berlabel DEMO berhasil dimuat ke pesanan dan riwayat stok.',
      });
      await loadDashboard();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memuat data DEMO.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleExportCsv = () => {
    const today = formatDateString();
    if (activeTab === 'stok') {
      downloadCsvFile(
        `miswak-riwayat-stok-${today}.csv`,
        ['Tanggal', 'Tipe', 'Produk', 'Warna', 'Jumlah', 'Stok Awal', 'Stok Akhir', 'Kode Pesanan', 'Keterangan', 'Demo'],
        stockLogs.map((l) => [
          l.logDate,
          l.type,
          l.productName,
          l.color,
          l.quantity,
          l.previousStock,
          l.newStock,
          l.orderCode || '-',
          l.reason,
          l.isDemo ? 'DEMO' : 'Asli',
        ]),
      );
    } else if (activeTab === 'produk') {
      downloadCsvFile(
        `miswak-katalog-stok-${today}.csv`,
        ['ID', 'Varian', 'Harga', 'Warna', 'Stok Warna', 'Aktif'],
        products.flatMap((p) =>
          p.colors.map((c) => [
            p.id,
            p.name,
            p.price,
            c,
            p.stockByColor?.[c] ?? 0,
            p.isActive ? 'Aktif' : 'Nonaktif',
          ]),
        ),
      );
    } else {
      downloadCsvFile(
        `miswak-pesanan-${today}.csv`,
        ['Tanggal', 'Kode Pesanan', 'Nama Pelanggan', 'Kota', 'Varian', 'Warna', 'Jumlah', 'Harga Satuan', 'Total Harga', 'Status', 'Stok Terpotong', 'Catatan', 'Demo'],
        orders.map((o) => [
          o.orderDate,
          o.orderCode,
          o.customerName,
          o.city,
          o.productName,
          o.color,
          o.quantity,
          o.unitPrice,
          o.totalPrice,
          o.status,
          o.stockDeducted ? 'Ya' : 'Tidak',
          o.notes || '-',
          o.isDemo ? 'DEMO' : 'Asli',
        ]),
      );
    }
  };

  // --- Auth Gate Screens ---
  if (!authReady || !adminAccessChecked) {
    return (
      <div className="min-h-screen bg-[#FAF8F3] flex items-center justify-center p-6">
        <p className="text-sm text-[#4A5D53]">Memeriksa sesi autentikasi admin...</p>
      </div>
    );
  }

  if (!user || !isAuthorizedAdmin) {
    return (
      <AdminLoginForm
        mode="page"
        user={user}
        sessionNotice={sessionNotice}
        onBackToStore={onBackToStore}
        onSuccess={() => {
          lastActivityRef.current = Date.now();
          setSessionNotice('');
          setIsAuthorizedAdmin(true);
          setAdminAccessChecked(true);
        }}
      />
    );
  }

  const selectedStockProduct =
    products.find((p) => p.id === stockProductId) ?? products[0];

  return (
    <div className="min-h-screen bg-[#FAF8F3] text-[#15241D]">
      {/* Admin Top Header (Clean 3-Zone Contract) */}
      <header className="sticky top-0 z-40 h-16 bg-[#FAF8F3]/95 backdrop-blur-md border-b border-[#E6DFD0]">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={onBackToStore}
            className="inline-flex items-center gap-2.5 font-display text-lg font-semibold text-[#163B2C] whitespace-nowrap shrink-0 cursor-pointer hover:opacity-80"
          >
            <img
              src={BRAND_LOGO_IMAGE}
              alt="Logo Miswak Smart Commerce"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full object-cover shrink-0"
            />
            <span>Miswak Smart Commerce</span>
          </button>

          <nav className="hidden md:flex items-center gap-2 text-sm font-medium text-[#4A5D53]">
            {(
              [
                ['dasbor', 'Dasbor & ROP', LayoutDashboard],
                ['pesanan', 'Pesanan', ShoppingBag],
                ['stok', 'Stok', PackagePlus],
                ['produk', 'Kelola Produk', SlidersHorizontal],
              ] as [AdminTab, string, React.ComponentType<{ className?: string }>][]
            ).map(([tabId, label, Icon]) => {
              const isActive = activeTab === tabId;
              return (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setActiveTab(tabId)}
                  className={`group inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-xl whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                    isActive
                      ? 'bg-[#163B2C] text-[#FAF8F3] font-semibold'
                      : 'text-[#4A5D53] hover:bg-[#F3EFE6] hover:text-[#163B2C]'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 transition-transform duration-200 group-hover:scale-110 ${
                      isActive ? 'text-[#E6C56B]' : 'text-[#596D62] group-hover:text-[#163B2C]'
                    }`}
                  />
                  <span>{label}</span>
                  {tabId === 'pesanan' && pendingOrdersCount > 0 && (
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        isActive ? 'text-[#E6C56B]' : 'text-[#A88022]'
                      }`}
                    >
                      ({pendingOrdersCount})
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onBackToStore}
              title="Kembali ke Toko Publik"
              aria-label="Kembali ke Toko Publik"
              className="inline-flex items-center justify-center w-10 h-10 rounded-lg border border-[#D4CBB8] text-[#163B2C] hover:bg-[#F3EFE6] active:scale-95 transition-all cursor-pointer"
            >
              <Store className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-lg border border-[#D4CBB8] text-[#163B2C] text-xs sm:text-sm font-medium hover:bg-[#F3EFE6] active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Keluar
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Tab Bar for Admin */}
      <div className="md:hidden bg-white border-b border-[#E6DFD0] px-3 py-2 grid grid-cols-4 gap-1.5">
        {(
          [
            ['dasbor', 'Dasbor', LayoutDashboard],
            ['pesanan', 'Pesanan', ShoppingBag],
            ['stok', 'Stok', PackagePlus],
            ['produk', 'Produk', SlidersHorizontal],
          ] as [AdminTab, string, React.ComponentType<{ className?: string }>][]
        ).map(([tabId, label, Icon]) => {
          const isActive = activeTab === tabId;
          return (
            <button
              key={tabId}
              type="button"
              onClick={() => setActiveTab(tabId)}
              className={`flex flex-col items-center justify-center gap-1 py-2 min-h-[44px] rounded-xl text-[11px] font-medium whitespace-nowrap cursor-pointer transition-all active:scale-95 ${
                isActive
                  ? 'bg-[#163B2C] text-[#FAF8F3]'
                  : 'bg-[#F3EFE6] text-[#3C4F45] hover:bg-[#E6DFD0]'
              }`}
            >
              <Icon className={`w-4 h-4 ${isActive ? 'text-[#E6C56B]' : 'text-[#4A5D53]'}`} />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Toolbar & Actions */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#E6DFD0]">
          <div>
            <p className="text-xs text-[#596D62]">
              Admin: <span className="font-medium text-[#163B2C]">{user.email}</span> ·{' '}
              <button
                type="button"
                onClick={onBackToStore}
                className="underline hover:text-[#163B2C] cursor-pointer"
              >
                Lihat Halaman Publik
              </button>
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#163B2C] mt-1">
              Operasional UMKM Mizuha
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void loadDashboard()}
              disabled={loading || actionBusy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl border border-[#D4CBB8] bg-white text-xs sm:text-sm font-medium text-[#163B2C] hover:bg-[#F3EFE6] whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Muat Ulang
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl border border-[#D4CBB8] bg-white text-xs sm:text-sm font-medium text-[#163B2C] hover:bg-[#F3EFE6] whitespace-nowrap cursor-pointer"
            >
              <Download className="w-4 h-4 text-[#A88022]" />
              Ekspor CSV
            </button>

            {!hasDemoRecords && (
              <button
                type="button"
                onClick={handleSeedDemo}
                disabled={actionBusy}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-[#F3EFE6] border border-[#D4CBB8] text-xs sm:text-sm font-medium text-[#163B2C] hover:bg-[#E6DFD0] whitespace-nowrap cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-[#A88022]" />
                Muat Data Contoh (DEMO)
              </button>
            )}
          </div>
        </div>

        {/* Feedback Alert */}
        {feedback && (
          <div
            role="status"
            className={`rounded-xl border px-4 py-3 text-sm ${
              feedback.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-800'
                : 'bg-emerald-50 border-emerald-200 text-emerald-900'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Red ROP Warning Banner */}
        {lowRopProducts.length > 0 && (
          <div
            role="alert"
            className="rounded-2xl bg-red-50 border border-red-300 p-4 sm:p-5 flex items-start gap-3"
          >
            <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-red-900">
                Peringatan Titik Pesan Ulang (ROP): Stok Mencapai Batas Minimum Impor
              </p>
              <p className="text-xs sm:text-sm text-red-800 mt-1">
                Varian berikut memiliki stok &le; ROP:{' '}
                <strong>
                  {lowRopProducts
                    .map((i) => `${i.product.name} (${i.currentStock}/${i.rop} pcs)`)
                    .join(', ')}
                </strong>
                . Segera jadwalkan pemesanan ulang dari Jepang.
              </p>
            </div>
          </div>
        )}

        {/* TAB 1: DASBOR & ROP */}
        {activeTab === 'dasbor' && (
          <div className="space-y-6">
            {/* Interactive KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('Dikonfirmasi');
                  setActiveTab('pesanan');
                }}
                className="group text-left bg-white border border-[#E6DFD0] hover:border-[#163B2C] rounded-2xl p-5 transition-all cursor-pointer active:scale-[0.99]"
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="w-9 h-9 rounded-xl bg-[#F3EFE6] text-[#163B2C] flex items-center justify-center group-hover:bg-[#163B2C] group-hover:text-[#E6C56B] transition-colors">
                    <Wallet className="w-4 h-4" />
                  </span>
                  <ArrowUpRight className="w-4 h-4 text-[#8C9991] group-hover:text-[#163B2C] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                </div>
                <span className="text-xs text-[#596D62]">Omzet 30 Hari</span>
                <p className="font-mono text-xl sm:text-2xl font-semibold text-[#163B2C] mt-1 tabular-nums">
                  {formatRupiah(sales30Days.totalRevenue)}
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setStatusFilter('Semua');
                  setActiveTab('pesanan');
                }}
                className="group text-left bg-white border border-[#E6DFD0] hover:border-[#163B2C] rounded-2xl p-5 transition-all cursor-pointer active:scale-[0.99]"
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="w-9 h-9 rounded-xl bg-[#F3EFE6] text-[#163B2C] flex items-center justify-center group-hover:bg-[#163B2C] group-hover:text-[#E6C56B] transition-colors">
                    <TrendingUp className="w-4 h-4" />
                  </span>
                  <ArrowUpRight className="w-4 h-4 text-[#8C9991] group-hover:text-[#163B2C] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                </div>
                <span className="text-xs text-[#596D62]">Penjualan 30 Hari</span>
                <p className="font-mono text-xl sm:text-2xl font-semibold text-[#163B2C] mt-1 tabular-nums">
                  {sales30Days.totalUnits} pcs
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setStatusFilter('Menunggu');
                  setActiveTab('pesanan');
                }}
                className="group text-left bg-white border border-[#E6DFD0] hover:border-[#A88022] rounded-2xl p-5 transition-all cursor-pointer active:scale-[0.99]"
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="w-9 h-9 rounded-xl bg-[#FBF6E8] text-[#A88022] flex items-center justify-center group-hover:bg-[#A88022] group-hover:text-white transition-colors">
                    <Clock className="w-4 h-4" />
                  </span>
                  <ArrowUpRight className="w-4 h-4 text-[#8C9991] group-hover:text-[#A88022] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                </div>
                <span className="text-xs text-[#596D62]">Pesanan Menunggu</span>
                <p className="font-mono text-xl sm:text-2xl font-semibold text-[#A88022] mt-1 tabular-nums">
                  {pendingOrdersCount} pesanan
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  const firstLow = lowRopProducts[0]?.product;
                  if (firstLow) {
                    setStockProductId(firstLow.id);
                    const minCol = firstLow.colors.reduce((prev, col) =>
                      (firstLow.stockByColor?.[col] ?? 0) < (firstLow.stockByColor?.[prev] ?? 0)
                        ? col
                        : prev,
                    firstLow.colors[0] ?? 'Bening');
                    setStockColor(minCol);
                  }
                  setActiveTab('stok');
                }}
                className={`group text-left border rounded-2xl p-5 transition-all cursor-pointer active:scale-[0.99] ${
                  lowRopProducts.length > 0
                    ? 'bg-red-50 border-red-300 hover:border-red-500'
                    : 'bg-white border-[#E6DFD0] hover:border-[#163B2C]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span
                    className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${
                      lowRopProducts.length > 0
                        ? 'bg-red-100 text-red-700 group-hover:bg-red-700 group-hover:text-white'
                        : 'bg-[#F3EFE6] text-[#163B2C] group-hover:bg-[#163B2C] group-hover:text-[#E6C56B]'
                    }`}
                  >
                    {lowRopProducts.length > 0 ? (
                      <AlertTriangle className="w-4 h-4" />
                    ) : (
                      <ShieldCheck className="w-4 h-4" />
                    )}
                  </span>
                  <ArrowUpRight
                    className={`w-4 h-4 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all ${
                      lowRopProducts.length > 0
                        ? 'text-red-500 group-hover:text-red-800'
                        : 'text-[#8C9991] group-hover:text-[#163B2C]'
                    }`}
                  />
                </div>
                <span
                  className={`text-xs ${
                    lowRopProducts.length > 0 ? 'text-red-800' : 'text-[#596D62]'
                  }`}
                >
                  Status ROP Impor
                </span>
                <p
                  className={`font-mono text-xl sm:text-2xl font-semibold mt-1 tabular-nums ${
                    lowRopProducts.length > 0 ? 'text-red-700' : 'text-[#163B2C]'
                  }`}
                >
                  {lowRopProducts.length > 0
                    ? `${lowRopProducts.length} Perlu Reorder`
                    : 'Semua Aman'}
                </p>
              </button>
            </div>

            {/* 30-Day Sales Chart */}
            <AdminSalesChart orders={orders} />

            {/* ROP Table & Settings Split */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-8 bg-white border border-[#E6DFD0] rounded-2xl p-5 sm:p-6">
                <h3 className="font-display text-lg sm:text-xl font-semibold text-[#163B2C] mb-1">
                  Perhitungan Titik Pesan Ulang (ROP) per Varian
                </h3>
                <p className="text-xs text-[#596D62] mb-4">
                  Rumus: ROP = (Rata-rata penjualan harian &times; {settings.leadTimeDays} hari
                  impor) + {settings.safetyStock} pcs stok pengaman
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead>
                      <tr className="border-b border-[#E6DFD0] text-xs text-[#596D62]">
                        <th className="py-2.5 pr-4 font-medium">Varian</th>
                        <th className="py-2.5 px-3 font-medium text-right">Terjual 30h</th>
                        <th className="py-2.5 px-3 font-medium text-right">Rata/Hari</th>
                        <th className="py-2.5 px-3 font-medium text-right">Titik ROP</th>
                        <th className="py-2.5 px-3 font-medium text-right">Stok Kini</th>
                        <th className="py-2.5 px-3 font-medium text-right">Status</th>
                        <th className="py-2.5 pl-2 font-medium text-right">Restok</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECE6D8]">
                      {ropAnalysis.map((row) => (
                        <tr
                          key={row.product.id}
                          className={row.needsReorder ? 'bg-red-50/70' : 'hover:bg-[#FAF8F3]'}
                        >
                          <td className="py-3 pr-4 font-medium text-[#163B2C]">
                            {row.product.name}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">
                            {row.sold30d}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">
                            {row.avgDailySales.toFixed(2)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums">
                            {row.rop}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums">
                            {row.currentStock}
                          </td>
                          <td className="py-3 px-3 text-right">
                            {row.needsReorder ? (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                Pesan Ulang (&le; ROP)
                              </span>
                            ) : (
                              <span className="text-xs font-medium text-[#163B2C]">
                                Stok Aman
                              </span>
                            )}
                          </td>
                          <td className="py-3 pl-2 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setStockProductId(row.product.id);
                                const minCol = row.product.colors.reduce(
                                  (prev, col) =>
                                    (row.product.stockByColor?.[col] ?? 0) <
                                    (row.product.stockByColor?.[prev] ?? 0)
                                      ? col
                                      : prev,
                                  row.product.colors[0] ?? 'Bening',
                                );
                                setStockColor(minCol);
                                setActiveTab('stok');
                              }}
                              title={`Input stok masuk ${row.product.name}`}
                              aria-label={`Input stok masuk ${row.product.name}`}
                              className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-all cursor-pointer active:scale-95 ${
                                row.needsReorder
                                  ? 'border-red-300 bg-white text-red-700 hover:bg-red-700 hover:text-white'
                                  : 'border-[#D4CBB8] bg-white text-[#163B2C] hover:bg-[#163B2C] hover:text-[#E6C56B]'
                              }`}
                            >
                              <PackagePlus className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Editable ROP & WhatsApp Settings */}
              <form
                onSubmit={handleSaveSettings}
                className="lg:col-span-4 bg-white border border-[#E6DFD0] rounded-2xl p-5 sm:p-6 space-y-4"
              >
                <h3 className="font-display text-lg font-semibold text-[#163B2C]">
                  Parameter Impor & WhatsApp
                </h3>
                <div>
                  <label
                    htmlFor="set-lead-time"
                    className="block text-xs font-medium text-[#4A5D53] mb-1"
                  >
                    Lama Impor dari Jepang (Hari)
                  </label>
                  <input
                    id="set-lead-time"
                    type="number"
                    min={1}
                    max={180}
                    value={settings.leadTimeDays}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        leadTimeDays: Math.max(1, parseInt(e.target.value, 10) || 1),
                      }))
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4CBB8] bg-[#FAF8F3] font-mono text-sm tabular-nums focus:outline-none focus:border-[#163B2C]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="set-safety-stock"
                    className="block text-xs font-medium text-[#4A5D53] mb-1"
                  >
                    Stok Pengaman per Varian (Pcs)
                  </label>
                  <input
                    id="set-safety-stock"
                    type="number"
                    min={0}
                    max={5000}
                    value={settings.safetyStock}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        safetyStock: Math.max(0, parseInt(e.target.value, 10) || 0),
                      }))
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4CBB8] bg-[#FAF8F3] font-mono text-sm tabular-nums focus:outline-none focus:border-[#163B2C]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="set-wa"
                    className="block text-xs font-medium text-[#4A5D53] mb-1"
                  >
                    Nomor WhatsApp Toko (Format 62...)
                  </label>
                  <input
                    id="set-wa"
                    type="text"
                    pattern="^62[0-9]{8,14}$"
                    value={settings.whatsappNumber}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, whatsappNumber: e.target.value }))
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4CBB8] bg-[#FAF8F3] font-mono text-sm tabular-nums focus:outline-none focus:border-[#163B2C]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={actionBusy}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#163B2C] text-[#FAF8F3] text-sm font-medium hover:bg-[#1F4E3B] cursor-pointer"
                >
                  <Save className="w-4 h-4 text-[#E6C56B]" />
                  Simpan Pengaturan
                </button>
              </form>
            </div>

            {/* Stok per Varian & Warna */}
            <div className="bg-white border border-[#E6DFD0] rounded-2xl p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h3 className="font-display text-lg sm:text-xl font-semibold text-[#163B2C]">
                  Rincian Stok per Varian dan Warna
                </h3>
                <span className="text-xs text-[#596D62]">
                  Klik ikon <strong className="text-[#163B2C]">+</strong> untuk langsung catat stok masuk
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {products.map((prod) => (
                  <div
                    key={prod.id}
                    className="rounded-xl bg-[#FAF8F3] border border-[#E6DFD0] p-4"
                  >
                    <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-[#E6DFD0]">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-sm text-[#163B2C]">
                        <Package className="w-4 h-4 text-[#A88022]" />
                        {prod.name}
                      </span>
                      <span className="font-mono text-xs font-semibold text-[#163B2C] tabular-nums">
                        Total: {getTotalProductStock(prod)}
                      </span>
                    </div>
                    <ul className="space-y-1.5 text-xs sm:text-sm">
                      {prod.colors.map((color) => {
                        const qty = Number(prod.stockByColor?.[color] ?? 0);
                        return (
                          <li
                            key={color}
                            className="flex items-center justify-between gap-2 py-0.5"
                          >
                            <span className="text-[#4A5D53]">{color}</span>
                            <div className="flex items-center gap-2">
                              <span
                                className={`font-mono font-medium tabular-nums ${
                                  qty <= 0
                                    ? 'text-red-700'
                                    : qty <= 5
                                      ? 'text-amber-700'
                                      : 'text-[#163B2C]'
                                }`}
                              >
                                {qty} pcs
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setStockProductId(prod.id);
                                  setStockColor(color);
                                  setActiveTab('stok');
                                }}
                                title={`Tambah stok ${prod.name} (${color})`}
                                aria-label={`Tambah stok ${prod.name} warna ${color}`}
                                className="inline-flex items-center justify-center w-7 h-7 rounded-lg border border-[#D4CBB8] bg-white text-[#163B2C] hover:bg-[#163B2C] hover:text-[#E6C56B] active:scale-95 transition-all cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </div>

            {/* Security Monitoring & Session Hardening Summary */}
            <div className="bg-white border border-[#E6DFD0] rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg sm:text-xl font-semibold text-[#163B2C] inline-flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-[#A88022]" />
                    Monitoring Keamanan Login & Sesi
                  </h3>
                  <p className="text-xs text-[#596D62] mt-0.5">
                    Verifikasi token server, CAPTCHA manual anti-bot, batas sesi idle 15 menit /
                    maksimal 2 jam, dan penguncian otomatis percobaan gagal.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-2.5 py-1 rounded-lg border border-[#E6DFD0] bg-[#FAF8F3] text-[#163B2C] font-medium">
                    App Check:{' '}
                    {appCheckEnabled ? 'Aktif (reCAPTCHA v3)' : 'Siap (Perlu Site Key)'}
                  </span>
                  <span
                    className={`px-2.5 py-1 rounded-lg border font-medium ${
                      activeLockouts > 0
                        ? 'border-red-200 bg-red-50 text-red-800'
                        : 'border-[#E6DFD0] bg-[#FAF8F3] text-[#163B2C]'
                    }`}
                  >
                    IP Terkunci: {activeLockouts}
                  </span>
                </div>
              </div>

              {securityEvents.length === 0 ? (
                <p className="text-xs text-[#596D62] py-4 text-center">
                  Belum ada aktivitas autentikasi tercatat pada sesi server saat ini.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs sm:text-sm text-left">
                    <thead>
                      <tr className="border-b border-[#E6DFD0] text-xs text-[#596D62]">
                        <th className="py-2 pr-3 font-medium">Waktu</th>
                        <th className="py-2 px-3 font-medium">Status</th>
                        <th className="py-2 px-3 font-medium">Metode</th>
                        <th className="py-2 px-3 font-medium">Akun</th>
                        <th className="py-2 pl-3 font-medium">Keterangan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECE6D8]">
                      {securityEvents.slice(0, 10).map((ev) => {
                        const isRisk =
                          ev.outcome === 'bot_honeypot_blocked' ||
                          ev.outcome === 'rate_limited' ||
                          ev.outcome === 'unauthorized_account' ||
                          ev.outcome === 'captcha_failed' ||
                          ev.outcome === 'login_failed';
                        return (
                          <tr key={ev.id}>
                            <td className="py-2.5 pr-3 font-mono text-xs text-[#596D62] whitespace-nowrap">
                              {new Date(ev.timestamp).toLocaleTimeString('id-ID', {
                                hour: '2-digit',
                                minute: '2-digit',
                                second: '2-digit',
                              })}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1 text-xs font-semibold ${
                                  isRisk ? 'text-red-700' : 'text-[#163B2C]'
                                }`}
                              >
                                {isRisk && <ShieldAlert className="w-3.5 h-3.5" />}
                                {ev.outcome}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 uppercase font-mono text-[11px] text-[#4A5D53]">
                              {ev.method}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-xs text-[#163B2C]">
                              {ev.maskedEmail}
                            </td>
                            <td className="py-2.5 pl-3 text-xs text-[#4A5D53]">{ev.detail}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: DAFTAR PESANAN */}
        {activeTab === 'pesanan' && (
          <div className="bg-white border border-[#E6DFD0] rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-[#163B2C]">
                  Daftar Pesanan Pelanggan
                </h2>
                <p className="text-xs text-[#596D62] mt-0.5">
                  Stok berkurang otomatis saat status diubah ke <strong>Dikonfirmasi</strong> dan
                  kembali jika pesanan dibatalkan.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#596D62] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama, kota, atau kode..."
                    className="min-h-[40px] pl-9 pr-8 py-1.5 rounded-xl border border-[#D4CBB8] bg-[#FAF8F3] text-sm focus:outline-none focus:border-[#163B2C]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Bersihkan pencarian"
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-[#596D62] hover:text-[#163B2C] hover:bg-[#E6DFD0] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1 p-1 bg-[#F3EFE6] rounded-xl overflow-x-auto">
                  {(['Semua', 'Menunggu', 'Dikonfirmasi', 'Dikirim', 'Batal'] as const).map(
                    (st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatusFilter(st)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer transition-all ${
                          statusFilter === st
                            ? 'bg-white text-[#163B2C] shadow-xs'
                            : 'text-[#4A5D53] hover:text-[#163B2C]'
                        }`}
                      >
                        {st}
                      </button>
                    ),
                  )}
                </div>
              </div>
            </div>

            {filteredOrders.length === 0 ? (
              <div className="py-12 text-center text-sm text-[#596D62]">
                Belum ada pesanan yang sesuai filter. Anda dapat memuat data contoh DEMO atau
                menunggu pesanan pelanggan masuk.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead>
                    <tr className="border-b border-[#E6DFD0] text-xs text-[#596D62]">
                      <th className="py-2.5 pr-4 font-medium">Tanggal / Kode</th>
                      <th className="py-2.5 px-3 font-medium">Pelanggan</th>
                      <th className="py-2.5 px-3 font-medium">Produk & Warna</th>
                      <th className="py-2.5 px-3 font-medium text-right">Qty</th>
                      <th className="py-2.5 px-3 font-medium text-right">Total</th>
                      <th className="py-2.5 px-3 font-medium">Status</th>
                      <th className="py-2.5 pl-3 font-medium text-right">Aksi Cepat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECE6D8]">
                    {filteredOrders.map((order) => (
                      <tr key={order.id} className="align-top hover:bg-[#FAF8F3]/70 transition-colors">
                        <td className="py-3.5 pr-4">
                          <span className="block font-mono text-xs text-[#596D62] tabular-nums">
                            {order.orderDate}
                          </span>
                          <span className="font-mono text-xs font-semibold text-[#163B2C]">
                            {order.orderCode}
                          </span>
                          {order.isDemo && (
                            <span className="block text-[11px] font-semibold text-[#A88022] mt-0.5">
                              DEMO
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-3">
                          <span className="block font-medium text-[#163B2C]">
                            {order.customerName}
                          </span>
                          <span className="block text-xs text-[#596D62]">{order.city}</span>
                          {order.notes && (
                            <span className="block text-xs text-[#596D62] italic mt-0.5 max-w-xs">
                              “{order.notes}”
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-3">
                          <span className="block text-[#163B2C] font-medium">
                            {order.productName}
                          </span>
                          <span className="block text-xs text-[#596D62]">
                            Warna: {order.color}
                          </span>
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums">
                          {order.quantity}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono font-medium tabular-nums">
                          {formatRupiah(order.totalPrice)}
                        </td>
                        <td className="py-3.5 px-3">
                          <span
                            className={`text-xs font-semibold ${
                              order.status === 'Batal'
                                ? 'text-red-700'
                                : order.status === 'Menunggu'
                                  ? 'text-amber-700'
                                  : 'text-[#163B2C]'
                            }`}
                          >
                            {order.status}
                          </span>
                          <span className="block text-[11px] text-[#596D62]">
                            {order.stockDeducted ? 'Stok terpotong' : 'Stok belum terpotong'}
                          </span>
                        </td>
                        <td className="py-3.5 pl-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={actionBusy || order.status === 'Dikonfirmasi'}
                              onClick={() => void handleStatusChange(order.id, 'Dikonfirmasi')}
                              title="Konfirmasi pesanan & potong stok"
                              aria-label={`Konfirmasi pesanan ${order.orderCode}`}
                              className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-all cursor-pointer active:scale-95 ${
                                order.status === 'Dikonfirmasi'
                                  ? 'border-[#163B2C] bg-[#163B2C] text-[#E6C56B]'
                                  : 'border-[#D4CBB8] bg-white text-[#163B2C] hover:bg-[#163B2C] hover:text-[#FAF8F3] disabled:opacity-40'
                              }`}
                            >
                              <CheckCircle2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={actionBusy || order.status === 'Dikirim'}
                              onClick={() => void handleStatusChange(order.id, 'Dikirim')}
                              title="Tandai pesanan dikirim"
                              aria-label={`Tandai dikirim pesanan ${order.orderCode}`}
                              className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-all cursor-pointer active:scale-95 ${
                                order.status === 'Dikirim'
                                  ? 'border-[#163B2C] bg-[#163B2C] text-[#E6C56B]'
                                  : 'border-[#D4CBB8] bg-white text-[#163B2C] hover:bg-[#163B2C] hover:text-[#FAF8F3] disabled:opacity-40'
                              }`}
                            >
                              <Truck className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={actionBusy || order.status === 'Batal'}
                              onClick={() => void handleStatusChange(order.id, 'Batal')}
                              title="Batalkan pesanan & kembalikan stok"
                              aria-label={`Batalkan pesanan ${order.orderCode}`}
                              className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-all cursor-pointer active:scale-95 ${
                                order.status === 'Batal'
                                  ? 'border-red-700 bg-red-700 text-white'
                                  : 'border-red-200 bg-white text-red-700 hover:bg-red-700 hover:text-white disabled:opacity-40'
                              }`}
                            >
                              <XCircle className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: INPUT STOK MASUK JEPANG & RIWAYAT */}
        {activeTab === 'stok' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleAddJapanStock}
              className="lg:col-span-4 bg-white border border-[#E6DFD0] rounded-2xl p-5 sm:p-6 space-y-4 h-fit"
            >
              <div className="flex items-center gap-2">
                <PackagePlus className="w-5 h-5 text-[#A88022]" />
                <h2 className="font-display text-lg font-semibold text-[#163B2C]">
                  Input Stok Masuk dari Jepang
                </h2>
              </div>

              <div>
                <label
                  htmlFor="in-prod"
                  className="block text-xs font-medium text-[#4A5D53] mb-1"
                >
                  Varian Produk
                </label>
                <select
                  id="in-prod"
                  value={stockProductId}
                  onChange={(e) => {
                    const pid = e.target.value as ProductId;
                    setStockProductId(pid);
                    const p = products.find((item) => item.id === pid);
                    if (p && p.colors.length > 0) {
                      setStockColor(p.colors[0]);
                    }
                  }}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4CBB8] bg-[#FAF8F3] text-sm"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="in-color"
                  className="block text-xs font-medium text-[#4A5D53] mb-1"
                >
                  Warna
                </label>
                <select
                  id="in-color"
                  value={stockColor}
                  onChange={(e) => setStockColor(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4CBB8] bg-[#FAF8F3] text-sm"
                >
                  {(selectedStockProduct?.colors ?? []).map((c) => (
                    <option key={c} value={c}>
                      {c} (Stok saat ini: {selectedStockProduct?.stockByColor?.[c] ?? 0})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="in-qty"
                  className="block text-xs font-medium text-[#4A5D53] mb-1"
                >
                  Jumlah Masuk (Pcs)
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStockQuantity((q) => Math.max(1, q - 5))}
                    aria-label="Kurangi 5 pcs"
                    title="Kurangi 5 pcs"
                    className="inline-flex items-center justify-center w-11 h-[42px] rounded-xl border border-[#D4CBB8] bg-[#FAF8F3] text-[#163B2C] hover:bg-[#163B2C] hover:text-[#FAF8F3] active:scale-95 transition-all cursor-pointer shrink-0"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <input
                    id="in-qty"
                    type="number"
                    min={1}
                    max={10000}
                    required
                    value={stockQuantity}
                    onChange={(e) =>
                      setStockQuantity(Math.max(1, parseInt(e.target.value, 10) || 1))
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4CBB8] bg-[#FAF8F3] font-mono text-sm text-center tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => setStockQuantity((q) => Math.min(10000, q + 5))}
                    aria-label="Tambah 5 pcs"
                    title="Tambah 5 pcs"
                    className="inline-flex items-center justify-center w-11 h-[42px] rounded-xl border border-[#D4CBB8] bg-[#FAF8F3] text-[#163B2C] hover:bg-[#163B2C] hover:text-[#FAF8F3] active:scale-95 transition-all cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex items-center gap-1.5 mt-2">
                  {[10, 25, 50, 100].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setStockQuantity(preset)}
                      className={`flex-1 py-1.5 rounded-lg border text-xs font-mono font-medium transition-all cursor-pointer ${
                        stockQuantity === preset
                          ? 'border-[#163B2C] bg-[#163B2C] text-[#FAF8F3]'
                          : 'border-[#E6DFD0] bg-[#FAF8F3] text-[#4A5D53] hover:border-[#163B2C]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="in-reason"
                  className="block text-xs font-medium text-[#4A5D53] mb-1"
                >
                  Catatan Batch / Pengiriman
                </label>
                <input
                  id="in-reason"
                  type="text"
                  required
                  maxLength={200}
                  value={stockReason}
                  onChange={(e) => setStockReason(e.target.value)}
                  placeholder="Contoh: Restok Osaka Batch #JP-2026"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4CBB8] bg-[#FAF8F3] text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={actionBusy}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#163B2C] text-[#FAF8F3] text-sm font-medium hover:bg-[#1F4E3B] cursor-pointer"
              >
                <PackagePlus className="w-4 h-4 text-[#E6C56B]" />
                Catat Stok Masuk
              </button>
            </form>

            <div className="lg:col-span-8 bg-white border border-[#E6DFD0] rounded-2xl p-5 sm:p-6">
              <h2 className="font-display text-xl font-semibold text-[#163B2C] mb-4">
                Riwayat Keluar-Masuk Stok
              </h2>
              {stockLogs.length === 0 ? (
                <p className="py-10 text-center text-sm text-[#596D62]">
                  Belum ada catatan riwayat pergerakan stok.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead>
                      <tr className="border-b border-[#E6DFD0] text-xs text-[#596D62]">
                        <th className="py-2.5 pr-3 font-medium">Tanggal</th>
                        <th className="py-2.5 px-3 font-medium">Tipe</th>
                        <th className="py-2.5 px-3 font-medium">Produk & Warna</th>
                        <th className="py-2.5 px-3 font-medium text-right">Perubahan</th>
                        <th className="py-2.5 px-3 font-medium text-right">Saldo</th>
                        <th className="py-2.5 pl-3 font-medium">Keterangan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECE6D8]">
                      {stockLogs.map((log) => (
                        <tr key={log.id}>
                          <td className="py-3 pr-3 font-mono text-xs text-[#596D62] tabular-nums">
                            {log.logDate}
                            {log.isDemo && (
                              <span className="block font-semibold text-[#A88022]">DEMO</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-xs font-semibold">
                            <span
                              className={
                                log.type === 'Masuk' || log.type === 'Kembali'
                                  ? 'text-[#163B2C]'
                                  : 'text-red-700'
                              }
                            >
                              {log.type}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            <span className="block font-medium text-[#163B2C]">
                              {log.productName}
                            </span>
                            <span className="block text-xs text-[#596D62]">{log.color}</span>
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums">
                            {log.type === 'Keluar' ? `-${log.quantity}` : `+${log.quantity}`}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-xs text-[#4A5D53] tabular-nums">
                            {log.previousStock} &rarr; {log.newStock}
                          </td>
                          <td className="py-3 pl-3 text-xs text-[#4A5D53]">{log.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: KELOLA HARGA, DESKRIPSI, DAN FOTO PRODUK */}
        {activeTab === 'produk' && (
          <div className="space-y-5">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#163B2C]">
                Kelola Harga, Deskripsi, dan Foto Produk
              </h2>
              <p className="text-xs text-[#596D62] mt-1">
                Perubahan langsung tampil di katalog publik setelah disimpan.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {products.map((prod) => {
                const draft = productDrafts[prod.id];
                if (!draft) return null;
                return (
                  <div
                    key={prod.id}
                    className="bg-white border border-[#E6DFD0] rounded-2xl p-5 space-y-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-lg font-semibold text-[#163B2C]">
                        {prod.name}
                      </h3>
                      <button
                        type="button"
                        onClick={() =>
                          setProductDrafts((prev) => ({
                            ...prev,
                            [prod.id]: { ...draft, isActive: !draft.isActive },
                          }))
                        }
                        aria-pressed={draft.isActive}
                        title={draft.isActive ? 'Sembunyikan dari katalog' : 'Tampilkan di katalog'}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-all active:scale-95 ${
                          draft.isActive
                            ? 'border-[#163B2C]/30 bg-[#F3EFE6] text-[#163B2C]'
                            : 'border-[#E6DFD0] bg-[#FAF8F3] text-[#596D62]'
                        }`}
                      >
                        {draft.isActive ? (
                          <Eye className="w-3.5 h-3.5 text-[#163B2C]" />
                        ) : (
                          <EyeOff className="w-3.5 h-3.5 text-[#8C9991]" />
                        )}
                        <span>{draft.isActive ? 'Aktif' : 'Tersembunyi'}</span>
                      </button>
                    </div>

                    <div className="aspect-[4/3] rounded-xl overflow-hidden border border-[#E6DFD0] bg-[#FAF8F3]">
                      <img
                        src={sanitizeImageUrl(draft.imageUrl)}
                        alt={prod.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#4A5D53] mb-1">
                        Harga Satuan (Rp)
                      </label>
                      <input
                        type="number"
                        min={1000}
                        max={10000000}
                        value={draft.price}
                        onChange={(e) =>
                          setProductDrafts((prev) => ({
                            ...prev,
                            [prod.id]: {
                              ...draft,
                              price: parseInt(e.target.value, 10) || 1000,
                            },
                          }))
                        }
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#D4CBB8] bg-[#FAF8F3] font-mono text-sm tabular-nums"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#4A5D53] mb-1">
                        URL / Path Foto Produk
                      </label>
                      <input
                        type="text"
                        maxLength={500}
                        value={draft.imageUrl}
                        onChange={(e) =>
                          setProductDrafts((prev) => ({
                            ...prev,
                            [prod.id]: { ...draft, imageUrl: e.target.value },
                          }))
                        }
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#D4CBB8] bg-[#FAF8F3] text-xs font-mono"
                      />
                      {PRODUCT_GALLERY_MAP[prod.id] && (
                        <div className="flex flex-wrap items-center gap-1.5 mt-2">
                          <span className="text-[11px] text-[#596D62]">Pilih foto bawaan:</span>
                          {PRODUCT_GALLERY_MAP[prod.id].map((url, idx) => (
                            <button
                              key={url}
                              type="button"
                              onClick={() =>
                                setProductDrafts((prev) => ({
                                  ...prev,
                                  [prod.id]: { ...draft, imageUrl: url },
                                }))
                              }
                              className={`px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                                draft.imageUrl === url
                                  ? 'border-[#163B2C] bg-[#F3EFE6] text-[#163B2C]'
                                  : 'border-[#E6DFD0] text-[#4A5D53] hover:bg-[#FAF8F3]'
                              }`}
                            >
                              Foto {idx + 1}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#4A5D53] mb-1">
                        Tagline Singkat
                      </label>
                      <input
                        type="text"
                        maxLength={140}
                        value={draft.tagline}
                        onChange={(e) =>
                          setProductDrafts((prev) => ({
                            ...prev,
                            [prod.id]: { ...draft, tagline: e.target.value },
                          }))
                        }
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#D4CBB8] bg-[#FAF8F3] text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#4A5D53] mb-1">
                        Deskripsi Produk
                      </label>
                      <textarea
                        rows={3}
                        maxLength={1000}
                        value={draft.description}
                        onChange={(e) =>
                          setProductDrafts((prev) => ({
                            ...prev,
                            [prod.id]: { ...draft, description: e.target.value },
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#D4CBB8] bg-[#FAF8F3] text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#4A5D53] mb-1">
                        Keunggulan (1 baris per poin)
                      </label>
                      <textarea
                        rows={3}
                        value={draft.highlightsText}
                        onChange={(e) =>
                          setProductDrafts((prev) => ({
                            ...prev,
                            [prod.id]: { ...draft, highlightsText: e.target.value },
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#D4CBB8] bg-[#FAF8F3] text-xs"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleSaveProduct(prod.id)}
                      className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#163B2C] text-[#FAF8F3] text-sm font-medium hover:bg-[#1F4E3B] cursor-pointer"
                    >
                      <Save className="w-4 h-4 text-[#E6C56B]" />
                      Simpan Perubahan
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
