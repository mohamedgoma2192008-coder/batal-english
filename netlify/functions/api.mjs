// بطل الإنجليزي — Backend (Netlify Function واحدة)
// POST /api  { action, ... }   |   GET /api?action=leaderboard&kind=curriculum
// التخزين: Netlify Blobs (store: batal-english) — ولو مش متاح (تطوير محلي)
// بيقع على ملف JSON محلي: env LOCAL_DATA_FILE أو /tmp/batal-english-data.json
// ملحوظة: الـ fallback ده للتست المحلي بس، على Netlify لازم Blobs يشتغل.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DAY = 24 * 60 * 60 * 1000;
const KINDS = ['curriculum', 'general', 'mixed'];
const MAX_BODY = 1_200_000; // ~1.2MB (عشان سكرين شوت الدفع الصغيرة)
const MAX_SCREENSHOT = 700_000; // طول الـ data URL بالحروف (~500KB صورة)
const MAX_PROGRESS = 200_000;

// ---------- أدوات عامة ----------
const now = () => Date.now();
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const randHex = (bytes) => crypto.randomBytes(bytes).toString('hex');
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function timingSafeEqualStr(a, b) {
  const ha = Buffer.from(sha256(a ?? ''));
  const hb = Buffer.from(sha256(b ?? ''));
  return crypto.timingSafeEqual(ha, hb);
}

function hashPassword(password) {
  const salt = randHex(16);
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}
function verifyPassword(password, salt, expectedHash) {
  try {
    const hash = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHash, 'hex');
    return hash.length === expected.length && crypto.timingSafeEqual(hash, expected);
  } catch {
    return false;
  }
}

// كود تفعيل/استرجاع شكله BTL-XXXX-XXXX (حروف واضحة من غير 0/O/1/I)
function generateCode() {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const pick = () => alphabet[crypto.randomInt(alphabet.length)];
  const group = () => Array.from({ length: 4 }, pick).join('');
  return `BTL-${group()}-${group()}`;
}
const normalizeCode = (code) => String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const codeKey = (code) => `code:${sha256(normalizeCode(code))}`;

// ---------- التحقق من المدخلات ----------
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const normalizeEmail = (e) => String(e ?? '').trim().toLowerCase();
function validPhone(phone) {
  const p = String(phone ?? '').replace(/[\s-]/g, '');
  return /^(\+?20)?01[0-9]{9}$/.test(p) || /^\+?[0-9]{7,15}$/.test(p);
}
const cleanName = (n) => String(n ?? '').trim().replace(/\s+/g, ' ');

// ---------- طبقة التخزين (KV) ----------
// مفاتيح: user:<email> | session:<sha256(token)> | code:<sha256(code)> | payment:<id>
let blobsStorePromise = null;

async function getBlobsStore(eventForLambda) {
  if (process.env.LOCAL_DATA_FILE) return null; // وضع التست المحلي صريح
  if (!blobsStorePromise) {
    blobsStorePromise = (async () => {
      const blobs = await import('@netlify/blobs');
      // في الـ Lambda-compat handler لازم connectLambda(event) قبل getStore
      if (eventForLambda && typeof blobs.connectLambda === 'function') {
        try { blobs.connectLambda(eventForLambda); } catch { /* v2 مش محتاجها */ }
      }
      return blobs.getStore('batal-english');
    })().catch((err) => {
      console.error('[api] Netlify Blobs unavailable, falling back to local file:', err?.message);
      return null;
    });
  }
  return blobsStorePromise;
}

function localFilePath() {
  return process.env.LOCAL_DATA_FILE || '/tmp/batal-english-data.json';
}
function readLocalDb() {
  try {
    return JSON.parse(fs.readFileSync(localFilePath(), 'utf8'));
  } catch {
    return {};
  }
}
function writeLocalDb(db) {
  const file = localFilePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db));
  fs.renameSync(tmp, file);
}

async function makeKv(eventForLambda) {
  const store = await getBlobsStore(eventForLambda);
  if (store) {
    return {
      backend: 'blobs',
      async get(key) {
        try { return (await store.get(key, { type: 'json' })) ?? null; }
        catch { return null; }
      },
      async set(key, value) { await store.setJSON(key, value); },
      async del(key) { await store.delete(key); },
      async list(prefix) {
        const { blobs } = await store.list({ prefix });
        const out = [];
        for (const b of blobs) {
          const value = await this.get(b.key);
          if (value) out.push({ key: b.key, value });
        }
        return out;
      },
    };
  }
  // Fallback محلي (تست بس)
  return {
    backend: 'local-file',
    async get(key) { return readLocalDb()[key] ?? null; },
    async set(key, value) { const db = readLocalDb(); db[key] = value; writeLocalDb(db); },
    async del(key) { const db = readLocalDb(); delete db[key]; writeLocalDb(db); },
    async list(prefix) {
      const db = readLocalDb();
      return Object.keys(db)
        .filter((k) => k.startsWith(prefix))
        .map((k) => ({ key: k, value: db[k] }));
    },
  };
}

// ---------- المستخدم والجلسة ----------
function publicUser(u) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone || '',
    createdAt: u.createdAt,
    premiumUntil: u.premiumUntil || 0,
    isPremium: (u.premiumUntil || 0) > now(),
    scores: u.scores || { curriculum: 0, general: 0, mixed: 0 },
  };
}

async function createSession(kv, email, remember) {
  const token = randHex(32);
  const expiresAt = now() + (remember ? 30 * DAY : DAY);
  await kv.set(`session:${sha256(token)}`, { email, createdAt: now(), expiresAt });
  return { token, expiresAt };
}

async function authUser(kv, token) {
  if (!token) return null;
  const session = await kv.get(`session:${sha256(token)}`);
  if (!session) return null;
  if (session.expiresAt <= now()) {
    await kv.del(`session:${sha256(token)}`);
    return null;
  }
  const user = await kv.get(`user:${session.email}`);
  return user ? { user, session } : null;
}

function requireAdmin(body, headers) {
  const expected = process.env.ADMIN_KEY;
  if (!expected) return { status: 503, error: 'لوحة الأدمن مش مفعّلة: ADMIN_KEY مش متظبط على Netlify' };
  const given = body.adminKey ?? headers['x-admin-key'] ?? '';
  if (!given || !timingSafeEqualStr(given, expected)) {
    return { status: 403, error: 'مفتاح الأدمن غلط' };
  }
  return null;
}

// ---------- منطق الأكشنز ----------
async function handleAction(kv, action, body, headers) {
  const token =
    (headers.authorization || '').replace(/^Bearer\s+/i, '').trim() ||
    body.token || '';

  switch (action) {
    case 'signup': {
      const name = cleanName(body.name);
      const email = normalizeEmail(body.email);
      const phone = String(body.phone ?? '').trim();
      const password = String(body.password ?? '');
      if (name.length < 2 || name.length > 60) return err(400, 'اكتب اسمك (من حرفين لـ 60 حرف)');
      if (!EMAIL_RE.test(email)) return err(400, 'الإيميل مش صح');
      if (phone && !validPhone(phone)) return err(400, 'رقم الموبايل مش صح');
      if (password.length < 6) return err(400, 'كلمة السر لازم 6 حروف على الأقل');
      if (await kv.get(`user:${email}`)) return err(409, 'الإيميل ده مسجل قبل كده، سجّل دخول');

      let progress = {};
      if (isObj(body.guestProgress)) {
        if (JSON.stringify(body.guestProgress).length > MAX_PROGRESS) return err(413, 'التقدم كبير زيادة');
        progress = body.guestProgress;
      }
      const { salt, hash } = hashPassword(password);
      const user = {
        id: randHex(8), name, email, phone,
        passSalt: salt, passHash: hash,
        createdAt: now(), premiumUntil: 0,
        scores: { curriculum: 0, general: 0, mixed: 0 },
        progress, progressUpdatedAt: now(),
      };
      await kv.set(`user:${email}`, user);
      // التسجيل الجديد: جلسة 30 يوم إلا لو اتبعت remember=false صراحة
      const session = await createSession(kv, email, body.remember !== false);
      return ok({ token: session.token, expiresAt: session.expiresAt, user: publicUser(user), progress });
    }

    case 'login': {
      const email = normalizeEmail(body.email);
      const password = String(body.password ?? '');
      if (!EMAIL_RE.test(email) || !password) return err(400, 'اكتب الإيميل وكلمة السر');
      const user = await kv.get(`user:${email}`);
      if (!user || !verifyPassword(password, user.passSalt, user.passHash)) {
        return err(401, 'الإيميل أو كلمة السر غلط');
      }
      const session = await createSession(kv, email, body.remember === true);
      return ok({
        token: session.token, expiresAt: session.expiresAt,
        user: publicUser(user), progress: user.progress || {},
      });
    }

    case 'logout': {
      if (token) await kv.del(`session:${sha256(token)}`);
      return ok({});
    }

    case 'me': {
      const auth = await authUser(kv, token);
      if (!auth) return err(401, 'سجّل دخول الأول');
      return ok({ user: publicUser(auth.user), progress: auth.user.progress || {} });
    }

    case 'saveProgress': {
      const auth = await authUser(kv, token);
      if (!auth) return err(401, 'سجّل دخول الأول');
      if (!isObj(body.progress)) return err(400, 'التقدم لازم يكون object');
      if (JSON.stringify(body.progress).length > MAX_PROGRESS) return err(413, 'التقدم كبير زيادة');
      auth.user.progress = body.progress;
      auth.user.progressUpdatedAt = now();
      await kv.set(`user:${auth.user.email}`, auth.user);
      return ok({ savedAt: auth.user.progressUpdatedAt });
    }

    case 'submitPayment': {
      const name = cleanName(body.name);
      const phone = String(body.phone ?? '').trim();
      if (name.length < 2 || name.length > 60) return err(400, 'اكتب اسمك');
      if (!validPhone(phone)) return err(400, 'رقم الموبايل مش صح');
      let screenshotDataUrl = null;
      if (body.screenshotDataUrl) {
        const s = String(body.screenshotDataUrl);
        if (!/^data:image\/(png|jpe?g|webp);base64,/.test(s)) return err(400, 'السكرين شوت لازم تكون صورة');
        if (s.length > MAX_SCREENSHOT) return err(413, 'الصورة كبيرة، صغّرها وحاول تاني');
        screenshotDataUrl = s;
      }
      // لو مسجل دخول نربط الطلب بحسابه (اختياري)
      const auth = token ? await authUser(kv, token) : null;
      const payment = {
        id: randHex(8), name, phone,
        email: auth?.user.email || normalizeEmail(body.email) || '',
        screenshotDataUrl, status: 'pending', createdAt: now(),
      };
      await kv.set(`payment:${payment.id}`, payment);
      return ok({ paymentId: payment.id, status: payment.status });
    }

    case 'redeemCode': {
      const auth = await authUser(kv, token);
      if (!auth) return err(401, 'سجّل دخول الأول عشان تفعّل الكود');
      if (normalizeCode(body.code).length < 6) return err(400, 'اكتب الكود صح');
      const key = codeKey(body.code);
      const record = await kv.get(key);
      if (!record || record.type !== 'activation') return err(404, 'الكود ده مش موجود');
      if (record.usedAt) return err(409, 'الكود ده اتستخدم قبل كده');
      record.usedAt = now();
      record.usedBy = auth.user.email;
      await kv.set(key, record);
      const base = Math.max(now(), auth.user.premiumUntil || 0);
      auth.user.premiumUntil = base + 30 * DAY;
      await kv.set(`user:${auth.user.email}`, auth.user);
      return ok({ user: publicUser(auth.user), premiumUntil: auth.user.premiumUntil });
    }

    case 'submitScore': {
      const auth = await authUser(kv, token);
      if (!auth) return err(401, 'سجّل دخول الأول');
      const kind = String(body.kind ?? '');
      const score = Number(body.score);
      if (!KINDS.includes(kind)) return err(400, 'نوع التحدي مش صح');
      if (!Number.isFinite(score) || score < 0 || score > 100000) return err(400, 'النتيجة مش صح');
      const finalScore = Math.floor(score);
      auth.user.scores = auth.user.scores || { curriculum: 0, general: 0, mixed: 0 };
      const isBest = finalScore > (auth.user.scores[kind] || 0);
      if (isBest) {
        auth.user.scores[kind] = finalScore;
        await kv.set(`user:${auth.user.email}`, auth.user);
      }
      return ok({ kind, score: finalScore, best: auth.user.scores[kind], isBest });
    }

    case 'leaderboard': {
      const kind = String(body.kind ?? 'curriculum');
      if (!KINDS.includes(kind)) return err(400, 'نوع التحدي مش صح');
      const users = await kv.list('user:');
      const rows = users
        .map(({ value: u }) => ({ name: u.name, score: u.scores?.[kind] || 0 }))
        .filter((r) => r.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 10)
        .map((r, i) => ({ rank: i + 1, name: r.name, score: r.score }));
      return ok({ kind, leaderboard: rows });
    }

    case 'adminListPayments': {
      const denied = requireAdmin(body, headers);
      if (denied) return err(denied.status, denied.error);
      const payments = (await kv.list('payment:'))
        .map(({ value }) => value)
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 100);
      return ok({ payments });
    }

    case 'adminGenerateCode': {
      const denied = requireAdmin(body, headers);
      if (denied) return err(denied.status, denied.error);
      const code = generateCode();
      const record = {
        type: 'activation', createdAt: now(),
        usedAt: 0, usedBy: '', paymentId: String(body.paymentId ?? ''),
      };
      await kv.set(codeKey(code), record);
      if (record.paymentId) {
        const payment = await kv.get(`payment:${record.paymentId}`);
        if (payment) {
          payment.status = 'code_generated';
          payment.codeGeneratedAt = now();
          await kv.set(`payment:${payment.id}`, payment);
        }
      }
      // الكود بيرجع مرة واحدة بس هنا — المتخزن عندنا الـ hash بتاعه
      return ok({ code });
    }

    case 'adminResetCode': {
      const denied = requireAdmin(body, headers);
      if (denied) return err(denied.status, denied.error);
      const email = normalizeEmail(body.email);
      if (!EMAIL_RE.test(email)) return err(400, 'الإيميل مش صح');
      if (!(await kv.get(`user:${email}`))) return err(404, 'مفيش حساب بالإيميل ده');
      const code = generateCode();
      await kv.set(codeKey(code), {
        type: 'reset', email, createdAt: now(),
        expiresAt: now() + DAY, usedAt: 0, usedBy: '',
      });
      return ok({ code, email, expiresAt: now() + DAY });
    }

    case 'resetPassword': {
      const email = normalizeEmail(body.email);
      const newPassword = String(body.newPassword ?? '');
      if (!EMAIL_RE.test(email)) return err(400, 'الإيميل مش صح');
      if (newPassword.length < 6) return err(400, 'كلمة السر الجديدة لازم 6 حروف على الأقل');
      if (normalizeCode(body.code).length < 6) return err(400, 'اكتب كود الاسترجاع صح');
      const key = codeKey(body.code);
      const record = await kv.get(key);
      if (!record || record.type !== 'reset' || record.email !== email) {
        return err(404, 'كود الاسترجاع مش صح');
      }
      if (record.usedAt) return err(409, 'الكود ده اتستخدم قبل كده');
      if (record.expiresAt <= now()) return err(410, 'الكود انتهت صلاحيته، اطلب كود جديد');
      const user = await kv.get(`user:${email}`);
      if (!user) return err(404, 'مفيش حساب بالإيميل ده');
      const { salt, hash } = hashPassword(newPassword);
      user.passSalt = salt;
      user.passHash = hash;
      await kv.set(`user:${email}`, user);
      record.usedAt = now();
      record.usedBy = email;
      await kv.set(key, record);
      // نلغي كل جلسات الحساب القديمة
      for (const { key: sKey, value: s } of await kv.list('session:')) {
        if (s.email === email) await kv.del(sKey);
      }
      return ok({});
    }

    default:
      return err(400, 'أكشن مش معروف');
  }
}

const ok = (data) => ({ status: 200, json: { ok: true, ...data } });
const err = (status, error) => ({ status, json: { ok: false, error } });

// ---------- نقطة الدخول الموحدة ----------
async function core({ method, query, headers, bodyText, eventForLambda }) {
  if (method === 'OPTIONS') return { status: 204, json: null };
  let body = {};
  if (method === 'POST') {
    if (bodyText && bodyText.length > MAX_BODY) return err(413, 'الطلب كبير زيادة');
    try { body = bodyText ? JSON.parse(bodyText) : {}; }
    catch { return err(400, 'البيانات مش JSON صح'); }
    if (!isObj(body)) return err(400, 'البيانات مش صح');
  } else if (method === 'GET') {
    body = { ...query };
  } else {
    return err(405, 'الطريقة دي مش مدعومة');
  }
  const action = String(body.action ?? query.action ?? '');
  if (!action) return err(400, 'مفيش action');
  try {
    const kv = await makeKv(eventForLambda);
    return await handleAction(kv, action, body, headers);
  } catch (e) {
    console.error('[api] error:', e);
    return err(500, 'حصلت مشكلة عندنا، حاول تاني');
  }
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Key',
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
};

// Netlify Functions (Lambda compat) — وكمان اللي التست المحلي بيستورده
export async function handler(event) {
  const headers = {};
  for (const [k, v] of Object.entries(event.headers || {})) headers[k.toLowerCase()] = v;
  const bodyText = event.isBase64Encoded
    ? Buffer.from(event.body || '', 'base64').toString('utf8')
    : (event.body || '');
  const { status, json } = await core({
    method: event.httpMethod || 'GET',
    query: event.queryStringParameters || {},
    headers,
    bodyText,
    eventForLambda: event,
  });
  return { statusCode: status, headers: CORS, body: json ? JSON.stringify(json) : '' };
}

// Netlify Functions v2 (Request/Response) لو اتفعّلت
export default async function v2Handler(req) {
  const url = new URL(req.url);
  const headers = {};
  req.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
  const bodyText = req.method === 'POST' ? await req.text() : '';
  const { status, json } = await core({
    method: req.method,
    query: Object.fromEntries(url.searchParams),
    headers,
    bodyText,
    eventForLambda: null,
  });
  return new Response(json ? JSON.stringify(json) : null, { status, headers: CORS });
}
