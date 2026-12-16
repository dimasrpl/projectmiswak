import React from 'react';
import { BookOpen, Compass, ShoppingBag, Sparkles } from 'lucide-react';
import { BRAND_LOGO_IMAGE } from '../data/catalogDefaults';

interface NavbarProps {
  onNavigateSection: (sectionId: string) => void;
  onOrderNow: () => void;
  quickWhatsAppUrl: string;
}

export const Navbar: React.FC<NavbarProps> = ({
  onNavigateSection,
  onOrderNow,
  quickWhatsAppUrl,
}) => {
  return (
    <>
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-40 h-16 bg-[#FBFAF7]/85 backdrop-blur-xl border-b border-[#E5E2D9]">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-10 flex items-center justify-between gap-8">
          {/* Zone 1: Brand logo + single-line wordmark */}
          <a
            href="#beranda"
            onClick={(e) => {
              e.preventDefault();
              onNavigateSection('beranda');
            }}
            className="inline-flex items-center gap-2.5 font-display text-base sm:text-[1.2rem] font-medium text-[#143628] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#143628]"
          >
            <img
              src={BRAND_LOGO_IMAGE}
              alt="Logo Miswak Smart Commerce"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full object-cover shrink-0"
            />
            <span>Miswak Smart Commerce</span>
          </a>

          {/* Zone 2: 4 clean single-line navigation links */}
          <nav
            aria-label="Navigasi utama"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#4D5E54]"
          >
            <a
              href="#katalog"
              onClick={(e) => {
                e.preventDefault();
                onNavigateSection('katalog');
              }}
              className="hover:text-[#143628] transition-colors whitespace-nowrap shrink-0"
            >
              Katalog
            </a>
            <a
              href="#edukasi"
              onClick={(e) => {
                e.preventDefault();
                onNavigateSection('edukasi');
              }}
              className="hover:text-[#143628] transition-colors whitespace-nowrap shrink-0"
            >
              Edukasi
            </a>
            <a
              href="#rekomendasi"
              onClick={(e) => {
                e.preventDefault();
                onNavigateSection('rekomendasi');
              }}
              className="hover:text-[#143628] transition-colors whitespace-nowrap shrink-0"
            >
              Rekomendasi
            </a>
            <a
              href="#pemesanan"
              onClick={(e) => {
                e.preventDefault();
                onNavigateSection('pemesanan');
              }}
              className="hover:text-[#143628] transition-colors whitespace-nowrap shrink-0"
            >
              Pemesanan
            </a>
          </nav>

          {/* Zone 3: 1 primary CTA */}
          <div className="flex items-center shrink-0">
            <a
              href={quickWhatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onOrderNow}
              className="inline-flex items-center justify-center px-5 py-2.5 min-h-[40px] rounded-full bg-[#143628] text-[#FBFAF7] text-xs sm:text-sm font-medium hover:bg-[#1E4D3A] active:scale-[0.98] transition-all whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B88E2F]"
            >
              Pesan Sekarang
            </a>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Navigasi seluler"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-[#FBFAF7]/95 backdrop-blur-xl border-t border-[#E5E2D9] grid grid-cols-4 items-center"
      >
        <button
          type="button"
          onClick={() => onNavigateSection('katalog')}
          className="flex flex-col items-center justify-center min-h-[44px] text-[#4D5E54] hover:text-[#143628] transition-colors cursor-pointer"
        >
          <Sparkles className="w-[18px] h-[18px]" />
          <span className="text-[11px] font-medium mt-0.5 whitespace-nowrap">Katalog</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigateSection('edukasi')}
          className="flex flex-col items-center justify-center min-h-[44px] text-[#4D5E54] hover:text-[#143628] transition-colors cursor-pointer"
        >
          <BookOpen className="w-[18px] h-[18px]" />
          <span className="text-[11px] font-medium mt-0.5 whitespace-nowrap">Edukasi</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigateSection('rekomendasi')}
          className="flex flex-col items-center justify-center min-h-[44px] text-[#4D5E54] hover:text-[#143628] transition-colors cursor-pointer"
        >
          <Compass className="w-[18px] h-[18px]" />
          <span className="text-[11px] font-medium mt-0.5 whitespace-nowrap">Rekomendasi</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigateSection('pemesanan')}
          className="flex flex-col items-center justify-center min-h-[44px] text-[#143628] font-semibold transition-colors cursor-pointer"
        >
          <ShoppingBag className="w-[18px] h-[18px] text-[#B88E2F]" />
          <span className="text-[11px] font-semibold mt-0.5 whitespace-nowrap">Pesan</span>
        </button>
      </nav>
    </>
  );
};
