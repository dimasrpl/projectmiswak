import React, { useCallback, useEffect, useState } from 'react';
import {
  User,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
} from 'firebase/auth';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  LogOut,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { BRAND_LOGO_IMAGE } from '../data/catalogDefaults';
import { apiUrl } from '../lib/adminApi';
import { auth, googleProvider } from '../lib/firebase';
import {
  performSecureLogout,
  reportFailedLoginAttempt,
  verifyAdminSessionWithServer,
} from '../lib/firestoreService';

interface AdminLoginFormProps {
  mode: 'page' | 'modal';
  user: User | null;
  sessionNotice?: string;
  onBackToStore?: () => void;
  onClose?: () => void;
  onSuccess?: () => void;
}

function formatCountdown(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const AdminLoginForm: React.FC<AdminLoginFormProps> = ({
  mode,
  user,
  sessionNotice,
  onBackToStore,
  onClose,
  onSuccess,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState('');
  const [infoMessage, setInfoMessage] = useState(sessionNotice || '');
  const [isVerifiedAdmin, setIsVerifiedAdmin] = useState(false);
  const [needsCaptchaOnly, setNeedsCaptchaOnly] = useState(false);
  const [checkingAccess, setCheckingAccess] = useState(Boolean(user));

  // Manual CAPTCHA + Bot Defense state
  const [challengeId, setChallengeId] = useState('');
  const [captchaImageUrl, setCaptchaImageUrl] = useState('');
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [humanGateToken, setHumanGateToken] = useState('');
  const [loadingCaptcha, setLoadingCaptcha] = useState(false);
  const [verifyingCaptcha, setVerifyingCaptcha] = useState(false);
  const [lockSecondsLeft, setLockSecondsLeft] = useState(0);

  useEffect(() => {
    if (sessionNotice) {
      setInfoMessage(sessionNotice);
    }
  }, [sessionNotice]);

  useEffect(() => {
    if (lockSecondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setLockSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockSecondsLeft]);

  const loadCaptchaChallenge = useCallback(async () => {
    setLoadingCaptcha(true);
    setHumanGateToken('');
    setCaptchaAnswer('');
    try {
      const statusRes = await fetch(apiUrl('/api/auth/attempt-status'));
      if (statusRes.ok) {
        const statusData = (await statusRes.json()) as {
          locked?: boolean;
          retryAfterSeconds?: number;
        };
        if (statusData.locked && Number(statusData.retryAfterSeconds) > 0) {
          setLockSecondsLeft(Number(statusData.retryAfterSeconds));
          setChallengeId('');
          setCaptchaImageUrl('');
          return;
        }
      }

      const res = await fetch(apiUrl(`/api/auth/captcha?t=${Date.now()}`));
      const data = (await res.json().catch(() => ({}))) as {
        challengeId?: string;
        imageUrl?: string;
        locked?: boolean;
        retryAfterSeconds?: number;
        error?: string;
      };

      if (res.status === 429 || data.locked) {
        setLockSecondsLeft(Number(data.retryAfterSeconds ?? 900));
        setChallengeId('');
        setCaptchaImageUrl('');
        setAuthError(
          data.error ??
            'Terlalu banyak percobaan gagal. Login dikunci sementara untuk melindungi akun admin.',
        );
        return;
      }

      if (res.ok && data.challengeId && data.imageUrl) {
        setChallengeId(data.challengeId);
        setCaptchaImageUrl(apiUrl(data.imageUrl));
        setLockSecondsLeft(0);
      }
    } catch {
      setAuthError('Gagal memuat tantangan CAPTCHA dari server.');
    } finally {
      setLoadingCaptcha(false);
    }
  }, []);

  useEffect(() => {
    void loadCaptchaChallenge();
  }, [loadCaptchaChallenge]);

  useEffect(() => {
    let active = true;
    if (!user) {
      setIsVerifiedAdmin(false);
      setNeedsCaptchaOnly(false);
      setCheckingAccess(false);
      return;
    }
    setCheckingAccess(true);
    void verifyAdminSessionWithServer(user, { mode: 'refresh' }).then((res) => {
      if (!active) return;
      setIsVerifiedAdmin(res.authorized);
      setNeedsCaptchaOnly(!res.authorized && res.code === 'CAPTCHA_REQUIRED');
      setCheckingAccess(false);
    });
    return () => {
      active = false;
    };
  }, [user]);

  const verifyManualCaptcha = async (): Promise<string | null> => {
    if (humanGateToken) {
      return humanGateToken;
    }
    if (lockSecondsLeft > 0) {
      setAuthError(
        `Akses login terkunci sementara (${formatCountdown(lockSecondsLeft)}). Silakan tunggu sebelum mencoba lagi.`,
      );
      return null;
    }
    const cleanAnswer = captchaAnswer.trim().toUpperCase();
    if (!cleanAnswer) {
      setAuthError('Masukkan kode CAPTCHA manual terlebih dahulu untuk verifikasi manusia.');
      return null;
    }

    setVerifyingCaptcha(true);
    try {
      const res = await fetch(apiUrl('/api/auth/captcha/verify'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeId,
          answer: cleanAnswer,
          honeypot,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        verified?: boolean;
        humanGateToken?: string;
        locked?: boolean;
        retryAfterSeconds?: number;
        expired?: boolean;
        error?: string;
      };

      if (!res.ok || !data.verified || !data.humanGateToken) {
        if (data.locked) {
          setLockSecondsLeft(Number(data.retryAfterSeconds ?? 900));
          setChallengeId('');
          setCaptchaImageUrl('');
        } else if (data.expired || res.status === 400 || res.status === 403) {
          void loadCaptchaChallenge();
        }
        setAuthError(data.error ?? 'Kode CAPTCHA tidak sesuai.');
        return null;
      }

      setHumanGateToken(data.humanGateToken);
      setAuthError('');
      return data.humanGateToken;
    } catch {
      setAuthError('Gagal memverifikasi CAPTCHA. Periksa koneksi Anda.');
      return null;
    } finally {
      setVerifyingCaptcha(false);
    }
  };

  const mapFirebaseAuthError = (err: unknown): string => {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';

    if (code === 'auth/operation-not-allowed') {
      return 'Login Email & Kata Sandi belum diaktifkan di Firebase Authentication. Silakan gunakan tombol "Masuk dengan Google" di bawah atau aktifkan metode Email/Password di Firebase Console.';
    }
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found'
    ) {
      return 'Email atau kata sandi admin tidak sesuai.';
    }
    if (code === 'auth/invalid-email') {
      return 'Format email tidak valid.';
    }
    if (code === 'auth/too-many-requests') {
      return 'Terlalu banyak percobaan masuk. Silakan tunggu beberapa saat lalu coba lagi.';
    }
    if (code === 'auth/popup-closed-by-user') {
      return 'Jendela login Google ditutup sebelum proses selesai.';
    }
    if (code === 'auth/popup-blocked') {
      return 'CAPTCHA manusia sudah terverifikasi, namun browser menahan jendela popup Google. Silakan klik "Masuk dengan Google" sekali lagi.';
    }
    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'localhost';
      return `Domain "${host}" belum diizinkan untuk login Google di Firebase Authentication. Tambahkan "${host}" di Firebase Console → Authentication → Settings → Authorized domains (atau gunakan login Email & Kata Sandi).`;
    }
    return err instanceof Error
      ? `Gagal masuk: ${err.message}`
      : 'Terjadi kendala saat proses masuk.';
  };

  const safelyReportFailedLoginAttempt = async (
    params: Parameters<typeof reportFailedLoginAttempt>[0],
  ) => {
    try {
      return await reportFailedLoginAttempt(params);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Backend keamanan tidak dapat dihubungi.';
      console.error('Gagal mencatat percobaan login:', error);
      setAuthError(`Backend keamanan gagal mencatat percobaan login: ${message}`);
      return null;
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setInfoMessage('');

    if (lockSecondsLeft > 0) {
      setAuthError(
        `Login dikunci sementara (${formatCountdown(lockSecondsLeft)}) karena terlalu banyak percobaan gagal.`,
      );
      return;
    }

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setAuthError('Mohon isi email dan kata sandi admin.');
      return;
    }

    setSubmitting(true);
    try {
      const gateToken = await verifyManualCaptcha();
      if (!gateToken) {
        return;
      }

      const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      const verification = await verifyAdminSessionWithServer(cred.user, {
        mode: 'login',
        method: 'email',
        humanGateToken: gateToken,
        forceTokenRefresh: true,
      });

      if (!verification.authorized) {
        const outcome =
          verification.code === 'EMAIL_NOT_VERIFIED'
            ? 'unverified_email'
            : 'unauthorized_account';
        const lockInfo = await safelyReportFailedLoginAttempt({
          email: cred.user.email ?? cleanEmail,
          outcome,
          method: 'email',
          reason: verification.error ?? 'Akses admin ditolak.',
        });
        if (!lockInfo) return;
        if (lockInfo.locked) {
          setLockSecondsLeft(lockInfo.retryAfterSeconds);
        }
        setAuthError(verification.error ?? 'Akun tidak memiliki otorisasi admin.');
        void loadCaptchaChallenge();
        return;
      }

      setPassword('');
      setCaptchaAnswer('');
      setHumanGateToken('');
      onSuccess?.();
    } catch (err) {
      const msg = mapFirebaseAuthError(err);
      const lockInfo = await safelyReportFailedLoginAttempt({
        email: cleanEmail,
        outcome: 'login_failed',
        method: 'email',
        reason: msg,
      });
      if (!lockInfo) return;
      if (lockInfo.locked) {
        setLockSecondsLeft(lockInfo.retryAfterSeconds);
      } else {
        void loadCaptchaChallenge();
      }
      setAuthError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setAuthError('');
    setInfoMessage('');

    if (lockSecondsLeft > 0) {
      setAuthError(
        `Login dikunci sementara (${formatCountdown(lockSecondsLeft)}) karena terlalu banyak percobaan gagal.`,
      );
      return;
    }

    if (!humanGateToken) {
      if (!captchaAnswer.trim()) {
        setAuthError(
          'Ketik 5 karakter CAPTCHA dan klik "Verifikasi" terlebih dahulu untuk memastikan Anda bukan bot.',
        );
        return;
      }
      setSubmitting(true);
      const verified = await verifyManualCaptcha();
      setSubmitting(false);
      if (!verified) {
        return;
      }
      setInfoMessage('Verifikasi manusia berhasil. Silakan klik "Masuk dengan Google" untuk melanjutkan.');
      return;
    }

    setSubmitting(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const verification = await verifyAdminSessionWithServer(cred.user, {
        mode: 'login',
        method: 'google',
        humanGateToken,
        forceTokenRefresh: true,
      });

      if (!verification.authorized) {
        const outcome =
          verification.code === 'EMAIL_NOT_VERIFIED'
            ? 'unverified_email'
            : 'unauthorized_account';
        const lockInfo = await safelyReportFailedLoginAttempt({
          email: cred.user.email,
          outcome,
          method: 'google',
          reason: verification.error ?? 'Akses admin Google ditolak.',
        });
        if (!lockInfo) return;
        if (lockInfo.locked) {
          setLockSecondsLeft(lockInfo.retryAfterSeconds);
        }
        setAuthError(verification.error ?? 'Akun Google tidak memiliki izin admin.');
        void loadCaptchaChallenge();
        return;
      }

      setCaptchaAnswer('');
      setHumanGateToken('');
      onSuccess?.();
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      const msg = mapFirebaseAuthError(err);
      if (code !== 'auth/popup-blocked' && code !== 'auth/popup-closed-by-user') {
        const lockInfo = await safelyReportFailedLoginAttempt({
          email: '',
          outcome: 'login_failed',
          method: 'google',
          reason: msg,
        });
        if (!lockInfo) return;
        if (lockInfo.locked) {
          setLockSecondsLeft(lockInfo.retryAfterSeconds);
        } else {
          void loadCaptchaChallenge();
        }
      }
      setAuthError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    if (!user) return;
    setAuthError('');
    setInfoMessage('');
    setSubmitting(true);
    try {
      await sendEmailVerification(user);
      setInfoMessage(
        `Email verifikasi telah dikirim ke ${user.email}. Silakan cek kotak masuk lalu muat ulang atau masuk kembali.`,
      );
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleContinueWithCaptcha = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setAuthError('');
    setInfoMessage('');
    if (lockSecondsLeft > 0) {
      setAuthError(
        `Login dikunci sementara (${formatCountdown(lockSecondsLeft)}) karena terlalu banyak percobaan gagal.`,
      );
      return;
    }
    setSubmitting(true);
    try {
      const gateToken = await verifyManualCaptcha();
      if (!gateToken) return;
      const verification = await verifyAdminSessionWithServer(user, {
        mode: 'login',
        method: 'email',
        humanGateToken: gateToken,
      });
      if (!verification.authorized) {
        setAuthError(verification.error ?? 'Verifikasi sesi admin gagal.');
        void loadCaptchaChallenge();
        return;
      }
      setNeedsCaptchaOnly(false);
      setIsVerifiedAdmin(true);
      setCaptchaAnswer('');
      setHumanGateToken('');
      onSuccess?.();
    } finally {
      setSubmitting(false);
    }
  };

  const renderManualCaptchaBox = () => (
    <div className="rounded-xl border border-[#E6DFD0] bg-[#FAF8F3] p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#163B2C]">
          <ShieldCheck className="w-4 h-4 text-[#A88022]" />
          CAPTCHA
        </span>
        <button
          type="button"
          disabled={loadingCaptcha || submitting || lockSecondsLeft > 0}
          onClick={() => void loadCaptchaChallenge()}
          title="Muat ulang kode CAPTCHA"
          aria-label="Muat ulang kode CAPTCHA"
          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#4A5D53] hover:text-[#163B2C] disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingCaptcha ? 'animate-spin' : ''}`} />
          Ganti Kode
        </button>
      </div>

      {humanGateToken ? (
        <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-900">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            Verifikasi manusia berhasil
          </span>
          <span className="font-mono text-[11px] text-emerald-700">Siap masuk</span>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-center rounded-lg border border-[#D4CBB8] bg-white p-1.5 min-h-[68px]">
            {captchaImageUrl ? (
              <img
                src={captchaImageUrl}
                alt="Tantangan CAPTCHA keamanan"
                className="h-14 w-auto select-none"
                draggable={false}
              />
            ) : (
              <span className="text-xs text-[#596D62]">
                {lockSecondsLeft > 0
                  ? 'CAPTCHA terkunci sementara'
                  : 'Memuat gambar kode...'}
              </span>
            )}
          </div>

          <div
            aria-hidden="true"
            className="absolute -left-[9999px] w-px h-px overflow-hidden opacity-0 pointer-events-none"
          >
            <label htmlFor={`bot-trap-${mode}`}>Website Perusahaan</label>
            <input
              id={`bot-trap-${mode}`}
              type="text"
              name="company_website"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
            />
          </div>

          <div className="flex items-center gap-2">
            <input
              id={`admin-captcha-${mode}`}
              type="text"
              inputMode="text"
              autoComplete="off"
              spellCheck={false}
              maxLength={8}
              disabled={lockSecondsLeft > 0 || !challengeId}
              value={captchaAnswer}
              onChange={(e) =>
                setCaptchaAnswer(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
              }
              placeholder="Ketik 5 karakter di atas"
              aria-label="Masukkan kode CAPTCHA manual"
              className="flex-1 min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D4CBB8] bg-white font-mono text-sm tracking-widest uppercase text-[#15241D] focus:outline-none focus:border-[#163B2C]"
            />
            <button
              type="button"
              disabled={
                verifyingCaptcha ||
                loadingCaptcha ||
                lockSecondsLeft > 0 ||
                captchaAnswer.trim().length < 4
              }
              onClick={() => void verifyManualCaptcha()}
              className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#163B2C] bg-white text-xs font-semibold text-[#163B2C] hover:bg-[#163B2C] hover:text-[#FAF8F3] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              {verifyingCaptcha ? 'Cek...' : 'Verifikasi'}
            </button>
          </div>
        </>
      )}
    </div>
  );

  const handleLogout = async () => {
    setAuthError('');
    setInfoMessage('');
    setNeedsCaptchaOnly(false);
    await performSecureLogout();
    void loadCaptchaChallenge();
  };

  const card = (
    <div className="max-w-md w-full bg-white border border-[#E6DFD0] rounded-2xl p-6 sm:p-8 shadow-xl">
      <div className="flex items-center justify-between gap-4 mb-6">
        <div className="inline-flex items-center gap-2.5">
          <img
            src={BRAND_LOGO_IMAGE}
            alt="Logo Miswak Smart Commerce"
            referrerPolicy="no-referrer"
            className="w-7 h-7 rounded-full object-cover shrink-0"
          />
          <span className="font-display text-base sm:text-lg font-semibold text-[#163B2C]">
            Panel Admin
          </span>
        </div>

        {mode === 'modal' && onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup form login admin"
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#E6DFD0] text-[#4A5D53] hover:text-[#163B2C] hover:bg-[#FAF8F3] cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          onBackToStore && (
            <button
              type="button"
              onClick={onBackToStore}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4A5D53] hover:text-[#163B2C] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Ke Toko
            </button>
          )
        )}
      </div>

      {lockSecondsLeft > 0 && (
        <div
          role="alert"
          className="mb-4 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-900 flex items-start gap-2.5 leading-relaxed"
        >
          <ShieldAlert className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Akses Login Dikunci Sementara</p>
            <p>
              Terlalu banyak percobaan gagal. Coba lagi dalam{' '}
              <span className="font-mono font-semibold">{formatCountdown(lockSecondsLeft)}</span>.
            </p>
          </div>
        </div>
      )}

      {authError && (
        <div
          role="alert"
          className="mb-4 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-800 leading-relaxed"
        >
          {authError}
        </div>
      )}

      {infoMessage && (
        <div
          role="status"
          className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900 leading-relaxed"
        >
          {infoMessage}
        </div>
      )}

      {user && checkingAccess ? (
        <div className="py-6 text-center text-sm text-[#4A5D53]">
          Memeriksa izin akses admin pada server...
        </div>
      ) : user && needsCaptchaOnly ? (
        <form onSubmit={handleContinueWithCaptcha} className="space-y-4">
          <div className="rounded-xl bg-[#F3EFE6] border border-[#E6DFD0] p-3.5 text-xs text-[#163B2C] leading-relaxed">
            Sesi aktif terdeteksi untuk <strong>{user.email}</strong>. Selesaikan verifikasi CAPTCHA
            manual di bawah untuk membuka dasbor admin.
          </div>

          {renderManualCaptchaBox()}

          <button
            type="submit"
            disabled={submitting || lockSecondsLeft > 0}
            className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#163B2C] text-[#FAF8F3] text-sm font-medium hover:bg-[#1F4E3B] disabled:opacity-60 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4 text-[#E6C56B]" />
            {submitting ? 'Memverifikasi...' : 'Verifikasi & Masuk Dasbor'}
          </button>

          <button
            type="button"
            disabled={submitting}
            onClick={handleLogout}
            className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-[#D4CBB8] text-[#163B2C] text-xs font-medium hover:bg-[#F3EFE6] cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Keluar & Ganti Akun
          </button>
        </form>
      ) : user && !isVerifiedAdmin ? (
        <div className="space-y-4">
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs sm:text-sm text-amber-900 leading-relaxed space-y-2">
            {!user.emailVerified ? (
              <p>
                Akun <strong>{user.email}</strong> belum terverifikasi. Demi keamanan data toko,
                verifikasi email diperlukan sebelum membuka dasbor admin.
              </p>
            ) : (
              <p>
                Akun <strong>{user.email}</strong> tidak memiliki otorisasi admin.
              </p>
            )}
          </div>

          {!user.emailVerified && (
            <button
              type="button"
              disabled={submitting}
              onClick={handleResendVerification}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-[#163B2C] text-[#163B2C] text-sm font-medium hover:bg-[#F3EFE6] cursor-pointer"
            >
              <Mail className="w-4 h-4 text-[#A88022]" />
              Kirim Email Verifikasi
            </button>
          )}

          <button
            type="button"
            disabled={submitting}
            onClick={handleLogout}
            className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#163B2C] text-[#FAF8F3] text-sm font-medium hover:bg-[#1F4E3B] cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Keluar & Ganti Akun
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <form onSubmit={handleEmailSubmit} className="space-y-3.5">
            <div>
              <label
                htmlFor={`admin-email-${mode}`}
                className="block text-xs font-medium text-[#4A5D53] mb-1"
              >
                Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#596D62] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id={`admin-email-${mode}`}
                  type="email"
                  required
                  autoComplete="email"
                  disabled={lockSecondsLeft > 0}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Masukkan Email"
                  className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl border border-[#D4CBB8] bg-[#FAF8F3] text-sm text-[#15241D] focus:outline-none focus:border-[#163B2C] focus:bg-white transition-colors"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor={`admin-password-${mode}`}
                className="block text-xs font-medium text-[#4A5D53] mb-1"
              >
                Kata Sandi
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#596D62] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id={`admin-password-${mode}`}
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  disabled={lockSecondsLeft > 0}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi"
                  className="w-full min-h-[44px] pl-10 pr-11 py-2 rounded-xl border border-[#D4CBB8] bg-[#FAF8F3] text-sm text-[#15241D] focus:outline-none focus:border-[#163B2C] focus:bg-white transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                  title={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-[#596D62] hover:text-[#163B2C] hover:bg-[#ECE6D8] cursor-pointer transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {renderManualCaptchaBox()}

            <button
              type="submit"
              disabled={submitting || lockSecondsLeft > 0}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#163B2C] text-[#FAF8F3] text-sm font-medium hover:bg-[#1F4E3B] active:scale-[0.98] disabled:opacity-60 transition-all cursor-pointer"
            >
              <LogIn className="w-4 h-4 text-[#E6C56B]" />
              {submitting ? 'Memverifikasi...' : 'Submit'}
            </button>
          </form>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-[#E6DFD0]" />
            <span className="shrink mx-3 text-[11px] font-medium text-[#7A8A80]">atau</span>
            <div className="flex-grow border-t border-[#E6DFD0]" />
          </div>

          <button
            type="button"
            disabled={submitting || lockSecondsLeft > 0}
            onClick={handleGoogleLogin}
            className="w-full min-h-[46px] inline-flex items-center justify-center gap-2.5 px-5 py-3 rounded-xl border border-[#D4CBB8] bg-[#FAF8F3] text-[#163B2C] text-sm font-medium hover:bg-[#F3EFE6] active:scale-[0.98] disabled:opacity-60 transition-all cursor-pointer"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            Masuk dengan Google
          </button>
        </div>
      )}
    </div>
  );

  if (mode === 'modal') {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Form Login Admin"
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0D251B]/60 backdrop-blur-xs overflow-y-auto"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onClose?.();
          }
        }}
      >
        {card}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F3] flex flex-col justify-center items-center p-6">
      {card}
    </div>
  );
};
