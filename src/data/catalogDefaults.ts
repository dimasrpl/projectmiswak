import { Product, ProductId, QuizAnswers, QuizRecommendation, StoreSettings } from '../types/commerce';

export const ADMIN_EMAIL = 'dimasfajarnaufal@gmail.com';

export function resolveAssetUrl(path: string): string {
  if (!path.startsWith('/')) {
    return path;
  }
  return `${import.meta.env.BASE_URL}${path.slice(1)}`;
}

export function sanitizeImageUrl(path: string): string {
  const trimmedPath = path.trim();
  if (trimmedPath.startsWith('/assets/') || trimmedPath.startsWith('/src/assets/')) {
    return resolveAssetUrl(trimmedPath);
  }
  try {
    const url = new URL(trimmedPath);
    return url.protocol === 'https:' ? url.toString() : BRAND_LOGO_IMAGE;
  } catch {
    return BRAND_LOGO_IMAGE;
  }
}

export const BRAND_LOGO_IMAGE = resolveAssetUrl('/assets/aistudio/image_339e1463.png');
export const HERO_BANNER_IMAGE = resolveAssetUrl('/src/assets/images/hero_three_products_1797308101946.jpg');
export const EDU_SIWAK_IMAGE = resolveAssetUrl('/src/assets/images/edu_siwak_botanical_1797249591550.jpg');

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  whatsappNumber: '62895633079070',
  leadTimeDays: 14,
  safetyStock: 15,
};

export const COLOR_SWATCH_MAP: Record<string, string> = {
  Bening: '#E8EFEA',
  'Merah Muda': '#E598A5',
  'Merah Marun': '#6E1E2B',
  Hijau: '#235940',
  Kuning: '#E6B84C',
  Biru: '#2B6291',
  'Putih Gading': '#EFECE3',
  'Hijau Sage': '#688673',
  'Emas Sampanye': '#C9A86A',
  'Hijau Zamrud': '#1A4B38',
  'Bening Beku': '#DCE4DF',
  'Biru Laut': '#26547C',
};

export const PRODUCT_GALLERY_MAP: Record<ProductId, string[]> = {
  'miswak-regular': [
    resolveAssetUrl('/assets/aistudio/Gambar_3_Siwak_Regular_642840f5.jpg'),
    resolveAssetUrl('/assets/aistudio/Gambar_4_Siwak_Regular_5429b509.jpg'),
  ],
  'smart-miswak': [
    resolveAssetUrl('/assets/aistudio/Gambar_2_Siwak_Smart_2220cc42.jpg'),
    resolveAssetUrl('/assets/aistudio/Gambar_1_Smart_Siwak_857aee89.jpg'),
  ],
  'portable-miswak': [
    resolveAssetUrl('/assets/aistudio/Gambar_6_Siwak_Portable_3059b08f.jpg'),
    resolveAssetUrl('/assets/aistudio/Gambar_5_Siwak_Portable_3059b08f.jpg'),
  ],
};

export const DEFAULT_PRODUCTS: Product[] = [
  {
    id: 'miswak-regular',
    name: 'Miswak Regular',
    tagline: 'Bentuk konvensional untuk pemakaian harian di rumah',
    description:
      'Sikat gigi konvensional asal Jepang dengan bulu sikat lembut mengandung ekstrak siwak alami. Nyaman digenggam seluruh anggota keluarga dan hadir dalam enam pilihan warna transparan yang memudahkan membedakan sikat setiap anggota keluarga.',
    highlights: [
      'Bentuk sikat konvensional ergonomis untuk rutinitas pagi & malam',
      'Bulu sikat lembut dengan ekstrak siwak Mizuha dari Jepang',
      'Enam pilihan warna untuk pemakaian harian keluarga',
    ],
    price: 38000,
    imageUrl: resolveAssetUrl('/assets/aistudio/Gambar_3_Siwak_Regular_642840f5.jpg'),
    colors: ['Bening', 'Merah Muda', 'Merah Marun', 'Hijau', 'Kuning', 'Biru'],
    stockByColor: {
      Bening: 18,
      'Merah Muda': 15,
      'Merah Marun': 12,
      Hijau: 20,
      Kuning: 14,
      Biru: 16,
    },
    isActive: true,
    sortOrder: 1,
  },
  {
    id: 'smart-miswak',
    name: 'Smart Miswak',
    tagline: 'Desain ringkas dan praktis untuk pengalaman menyikat yang fokus',
    description:
      'Varian berdesain ringkas dan praktis dengan keseimbangan gagang yang nyaman serta kepala sikat presisi untuk menjangkau area gigi belakang. Ideal bagi pengguna baru yang ingin mencoba sensasi ekstrak siwak maupun penyuka desain minimalis.',
    highlights: [
      'Ukuran ringkas, praktis disimpan di kamar mandi maupun pouch',
      'Kepala sikat presisi untuk menjangkau sela dan geraham belakang',
      'Pilihan tepat bagi pemula yang baru mencoba sikat gigi ekstrak siwak',
    ],
    price: 45000,
    imageUrl: resolveAssetUrl('/assets/aistudio/Gambar_2_Siwak_Smart_2220cc42.jpg'),
    colors: ['Putih Gading', 'Hijau Sage', 'Emas Sampanye'],
    stockByColor: {
      'Putih Gading': 16,
      'Hijau Sage': 14,
      'Emas Sampanye': 10,
    },
    isActive: true,
    sortOrder: 2,
  },
  {
    id: 'portable-miswak',
    name: 'Portable Miswak',
    tagline: 'Ringan dengan tabung pelindung untuk perjalanan, sekolah, dan kantor',
    description:
      'Sikat gigi ringan yang disertai tabung pelindung berventilasi agar bulu sikat terlindungi dari debu sekaligus tetap memiliki sirkulasi udara. Dirancang khusus untuk dibawa bepergian, ke sekolah, kampus, maupun kantor.',
    highlights: [
      'Dilengkapi tabung pelindung berventilasi agar sikat tetap higienis',
      'Bobot ringan dan ramping, tidak memakan tempat di dalam tas',
      'Solusi praktis untuk perjalanan dinas, sekolah, kampus, dan kantor',
    ],
    price: 52000,
    imageUrl: resolveAssetUrl('/assets/aistudio/Gambar_6_Siwak_Portable_3059b08f.jpg'),
    colors: ['Hijau Zamrud', 'Bening Beku', 'Biru Laut'],
    stockByColor: {
      'Hijau Zamrud': 15,
      'Bening Beku': 12,
      'Biru Laut': 10,
    },
    isActive: true,
    sortOrder: 3,
  },
];

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTotalProductStock(product: Product): number {
  return Object.values(product.stockByColor || {}).reduce((acc, qty) => acc + (Number(qty) || 0), 0);
}

export function buildWhatsAppOrderUrl(params: {
  whatsappNumber: string;
  orderCode: string;
  customerName: string;
  city: string;
  productName: string;
  color: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  notes: string;
}): string {
  const cleanPhone = params.whatsappNumber.replace(/[^0-9]/g, '');
  const lines = [
    `Halo Admin Miswak Smart Commerce, saya ingin mengonfirmasi pesanan:`,
    ``,
    `Kode Pesanan: ${params.orderCode}`,
    `Nama: ${params.customerName}`,
    `Kota: ${params.city}`,
    `Varian: ${params.productName}`,
    `Warna: ${params.color}`,
    `Jumlah: ${params.quantity} pcs`,
    `Harga Satuan: ${formatRupiah(params.unitPrice)}`,
    `Total Harga: ${formatRupiah(params.totalPrice)}`,
    `Catatan: ${params.notes.trim() ? params.notes.trim() : '-'}`,
    ``,
    `Mohon informasi ongkos kirim dan rekening pembayaran. Terima kasih.`,
  ];
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function buildQuickWhatsAppOrderUrl(params: {
  whatsappNumber: string;
  productName: string;
  color: string;
  unitPrice: number;
  isRecommended?: boolean;
}): string {
  const cleanPhone = params.whatsappNumber.replace(/[^0-9]/g, '');
  const sourceLabel = params.isRecommended
    ? 'Rekomendasi Varian'
    : 'Pilihan Produk';
  const lines = [
    `Halo Admin Miswak Smart Commerce, saya ingin memesan:`,
    ``,
    `Produk (${sourceLabel}): ${params.productName}`,
    `Warna: ${params.color}`,
    `Harga Satuan: ${formatRupiah(params.unitPrice)}`,
    ``,
    `Mohon info ketersediaan stok dan langkah pemesanannya. Terima kasih.`,
  ];
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function evaluateQuizRecommendation(answers: QuizAnswers): QuizRecommendation | null {
  if (!answers.usagePlace || !answers.userType || !answers.priority) {
    return null;
  }

  const mapPlaceToProduct: Record<Exclude<QuizAnswers['usagePlace'], ''>, ProductId> = {
    mobilitas: 'portable-miswak',
    fleksibel: 'smart-miswak',
    rumah: 'miswak-regular',
  };

  const mapUserToProduct: Record<Exclude<QuizAnswers['userType'], ''>, ProductId> = {
    komuter: 'portable-miswak',
    pemula: 'smart-miswak',
    harian: 'miswak-regular',
  };

  const mapPriorityToProduct: Record<Exclude<QuizAnswers['priority'], ''>, ProductId> = {
    mobilitas_higienis: 'portable-miswak',
    ringkas_praktis: 'smart-miswak',
    pilihan_warna_harian: 'miswak-regular',
  };

  const placeRec = mapPlaceToProduct[answers.usagePlace];
  const userRec = mapUserToProduct[answers.userType];
  const priorityRec = mapPriorityToProduct[answers.priority];

  const hasConflict = placeRec !== priorityRec || userRec !== priorityRec;
  // Aturan wajib: jika jawaban bertentangan, dahulukan prioritas pengguna.
  const finalProduct = priorityRec;

  const productNames: Record<ProductId, string> = {
    'miswak-regular': 'Miswak Regular',
    'smart-miswak': 'Smart Miswak',
    'portable-miswak': 'Portable Miswak',
  };

  const baseReasons: Record<ProductId, string> = {
    'portable-miswak':
      'Portable Miswak dilengkapi tabung pelindung berventilasi dan bobot ringan sehingga sangat aman dan higienis dibawa bepergian, ke sekolah, maupun ke kantor.',
    'smart-miswak':
      'Smart Miswak memiliki gagang ringkas dan kepala sikat presisi yang praktis digunakan sehari-hari maupun untuk Anda yang baru mencoba sikat gigi ekstrak siwak.',
    'miswak-regular':
      'Miswak Regular menghadirkan bentuk sikat konvensional yang nyaman untuk pemakaian rutin di rumah serta menyediakan 6 pilihan warna yang mudah dibedakan untuk keluarga.',
  };

  let reason = baseReasons[finalProduct];
  if (hasConflict) {
    const priorityLabels: Record<Exclude<QuizAnswers['priority'], ''>, string> = {
      mobilitas_higienis: 'perlindungan tabung higienis saat mobilitas',
      ringkas_praktis: 'desain ringkas dan kepraktisan pemakaian',
      pilihan_warna_harian: 'kenyamanan sikat konvensional harian dan ragam warna',
    };
    reason = `Pilihan Anda memiliki kebutuhan yang beragam, sehingga sistem memprioritaskan faktor terpenting yang Anda pilih yaitu ${priorityLabels[answers.priority]}. ${baseReasons[finalProduct]}`;
  }

  return {
    productId: finalProduct,
    productName: productNames[finalProduct],
    reason,
    conflictResolved: hasConflict,
  };
}
