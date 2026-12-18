import React, { useCallback, useEffect, useState } from 'react';
import { CatalogSection } from './components/CatalogSection';
import { EducationSection } from './components/EducationSection';
import { HeroSection } from './components/HeroSection';
import { Navbar } from './components/Navbar';
import { OrderSection } from './components/OrderSection';
import { QuizSection } from './components/QuizSection';
import {
  BRAND_LOGO_IMAGE,
  DEFAULT_PRODUCTS,
  DEFAULT_STORE_SETTINGS,
  buildQuickWhatsAppOrderUrl,
} from './data/catalogDefaults';
import { fetchActiveProducts, fetchPublicWhatsAppNumber } from './lib/firestoreService';
import { Product, ProductId } from './types/commerce';

export default function App() {
  const [products, setProducts] = useState<Product[]>(DEFAULT_PRODUCTS);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [whatsappNumber, setWhatsappNumber] = useState(DEFAULT_STORE_SETTINGS.whatsappNumber);

  const [selectedProductId, setSelectedProductId] = useState<ProductId>('miswak-regular');
  const [selectedColor, setSelectedColor] = useState<string>('Bening');
  const [selectionSource, setSelectionSource] = useState<'pilihan' | 'rekomendasi'>('pilihan');
  const loadPublicData = useCallback(async () => {
    setLoadingProducts(true);
    try {
      const [prods, wa] = await Promise.all([
        fetchActiveProducts(),
        fetchPublicWhatsAppNumber(),
      ]);
      setProducts(prods);
      setWhatsappNumber(wa);
    } catch {
      // Tetap gunakan DEFAULT_PRODUCTS jika pembacaan publik gagal sementara
    } finally {
      setLoadingProducts(false);
    }
  }, []);

  useEffect(() => {
    void loadPublicData();
  }, [loadPublicData]);

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleOrderProduct = (
    productId: ProductId,
    color: string,
    source: 'pilihan' | 'rekomendasi' = 'pilihan',
  ) => {
    setSelectedProductId(productId);
    setSelectedColor(color);
    setSelectionSource(source);
    scrollToSection('pemesanan');
  };

  const activeSelectedProduct =
    products.find((p) => p.id === selectedProductId) ?? products[0];
  const quickWhatsAppUrl = buildQuickWhatsAppOrderUrl({
    whatsappNumber,
    productName: activeSelectedProduct?.name ?? 'Miswak Regular',
    color: selectedColor,
    unitPrice: activeSelectedProduct?.price ?? 38000,
    isRecommended: selectionSource === 'rekomendasi',
  });

  return (
    <div className="min-h-screen flex flex-col bg-[#FBFAF7] text-[#17241D] pb-16 md:pb-0">
      <Navbar
        onNavigateSection={scrollToSection}
        onOrderNow={() => scrollToSection('pemesanan')}
        quickWhatsAppUrl={quickWhatsAppUrl}
      />

      <main className="flex-1">
        <HeroSection
          onStartQuiz={() => scrollToSection('rekomendasi')}
          onViewCatalog={() => scrollToSection('katalog')}
        />

        <CatalogSection
          products={products}
          loading={loadingProducts}
          onOrderProduct={(pid, col) => handleOrderProduct(pid, col, 'pilihan')}
        />

        <EducationSection />

        <QuizSection
          products={products}
          onRecommendationReady={(pid, col) => {
            setSelectedProductId(pid);
            setSelectedColor(col);
            setSelectionSource('rekomendasi');
          }}
          onSelectRecommendedProduct={(pid, col) =>
            handleOrderProduct(pid, col, 'rekomendasi')
          }
        />

        <OrderSection
          products={products}
          whatsappNumber={whatsappNumber}
          selectedProductId={selectedProductId}
          selectedColor={selectedColor}
          isRecommended={selectionSource === 'rekomendasi'}
          onChangeSelection={(pid, col) => {
            setSelectedProductId(pid);
            setSelectedColor(col);
            setSelectionSource('pilihan');
          }}
        />
      </main>

      {/* Clean Editorial Footer */}
      <footer className="bg-[#0D251B] text-[#E5E2D9] border-t border-[#1E4D3A]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2.5">
              <img
                src={BRAND_LOGO_IMAGE}
                alt="Logo Miswak Smart Commerce"
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-full object-cover shrink-0"
              />
              <p className="font-display text-lg font-medium text-[#FBFAF7]">
                Miswak Smart Commerce
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs sm:text-sm text-[#D6D1C4]">
            <a
              href="#katalog"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('katalog');
              }}
              className="hover:text-[#FBFAF7] transition-colors"
            >
              Katalog
            </a>
            <a
              href="#edukasi"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('edukasi');
              }}
              className="hover:text-[#FBFAF7] transition-colors"
            >
              Edukasi
            </a>
            <a
              href="#rekomendasi"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('rekomendasi');
              }}
              className="hover:text-[#FBFAF7] transition-colors"
            >
              Rekomendasi
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
