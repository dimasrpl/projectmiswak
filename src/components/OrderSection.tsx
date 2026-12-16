import React, { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, Minus, Plus, Send } from 'lucide-react';
import {
  COLOR_SWATCH_MAP,
  buildQuickWhatsAppOrderUrl,
  buildWhatsAppOrderUrl,
  formatRupiah,
} from '../data/catalogDefaults';
import { createPublicOrder } from '../lib/firestoreService';
import { Product, ProductId } from '../types/commerce';

interface OrderSectionProps {
  products: Product[];
  whatsappNumber: string;
  selectedProductId: ProductId;
  selectedColor: string;
  isRecommended?: boolean;
  onChangeSelection: (productId: ProductId, color: string) => void;
}

interface OrderSuccessReceipt {
  orderCode: string;
  customerName: string;
  city: string;
  productName: string;
  color: string;
  quantity: number;
  totalPrice: number;
  whatsappUrl: string;
}

export const OrderSection: React.FC<OrderSectionProps> = ({
  products,
  whatsappNumber,
  selectedProductId,
  selectedColor,
  isRecommended = false,
  onChangeSelection,
}) => {
  const activeProduct = products.find((p) => p.id === selectedProductId) ?? products[0];

  const [customerName, setCustomerName] = useState('');
  const [city, setCity] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [receipt, setReceipt] = useState<OrderSuccessReceipt | null>(null);

  const availableColors = activeProduct?.colors ?? [];
  const validColor = availableColors.includes(selectedColor)
    ? selectedColor
    : availableColors[0] ?? 'Bening';

  useEffect(() => {
    if (activeProduct && !activeProduct.colors.includes(selectedColor)) {
      const firstAvail =
        activeProduct.colors.find((c) => (activeProduct.stockByColor?.[c] ?? 0) > 0) ??
        activeProduct.colors[0];
      if (firstAvail) {
        onChangeSelection(activeProduct.id, firstAvail);
      }
    }
  }, [activeProduct, selectedColor, onChangeSelection]);

  const currentColorStock = Number(activeProduct?.stockByColor?.[validColor] ?? 0);
  const unitPrice = activeProduct?.price ?? 0;
  const totalPrice = unitPrice * quantity;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    if (!activeProduct) {
      setErrorMessage('Data produk belum siap. Silakan muat ulang halaman.');
      return;
    }

    const cleanName = customerName.trim();
    const cleanCity = city.trim();

    if (cleanName.length < 2) {
      setErrorMessage('Mohon masukkan nama lengkap Anda (minimal 2 karakter).');
      return;
    }
    if (cleanCity.length < 2) {
      setErrorMessage('Mohon masukkan nama kota atau kabupaten tujuan pengiriman.');
      return;
    }
    if (quantity < 1 || quantity > 200) {
      setErrorMessage('Jumlah pesanan harus antara 1 hingga 200 pcs.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await createPublicOrder({
        customerName: cleanName,
        city: cleanCity,
        product: activeProduct,
        color: validColor,
        quantity,
        notes,
      });

      const waUrl = buildWhatsAppOrderUrl({
        whatsappNumber,
        orderCode: result.orderCode,
        customerName: cleanName,
        city: cleanCity,
        productName: activeProduct.name,
        color: validColor,
        quantity,
        unitPrice: result.unitPrice,
        totalPrice: result.totalPrice,
        notes,
      });

      setReceipt({
        orderCode: result.orderCode,
        customerName: cleanName,
        city: cleanCity,
        productName: activeProduct.name,
        color: validColor,
        quantity,
        totalPrice: result.totalPrice,
        whatsappUrl: waUrl,
      });

      const anchor = document.createElement('a');
      anchor.href = waUrl;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);

      setCustomerName('');
      setCity('');
      setQuantity(1);
      setNotes('');
    } catch (err) {
      let msg = 'Gagal menyimpan pesanan. Silakan periksa koneksi Anda dan coba lagi.';
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message) as { error?: string };
          if (parsed.error) msg = `Kendala pengiriman: ${parsed.error}`;
        } catch {
          msg = err.message;
        }
      }
      setErrorMessage(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const quickWaUrl = buildQuickWhatsAppOrderUrl({
    whatsappNumber,
    productName: activeProduct?.name ?? 'Miswak Regular',
    color: validColor,
    unitPrice,
    isRecommended,
  });

  return (
    <section id="pemesanan" className="py-14 sm:py-20 bg-[#F3F1EB] border-t border-[#E5E2D9]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-10">
        <div className="max-w-xl mb-10">
          <p className="text-xs sm:text-sm font-medium text-[#9D7822] mb-2">
            Formulir Pemesanan
          </p>
          <h2 className="font-display text-2xl sm:text-4xl font-medium text-[#143628] mb-3">
            Pesan langsung dan lanjut ke WhatsApp
          </h2>
          <p className="text-sm sm:text-base text-[#4A5A51] leading-relaxed">
            Pesanan Anda dicatat dengan status <strong>Menunggu</strong> terlebih dahulu, lalu
            rincian otomatis dikirim ke WhatsApp admin kami untuk konfirmasi ongkir dan pembayaran.
          </p>
        </div>

        <div className="bg-white border border-[#E5E2D9] rounded-3xl p-6 sm:p-10">
          {receipt ? (
            <div className="max-w-xl mx-auto space-y-6 py-4">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-[#143628] shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-display text-2xl font-medium text-[#143628]">
                    Pesanan Tercatat · Status Menunggu
                  </h3>
                  <p className="text-sm text-[#4A5A51] mt-1">
                    Kode pesanan{' '}
                    <strong className="font-mono text-[#143628]">{receipt.orderCode}</strong> telah
                    disimpan. Jika WhatsApp belum terbuka otomatis, gunakan tombol di bawah ini.
                  </p>
                </div>
              </div>

              <div className="rounded-2xl bg-[#FBFAF7] border border-[#E5E2D9] p-5 space-y-2.5 text-sm">
                <div className="flex justify-between gap-4">
                  <span className="text-[#57675E]">Pemesan</span>
                  <span className="font-medium text-[#143628] text-right">
                    {receipt.customerName} ({receipt.city})
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[#57675E]">Produk</span>
                  <span className="font-medium text-[#143628] text-right">
                    {receipt.productName} · Warna {receipt.color}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[#57675E]">Jumlah</span>
                  <span className="font-mono font-medium text-[#143628] tabular-nums">
                    {receipt.quantity} pcs
                  </span>
                </div>
                <div className="pt-2.5 border-t border-[#E5E2D9] flex justify-between gap-4">
                  <span className="font-semibold text-[#143628]">Total Estimasi Barang</span>
                  <span className="font-mono text-base font-semibold text-[#143628] tabular-nums">
                    {formatRupiah(receipt.totalPrice)}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <a
                  href={receipt.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[46px] rounded-full bg-[#143628] text-[#FBFAF7] text-sm font-medium hover:bg-[#1E4D3A] transition-colors whitespace-nowrap"
                >
                  Buka WhatsApp Sekarang
                  <ExternalLink className="w-4 h-4 text-[#E6C56B]" />
                </a>
                <button
                  type="button"
                  onClick={() => setReceipt(null)}
                  className="px-5 py-3 min-h-[46px] rounded-full border border-[#D6D1C4] text-[#143628] text-sm font-medium hover:bg-[#FBFAF7] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Buat Pesanan Lain
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
              {/* Left Form Fields */}
              <div className="lg:col-span-7 space-y-5">
                {errorMessage && (
                  <div
                    role="alert"
                    className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800"
                  >
                    {errorMessage}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="order-name"
                      className="block text-xs sm:text-sm font-medium text-[#143628] mb-1.5"
                    >
                      Nama Lengkap
                    </label>
                    <input
                      id="order-name"
                      type="text"
                      required
                      minLength={2}
                      maxLength={100}
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Contoh: Siti Rahmawati"
                      className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-[#D8D3C6] bg-[#FBFAF7] text-sm text-[#17241D] focus:outline-none focus:border-[#143628] focus:bg-white transition-colors"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="order-city"
                      className="block text-xs sm:text-sm font-medium text-[#143628] mb-1.5"
                    >
                      Kota / Kabupaten
                    </label>
                    <input
                      id="order-city"
                      type="text"
                      required
                      minLength={2}
                      maxLength={100}
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Contoh: Bandung"
                      className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-[#D8D3C6] bg-[#FBFAF7] text-sm text-[#17241D] focus:outline-none focus:border-[#143628] focus:bg-white transition-colors"
                    />
                  </div>
                </div>

                {/* Variant Quick Tabs */}
                <div>
                  <span className="block text-xs sm:text-sm font-medium text-[#143628] mb-2">
                    Pilih Varian
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {products.map((prod) => {
                      const active = prod.id === activeProduct?.id;
                      return (
                        <button
                          key={prod.id}
                          type="button"
                          onClick={() => {
                            const nextColor =
                              prod.colors.find((c) => (prod.stockByColor?.[c] ?? 0) > 0) ??
                              prod.colors[0] ??
                              'Bening';
                            onChangeSelection(prod.id, nextColor);
                          }}
                          className={`text-left px-3.5 py-3 rounded-xl border transition-all cursor-pointer ${
                            active
                              ? 'border-[#143628] bg-[#F3F1EB] text-[#143628]'
                              : 'border-[#E5E2D9] bg-[#FBFAF7] text-[#4A5A51] hover:border-[#143628]/40'
                          }`}
                        >
                          <span className="block text-sm font-semibold">{prod.name}</span>
                          <span className="block font-mono text-xs text-[#57675E] tabular-nums mt-0.5">
                            {formatRupiah(prod.price)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                  <div>
                    <label
                      htmlFor="order-color"
                      className="block text-xs sm:text-sm font-medium text-[#143628] mb-1.5"
                    >
                      Pilih Warna{' '}
                      <span className="text-xs font-normal text-[#57675E] tabular-nums">
                        (Stok: {currentColorStock})
                      </span>
                    </label>
                    <div className="relative">
                      <select
                        id="order-color"
                        value={validColor}
                        onChange={(e) => onChangeSelection(activeProduct.id, e.target.value)}
                        className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-[#D8D3C6] bg-[#FBFAF7] text-sm text-[#17241D] focus:outline-none focus:border-[#143628] focus:bg-white transition-colors"
                      >
                        {availableColors.map((c) => {
                          const s = Number(activeProduct?.stockByColor?.[c] ?? 0);
                          return (
                            <option key={c} value={c}>
                              {c} ({s > 0 ? `Tersedia ${s}` : 'Stok Habis'})
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs sm:text-sm font-medium text-[#143628] mb-1.5">
                      Jumlah Pesanan
                    </span>
                    <div className="inline-flex items-center border border-[#D8D3C6] rounded-xl bg-[#FBFAF7] overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                        aria-label="Kurangi jumlah"
                        className="w-11 h-[44px] flex items-center justify-center text-[#143628] hover:bg-[#ECE9E0] transition-colors cursor-pointer"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={200}
                        value={quantity}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          if (!Number.isNaN(val)) {
                            setQuantity(Math.max(1, Math.min(200, val)));
                          }
                        }}
                        aria-label="Jumlah pcs"
                        className="w-16 h-[44px] text-center font-mono text-sm font-semibold text-[#143628] bg-transparent focus:outline-none tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => setQuantity((q) => Math.min(200, q + 1))}
                        aria-label="Tambah jumlah"
                        className="w-11 h-[44px] flex items-center justify-center text-[#143628] hover:bg-[#ECE9E0] transition-colors cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                    {currentColorStock < quantity && (
                      <p className="text-xs text-amber-700 mt-1.5">
                        Jumlah melebihi stok tercatat ({currentColorStock} pcs); admin akan
                        konfirmasi ketersediaan melalui WhatsApp.
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="order-notes"
                    className="block text-xs sm:text-sm font-medium text-[#143628] mb-1.5"
                  >
                    Catatan Tambahan (Opsional)
                  </label>
                  <textarea
                    id="order-notes"
                    rows={2}
                    maxLength={500}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Contoh: Tolong bungkus kado / kirim sore hari"
                    className="w-full px-4 py-2.5 rounded-xl border border-[#D8D3C6] bg-[#FBFAF7] text-sm text-[#17241D] focus:outline-none focus:border-[#143628] focus:bg-white transition-colors"
                  />
                </div>
              </div>

              {/* Right Live Summary Panel */}
              <div className="lg:col-span-5 flex flex-col justify-between rounded-2xl bg-[#F3F1EB] border border-[#E5E2D9] p-6">
                <div className="space-y-5">
                  <div className="flex items-center gap-4 pb-5 border-b border-[#DDD8CC]">
                    {activeProduct && (
                      <img
                        src={activeProduct.imageUrl}
                        alt={activeProduct.name}
                        referrerPolicy="no-referrer"
                        className="w-20 h-16 rounded-xl object-cover border border-[#E5E2D9] bg-white shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <span className="text-[11px] font-medium text-[#9D7822] block">
                        {isRecommended ? 'Rekomendasi Varian' : 'Pilihan Produk'}
                      </span>
                      <h3 className="font-display text-lg font-medium text-[#143628] truncate">
                        {activeProduct?.name}
                      </h3>
                      <div className="flex items-center gap-1.5 text-xs text-[#4A5A51] mt-0.5">
                        <span
                          className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                          style={{
                            backgroundColor: COLOR_SWATCH_MAP[validColor] ?? '#D8DFDA',
                          }}
                        />
                        <span>Warna {validColor}</span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2.5 text-sm">
                    <div className="flex justify-between text-[#4A5A51]">
                      <span>Harga Satuan</span>
                      <span className="font-mono tabular-nums text-[#143628]">
                        {formatRupiah(unitPrice)}
                      </span>
                    </div>
                    <div className="flex justify-between text-[#4A5A51]">
                      <span>Jumlah</span>
                      <span className="font-mono tabular-nums text-[#143628]">{quantity} pcs</span>
                    </div>
                    <div className="pt-3 border-t border-[#DDD8CC] flex items-baseline justify-between">
                      <span className="font-semibold text-[#143628]">Total Harga</span>
                      <span className="font-mono text-2xl font-semibold text-[#143628] tabular-nums">
                        {formatRupiah(totalPrice)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-6 space-y-3">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full inline-flex items-center justify-center gap-2.5 px-6 py-3.5 min-h-[48px] rounded-full bg-[#143628] text-[#FBFAF7] text-sm sm:text-base font-medium hover:bg-[#1E4D3A] active:scale-[0.98] disabled:opacity-60 transition-all cursor-pointer"
                  >
                    <Send className="w-4 h-4 text-[#E6C56B]" />
                    {submitting ? 'Menyimpan Pesanan...' : 'Kirim & Buka WhatsApp'}
                  </button>

                  <a
                    href={quickWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[44px] rounded-full border border-[#D4CFC2] bg-white text-[#143628] text-xs sm:text-sm font-medium hover:bg-[#FBFAF7] transition-colors"
                  >
                    Chat WhatsApp Langsung
                    <ExternalLink className="w-3.5 h-3.5 text-[#9D7822]" />
                  </a>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </section>
  );
};
