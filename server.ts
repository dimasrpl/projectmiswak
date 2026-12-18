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

const SERVER_ADMIN_EMAILS = new Set(
  (process.env.ADMIN_EMAIL || 'dimasfajarnaufal@gmail.com')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
);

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
    | 'unauthorized_account'
    | 'unverified_email'
    | 'rate_limited'
    | 'session_expired'
    | 'admin_logout';
  method: 'email' | 'google' | 'session';
  maskedEmail: string;
  ip: string;
  detail: string;
}

const attemptTrackers = new Map<string, AttemptTracker>();
const revokedTokenHashes = new Map<string, number>();
const verifiedLoginSessions = new Map<string, number>();
const securityEvents: SecurityAuditEvent[] = [];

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

  // Login attempt status and brute-force monitoring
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

  // Server-side Admin Session Verification (Firebase verifyIdToken + Custom Claims / Server Allowlist)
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
      };
      const mode = body.mode === 'login' ? 'login' : 'refresh';
      const method = body.method === 'google' ? 'google' : 'email';
      const nowSec = Math.floor(Date.now() / 1000);
      const authTimeSec = decoded.auth_time || nowSec;
      const sessionExpiresAtMs = (authTimeSec + MAX_SESSION_AGE_SECONDS) * 1000;
      const sessionKey = `${decoded.uid}:${authTimeSec}`;

      if (mode === 'login') {
        const lock = getLockStatus(ip);
        if (lock.locked) {
          res.status(429).json({
            authorized: false,
            code: 'RATE_LIMITED',
            error: `Terlalu banyak percobaan gagal. Coba lagi dalam ${Math.ceil(lock.retryAfterSeconds / 60)} menit.`,
            retryAfterSeconds: lock.retryAfterSeconds,
          });
          return;
        }
      }

      verifiedLoginSessions.set(sessionKey, sessionExpiresAtMs);
      if (mode === 'login') {
        attemptTrackers.delete(ip);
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

  // Protected Admin Security Monitoring Logs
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
          code: 'SESSION_NOT_VERIFIED',
          error: 'Sesi admin belum diverifikasi.',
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

  // Secure Logout (Revoke active Bearer token in server revocation cache)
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

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint tidak ditemukan.' });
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
