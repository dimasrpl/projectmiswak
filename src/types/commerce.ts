export type ProductId = 'miswak-regular' | 'smart-miswak' | 'portable-miswak';

export type OrderStatus = 'Menunggu' | 'Dikonfirmasi' | 'Dikirim' | 'Batal';

export type StockLogType = 'Masuk' | 'Keluar' | 'Kembali';

export interface Product {
  id: ProductId;
  name: string;
  tagline: string;
  description: string;
  highlights: string[];
  price: number;
  imageUrl: string;
  colors: string[];
  stockByColor: Record<string, number>;
  isActive: boolean;
  sortOrder: number;
  updatedAt?: unknown;
}

export interface Order {
  id: string;
  orderCode: string;
  customerName: string;
  city: string;
  productId: ProductId;
  productName: string;
  color: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  notes: string;
  status: OrderStatus;
  stockDeducted: boolean;
  isDemo: boolean;
  orderDate: string; // YYYY-MM-DD
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StockLog {
  id: string;
  productId: ProductId;
  productName: string;
  color: string;
  type: StockLogType;
  quantity: number;
  previousStock: number;
  newStock: number;
  reason: string;
  orderCode: string;
  isDemo: boolean;
  logDate: string; // YYYY-MM-DD
  createdAt?: unknown;
}

export interface StoreSettings {
  whatsappNumber: string;
  leadTimeDays: number;
  safetyStock: number;
  updatedAt?: unknown;
}

export interface QuizAnswers {
  usagePlace: 'rumah' | 'mobilitas' | 'fleksibel' | '';
  userType: 'harian' | 'pemula' | 'komuter' | '';
  priority: 'pilihan_warna_harian' | 'ringkas_praktis' | 'mobilitas_higienis' | '';
}

export interface QuizRecommendation {
  productId: ProductId;
  productName: string;
  reason: string;
  conflictResolved: boolean;
}
