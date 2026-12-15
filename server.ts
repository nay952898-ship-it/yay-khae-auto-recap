import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type, createPartFromUri } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MAX_DAILY_EXPORTS = 20;
const DATA_DIR = path.resolve(__dirname, '.data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

interface StoredUser {
  id: string;
  username: string;
  displayName: string;
  contact: string;
  passwordHash: string;
  passwordSalt: string;
  role: 'user' | 'admin';
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  dailyExports: number;
  lastExportDate: string;
  exportCredits: number;
  createdAt: string;
  note?: string;
}

interface StoreData {
  sessionSecret: string;
  users: StoredUser[];
}

function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashPassword(password, salt), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function ensureStore(): StoreData {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as StoreData;
      if (parsed && Array.isArray(parsed.users) && parsed.sessionSecret) {
        return parsed;
      }
    } catch {
      // Fall through to reinitialize store
    }
  }

  const adminSalt = crypto.randomBytes(16).toString('hex');
  const adminPasscode = process.env.ADMIN_PASSCODE || 'yaykhe2026';
  const initialData: StoreData = {
    sessionSecret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
    users: [
      {
        id: 'admin-root',
        username: 'admin',
        displayName: 'စနစ်စီမံသူ (Admin)',
        contact: 'nay952898@gmail.com',
        passwordSalt: adminSalt,
        passwordHash: hashPassword(adminPasscode, adminSalt),
        role: 'admin',
        status: 'approved',
        dailyExports: 0,
        lastExportDate: getTodayDateString(),
        exportCredits: 0,
        createdAt: new Date().toISOString(),
        note: 'Primary administrator',
      },
    ],
  };
  fs.writeFileSync(STORE_PATH, JSON.stringify(initialData, null, 2), 'utf-8');
  return initialData;
}

let store: StoreData = ensureStore();

function saveStore(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf-8');
}

function sanitizeUser(u: StoredUser) {
  const today = getTodayDateString();
  const dailyExports = u.lastExportDate === today ? u.dailyExports : 0;
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    contact: u.contact,
    role: u.role,
    status: u.status,
    dailyExports,
    lastExportDate: today,
    exportCredits: u.exportCredits,
    createdAt: u.createdAt,
    note: u.note,
  };
}

function createSessionToken(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, iat: Date.now() }),
    'utf-8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', store.sessionSecret)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string | undefined): StoredUser | null {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', store.sessionSecret)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      uid: string;
    };
    const user = store.users.find((u) => u.id === parsed.uid);
    return user || null;
  } catch {
    return null;
  }
}

interface AuthedRequest extends Request {
  authUser?: StoredUser;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
  const user = verifySessionToken(token);
  if (!user) {
    res.status(401).json({ error: 'အကောင့် ဝင်ရောက်ရန် လိုအပ်ပါသည်။' });
    return;
  }
  if (user.status !== 'approved') {
    res.status(403).json({ error: 'သင့်အကောင့်ကို Admin မှ ခွင့်ပြုထားခြင်း မရှိသေးပါ။' });
    return;
  }
  req.authUser = user;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (req.authUser?.role !== 'admin') {
      res.status(403).json({ error: 'Admin ခွင့်ပြုချက် လိုအပ်ပါသည်။' });
      return;
    }
    next();
  });
}

function resolveGeminiKey(req: Request): string {
  const headerKey = req.headers['x-gemini-api-key'];
  if (typeof headerKey === 'string' && headerKey.trim().length > 10) {
    return headerKey.trim();
  }
  return (process.env.GEMINI_API_KEY || '').trim();
}

const VOICE_MAP: Record<
  string,
  { voiceName: 'Charon' | 'Kore' | 'Zephyr' | 'Puck' | 'Fenrir'; style: string }
> = {
  ko_arkar: {
    voiceName: 'Charon',
    style: 'Calm, clear, natural male Burmese conversational dubbing voice',
  },
  ma_eichaw: {
    voiceName: 'Kore',
    style: 'Warm, friendly, natural female Burmese conversational dubbing voice',
  },
  ma_thetsu: {
    voiceName: 'Zephyr',
    style: 'Bright, energetic, crisp female Burmese dubbing voice',
  },
  ma_yunwadi: {
    voiceName: 'Kore',
    style: 'Expressive, emotional, dramatic female Burmese movie dialogue dubbing voice',
  },
  ma_myulay: {
    voiceName: 'Puck',
    style: 'Soft, youthful, gentle Burmese conversational voice',
  },
};

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('API key not valid') || raw.includes('400')) {
    return {
      status: 400,
      message: 'Gemini API Key မမှန်ကန်ပါ။ ကျေးဇူးပြု၍ "🔑 API Key ထည့်ရန်" တွင် Key အသစ် ပြန်စစ်ဆေးပါ။',
    };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'Gemini API ခွင့်ပြုချက် မရရှိပါ။ API Key ကို စစ်ဆေးပါ။',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Gemini API အသုံးပြုမှု ကန့်သတ်ချက် ပြည့်သွားပါသည်။ ခေတ္တစောင့်ပြီး ထပ်စမ်းပါ။',
    };
  }
  return {
    status: 500,
    message: `Gemini API ချိတ်ဆက်မှု အမှား: ${raw.slice(0, 180)}`,
  };
}

const MAX_MEDIA_UPLOAD_BYTES = 250 * 1024 * 1024; // 250MB streaming limit

interface PendingUpload {
  tmpPath: string;
  mimeType: string;
  userId: string;
  sizeBytes: number;
  createdAt: number;
}

const pendingUploads = new Map<string, PendingUpload>();

function cleanupExpiredUploads(): void {
  const cutoff = Date.now() - 30 * 60 * 1000; // 30 minutes
  for (const [id, entry] of pendingUploads.entries()) {
    if (entry.createdAt < cutoff) {
      pendingUploads.delete(id);
      fs.promises.unlink(entry.tmpPath).catch(() => {});
    }
  }
}

function normalizeMediaMimeType(rawHeader: string | undefined): string {
  const base = (rawHeader || 'video/mp4').split(';')[0].trim().toLowerCase();
  if (base.startsWith('video/') || base.startsWith('audio/')) {
    return base;
  }
  return 'video/mp4';
}

function extensionForMime(mimeType: string): string {
  if (mimeType.includes('webm')) return '.webm';
  if (mimeType.includes('wav')) return '.wav';
  if (mimeType.includes('mpeg') || mimeType.includes('mp3')) return '.mp3';
  if (mimeType.includes('ogg')) return '.ogg';
  if (mimeType.includes('quicktime') || mimeType.includes('mov')) return '.mov';
  return '.mp4';
}

async function streamRequestToTempFile(
  req: Request
): Promise<{ tmpPath: string; mimeType: string; sizeBytes: number }> {
  const mimeType = normalizeMediaMimeType(
    typeof req.headers['content-type'] === 'string' ? req.headers['content-type'] : undefined
  );
  const tmpPath = path.join(
    os.tmpdir(),
    `yaykhe-media-${crypto.randomUUID()}${extensionForMime(mimeType)}`
  );

  let sizeBytes = 0;
  let aborted = false;

  await new Promise<void>((resolve, reject) => {
    const out = fs.createWriteStream(tmpPath);

    const fail = (err: Error) => {
      if (aborted) return;
      aborted = true;
      out.destroy();
      fs.promises.unlink(tmpPath).catch(() => {});
      reject(err);
    };

    req.on('data', (chunk: Buffer) => {
      if (aborted) return;
      sizeBytes += chunk.length;
      if (sizeBytes > MAX_MEDIA_UPLOAD_BYTES) {
        fail(new Error('ဖိုင်အရွယ်အစား 250MB ထက် ကျော်လွန်နေပါသည်။'));
        return;
      }
      if (!out.write(chunk)) {
        req.pause();
        out.once('drain', () => req.resume());
      }
    });

    req.on('end', () => {
      if (!aborted) out.end();
    });

    req.on('error', (err) => fail(err));
    out.on('error', (err) => fail(err));
    out.on('finish', () => {
      if (!aborted) resolve();
    });
  });

  if (sizeBytes === 0) {
    await fs.promises.unlink(tmpPath).catch(() => {});
    throw new Error('ဗီဒီယိုဖိုင် မပြည့်စုံပါ။');
  }

  return { tmpPath, mimeType, sizeBytes };
}

async function uploadToGeminiFilesAndWait(
  ai: GoogleGenAI,
  tmpPath: string,
  mimeType: string
): Promise<{ uri: string; mimeType: string; name: string }> {
  const uploaded = await ai.files.upload({
    file: tmpPath,
    config: { mimeType },
  });

  if (!uploaded.name) {
    throw new Error('Gemini Files API သို့ ဖိုင်တင်မှု မအောင်မြင်ပါ။');
  }

  let current = uploaded;
  const maxAttempts = 60; // up to ~90 seconds for video processing
  for (let i = 0; i < maxAttempts; i++) {
    if (current.state === 'ACTIVE') break;
    if (current.state === 'FAILED') {
      throw new Error('Gemini Files API မှ ဗီဒီယိုဖိုင်ကို စီမံဆောင်ရွက်၍ မရပါ။');
    }
    await new Promise((r) => setTimeout(r, 1500));
    current = await ai.files.get({ name: uploaded.name });
  }

  if (current.state !== 'ACTIVE' || !current.uri) {
    throw new Error('Gemini Files API ဗီဒီယို စီမံမှု အချိန်ကျော်လွန်သွားပါသည်။ ထပ်မံကြိုးစားပါ။');
  }

  return {
    uri: current.uri,
    mimeType: current.mimeType || mimeType,
    name: current.name || uploaded.name,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '45mb' }));

  // Auth: Login
  app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'အကောင့်အမည်နှင့် စကားဝှက် ထည့်သွင်းပါ။' });
      return;
    }
    const normalized = username.trim().toLowerCase();
    const user = store.users.find(
      (u) =>
        u.username.toLowerCase() === normalized ||
        u.contact.toLowerCase() === normalized
    );
    if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
      res.status(401).json({ error: 'အကောင့်အမည် သို့မဟုတ် စကားဝှက် မှားယွင်းနေပါသည်။' });
      return;
    }
    if (user.status === 'pending') {
      res.status(403).json({
        error: 'သင့်တောင်းဆိုချက်ကို Admin မှ စစ်ဆေးနေဆဲဖြစ်ပါသည်။ ခွင့်ပြုပြီးမှ ဝင်ရောက်နိုင်ပါမည်။',
        status: 'pending',
      });
      return;
    }
    if (user.status === 'rejected') {
      res.status(403).json({
        error: 'သင့်အကောင့် တောင်းဆိုချက်ကို ပယ်ဖျက်ထားပါသည်။',
        status: 'rejected',
      });
      return;
    }
    if (user.status === 'suspended') {
      res.status(403).json({
        error: 'သင့်အကောင့်ကို ယာယီ ရပ်ဆိုင်းထားပါသည်။',
        status: 'suspended',
      });
      return;
    }

    const token = createSessionToken(user.id);
    res.json({ token, user: sanitizeUser(user) });
  });

  // Auth: Request access ("ခွင့်ပြုချက် တောင်းခံရန်")
  app.post('/api/auth/request', (req, res) => {
    const { username, displayName, contact, password, note } = req.body ?? {};
    if (
      typeof username !== 'string' ||
      typeof displayName !== 'string' ||
      typeof password !== 'string' ||
      username.trim().length < 2 ||
      displayName.trim().length < 2 ||
      password.length < 4
    ) {
      res.status(400).json({
        error: 'အမည်၊ အကောင့်အမည် (အနည်းဆုံး ၂ လုံး) နှင့် စကားဝှက် (အနည်းဆုံး ၄ လုံး) ဖြည့်စွက်ပါ။',
      });
      return;
    }

    const cleanUsername = username.trim();
    const exists = store.users.some(
      (u) => u.username.toLowerCase() === cleanUsername.toLowerCase()
    );
    if (exists) {
      res.status(409).json({
        error: 'ဤအကောင့်အမည်ဖြင့် စာရင်းသွင်းပြီး ဖြစ်နေပါသည်။',
      });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const newUser: StoredUser = {
      id: `usr-${crypto.randomUUID()}`,
      username: cleanUsername.slice(0, 60),
      displayName: displayName.trim().slice(0, 80),
      contact: typeof contact === 'string' ? contact.trim().slice(0, 120) : '',
      passwordSalt: salt,
      passwordHash: hashPassword(password, salt),
      role: 'user',
      status: 'pending',
      dailyExports: 0,
      lastExportDate: getTodayDateString(),
      exportCredits: 0,
      createdAt: new Date().toISOString(),
      note: typeof note === 'string' ? note.trim().slice(0, 300) : '',
    };
    store.users.push(newUser);
    saveStore();

    res.status(201).json({
      message: 'ခွင့်ပြုချက် တောင်းဆိုမှု အောင်မြင်စွာ ပေးပို့ပြီးပါပြီ။ Admin မှ အတည်ပြုပေးသည်ကို စောင့်ဆိုင်းပါ။',
      user: sanitizeUser(newUser),
    });
  });

  // Auth: Current session
  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: sanitizeUser(req.authUser!) });
  });

  // Admin: Verify admin passcode directly (for Admin login tab)
  app.post('/api/admin/login', (req, res) => {
    const { passcode } = req.body ?? {};
    const adminUser = store.users.find((u) => u.role === 'admin');
    if (!adminUser || typeof passcode !== 'string') {
      res.status(401).json({ error: 'Admin Passcode မှားယွင်းနေပါသည်။' });
      return;
    }
    if (!verifyPassword(passcode, adminUser.passwordSalt, adminUser.passwordHash)) {
      res.status(401).json({ error: 'Admin Passcode မှားယွင်းနေပါသည်။' });
      return;
    }
    const token = createSessionToken(adminUser.id);
    res.json({ token, user: sanitizeUser(adminUser) });
  });

  // Admin: List all users & requests
  app.get('/api/admin/users', requireAdmin, (_req, res) => {
    res.json({
      users: store.users.map(sanitizeUser),
    });
  });

  // Admin: Approve / Reject / Suspend / Reset Daily Count
  app.patch('/api/admin/users/:id', requireAdmin, (req: AuthedRequest, res) => {
    const { id } = req.params;
    const { status, role, resetDaily } = req.body ?? {};
    const target = store.users.find((u) => u.id === id);
    if (!target) {
      res.status(404).json({ error: 'အသုံးပြုသူ ရှာမတွေ့ပါ။' });
      return;
    }
    if (target.id === 'admin-root' && status && status !== 'approved') {
      res.status(400).json({ error: 'ပင်မ Admin အကောင့်ကို ပိတ်ပင်၍ မရပါ။' });
      return;
    }
    if (status && ['pending', 'approved', 'rejected', 'suspended'].includes(status)) {
      target.status = status;
    }
    if (role && ['user', 'admin'].includes(role) && target.id !== 'admin-root') {
      target.role = role;
    }
    if (resetDaily === true) {
      target.dailyExports = 0;
      target.lastExportDate = getTodayDateString();
    }
    saveStore();
    res.json({ user: sanitizeUser(target) });
  });

  // Admin: Delete user/request
  app.delete('/api/admin/users/:id', requireAdmin, (req, res) => {
    const { id } = req.params;
    if (id === 'admin-root') {
      res.status(400).json({ error: 'ပင်မ Admin အကောင့်ကို ဖျက်၍ မရပါ။' });
      return;
    }
    const before = store.users.length;
    store.users = store.users.filter((u) => u.id !== id);
    if (store.users.length === before) {
      res.status(404).json({ error: 'အသုံးပြုသူ ရှာမတွေ့ပါ။' });
      return;
    }
    saveStore();
    res.json({ ok: true });
  });

  // Rewarded Ad: Grant 1 Export Credit (Max 20/day)
  app.post('/api/usage/reward-ad', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const today = getTodayDateString();
    if (user.lastExportDate !== today) {
      user.dailyExports = 0;
      user.lastExportDate = today;
    }
    if (user.dailyExports >= MAX_DAILY_EXPORTS) {
      res.status(429).json({
        error: `ယနေ့အတွက် ဗီဒီယို ${MAX_DAILY_EXPORTS} ပုဒ် ကန့်သတ်ချက် ပြည့်သွားပါပြီ။ မနက်ဖြန်မှ ထပ်မံ ဖန်တီးနိုင်ပါမည်။`,
      });
      return;
    }
    user.exportCredits = Math.min(user.exportCredits + 1, MAX_DAILY_EXPORTS - user.dailyExports);
    saveStore();
    res.json({ user: sanitizeUser(user) });
  });

  // Consume 1 Export Credit upon export
  app.post('/api/usage/consume-export', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const today = getTodayDateString();
    if (user.lastExportDate !== today) {
      user.dailyExports = 0;
      user.lastExportDate = today;
    }
    if (user.dailyExports >= MAX_DAILY_EXPORTS) {
      res.status(429).json({
        error: `ယနေ့အတွက် ဗီဒီယို ${MAX_DAILY_EXPORTS} ပုဒ် ကန့်သတ်ချက် ပြည့်သွားပါပြီ။`,
      });
      return;
    }
    if (user.exportCredits <= 0) {
      res.status(402).json({
        error: 'ဗီဒီယို ထုတ်ယူရန် ကြော်ငြာ ၁ ကြိမ် ကြည့်ရှုပေးပါ။',
      });
      return;
    }
    user.exportCredits -= 1;
    user.dailyExports += 1;
    saveStore();
    res.json({ user: sanitizeUser(user) });
  });

  // Check if server has a built-in Gemini API Key
  app.get('/api/gemini/status', requireAuth, (_req, res) => {
    res.json({
      hasServerKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  // Chunked binary upload init (bypasses proxy body limits with zero Base64)
  app.post('/api/gemini/upload/init', requireAuth, (req: AuthedRequest, res) => {
    cleanupExpiredUploads();
    const mimeType = normalizeMediaMimeType(
      typeof req.body?.mimeType === 'string' ? req.body.mimeType : undefined
    );
    const uploadId = crypto.randomUUID();
    const tmpPath = path.join(
      os.tmpdir(),
      `yaykhe-chunked-${uploadId}${extensionForMime(mimeType)}`
    );
    pendingUploads.set(uploadId, {
      tmpPath,
      mimeType,
      userId: req.authUser!.id,
      sizeBytes: 0,
      createdAt: Date.now(),
    });
    res.json({ uploadId, mimeType });
  });

  // Append a raw binary chunk directly to the server temp file
  app.post('/api/gemini/upload/chunk/:uploadId', requireAuth, async (req: AuthedRequest, res) => {
    const uploadId = String(req.params.uploadId || '');
    const entry = pendingUploads.get(uploadId);
    if (!entry || entry.userId !== req.authUser!.id) {
      res.status(404).json({ error: 'Upload session ရှာမတွေ့ပါ။' });
      return;
    }

    try {
      let aborted = false;
      await new Promise<void>((resolve, reject) => {
        const out = fs.createWriteStream(entry.tmpPath, { flags: 'a' });
        const fail = (err: Error) => {
          if (aborted) return;
          aborted = true;
          out.destroy();
          reject(err);
        };
        req.on('data', (chunk: Buffer) => {
          if (aborted) return;
          entry.sizeBytes += chunk.length;
          if (entry.sizeBytes > MAX_MEDIA_UPLOAD_BYTES) {
            fail(new Error('ဖိုင်အရွယ်အစား 250MB ထက် ကျော်လွန်နေပါသည်။'));
            return;
          }
          if (!out.write(chunk)) {
            req.pause();
            out.once('drain', () => req.resume());
          }
        });
        req.on('end', () => {
          if (!aborted) out.end();
        });
        req.on('error', fail);
        out.on('error', fail);
        out.on('finish', () => {
          if (!aborted) resolve();
        });
      });
      res.json({ ok: true, sizeBytes: entry.sizeBytes });
    } catch (err) {
      pendingUploads.delete(uploadId);
      fs.promises.unlink(entry.tmpPath).catch(() => {});
      res.status(413).json({
        error: err instanceof Error ? err.message : 'ဖိုင်အပိုင်း တင်သွင်းမှု မအောင်မြင်ပါ။',
      });
    }
  });

  async function resolveMediaTempFile(
    req: AuthedRequest
  ): Promise<{ tmpPath: string; mimeType: string }> {
    const uploadIdHeader = req.headers['x-upload-id'];
    const uploadId =
      typeof uploadIdHeader === 'string' && uploadIdHeader.trim()
        ? uploadIdHeader.trim()
        : typeof req.body?.uploadId === 'string' && req.body.uploadId.trim()
        ? req.body.uploadId.trim()
        : null;

    if (uploadId) {
      const entry = pendingUploads.get(uploadId);
      if (!entry || entry.userId !== req.authUser!.id) {
        throw new Error('တင်သွင်းထားသော ဗီဒီယိုဖိုင် ရှာမတွေ့ပါ။ ထပ်မံကြိုးစားပါ။');
      }
      pendingUploads.delete(uploadId);
      if (entry.sizeBytes === 0 || !fs.existsSync(entry.tmpPath)) {
        throw new Error('ဗီဒီယိုဖိုင် မပြည့်စုံပါ။');
      }
      return { tmpPath: entry.tmpPath, mimeType: entry.mimeType };
    }

    const streamed = await streamRequestToTempFile(req);
    return { tmpPath: streamed.tmpPath, mimeType: streamed.mimeType };
  }

  // Step 2: Upload video directly via ai.files.upload -> gemini-3.5-flash-lite -> JSON array (id, startTime, endTime, originalText)
  app.post('/api/gemini/extract-transcript', requireAuth, async (req: AuthedRequest, res) => {
    const apiKey = resolveGeminiKey(req);
    if (!apiKey) {
      res.status(400).json({
        error: 'Gemini API Key မတွေ့ပါ။ ထိပ်ဆုံးဘားရှိ "🔑 API Key ထည့်ရန်" ခလုတ်မှတစ်ဆင့် ထည့်သွင်းပါ။',
      });
      return;
    }

    let tmpPath: string | null = null;
    let uploadedName: string | null = null;
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    try {
      const media = await resolveMediaTempFile(req);
      tmpPath = media.tmpPath;

      const readyFile = await uploadToGeminiFilesAndWait(ai, tmpPath, media.mimeType);
      uploadedName = readyFile.name;

      const response = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: [
          createPartFromUri(readyFile.uri, readyFile.mimeType),
          'Listen carefully to all spoken dialogue in this video/audio file. ' +
            'Extract every spoken sentence/line in its original spoken language with exact id (line-1, line-2, ...), startTime, and endTime timestamps in seconds (numbers, e.g. 1.25). ' +
            'Do NOT translate yet—output the exact original spoken text in originalText. Skip silent intervals.',
        ],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: {
                  type: Type.STRING,
                  description: 'Sequential line ID such as line-1, line-2.',
                },
                startTime: {
                  type: Type.NUMBER,
                  description: 'Exact start timestamp in seconds.',
                },
                endTime: {
                  type: Type.NUMBER,
                  description: 'Exact end timestamp in seconds.',
                },
                speaker: {
                  type: Type.STRING,
                  description: 'Speaker label, e.g. Speaker 1 or ပြောသူ ၁.',
                },
                originalText: {
                  type: Type.STRING,
                  description: 'Exact original spoken dialogue line.',
                },
              },
              required: ['id', 'startTime', 'endTime', 'originalText'],
            },
          },
        },
      });

      const rawText = (response.text ?? '[]').trim();
      const parsed = JSON.parse(rawText);
      if (!Array.isArray(parsed)) {
        res.status(502).json({ error: 'AI မှ ပြန်ပို့သော JSON ပုံစံ မမှန်ကန်ပါ။' });
        return;
      }

      const lines = parsed
        .filter(
          (item) =>
            item &&
            typeof item.startTime === 'number' &&
            typeof item.endTime === 'number' &&
            typeof item.originalText === 'string' &&
            item.originalText.trim().length > 0
        )
        .map((item, idx) => {
          const start = Math.max(0, Number(item.startTime.toFixed(2)));
          const end = Math.max(start + 0.3, Number(item.endTime.toFixed(2)));
          return {
            id: `line-${idx + 1}`,
            startTime: start,
            endTime: end,
            speaker: typeof item.speaker === 'string' && item.speaker ? item.speaker : 'ပြောသူ ၁',
            originalText: item.originalText.trim(),
          };
        })
        .sort((a, b) => a.startTime - b.startTime)
        .map((line, idx) => ({ ...line, id: `line-${idx + 1}` }));

      res.json({ lines });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    } finally {
      if (tmpPath) {
        fs.promises.unlink(tmpPath).catch(() => {});
      }
      if (uploadedName) {
        ai.files.delete({ name: uploadedName }).catch(() => {});
      }
    }
  });

  // Step 3 Auto (direct media fallback): Upload video -> ai.files.upload -> gemini-3.5-flash-lite
  app.post('/api/gemini/transcribe-media', requireAuth, async (req: AuthedRequest, res) => {
    const apiKey = resolveGeminiKey(req);
    if (!apiKey) {
      res.status(400).json({
        error: 'Gemini API Key မတွေ့ပါ။ ထိပ်ဆုံးဘားရှိ "🔑 API Key ထည့်ရန်" ခလုတ်မှတစ်ဆင့် ထည့်သွင်းပါ။',
      });
      return;
    }

    let tmpPath: string | null = null;
    let uploadedName: string | null = null;
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    try {
      const media = await resolveMediaTempFile(req);
      tmpPath = media.tmpPath;

      const readyFile = await uploadToGeminiFilesAndWait(ai, tmpPath, media.mimeType);
      uploadedName = readyFile.name;

      const response = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: [
          createPartFromUri(readyFile.uri, readyFile.mimeType),
          'Listen carefully to all spoken dialogue in this video/audio file. ' +
            'Transcribe every spoken line with exact startTime and endTime timestamps in seconds (numbers, e.g. 1.25). ' +
            'Translate each spoken line into natural, everyday conversational Burmese (မြန်မာစကားပြော) suitable for direct dialogue dubbing. ' +
            'Do NOT use stiff formal literary Burmese unless the speaker is formal. Keep sentences concise enough to fit naturally inside the [startTime, endTime] duration. ' +
            'Include speaker label (e.g. "ပြောသူ ၁", "ပြောသူ ၂"). If there is no speech in a time window, skip that silence.',
        ],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                startTime: {
                  type: Type.NUMBER,
                  description: 'Exact start timestamp in seconds.',
                },
                endTime: {
                  type: Type.NUMBER,
                  description: 'Exact end timestamp in seconds.',
                },
                speaker: {
                  type: Type.STRING,
                  description: 'Speaker label in Burmese, e.g. ပြောသူ ၁.',
                },
                originalText: {
                  type: Type.STRING,
                  description: 'Original transcribed spoken dialogue.',
                },
                burmeseText: {
                  type: Type.STRING,
                  description: 'Natural conversational Burmese translation.',
                },
              },
              required: ['startTime', 'endTime', 'speaker', 'originalText', 'burmeseText'],
            },
          },
        },
      });

      const rawText = (response.text ?? '[]').trim();
      const parsed = JSON.parse(rawText);
      if (!Array.isArray(parsed)) {
        res.status(502).json({ error: 'AI မှ ပြန်ပို့သော JSON ပုံစံ မမှန်ကန်ပါ။' });
        return;
      }

      const normalized = parsed
        .filter(
          (item) =>
            item &&
            typeof item.startTime === 'number' &&
            typeof item.endTime === 'number' &&
            typeof item.burmeseText === 'string' &&
            item.burmeseText.trim().length > 0
        )
        .map((item, idx) => {
          const start = Math.max(0, Number(item.startTime.toFixed(2)));
          const end = Math.max(start + 0.3, Number(item.endTime.toFixed(2)));
          return {
            id: `line-${idx + 1}`,
            startTime: start,
            endTime: end,
            speaker: typeof item.speaker === 'string' && item.speaker ? item.speaker : 'ပြောသူ ၁',
            originalText: typeof item.originalText === 'string' ? item.originalText.trim() : '',
            burmeseText: item.burmeseText.trim(),
          };
        })
        .sort((a, b) => a.startTime - b.startTime);

      res.json({ segments: normalized });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    } finally {
      if (tmpPath) {
        fs.promises.unlink(tmpPath).catch(() => {});
      }
      if (uploadedName) {
        ai.files.delete({ name: uploadedName }).catch(() => {});
      }
    }
  });

  // Step 3 Auto: Translate Step 2 extracted transcript lines using gemini-3.5-flash-lite (text-only JSON)
  app.post('/api/gemini/transcribe', requireAuth, async (req, res) => {
    const apiKey = resolveGeminiKey(req);
    if (!apiKey) {
      res.status(400).json({
        error: 'Gemini API Key မတွေ့ပါ။ ထိပ်ဆုံးဘားရှိ "🔑 API Key ထည့်ရန်" ခလုတ်မှတစ်ဆင့် ထည့်သွင်းပါ။',
      });
      return;
    }

    const { transcriptLines } = req.body ?? {};
    if (!Array.isArray(transcriptLines) || transcriptLines.length === 0) {
      res.status(400).json({ error: 'ဘာသာပြန်ရန် မူရင်းစာသား မပါရှိပါ။' });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: [
          'Translate each of the following spoken dialogue lines into natural, everyday conversational Burmese (မြန်မာစကားပြော) suitable for direct dubbing. ' +
            'Keep the exact id, startTime, endTime, and originalText unchanged. Do NOT use stiff literary Burmese; keep sentences concise so they fit within [startTime, endTime].\n\n' +
            JSON.stringify(transcriptLines, null, 2),
        ],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: {
                  type: Type.STRING,
                  description: 'Original line id if provided.',
                },
                startTime: {
                  type: Type.NUMBER,
                  description: 'Exact start timestamp in seconds.',
                },
                endTime: {
                  type: Type.NUMBER,
                  description: 'Exact end timestamp in seconds.',
                },
                speaker: {
                  type: Type.STRING,
                  description: 'Speaker label in Burmese, e.g. ပြောသူ ၁.',
                },
                originalText: {
                  type: Type.STRING,
                  description: 'Original transcribed spoken dialogue.',
                },
                burmeseText: {
                  type: Type.STRING,
                  description: 'Natural conversational Burmese translation.',
                },
              },
              required: ['startTime', 'endTime', 'speaker', 'originalText', 'burmeseText'],
            },
          },
        },
      });

      const rawText = (response.text ?? '[]').trim();
      const parsed = JSON.parse(rawText);
      if (!Array.isArray(parsed)) {
        res.status(502).json({ error: 'AI မှ ပြန်ပို့သော JSON ပုံစံ မမှန်ကန်ပါ။' });
        return;
      }

      const normalized = parsed
        .filter(
          (item) =>
            item &&
            typeof item.startTime === 'number' &&
            typeof item.endTime === 'number' &&
            typeof item.burmeseText === 'string' &&
            item.burmeseText.trim().length > 0
        )
        .map((item, idx) => {
          const start = Math.max(0, Number(item.startTime.toFixed(2)));
          const end = Math.max(start + 0.3, Number(item.endTime.toFixed(2)));
          return {
            id: typeof item.id === 'string' && item.id ? item.id : `line-${idx + 1}`,
            startTime: start,
            endTime: end,
            speaker: typeof item.speaker === 'string' && item.speaker ? item.speaker : 'ပြောသူ ၁',
            originalText: typeof item.originalText === 'string' ? item.originalText.trim() : '',
            burmeseText: item.burmeseText.trim(),
          };
        })
        .sort((a, b) => a.startTime - b.startTime);

      res.json({ segments: normalized });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Step 4: Burmese TTS generation using gemini-3.8-flash-lite-tts (v1beta)
  app.post('/api/gemini/tts', requireAuth, async (req, res) => {
    const apiKey = resolveGeminiKey(req);
    if (!apiKey) {
      res.status(400).json({
        error: 'Gemini API Key မတွေ့ပါ။ ထိပ်ဆုံးဘားရှိ "🔑 API Key ထည့်ရန်" ခလုတ်မှတစ်ဆင့် ထည့်သွင်းပါ။',
      });
      return;
    }

    const { text, voiceId } = req.body ?? {};
    if (typeof text !== 'string' || text.trim().length === 0) {
      res.status(400).json({ error: 'အသံထုတ်ရန် မြန်မာစာသား မပါရှိပါ။' });
      return;
    }

    const voiceCfg = VOICE_MAP[typeof voiceId === 'string' ? voiceId : 'ko_arkar'] || VOICE_MAP.ko_arkar;

    try {
      const ttsAi = new GoogleGenAI({
        apiKey,
        apiVersion: 'v1beta',
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: text.trim(),
                speechMetadata: {
                  style: voiceCfg.style,
                },
              } as unknown as { text: string },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: voiceCfg.voiceName },
            },
          },
        },
      });

      const part = response.candidates?.[0]?.content?.parts?.[0];
      const base64Audio = part?.inlineData?.data;
      const mimeType = part?.inlineData?.mimeType || 'audio/wav';

      if (!base64Audio) {
        res.status(502).json({ error: 'TTS အသံဖိုင် ထုတ်လုပ်မှု မအောင်မြင်ပါ။' });
        return;
      }

      res.json({ audioBase64: base64Audio, mimeType });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Vite dev middleware or static dist serving
  const distDir = path.resolve(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (isProd) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
