import React, { useCallback, useEffect, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import { ShieldCheck } from 'lucide-react';
import { AdminLoginForm } from './components/AdminLoginForm';
import { AdminPage } from './components/AdminPage';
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
import { auth } from './lib/firebase';
import {
  checkUserAdminAccess,
  fetchActiveProducts,
  fetchPublicWhatsAppNumber,
} from './lib/firestoreService';
import { Product, ProductId } from './types/commerce';

function getRouteFromPath(pathname: string): 'store' | 'admin' {
  const basePath = import.meta.env.BASE_URL;
  const appPath = pathname.slice(basePath === '/' ? 0 : basePath.length - 1);
  return appPath.startsWith('/admin') ? 'admin' : 'store';
}

export default function App() {
  const [route, setRoute] = useState<'store' | 'admin'>(() => getRouteFromPath(window.location.pathname));
  const [products, setProducts] = useState<Product[]>(DEFAULT_PRODUCTS);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [whatsappNumber, setWhatsappNumber] = useState(DEFAULT_STORE_SETTINGS.whatsappNumber);

  const [selectedProductId, setSelectedProductId] = useState<ProductId>('miswak-regular');
  const [selectedColor, setSelectedColor] = useState<string>('Bening');
  const [selectionSource, setSelectionSource] = useState<'pilihan' | 'rekomendasi'>('pilihan');
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthorizedAdmin, setIsAuthorizedAdmin] = useState(false);
  const [showAdminLoginModal, setShowAdminLoginModal] = useState(false);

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

  useEffect(() => {
    const handlePopState = () => {
      setRoute(getRouteFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setCurrentUser(u);
      void checkUserAdminAccess(u).then((allowed) => {
        setIsAuthorizedAdmin(allowed);
      });
    });
    return unsub;
  }, []);

  const navigateTo = (target: 'store' | 'admin') => {
    const nextPath = target === 'admin' ? `${import.meta.env.BASE_URL}admin` : import.meta.env.BASE_URL;
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setRoute(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAdminEntryClick = () => {
    if (isAuthorizedAdmin) {
      navigateTo('admin');
      return;
    }
    setShowAdminLoginModal(true);
  };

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

  if (route === 'admin') {
    return (
      <AdminPage
        onBackToStore={() => navigateTo('store')}
        onProductsChanged={() => void loadPublicData()}
      />
    );
  }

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
            <a
              href={`${import.meta.env.BASE_URL}admin`}
              onClick={(e) => {
                e.preventDefault();
                handleAdminEntryClick();
              }}
              className="group inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#E6C56B]/40 text-[#E6C56B] hover:bg-[#E6C56B] hover:text-[#0D251B] active:scale-95 transition-all font-medium"
            >
              <ShieldCheck className="w-3.5 h-3.5 transition-transform group-hover:scale-110" />
              <span>Panel Admin</span>
            </a>
          </div>
        </div>
      </footer>

      {showAdminLoginModal && (
        <AdminLoginForm
          mode="modal"
          user={currentUser}
          onClose={() => setShowAdminLoginModal(false)}
          onSuccess={() => {
            setShowAdminLoginModal(false);
            navigateTo('admin');
          }}
        />
      )}
    </div>
  );
}
