import React, { useState } from 'react';
import { AlertCircle, Check, PackageCheck, ShoppingBag } from 'lucide-react';
import {
  COLOR_SWATCH_MAP,
  PRODUCT_GALLERY_MAP,
  formatRupiah,
  getTotalProductStock,
} from '../data/catalogDefaults';
import { Product, ProductId } from '../types/commerce';

interface CatalogSectionProps {
  products: Product[];
  loading: boolean;
  onOrderProduct: (productId: ProductId, color: string) => void;
}

export const CatalogSection: React.FC<CatalogSectionProps> = ({
  products,
  loading,
  onOrderProduct,
}) => {
  const [selectedColors, setSelectedColors] = useState<Record<string, string>>({});
  const [selectedPhotoIdx, setSelectedPhotoIdx] = useState<Record<string, number>>({});
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const getSelectedColor = (product: Product): string => {
    const chosen = selectedColors[product.id];
    if (chosen && product.colors.includes(chosen)) {
      return chosen;
    }
    const availableColor = product.colors.find((c) => (product.stockByColor[c] ?? 0) > 0);
    return availableColor ?? product.colors[0] ?? 'Bening';
  };

  return (
    <section id="katalog" className="py-14 sm:py-20 bg-[#FBFAF7] border-t border-[#E5E2D9]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10 sm:mb-12">
          <div className="max-w-2xl">
            <p className="text-xs sm:text-sm font-medium text-[#9D7822] mb-2">
              Katalog Resmi Mizuha
            </p>
            <h2 className="font-display text-2xl sm:text-4xl font-medium text-[#143628]">
              Tiga varian untuk kebutuhan harian hingga perjalanan
            </h2>
          </div>
          <p className="text-sm text-[#57675E] max-w-sm leading-relaxed">
            Pilih varian dan warna untuk melihat ketersediaan stok gudang kami secara langsung.
          </p>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="bg-white border border-[#E5E2D9] rounded-3xl overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] bg-[#F3F1EB]" />
                <div className="p-6 space-y-4">
                  <div className="h-5 bg-[#F3F1EB] rounded w-1/2" />
                  <div className="h-4 bg-[#F3F1EB] rounded w-full" />
                  <div className="h-4 bg-[#F3F1EB] rounded w-5/6" />
                  <div className="h-11 bg-[#F3F1EB] rounded-full w-full mt-4" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7 lg:gap-8">
            {products.map((product) => {
              const activeColor = getSelectedColor(product);
              const colorStock = Number(product.stockByColor?.[activeColor] ?? 0);
              const totalStock = getTotalProductStock(product);
              const isOutOfStock = colorStock <= 0;
              const isLowStock = colorStock > 0 && colorStock <= 5;

              const secondaryImg = PRODUCT_GALLERY_MAP[product.id]?.[1];
              const gallery =
                secondaryImg && secondaryImg !== product.imageUrl
                  ? [product.imageUrl, secondaryImg]
                  : [product.imageUrl];
              const photoIndex = Math.min(selectedPhotoIdx[product.id] ?? 0, gallery.length - 1);
              const displayedPhoto = gallery[photoIndex];
              const imgErrorKey = `${product.id}_${photoIndex}`;

              return (
                <article
                  key={product.id}
                  className="bg-white border border-[#E5E2D9] rounded-3xl overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5"
                >
                  {/* Product Media */}
                  <div className="aspect-[4/3] bg-[#F3F1EB] overflow-hidden relative">
                    {!failedImages[imgErrorKey] ? (
                      <img
                        src={displayedPhoto}
                        alt={`${product.name} — sikat gigi ekstrak siwak Mizuha Jepang`}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [imgErrorKey]: true }))
                        }
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-[#F3F1EB] text-[#143628]">
                        <ShoppingBag className="w-8 h-8 mb-2 text-[#9D7822]" />
                        <span className="font-display font-medium text-lg">{product.name}</span>
                      </div>
                    )}

                    {gallery.length > 1 && (
                      <div className="absolute bottom-3 right-3 flex items-center gap-1 bg-[#FBFAF7]/90 backdrop-blur-md border border-[#E5E2D9] rounded-full p-1">
                        {gallery.map((url, idx) => (
                          <button
                            key={url}
                            type="button"
                            onClick={() =>
                              setSelectedPhotoIdx((prev) => ({ ...prev, [product.id]: idx }))
                            }
                            aria-label={`Lihat foto ${idx + 1} ${product.name}`}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                              photoIndex === idx
                                ? 'bg-[#143628] text-[#FBFAF7]'
                                : 'text-[#4D5E54] hover:text-[#143628]'
                            }`}
                          >
                            Foto {idx + 1}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Product Info */}
                  <div className="p-6 flex-1 flex flex-col">
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="font-display text-2xl font-medium text-[#143628]">
                        {product.name}
                      </h3>
                      <span className="font-mono text-base sm:text-lg font-semibold text-[#143628] tabular-nums whitespace-nowrap shrink-0">
                        {formatRupiah(product.price)}
                      </span>
                    </div>

                    <p className="text-xs font-medium text-[#9D7822] mt-1 mb-3">
                      {product.tagline}
                    </p>

                    <p className="text-sm text-[#4A5A51] leading-relaxed mb-4">
                      {product.description}
                    </p>

                    <ul className="space-y-1.5 mb-6">
                      {product.highlights.map((item, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2 text-xs sm:text-sm text-[#2F4037]"
                        >
                          <Check className="w-4 h-4 text-[#143628] shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>

                    {/* Tactile Color Swatches & Stock */}
                    <div className="mt-auto pt-4 border-t border-[#ECE9E0] space-y-4">
                      <div>
                        <div className="flex items-center justify-between gap-2 text-xs mb-2.5">
                          <span className="text-[#57675E]">
                            Warna: <strong className="text-[#143628]">{activeColor}</strong>
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 font-medium tabular-nums ${
                              isOutOfStock
                                ? 'text-red-700'
                                : isLowStock
                                  ? 'text-amber-700'
                                  : 'text-[#143628]'
                            }`}
                          >
                            {isOutOfStock ? (
                              <>
                                <AlertCircle className="w-3.5 h-3.5" />
                                Stok Habis
                              </>
                            ) : isLowStock ? (
                              <>
                                <AlertCircle className="w-3.5 h-3.5" />
                                Sisa {colorStock} pcs
                              </>
                            ) : (
                              <>
                                <PackageCheck className="w-3.5 h-3.5" />
                                Tersedia ({colorStock})
                              </>
                            )}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          {product.colors.map((color) => {
                            const isSelected = color === activeColor;
                            const qty = Number(product.stockByColor?.[color] ?? 0);
                            const swatchHex = COLOR_SWATCH_MAP[color] ?? '#D8DFDA';
                            return (
                              <button
                                key={color}
                                type="button"
                                title={`${color} (${qty} pcs)`}
                                aria-label={`Pilih warna ${color}`}
                                onClick={() =>
                                  setSelectedColors((prev) => ({ ...prev, [product.id]: color }))
                                }
                                className={`w-8 h-8 rounded-full border border-black/15 flex items-center justify-center transition-transform cursor-pointer ${
                                  isSelected
                                    ? 'ring-2 ring-offset-2 ring-[#143628] scale-105'
                                    : 'hover:scale-105'
                                } ${qty <= 0 ? 'opacity-40' : ''}`}
                                style={{ backgroundColor: swatchHex }}
                              >
                                <span className="sr-only">{color}</span>
                              </button>
                            );
                          })}
                          <span className="text-[11px] text-[#6B7A71] ml-auto tabular-nums">
                            Total {totalStock} pcs
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onOrderProduct(product.id, activeColor)}
                        className="w-full min-h-[46px] rounded-full bg-[#143628] text-[#FBFAF7] text-sm font-medium hover:bg-[#1E4D3A] active:scale-[0.98] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B88E2F]"
                      >
                        Pesan
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
