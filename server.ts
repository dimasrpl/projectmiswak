import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MAX_SESSION_AGE_SECONDS = 2 * 60 * 60; // 2 hours
const CAPTCHA_TTL_MS = 5 * 60 * 1000; // 5 minutes
const HUMAN_GATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes
const MAX_FAILED_ATTEMPTS = 5;
const allowedOrigins = new Set(
  (process.env.ALLOWED_ORIGINS || 'https://dimasrpl.github.io,http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
);

interface FirebaseAppletConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): FirebaseAppletConfig {
  const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    throw new Error('firebase-applet-config.json not found.');
  }
  const raw = fs.readFileSync(configPath, 'utf8');
  return JSON.parse(raw) as FirebaseAppletConfig;
}

const firebaseConfig = loadFirebaseConfig();
if (!firebaseConfig.projectId || firebaseConfig.projectId === 'remixed-project-id') {
  throw new Error('Invalid or unprovisioned Firebase projectId in firebase-applet-config.json.');
}

// Initialize Firebase Admin SDK with only projectId for verifyIdToken() (requires no IAM).
const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const SERVER_ADMIN_EMAILS = new Set(
  (process.env.ADMIN_EMAIL || 'dimasfajarnaufal@gmail.com')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
);

interface CaptchaChallenge {
  answer: string;
  ip: string;
  expiresAt: number;
  attempts: number;
  used: boolean;
}

interface AttemptTracker {
  failures: number;
  firstFailureAt: number;
  lockedUntil: number;
}

export interface SecurityAuditEvent {
  id: string;
  timestamp: string;
  outcome:
    | 'login_success'
    | 'login_failed'
    | 'captcha_failed'
    | 'bot_honeypot_blocked'
    | 'unauthorized_account'
    | 'unverified_email'
    | 'rate_limited'
    | 'session_expired'
    | 'admin_logout';
  method: 'email' | 'google' | 'captcha' | 'session';
  maskedEmail: string;
  ip: string;
  detail: string;
}

const captchaChallenges = new Map<string, CaptchaChallenge>();
const usedHumanGateNonces = new Map<string, number>();
const attemptTrackers = new Map<string, AttemptTracker>();
const revokedTokenHashes = new Map<string, number>();
const verifiedLoginSessions = new Map<string, number>();
const securityEvents: SecurityAuditEvent[] = [];

const CAPTCHA_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function maskEmail(email: string | undefined | null): string {
  if (!email || typeof email !== 'string') return '-';
  const clean = email.trim().toLowerCase();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 1) return '***';
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx);
  return `${local.slice(0, 2)}***${domain}`;
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function recordSecurityEvent(event: Omit<SecurityAuditEvent, 'id' | 'timestamp'>): void {
  securityEvents.unshift({
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    ...event,
  });
  if (securityEvents.length > 100) {
    securityEvents.length = 100;
  }
}

function pruneExpiredMaps(): void {
  const now = Date.now();
  for (const [id, ch] of captchaChallenges.entries()) {
    if (ch.expiresAt <= now || ch.used) {
      captchaChallenges.delete(id);
    }
  }
  for (const [nonce, exp] of usedHumanGateNonces.entries()) {
    if (exp <= now) {
      usedHumanGateNonces.delete(nonce);
    }
  }
  for (const [hash, exp] of revokedTokenHashes.entries()) {
    if (exp <= now) {
      revokedTokenHashes.delete(hash);
    }
  }
  for (const [sessionKey, exp] of verifiedLoginSessions.entries()) {
    if (exp <= now) {
      verifiedLoginSessions.delete(sessionKey);
    }
  }
  for (const [key, tracker] of attemptTrackers.entries()) {
    if (
      tracker.lockedUntil <= now &&
      now - tracker.firstFailureAt > ATTEMPT_WINDOW_MS
    ) {
      attemptTrackers.delete(key);
    }
  }
}

function getLockStatus(ip: string): {
  locked: boolean;
  retryAfterSeconds: number;
  remainingAttempts: number;
} {
  const now = Date.now();
  const tracker = attemptTrackers.get(ip);
  if (!tracker) {
    return { locked: false, retryAfterSeconds: 0, remainingAttempts: MAX_FAILED_ATTEMPTS };
  }
  if (tracker.lockedUntil > now) {
    return {
      locked: true,
      retryAfterSeconds: Math.ceil((tracker.lockedUntil - now) / 1000),
      remainingAttempts: 0,
    };
  }
  if (now - tracker.firstFailureAt > ATTEMPT_WINDOW_MS) {
    attemptTrackers.delete(ip);
    return { locked: false, retryAfterSeconds: 0, remainingAttempts: MAX_FAILED_ATTEMPTS };
  }
  return {
    locked: false,
    retryAfterSeconds: 0,
    remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - tracker.failures),
  };
}

function recordFailureForIp(ip: string): {
  locked: boolean;
  retryAfterSeconds: number;
  remainingAttempts: number;
} {
  const now = Date.now();
  const current = attemptTrackers.get(ip);
  if (!current || now - current.firstFailureAt > ATTEMPT_WINDOW_MS) {
    const next: AttemptTracker = {
      failures: 1,
      firstFailureAt: now,
      lockedUntil: 0,
    };
    attemptTrackers.set(ip, next);
    return {
      locked: false,
      retryAfterSeconds: 0,
      remainingAttempts: MAX_FAILED_ATTEMPTS - 1,
    };
  }

  current.failures += 1;
  if (current.failures >= MAX_FAILED_ATTEMPTS) {
    current.lockedUntil = now + LOCKOUT_DURATION_MS;
    return {
      locked: true,
      retryAfterSeconds: Math.ceil(LOCKOUT_DURATION_MS / 1000),
      remainingAttempts: 0,
    };
  }

  return {
    locked: false,
    retryAfterSeconds: 0,
    remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - current.failures),
  };
}

function generateCaptchaAnswer(length = 5): string {
  let result = '';
  for (let i = 0; i < length; i += 1) {
    result += CAPTCHA_CHARS[crypto.randomInt(0, CAPTCHA_CHARS.length)];
  }
  return result;
}

function renderCaptchaSvg(code: string): string {
  const width = 200;
  const height = 64;
  const lines: string[] = [];
  for (let i = 0; i < 6; i += 1) {
    const x1 = crypto.randomInt(0, 40);
    const y1 = crypto.randomInt(8, height - 8);
    const cx = crypto.randomInt(60, 140);
    const cy = crypto.randomInt(5, height - 5);
    const x2 = crypto.randomInt(width - 45, width);
    const y2 = crypto.randomInt(8, height - 8);
    const color = i % 2 === 0 ? '#A88022' : '#4A5D53';
    lines.push(
      `<path d="M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}" stroke="${color}" stroke-opacity="0.45" stroke-width="1.6" fill="none" />`,
    );
  }

  const dots: string[] = [];
  for (let i = 0; i < 28; i += 1) {
    const cx = crypto.randomInt(6, width - 6);
    const cy = crypto.randomInt(6, height - 6);
    const r = (crypto.randomInt(8, 18) / 10).toFixed(1);
    dots.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="#163B2C" fill-opacity="0.22" />`);
  }

  const chars = code.split('').map((ch, idx) => {
    const x = 24 + idx * 34 + crypto.randomInt(-3, 4);
    const y = 42 + crypto.randomInt(-5, 6);
    const angle = crypto.randomInt(-22, 23);
    const fill = idx % 2 === 0 ? '#163B2C' : '#0F2A1F';
    return `<text x="${x}" y="${y}" font-family="ui-monospace, Menlo, Monaco, monospace" font-size="28" font-weight="700" fill="${fill}" transform="rotate(${angle} ${x} ${y})">${ch}</text>`;
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Kode verifikasi keamanan">${[
    '<rect width="100%" height="100%" rx="12" fill="#FAF8F3" />',
    ...lines,
    ...dots,
    ...chars,
  ].join('')}</svg>`;
}

function signHumanGateToken(ip: string): { token: string; expiresAt: number } {
  const nonce = crypto.randomBytes(16).toString('hex');
  const expiresAt = Date.now() + HUMAN_GATE_TTL_MS;
  const payload = Buffer.from(
    JSON.stringify({ nonce, ip, exp: expiresAt }),
    'utf8',
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt };
}

function verifyAndConsumeHumanGateToken(token: string, ip: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      nonce?: string;
      ip?: string;
      exp?: number;
    };
    if (
      typeof parsed.nonce !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return false;
    }
    if (parsed.ip !== ip) {
      return false;
    }
    if (usedHumanGateNonces.has(parsed.nonce)) {
      return false;
    }
    usedHumanGateNonces.set(parsed.nonce, parsed.exp);
    return true;
  } catch {
    return false;
  }
}

function isDecodedTokenAuthorizedAdmin(decoded: DecodedIdToken): boolean {
  if (!decoded.email_verified) {
    return false;
  }
  const hasCustomAdminClaim =
    decoded.admin === true || decoded.role === 'admin';
  const email = typeof decoded.email === 'string' ? decoded.email.toLowerCase() : '';
  const hasAllowedAdminEmail = Boolean(email && SERVER_ADMIN_EMAILS.has(email));
  return hasCustomAdminClaim || hasAllowedAdminEmail;
}

interface VerifiedRequest extends Request {
  adminToken?: DecodedIdToken;
  rawBearerToken?: string;
}

async function verifyAdminBearerToken(
  req: VerifiedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      authorized: false,
      code: 'MISSING_TOKEN',
      error: 'Token autentikasi admin tidak ditemukan.',
    });
    return;
  }

  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    res.status(401).json({
      authorized: false,
      code: 'MISSING_TOKEN',
      error: 'Token autentikasi admin kosong.',
    });
    return;
  }

  const tokenHash = hashToken(idToken);
  const revokedExp = revokedTokenHashes.get(tokenHash);
  if (revokedExp && revokedExp > Date.now()) {
    res.status(401).json({
      authorized: false,
      code: 'TOKEN_REVOKED',
      error: 'Sesi sudah keluar. Silakan login kembali.',
    });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    const ip = getClientIp(req);
    const nowSec = Math.floor(Date.now() / 1000);
    const authAgeSec = nowSec - (decoded.auth_time || nowSec);

    if (authAgeSec > MAX_SESSION_AGE_SECONDS) {
      recordSecurityEvent({
        outcome: 'session_expired',
        method: 'session',
        maskedEmail: maskEmail(decoded.email),
        ip,
        detail: 'Sesi admin melewati batas waktu maksimum 2 jam.',
      });
      res.status(401).json({
        authorized: false,
        code: 'SESSION_EXPIRED',
        error: 'Sesi login telah kedaluwarsa. Silakan masuk kembali.',
      });
      return;
    }

    if (!decoded.email_verified) {
      recordSecurityEvent({
        outcome: 'unverified_email',
        method: 'session',
        maskedEmail: maskEmail(decoded.email),
        ip,
        detail: 'Percobaan akses admin dengan email belum terverifikasi.',
      });
      res.status(403).json({
        authorized: false,
        code: 'EMAIL_NOT_VERIFIED',
        error: 'Email akun belum terverifikasi.',
      });
      return;
    }

    if (!isDecodedTokenAuthorizedAdmin(decoded)) {
      recordSecurityEvent({
        outcome: 'unauthorized_account',
        method: 'session',
        maskedEmail: maskEmail(decoded.email),
        ip,
        detail: 'Akun terautentikasi tetapi tidak memiliki otorisasi admin.',
      });
      res.status(403).json({
        authorized: false,
        code: 'NOT_ADMIN',
        error: 'Akun ini tidak memiliki izin akses administrator.',
      });
      return;
    }

    req.adminToken = decoded;
    req.rawBearerToken = idToken;
    next();
  } catch {
    res.status(401).json({
      authorized: false,
      code: 'INVALID_TOKEN',
      error: 'Token sesi tidak valid atau kedaluwarsa.',
    });
  }
}

export async function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Max-Age', '600');
      res.setHeader('Vary', 'Origin');
    } else if (origin) {
      res.status(403).json({ error: 'Origin tidak diizinkan.' });
      return;
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });
  app.use(express.json({ limit: '32kb' }));

  // Defensive security headers (compatible with AI Studio iframe preview)
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=()',
    );
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    }
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok' });
  });

  // 1. Issue Manual CAPTCHA challenge
  app.get('/api/auth/captcha', (req: Request, res: Response) => {
    pruneExpiredMaps();
    const ip = getClientIp(req);
    const lock = getLockStatus(ip);
    if (lock.locked) {
      res.status(429).json({
        error: `Terlalu banyak percobaan gagal. Coba lagi dalam ${Math.ceil(lock.retryAfterSeconds / 60)} menit.`,
        locked: true,
        retryAfterSeconds: lock.retryAfterSeconds,
      });
      return;
    }

    if (captchaChallenges.size >= 1000) {
      const oldestKey = captchaChallenges.keys().next().value;
      if (oldestKey) captchaChallenges.delete(oldestKey);
    }

    const challengeId = crypto.randomBytes(16).toString('hex');
    const answer = generateCaptchaAnswer(5);
    const expiresAt = Date.now() + CAPTCHA_TTL_MS;

    captchaChallenges.set(challengeId, {
      answer,
      ip,
      expiresAt,
      attempts: 0,
      used: false,
    });

    res.json({
      challengeId,
      imageUrl: `/api/auth/captcha/image?id=${encodeURIComponent(challengeId)}`,
      expiresAt,
    });
  });

  // 2. Serve SVG CAPTCHA image (no answer leaked in DOM/JSON)
  app.get('/api/auth/captcha/image', (req: Request, res: Response) => {
    const id = typeof req.query.id === 'string' ? req.query.id : '';
    const challenge = captchaChallenges.get(id);
    if (!challenge || challenge.used || challenge.expiresAt <= Date.now()) {
      res.status(404).type('text/plain').send('Challenge expired');
      return;
    }
    const svg = renderCaptchaSvg(challenge.answer);
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.send(svg);
  });

  // 3. Verify Manual CAPTCHA + honeypot -> issue single-use humanGateToken
  app.post('/api/auth/captcha/verify', (req: Request, res: Response) => {
    pruneExpiredMaps();
    const ip = getClientIp(req);
    const lock = getLockStatus(ip);
    if (lock.locked) {
      res.status(429).json({
        verified: false,
        locked: true,
        retryAfterSeconds: lock.retryAfterSeconds,
        error: `Terlalu banyak percobaan gagal. Tunggu ${Math.ceil(lock.retryAfterSeconds / 60)} menit sebelum mencoba lagi.`,
      });
      return;
    }

    const body = (req.body ?? {}) as {
      challengeId?: unknown;
      answer?: unknown;
      honeypot?: unknown;
    };

    if (typeof body.honeypot === 'string' && body.honeypot.trim().length > 0) {
      const updatedLock = recordFailureForIp(ip);
      recordSecurityEvent({
        outcome: 'bot_honeypot_blocked',
        method: 'captcha',
        maskedEmail: '-',
        ip,
        detail: 'Pengiriman otomatis terdeteksi melalui field perangkap bot.',
      });
      res.status(403).json({
        verified: false,
        locked: updatedLock.locked,
        retryAfterSeconds: updatedLock.retryAfterSeconds,
        error: 'Verifikasi manusia ditolak.',
      });
      return;
    }

    const challengeId = typeof body.challengeId === 'string' ? body.challengeId.trim() : '';
    const rawAnswer = typeof body.answer === 'string' ? body.answer.trim().toUpperCase() : '';
    const challenge = captchaChallenges.get(challengeId);

    if (!challenge || challenge.used || challenge.expiresAt <= Date.now()) {
      res.status(400).json({
        verified: false,
        expired: true,
        error: 'Kode CAPTCHA sudah kedaluwarsa. Silakan muat ulang kode baru.',
      });
      return;
    }

    if (!rawAnswer || rawAnswer.length < 4 || rawAnswer.length > 10) {
      res.status(400).json({
        verified: false,
        error: 'Masukkan 5 karakter kode CAPTCHA yang terlihat pada gambar.',
      });
      return;
    }

    challenge.attempts += 1;
    const expectedBuf = Buffer.from(challenge.answer, 'utf8');
    const actualBuf = Buffer.from(rawAnswer, 'utf8');
    const matched =
      expectedBuf.length === actualBuf.length &&
      crypto.timingSafeEqual(expectedBuf, actualBuf);

    if (!matched) {
      const updatedLock = recordFailureForIp(ip);
      if (challenge.attempts >= 3) {
        challenge.used = true;
      }
      recordSecurityEvent({
        outcome: 'captcha_failed',
        method: 'captcha',
        maskedEmail: '-',
        ip,
        detail: `Kode CAPTCHA tidak cocok (sisa percobaan: ${updatedLock.remainingAttempts}).`,
      });
      res.status(updatedLock.locked ? 429 : 400).json({
        verified: false,
        locked: updatedLock.locked,
        retryAfterSeconds: updatedLock.retryAfterSeconds,
        remainingAttempts: updatedLock.remainingAttempts,
        expired: challenge.used,
        error: updatedLock.locked
          ? 'Terlalu banyak percobaan salah. Akses login dikunci sementara selama 15 menit.'
          : 'Kode CAPTCHA tidak sesuai. Silakan periksa kembali.',
      });
      return;
    }

    challenge.used = true;
    const gate = signHumanGateToken(ip);
    res.json({
      verified: true,
      humanGateToken: gate.token,
      expiresAt: gate.expiresAt,
    });
  });

  // 4. Login Attempt Status & Brute-Force Monitoring
  app.get('/api/auth/attempt-status', (req: Request, res: Response) => {
    pruneExpiredMaps();
    const ip = getClientIp(req);
    res.json(getLockStatus(ip));
  });

  app.post('/api/auth/login-attempt', (req: Request, res: Response) => {
    pruneExpiredMaps();
    const ip = getClientIp(req);
    const body = (req.body ?? {}) as {
      email?: unknown;
      outcome?: unknown;
      method?: unknown;
      reason?: unknown;
    };

    const email = typeof body.email === 'string' ? body.email : '';
    const method = body.method === 'google' ? 'google' : 'email';
    const rawReason = typeof body.reason === 'string' ? body.reason.slice(0, 120) : '';
    const outcome =
      body.outcome === 'unauthorized_account' ||
      body.outcome === 'unverified_email' ||
      body.outcome === 'login_failed'
        ? body.outcome
        : 'login_failed';

    const updatedLock = recordFailureForIp(ip);
    recordSecurityEvent({
      outcome: updatedLock.locked ? 'rate_limited' : outcome,
      method,
      maskedEmail: maskEmail(email),
      ip,
      detail: rawReason || 'Percobaan login admin ditolak.',
    });

    res.status(updatedLock.locked ? 429 : 200).json(updatedLock);
  });

  // 5. Server-side Admin Session Verification (Firebase verifyIdToken + Custom Claims / Server Allowlist)
  app.post(
    '/api/admin/verify-session',
    verifyAdminBearerToken,
    (req: VerifiedRequest, res: Response) => {
      pruneExpiredMaps();
      const decoded = req.adminToken!;
      const ip = getClientIp(req);
      const body = (req.body ?? {}) as {
        mode?: unknown;
        method?: unknown;
        humanGateToken?: unknown;
      };
      const mode = body.mode === 'login' ? 'login' : 'refresh';
      const method = body.method === 'google' ? 'google' : 'email';
      const nowSec = Math.floor(Date.now() / 1000);
      const authTimeSec = decoded.auth_time || nowSec;
      const sessionExpiresAtMs = (authTimeSec + MAX_SESSION_AGE_SECONDS) * 1000;
      const sessionKey = `${decoded.uid}:${authTimeSec}`;

      if (mode === 'login') {
        const gateToken =
          typeof body.humanGateToken === 'string' ? body.humanGateToken.trim() : '';
        if (!gateToken || !verifyAndConsumeHumanGateToken(gateToken, ip)) {
          recordSecurityEvent({
            outcome: 'captcha_failed',
            method,
            maskedEmail: maskEmail(decoded.email),
            ip,
            detail: 'Login tanpa token verifikasi manusia (CAPTCHA) yang valid ditolak.',
          });
          res.status(403).json({
            authorized: false,
            code: 'CAPTCHA_REQUIRED',
            error: 'Verifikasi CAPTCHA manusia diperlukan sebelum membuka dasbor admin.',
          });
          return;
        }

        // Clear failure counter and register CAPTCHA-verified session on server
        attemptTrackers.delete(ip);
        verifiedLoginSessions.set(sessionKey, sessionExpiresAtMs);
        recordSecurityEvent({
          outcome: 'login_success',
          method,
          maskedEmail: maskEmail(decoded.email),
          ip,
          detail:
            decoded.admin === true || decoded.role === 'admin'
              ? 'Login admin berhasil (Custom Claim terverifikasi).'
              : 'Login admin berhasil (sesi server terverifikasi).',
        });
      } else {
        const existingExp = verifiedLoginSessions.get(sessionKey);
        if (!existingExp || existingExp <= Date.now()) {
          res.status(403).json({
            authorized: false,
            code: 'CAPTCHA_REQUIRED',
            error: 'Sesi memerlukan verifikasi CAPTCHA manusia terlebih dahulu.',
          });
          return;
        }
      }

      res.json({
        authorized: true,
        uid: decoded.uid,
        email: decoded.email ?? null,
        hasCustomClaim: decoded.admin === true || decoded.role === 'admin',
        sessionExpiresAt: sessionExpiresAtMs,
      });
    },
  );

  // 6. Protected Admin Security Monitoring Logs
  app.get(
    '/api/admin/security-logs',
    verifyAdminBearerToken,
    (req: VerifiedRequest, res: Response) => {
      pruneExpiredMaps();
      const decoded = req.adminToken!;
      const authTimeSec = decoded.auth_time || Math.floor(Date.now() / 1000);
      const sessionKey = `${decoded.uid}:${authTimeSec}`;
      const existingExp = verifiedLoginSessions.get(sessionKey);
      if (!existingExp || existingExp <= Date.now()) {
        res.status(403).json({
          authorized: false,
          code: 'CAPTCHA_REQUIRED',
          error: 'Verifikasi CAPTCHA manusia diperlukan untuk mengakses log keamanan.',
        });
        return;
      }

      const activeLockouts = Array.from(attemptTrackers.values()).filter(
        (t) => t.lockedUntil > Date.now(),
      ).length;
      res.json({
        events: securityEvents.slice(0, 25),
        activeLockouts,
      });
    },
  );

  // 7. Secure Logout (Revoke active Bearer token in server revocation cache)
  app.post('/api/admin/logout', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    const ip = getClientIp(req);
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const idToken = authHeader.slice(7).trim();
      if (idToken) {
        try {
          const decoded = await adminAuth.verifyIdToken(idToken);
          const expMs = (decoded.exp || Math.floor(Date.now() / 1000) + 3600) * 1000;
          revokedTokenHashes.set(hashToken(idToken), expMs);
          if (decoded.auth_time) {
            verifiedLoginSessions.delete(`${decoded.uid}:${decoded.auth_time}`);
          }
          recordSecurityEvent({
            outcome: 'admin_logout',
            method: 'session',
            maskedEmail: maskEmail(decoded.email),
            ip,
            detail: 'Admin keluar secara aman dan token sesi dicabut dari server.',
          });
        } catch {
          // Ignore invalid/already-expired token during logout
        }
      }
    }
    res.json({ ok: true });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isDirectExecution) {
  createApp()
    .then((app) => {
      app.listen(PORT, '0.0.0.0', () => {
        console.log(`Server listening on http://0.0.0.0:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });
}
