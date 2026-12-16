import React, { useState } from 'react';
import { Minus, Plus, ShieldAlert } from 'lucide-react';
import { EDU_SIWAK_IMAGE } from '../data/catalogDefaults';

const CARE_STEPS = [
  {
    num: '01',
    tag: 'Cara Pakai',
    title: 'Menyikat lembut tanpa tekanan berlebih',
    body: 'Basahi bulu sikat, lalu sikat permukaan gigi dan garis gusi dengan gerakan memutar lembut selama dua menit, dua kali sehari. Dapat digunakan dengan atau tanpa pasta gigi sesuai kebiasaan Anda.',
  },
  {
    num: '02',
    tag: 'Perawatan',
    title: 'Bilas tuntas dan simpan tegak',
    body: 'Bilas kepala sikat di bawah air mengalir setelah selesai, kibaskan sisa air, dan simpan tegak di tempat kering yang memiliki sirkulasi udara agar bulu sikat tidak lembap berkepanjangan.',
  },
  {
    num: '03',
    tag: 'Siklus Penggantian',
    title: 'Ganti sikat gigi setiap 3 bulan sekali',
    body: 'Ganti sikat setiap 3 bulan atau lebih awal apabila bulu sikat mulai mekar maupun setelah Anda baru pulih dari sakit tenggorokan atau flu, agar kebersihan rongga mulut tetap terjaga optimal.',
  },
];

const FAQ_ITEMS = [
  {
    q: 'Apakah sikat gigi Mizuha harus digunakan dengan pasta gigi?',
    a: 'Anda dapat menggunakannya dengan air bersih saja maupun bersama pasta gigi pilihan Anda. Pastikan tetap menyikat seluruh permukaan gigi dengan gerakan lembut selama sekitar dua menit.',
  },
  {
    q: 'Mengapa sikat gigi perlu diganti setiap 3 bulan?',
    a: 'Seiring pemakaian rutin, ujung bulu sikat akan melengkung atau mekar sehingga efektivitas pembersihannya menurun dan dapat menahan sisa kotoran. Penggantian setiap 3 bulan membantu menjaga kebersihan rongga mulut.',
  },
  {
    q: 'Apa perbedaan utama antara varian Regular, Smart, dan Portable?',
    a: 'Miswak Regular memiliki bentuk sikat konvensional dengan 6 pilihan warna untuk pemakaian harian. Smart Miswak dirancang lebih ringkas dan praktis. Portable Miswak memiliki bobot ringan dan dilengkapi tabung pelindung untuk dibawa ke sekolah, kantor, atau perjalanan.',
  },
  {
    q: 'Bagaimana cara menyimpan Portable Miswak agar tetap higienis?',
    a: 'Setelah menyikat, bilas bulu sikat hingga bersih, kibaskan airnya, lalu masukkan ke dalam tabung pelindung berventilasi. Saat tiba di rumah atau hotel, buka tutup tabung sejenak agar bulu sikat mengering sempurna.',
  },
];

export const EducationSection: React.FC = () => {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [imgError, setImgError] = useState(false);

  return (
    <section id="edukasi" className="py-14 sm:py-20 bg-[#F3F1EB] border-y border-[#E5E2D9]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
          {/* Left Sticky Editorial Column */}
          <div className="lg:col-span-5 lg:sticky lg:top-24 space-y-6">
            <div>
              <p className="text-xs sm:text-sm font-medium text-[#9D7822] mb-2">
                Edukasi & Perawatan
              </p>
              <h2 className="font-display text-2xl sm:text-4xl font-medium text-[#143628] mb-3">
                Mengenal siwak dan perawatan sikat gigi yang tepat
              </h2>
              <p className="text-sm sm:text-base text-[#4A5A51] leading-relaxed">
                Siwak berasal dari akar dan ranting tanaman <em>Salvadora persica</em> yang telah
                dikenal luas secara tradisional untuk menjaga kebersihan gigi. Pada sikat gigi
                Mizuha dari Jepang, ekstrak siwak dipadukan ke dalam serat bulu sikat yang halus.
              </p>
            </div>

            <div className="rounded-3xl overflow-hidden bg-white border border-[#E5E2D9] aspect-[4/3]">
              {!imgError ? (
                <img
                  src={EDU_SIWAK_IMAGE}
                  alt="Batang siwak alami Salvadora persica sebagai inspirasi ekstrak sikat gigi Mizuha"
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center p-6 bg-[#FBFAF7] text-[#143628] font-display text-lg font-medium">
                  Siwak Alami · Salvadora persica
                </div>
              )}
            </div>

            {/* Mandatory Scientific & Medical Disclaimer */}
            <div className="rounded-2xl bg-[#FBFAF7] border border-[#DFDBD0] p-5">
              <div className="flex items-start gap-3">
                <ShieldAlert className="w-5 h-5 text-[#9D7822] shrink-0 mt-0.5" />
                <div className="space-y-2 text-xs sm:text-sm text-[#3E4F46] leading-relaxed">
                  <p className="font-semibold text-[#143628]">
                    Catatan Penting & Informasi Ilmiah
                  </p>
                  <p>
                    Sikat gigi ini adalah produk kebersihan harian dan tidak membuat klaim
                    menyembuhkan penyakit apa pun.
                  </p>
                  <p>
                    Penelitian ilmiah yang membahas batang siwak alami belum tentu berlaku secara
                    langsung untuk bulu sikat berekstrak siwak. Selain itu, penggunaan sikat ini
                    tidak menggantikan pemeriksaan rutin ke dokter gigi.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Clean Editorial List + FAQ */}
          <div className="lg:col-span-7 space-y-10">
            <div className="divide-y divide-[#DDD8CC] border-y border-[#DDD8CC]">
              {CARE_STEPS.map((step) => (
                <div key={step.num} className="py-6 sm:py-7 grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-6">
                  <div className="sm:col-span-4">
                    <span className="font-mono text-xs text-[#9D7822] tabular-nums">
                      {step.num} · {step.tag}
                    </span>
                    <h3 className="font-display text-lg sm:text-xl font-medium text-[#143628] mt-1">
                      {step.title}
                    </h3>
                  </div>
                  <p className="sm:col-span-8 text-sm sm:text-base text-[#4A5A51] leading-relaxed">
                    {step.body}
                  </p>
                </div>
              ))}
            </div>

            {/* Minimalist FAQ Accordion */}
            <div className="bg-white border border-[#E5E2D9] rounded-3xl p-6 sm:p-8">
              <h3 className="font-display text-xl sm:text-2xl font-medium text-[#143628] mb-4">
                Pertanyaan yang Sering Diajukan (FAQ)
              </h3>
              <div className="divide-y divide-[#ECE9E0]">
                {FAQ_ITEMS.map((item, idx) => {
                  const isOpen = openFaq === idx;
                  return (
                    <div key={idx} className="py-3 first:pt-0 last:pb-0">
                      <button
                        type="button"
                        onClick={() => setOpenFaq(isOpen ? null : idx)}
                        aria-expanded={isOpen}
                        className="w-full flex items-center justify-between gap-4 py-2.5 text-left min-h-[44px] cursor-pointer group"
                      >
                        <span className="text-sm sm:text-base font-medium text-[#143628] group-hover:text-[#1E4D3A]">
                          {item.q}
                        </span>
                        <span className="w-7 h-7 rounded-full border border-[#E5E2D9] flex items-center justify-center shrink-0 text-[#4D5E54]">
                          {isOpen ? (
                            <Minus className="w-3.5 h-3.5" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                        </span>
                      </button>
                      {isOpen && (
                        <p className="text-sm text-[#4A5A51] leading-relaxed pt-1 pb-3 pr-8">
                          {item.a}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
