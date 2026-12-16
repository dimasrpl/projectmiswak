import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, RotateCcw } from 'lucide-react';
import { evaluateQuizRecommendation, formatRupiah } from '../data/catalogDefaults';
import { Product, ProductId, QuizAnswers } from '../types/commerce';

interface QuizSectionProps {
  products: Product[];
  onSelectRecommendedProduct: (productId: ProductId, color: string) => void;
  onRecommendationReady?: (productId: ProductId, color: string) => void;
}

const INITIAL_ANSWERS: QuizAnswers = {
  usagePlace: '',
  userType: '',
  priority: '',
};

export const QuizSection: React.FC<QuizSectionProps> = ({
  products,
  onSelectRecommendedProduct,
  onRecommendationReady,
}) => {
  const [answers, setAnswers] = useState<QuizAnswers>(INITIAL_ANSWERS);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [submitted, setSubmitted] = useState(false);

  const recommendation = submitted ? evaluateQuizRecommendation(answers) : null;
  const recommendedProduct = recommendation
    ? products.find((p) => p.id === recommendation.productId) ?? products[0]
    : null;

  const getDefaultColorForProduct = (product: Product): string => {
    const inStock = product.colors.find((c) => (product.stockByColor?.[c] ?? 0) > 0);
    return inStock ?? product.colors[0] ?? 'Bening';
  };

  const handleSelectPlace = (value: Exclude<QuizAnswers['usagePlace'], ''>) => {
    setAnswers((prev) => ({ ...prev, usagePlace: value }));
    setSubmitted(false);
    setStep(2);
  };

  const handleSelectUserType = (value: Exclude<QuizAnswers['userType'], ''>) => {
    setAnswers((prev) => ({ ...prev, userType: value }));
    setSubmitted(false);
    setStep(3);
  };

  const handleSelectPriority = (value: Exclude<QuizAnswers['priority'], ''>) => {
    const nextAnswers: QuizAnswers = { ...answers, priority: value };
    setAnswers(nextAnswers);
    setSubmitted(true);
    const rec = evaluateQuizRecommendation(nextAnswers);
    if (rec && onRecommendationReady) {
      const prod = products.find((p) => p.id === rec.productId) ?? products[0];
      if (prod) {
        onRecommendationReady(prod.id, getDefaultColorForProduct(prod));
      }
    }
  };

  const handleReset = () => {
    setAnswers(INITIAL_ANSWERS);
    setSubmitted(false);
    setStep(1);
  };

  const progressPercent = submitted ? 100 : step === 1 ? 33 : step === 2 ? 66 : 100;

  return (
    <section id="rekomendasi" className="py-14 sm:py-20 bg-[#FBFAF7]">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-10">
        <div className="text-center max-w-xl mx-auto mb-10">
          <p className="text-xs sm:text-sm font-medium text-[#9D7822] mb-2">
            Rekomendasi Varian
          </p>
          <h2 className="font-display text-2xl sm:text-4xl font-medium text-[#143628] mb-3">
            Temukan varian Mizuha yang paling sesuai
          </h2>
          <p className="text-sm sm:text-base text-[#4A5A51]">
            Jawab tiga pertanyaan singkat di bawah ini untuk mendapatkan saran varian terbaik
            berdasarkan kebiasaan dan prioritas pemakaian Anda.
          </p>
        </div>

        <div className="bg-white border border-[#E5E2D9] rounded-3xl overflow-hidden">
          {/* Minimalist Progress Line */}
          <div className="h-1 w-full bg-[#ECE9E0]">
            <div
              className="h-full bg-[#143628] transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          <div className="p-6 sm:p-10">
            {/* Step Breadcrumbs */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-6 mb-6 border-b border-[#ECE9E0]">
              <div className="flex items-center gap-2 sm:gap-4 text-xs sm:text-sm">
                {[
                  { num: 1 as const, label: '1. Tempat Pemakaian', done: Boolean(answers.usagePlace) },
                  { num: 2 as const, label: '2. Pemakai', done: Boolean(answers.userType) },
                  { num: 3 as const, label: '3. Prioritas', done: Boolean(answers.priority) },
                ].map((item) => {
                  const isCurrent = !submitted && step === item.num;
                  const canJump = item.num === 1 || (item.num === 2 && Boolean(answers.usagePlace)) || (item.num === 3 && Boolean(answers.userType));
                  return (
                    <button
                      key={item.num}
                      type="button"
                      disabled={!canJump}
                      onClick={() => {
                        setSubmitted(false);
                        setStep(item.num);
                      }}
                      className={`py-1 transition-colors whitespace-nowrap ${
                        isCurrent
                          ? 'text-[#143628] font-semibold underline underline-offset-8 decoration-2 decoration-[#B88E2F]'
                          : item.done
                            ? 'text-[#143628] hover:opacity-80 cursor-pointer'
                            : 'text-[#8C9991] cursor-default'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              {(answers.usagePlace || submitted) && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#57675E] hover:text-[#143628] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Ulangi
                </button>
              )}
            </div>

            {/* Result State */}
            {submitted && recommendation && recommendedProduct ? (
              <div className="space-y-6">
                <div className="flex flex-col md:flex-row items-start md:items-center gap-6 sm:gap-8">
                  <div className="w-full md:w-56 aspect-[4/3] rounded-2xl overflow-hidden border border-[#E5E2D9] bg-[#F3F1EB] shrink-0">
                    <img
                      src={recommendedProduct.imageUrl}
                      alt={recommendedProduct.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#143628] mb-2">
                      <CheckCircle2 className="w-4 h-4 text-[#9D7822]" />
                      <span>Rekomendasi Terbaik untuk Anda</span>
                      {recommendation.conflictResolved && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#9D7822]">Berdasarkan prioritas utama Anda</span>
                        </>
                      )}
                    </div>
                    <h3 className="font-display text-2xl sm:text-3xl font-medium text-[#143628]">
                      {recommendedProduct.name}
                    </h3>
                    <p className="text-sm sm:text-base text-[#4A5A51] leading-relaxed mt-2.5 mb-5">
                      {recommendation.reason}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-[#ECE9E0]">
                      <div>
                        <span className="block text-xs text-[#57675E]">Harga Satuan</span>
                        <span className="font-mono text-xl font-semibold text-[#143628] tabular-nums">
                          {formatRupiah(recommendedProduct.price)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onSelectRecommendedProduct(
                            recommendedProduct.id,
                            getDefaultColorForProduct(recommendedProduct),
                          )
                        }
                        className="inline-flex items-center gap-2 px-6 py-3 min-h-[46px] rounded-full bg-[#143628] text-[#FBFAF7] text-sm font-medium hover:bg-[#1E4D3A] active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Pesan {recommendedProduct.name}
                        <ArrowRight className="w-4 h-4 text-[#E6C56B]" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* Active Step Question */
              <div className="space-y-6">
                {step === 1 && (
                  <fieldset>
                    <legend className="font-display text-xl sm:text-2xl font-medium text-[#143628] mb-4">
                      Di mana sikat gigi ini paling sering akan Anda gunakan?
                    </legend>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      {[
                        {
                          value: 'rumah' as const,
                          title: 'Di rumah setiap hari',
                          desc: 'Ditaruh di kamar mandi keluarga untuk rutinitas pagi & malam.',
                        },
                        {
                          value: 'mobilitas' as const,
                          title: 'Perjalanan, sekolah, atau kantor',
                          desc: 'Sering dibawa di dalam tas saat berangkat kerja, kuliah, atau safar.',
                        },
                        {
                          value: 'fleksibel' as const,
                          title: 'Di rumah atau dibawa sesekali',
                          desc: 'Menginginkan sikat praktis yang tidak memakan banyak tempat.',
                        },
                      ].map((opt) => {
                        const selected = answers.usagePlace === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => handleSelectPlace(opt.value)}
                            className={`text-left p-5 rounded-2xl border transition-all min-h-[48px] cursor-pointer ${
                              selected
                                ? 'border-[#143628] bg-[#F3F1EB] text-[#143628]'
                                : 'border-[#E5E2D9] bg-[#FBFAF7] text-[#2F4037] hover:border-[#143628]/50 hover:bg-white'
                            }`}
                          >
                            <span className="block text-sm font-semibold mb-1.5">{opt.title}</span>
                            <span className="block text-xs text-[#57675E] leading-relaxed">
                              {opt.desc}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                )}

                {step === 2 && (
                  <fieldset>
                    <legend className="font-display text-xl sm:text-2xl font-medium text-[#143628] mb-4">
                      Siapa profil pemakai sikat gigi ini?
                    </legend>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      {[
                        {
                          value: 'harian' as const,
                          title: 'Pemakai rutin di rumah',
                          desc: 'Sudah terbiasa dengan bentuk sikat konvensional untuk penggunaan harian.',
                        },
                        {
                          value: 'pemula' as const,
                          title: 'Baru mencoba ekstrak siwak',
                          desc: 'Ingin memulai pengalaman sikat ekstrak siwak yang simpel dan ringkas.',
                        },
                        {
                          value: 'komuter' as const,
                          title: 'Pelajar, pekerja, atau traveler',
                          desc: 'Butuh perlengkapan sikat yang ringan dan mudah dibawa bepergian.',
                        },
                      ].map((opt) => {
                        const selected = answers.userType === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => handleSelectUserType(opt.value)}
                            className={`text-left p-5 rounded-2xl border transition-all min-h-[48px] cursor-pointer ${
                              selected
                                ? 'border-[#143628] bg-[#F3F1EB] text-[#143628]'
                                : 'border-[#E5E2D9] bg-[#FBFAF7] text-[#2F4037] hover:border-[#143628]/50 hover:bg-white'
                            }`}
                          >
                            <span className="block text-sm font-semibold mb-1.5">{opt.title}</span>
                            <span className="block text-xs text-[#57675E] leading-relaxed">
                              {opt.desc}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                )}

                {step === 3 && (
                  <fieldset>
                    <legend className="font-display text-xl sm:text-2xl font-medium text-[#143628] mb-1">
                      Apa prioritas utama Anda dalam memilih varian?
                    </legend>
                    <p className="text-xs sm:text-sm text-[#57675E] mb-4">
                      Jika jawaban sebelumnya beragam, sistem akan mendahulukan prioritas utama
                      Anda ini.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      {[
                        {
                          value: 'pilihan_warna_harian' as const,
                          title: 'Pemakaian harian & ragam warna',
                          desc: 'Mengutamakan bentuk standar yang nyaman dan 6 warna untuk keluarga.',
                        },
                        {
                          value: 'ringkas_praktis' as const,
                          title: 'Ringkas dan praktis',
                          desc: 'Mengutamakan ukuran ringkas untuk pemula atau gaya hidup minimalis.',
                        },
                        {
                          value: 'mobilitas_higienis' as const,
                          title: 'Tabung pelindung & ringan',
                          desc: 'Mengutamakan perlindungan bulu sikat agar higienis saat bepergian.',
                        },
                      ].map((opt) => {
                        const selected = answers.priority === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => handleSelectPriority(opt.value)}
                            className={`text-left p-5 rounded-2xl border transition-all min-h-[48px] cursor-pointer ${
                              selected
                                ? 'border-[#143628] bg-[#F3F1EB] text-[#143628]'
                                : 'border-[#E5E2D9] bg-[#FBFAF7] text-[#2F4037] hover:border-[#143628]/50 hover:bg-white'
                            }`}
                          >
                            <span className="block text-sm font-semibold mb-1.5">{opt.title}</span>
                            <span className="block text-xs text-[#57675E] leading-relaxed">
                              {opt.desc}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                )}

                {step > 1 && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => setStep(step === 3 ? 2 : 1)}
                      className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-[#57675E] hover:text-[#143628] min-h-[40px] cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      Pertanyaan Sebelumnya
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
