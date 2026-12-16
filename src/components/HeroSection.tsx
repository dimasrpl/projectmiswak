import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { HERO_BANNER_IMAGE } from '../data/catalogDefaults';

interface HeroSectionProps {
  onStartQuiz: () => void;
  onViewCatalog: () => void;
}

export const HeroSection: React.FC<HeroSectionProps> = ({ onStartQuiz, onViewCatalog }) => {
  const [imgError, setImgError] = useState(false);

  return (
    <section id="beranda" className="bg-[#FBFAF7]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 pt-10 pb-12 sm:pt-14 sm:pb-16 lg:pt-20 lg:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          {/* Left Editorial Column */}
          <div className="lg:col-span-5 flex flex-col justify-center">
            <p className="text-xs sm:text-sm font-medium text-[#9D7822] mb-4">
              Mizuha Oral Care · Impor Resmi dari Jepang
            </p>
            <h1 className="font-display text-3xl sm:text-5xl lg:text-[3.25rem] font-medium leading-[1.1] text-[#143628] mb-5">
              Sikat gigi dengan ekstrak siwak dari Jepang
            </h1>
            <p className="text-base sm:text-[1.0625rem] text-[#4A5A51] leading-relaxed max-w-lg mb-8">
              Dirancang dengan presisi manufaktur Jepang dan bulu sikat lembut mengandung ekstrak{' '}
              <em>Salvadora persica</em>. Tersedia dalam varian Regular, Smart, dan Portable untuk
              menemani rutinitas di rumah maupun perjalanan.
            </p>

            <div className="flex flex-wrap items-center gap-6">
              <button
                type="button"
                onClick={onStartQuiz}
                className="inline-flex items-center justify-center gap-2.5 px-7 py-3.5 min-h-[48px] rounded-full bg-[#143628] text-[#FBFAF7] text-sm sm:text-base font-medium hover:bg-[#1E4D3A] active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B88E2F]"
              >
                Temukan Varianmu
                <ArrowRight className="w-4 h-4 text-[#E6C56B]" />
              </button>
              <button
                type="button"
                onClick={onViewCatalog}
                className="text-sm sm:text-base font-medium text-[#143628] underline underline-offset-8 decoration-[#D4CBB8] hover:decoration-[#143628] min-h-[44px] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Lihat 3 Varian
              </button>
            </div>
          </div>

          {/* Right Clean Photography Column */}
          <div className="lg:col-span-7">
            <div className="w-full rounded-3xl overflow-hidden bg-[#F3F1EB] aspect-[16/10] sm:aspect-[16/9]">
              {!imgError ? (
                <img
                  src={HERO_BANNER_IMAGE}
                  alt="Koleksi tiga varian sikat gigi Mizuha dengan ekstrak siwak dari Jepang: Regular, Smart, dan Portable"
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full min-h-[260px] flex flex-col items-center justify-center p-8 bg-gradient-to-br from-[#143628] to-[#0B2017] text-[#FBFAF7] text-center">
                  <span className="font-display text-2xl font-medium mb-2">Mizuha Jepang</span>
                  <span className="text-sm text-[#D8CEB8]">
                    Sikat Gigi dengan Ekstrak Siwak Alami
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Clean Hairline 4-Column Feature Bar */}
        <div className="mt-12 sm:mt-16 pt-8 border-t border-[#E5E2D9] grid grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-6">
          <div>
            <p className="text-sm font-semibold text-[#143628]">Produksi Jepang</p>
            <p className="text-xs sm:text-sm text-[#57675E] mt-1 leading-relaxed">
              Standar kualitas Mizuha dengan bulu sikat presisi dan nyaman di gusi.
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold text-[#143628]">Ekstrak Siwak Alami</p>
            <p className="text-xs sm:text-sm text-[#57675E] mt-1 leading-relaxed">
              Mengandung ekstrak kayu siwak pada serat bulu untuk kesegaran harian.
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold text-[#143628]">3 Pilihan Bentuk</p>
            <p className="text-xs sm:text-sm text-[#57675E] mt-1 leading-relaxed">
              Regular untuk keluarga, Smart yang ringkas, dan Portable bertabung.
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold text-[#143628]">Pesan Cepat via WhatsApp</p>
            <p className="text-xs sm:text-sm text-[#57675E] mt-1 leading-relaxed">
              Ringkasan pesanan tercatat otomatis dan langsung terhubung ke admin UMKM.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};
