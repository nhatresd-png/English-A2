import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  closeStore,
  deleteAdminSession,
  endSession,
  getAdminStats,
  getStorageInfo,
  heartbeatSession,
  initStore,
  recordActivityEvent,
  recordAiCallResult,
  recordAttemptFailure,
  recordFailedNameAttempt,
  recordTtsCall,
  rehydrateOrTouchSession,
  renameAdminSession,
  resetAdminData,
  startOrResumeSession,
  updateSessionGeo,
} from './db.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, 'dist');
const PORT = Number(process.env.PORT || 3000);
const SESSION_COOKIE_NAME = 'ket6_sid_v2';
const DEVICE_COOKIE_NAME = 'ket6_did';
const USER_NAME_COOKIE = 'ket6_uname_v2';
const LOGGED_OUT_COOKIE = 'ket6_logged_out';
const ONLINE_WINDOW_MS = 45_000; // Consider user online if heartbeat within 45s

// Optional fallback: load .env.local if running `npm start` locally (ignored on Railway where env vars come from dashboard)
function loadLocalDotEnvIfPresent() {
  const envFile = path.join(__dirname, '.env.local');
  if (!fs.existsSync(envFile)) return;
  const lines = fs.readFileSync(envFile, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const s = raw.trim();
    if (!s || s.startsWith('#')) continue;
    const eq = s.indexOf('=');
    if (eq < 0) continue;
    const k = s.slice(0, eq).trim();
    const v = s.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (!process.env[k]) process.env[k] = v;
  }
}
loadLocalDotEnvIfPresent();

function envVal(...names) {
  for (const n of names) {
    const v = (process.env[n] || '').trim();
    if (v) return v;
  }
  return '';
}

function parseCsv(raw, fallback = []) {
  const arr = (raw || '')
    .split(/[,\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return arr.length ? arr : fallback;
}

// Tier 2 (Antigravity backup) → Tier 3 (Free 9Router models last resort)
const DEFAULT_NINEROUTER_MODELS = [
  'ag/claude-sonnet-5-5-low',
  'ag/gemini-4-hydrogen-low',
  'oc/nemotron-3.5-lightning-free',
  'oc/subq-savant-1.4-free',
];
// Tier 1 (Primary): Official Google AI Studio (rotating keys) — sharp reasoning + sub-second with fastMode
const DEFAULT_GEMINI_MODELS = ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-2.5-flash-lite'];
// Tier 2 (Backup): ShopAIKey lightweight Gemini models
const DEFAULT_SHOPAIKEY_MODELS = ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite'];
let rrGeminiCursor = 0;
// Smart in-memory cooldowns + per-key telemetry for exhaustive AI Studio rotation
const geminiKeyCooldown = new Map(); // `${model}#${apiKey}` -> timestampMs
const elevenKeyCooldown = new Map();
const geminiKeyTelemetry = new Map(); // apiKey -> { okCount, failCount, tokens, totalLatencyMs, lastUsedAt, lastModel, lastError }

const RUNTIME_KEYS_DIR = (process.env.RAILWAY_VOLUME_MOUNT_PATH || process.env.DATA_DIR || '').trim() || path.join(__dirname, 'data');
const RUNTIME_KEYS_FILE = path.join(RUNTIME_KEYS_DIR, 'runtime-keys.json');
let runtimeAddedGeminiKeys = [];
let runtimeShopAiKeyOverride = { apiKey: '', baseUrl: '', models: [] };
let runtimeRouterOverride = { apiKey: '', baseUrl: '' };

function loadRuntimeKeys() {
  try {
    if (!fs.existsSync(RUNTIME_KEYS_FILE)) return;
    const j = JSON.parse(fs.readFileSync(RUNTIME_KEYS_FILE, 'utf8'));
    if (Array.isArray(j?.geminiApiKeys)) {
      runtimeAddedGeminiKeys = j.geminiApiKeys.map((s) => String(s || '').trim()).filter(Boolean);
    }
    if (j?.shopAiKey && typeof j.shopAiKey === 'object') {
      runtimeShopAiKeyOverride = {
        apiKey: String(j.shopAiKey.apiKey || '').trim(),
        baseUrl: String(j.shopAiKey.baseUrl || '').trim(),
        models: Array.isArray(j.shopAiKey.models) ? j.shopAiKey.models.map((s) => String(s || '').trim()).filter(Boolean) : [],
      };
    }
    if (j?.router && typeof j.router === 'object') {
      runtimeRouterOverride = {
        apiKey: String(j.router.apiKey || '').trim(),
        baseUrl: String(j.router.baseUrl || '').trim(),
      };
    }
  } catch {
    // ignore corrupt/missing runtime keys
  }
}
loadRuntimeKeys();

function saveRuntimeKeys() {
  try {
    if (!fs.existsSync(RUNTIME_KEYS_DIR)) fs.mkdirSync(RUNTIME_KEYS_DIR, { recursive: true });
    fs.writeFileSync(
      RUNTIME_KEYS_FILE,
      JSON.stringify(
        {
          geminiApiKeys: runtimeAddedGeminiKeys,
          shopAiKey: runtimeShopAiKeyOverride,
          router: runtimeRouterOverride,
        },
        null,
        2
      ),
      'utf8'
    );
  } catch {
    // ignore write error
  }
}

function touchGeminiKeyStat(apiKey, { ok, tokens = 0, latencyMs = 0, model = '', error = '' }) {
  const prev = geminiKeyTelemetry.get(apiKey) || {
    okCount: 0,
    failCount: 0,
    tokens: 0,
    totalLatencyMs: 0,
    lastUsedAt: 0,
    lastModel: '',
    lastError: '',
  };
  if (ok) {
    prev.okCount += 1;
    prev.tokens += tokens;
    prev.totalLatencyMs += latencyMs;
    prev.lastUsedAt = Date.now();
    prev.lastModel = model;
    prev.lastError = '';
  } else {
    prev.failCount += 1;
    prev.lastError = String(error || '').slice(0, 140);
  }
  geminiKeyTelemetry.set(apiKey, prev);
}

// Some 9Router providers (Antigravity) answer with SSE chunks even when stream=false is ignored.
function extractChatPayload(rawText) {
  const text = rawText.trim();
  if (!text) return { content: '', usage: null };
  if (text.startsWith('data:')) {
    let out = '';
    let usage = null;
    for (const line of text.split(/\r?\n/)) {
      const l = line.trim();
      if (!l.startsWith('data:')) continue;
      const payload = l.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      try {
        const j = JSON.parse(payload);
        const c = j?.choices?.[0];
        out += c?.delta?.content ?? c?.message?.content ?? '';
        if (j?.usage) usage = j.usage;
      } catch {
        // ignore malformed chunk
      }
    }
    return { content: out.trim(), usage };
  }
  try {
    const j = JSON.parse(text);
    return {
      content: (j?.choices?.[0]?.message?.content || '').trim(),
      usage: j?.usage || null,
    };
  } catch {
    return { content: '', usage: null };
  }
}

function estimateTokensFromText(text) {
  const s = String(text || '');
  if (!s) return 0;
  return Math.max(1, Math.ceil(s.length / 4));
}

function estimateMessagesTokens(messages) {
  let chars = 0;
  for (const m of messages || []) {
    chars += String(m?.content || '').length + 12;
  }
  return Math.max(1, Math.ceil(chars / 4));
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

function buildSessionCookies(sessionId, deviceId, maxAgeSec = 2592000) {
  const list = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(sessionId)}; Path=/; SameSite=Lax; Max-Age=${maxAgeSec}`,
    `${LOGGED_OUT_COOKIE}=; Path=/; SameSite=Lax; Max-Age=0`,
  ];
  const did = deviceId || sessionId;
  if (did) {
    list.push(`${DEVICE_COOKIE_NAME}=${encodeURIComponent(did)}; Path=/; SameSite=Lax; Max-Age=31536000`);
  }
  return list;
}

function computeDeviceFingerprint(req) {
  const xff = String(req?.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  const ip = xff || String(req?.socket?.remoteAddress || '').trim();
  const ua = String(req?.headers?.['user-agent'] || '').trim();
  const lang = String(req?.headers?.['accept-language'] || '').trim().slice(0, 32);
  if (!ip && !ua) return '';
  return `fp_${crypto.createHash('sha256').update(`${ip}|${ua}|${lang}`).digest('hex').slice(0, 16)}`;
}

function getRequestDeviceId(req, cookies, bodyDeviceId) {
  const raw = String(
    bodyDeviceId || req?.headers?.['x-device-id'] || cookies?.[DEVICE_COOKIE_NAME] || ''
  ).trim();
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
}

function getAdminPasscode() {
  return envVal('ADMIN_PASSCODE', 'VITE_ADMIN_PASSCODE');
}

const HCMC_AREAS = [
  { name: 'Quận 1', lat: 10.7757, lon: 106.7004 },
  { name: 'Quận 3', lat: 10.7844, lon: 106.6844 },
  { name: 'Quận 4', lat: 10.7578, lon: 106.7013 },
  { name: 'Quận 5', lat: 10.754, lon: 106.6634 },
  { name: 'Quận 6', lat: 10.7481, lon: 106.6352 },
  { name: 'Quận 7', lat: 10.734, lon: 106.7218 },
  { name: 'Quận 8', lat: 10.7241, lon: 106.6286 },
  { name: 'Quận 10', lat: 10.7746, lon: 106.6679 },
  { name: 'Quận 11', lat: 10.7629, lon: 106.6501 },
  { name: 'Quận 12', lat: 10.8672, lon: 106.6413 },
  { name: 'Bình Thạnh', lat: 10.8106, lon: 106.7091 },
  { name: 'Gò Vấp', lat: 10.8387, lon: 106.6653 },
  { name: 'Phú Nhuận', lat: 10.7992, lon: 106.6803 },
  { name: 'Tân Bình', lat: 10.8015, lon: 106.6526 },
  { name: 'Tân Phú', lat: 10.7901, lon: 106.6281 },
  { name: 'Bình Tân', lat: 10.7652, lon: 106.6038 },
  { name: 'TP. Thủ Đức', lat: 10.8494, lon: 106.7537 },
  { name: 'Hóc Môn', lat: 10.8864, lon: 106.5923 },
  { name: 'Bình Chánh', lat: 10.6874, lon: 106.5938 },
  { name: 'Nhà Bè', lat: 10.6953, lon: 106.7049 },
  { name: 'Củ Chi', lat: 11.0067, lon: 106.5132 },
];

const ipGeoCache = new Map(); // ip -> { geo, ts }
const sessionGeoTagged = new Map(); // sessionId -> ip

function extractClientIp(req) {
  const xff = String(req?.headers?.['x-forwarded-for'] || '');
  const first = xff.split(',')[0].trim();
  const raw = first || String(req?.headers?.['x-real-ip'] || req?.socket?.remoteAddress || '').trim();
  return raw.replace(/^::ffff:/, '');
}

function isPublicIp(ip) {
  if (!ip) return false;
  if (/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1|fc|fd|fe80)/i.test(ip)) return false;
  return true;
}

function normalizeIspName(ispRaw, orgRaw) {
  const s = `${ispRaw || ''} ${orgRaw || ''}`.trim();
  if (/viettel/i.test(s)) return 'Viettel';
  if (/vnpt|vinaphone/i.test(s)) return /vinaphone/i.test(s) ? 'VinaPhone (VNPT)' : 'VNPT';
  if (/fpt/i.test(s)) return 'FPT Telecom';
  if (/mobifone|vms/i.test(s)) return 'MobiFone';
  if (/sctv/i.test(s)) return 'SCTV';
  if (/cmc/i.test(s)) return 'CMC Telecom';
  if (/vietnamobile/i.test(s)) return 'Vietnamobile';
  return String(ispRaw || orgRaw || 'Không rõ').slice(0, 40);
}

function estimateHcmcArea(lat, lon, city, district) {
  const cleanCity = String(city || '').trim();
  const cleanDist = String(district || '').trim();
  const isHcmc = /ho chi minh|hồ chí minh|saigon|sài gòn|hcm/i.test(cleanCity);
  if (cleanDist) return isHcmc ? `${cleanDist}, TP.HCM` : `${cleanDist}, ${cleanCity}`;
  if (isHcmc && Number.isFinite(lat) && Number.isFinite(lon)) {
    let best = HCMC_AREAS[0];
    let bestDist = Infinity;
    for (const a of HCMC_AREAS) {
      const d = Math.hypot(lat - a.lat, lon - a.lon);
      if (d < bestDist) {
        bestDist = d;
        best = a;
      }
    }
    if (bestDist <= 0.18) {
      return `~${best.name}, TP.HCM`;
    }
    return 'TP.HCM';
  }
  return cleanCity || 'Không rõ';
}

async function resolveIpGeo(ip) {
  if (!isPublicIp(ip)) return null;
  const cached = ipGeoCache.get(ip);
  if (cached && Date.now() - cached.ts < 6 * 3600_000) return cached.geo;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3500);
  try {
    const r = await fetch(
      `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,regionName,city,district,lat,lon,isp,org,mobile`,
      { signal: ctrl.signal }
    );
    clearTimeout(timer);
    if (r.ok) {
      const j = await r.json();
      if (j && j.status === 'success') {
        const lat = Number(j.lat);
        const lon = Number(j.lon);
        const geo = {
          ip,
          city: j.city || j.regionName || '',
          areaRef: estimateHcmcArea(lat, lon, j.city || j.regionName, j.district),
          isp: normalizeIspName(j.isp, j.org),
          isMobileNet: Boolean(j.mobile),
          lat: Number.isFinite(lat) ? Math.round(lat * 10000) / 10000 : null,
          lon: Number.isFinite(lon) ? Math.round(lon * 10000) / 10000 : null,
        };
        ipGeoCache.set(ip, { geo, ts: Date.now() });
        return geo;
      }
    }
  } catch {
    clearTimeout(timer);
  }

  try {
    const r2 = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`);
    if (r2.ok) {
      const j2 = await r2.json();
      if (j2 && j2.success !== false) {
        const lat = Number(j2.latitude);
        const lon = Number(j2.longitude);
        const geo = {
          ip,
          city: j2.city || j2.region || '',
          areaRef: estimateHcmcArea(lat, lon, j2.city || j2.region, ''),
          isp: normalizeIspName(j2.connection?.isp, j2.connection?.org),
          isMobileNet: /mobile|4g|5g|lte|vinaphone|mobifone/i.test(String(j2.connection?.isp || '')),
          lat: Number.isFinite(lat) ? Math.round(lat * 10000) / 10000 : null,
          lon: Number.isFinite(lon) ? Math.round(lon * 10000) / 10000 : null,
        };
        ipGeoCache.set(ip, { geo, ts: Date.now() });
        return geo;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

function triggerGeoLookupForSession(req, sessionId) {
  if (!sessionId) return;
  const ip = extractClientIp(req);
  if (!isPublicIp(ip)) return;
  if (sessionGeoTagged.get(sessionId) === ip) return;
  sessionGeoTagged.set(sessionId, ip);
  void resolveIpGeo(ip).then((geo) => {
    if (geo) void updateSessionGeo(sessionId, geo);
  });
}

function detectDevice(req) {
  const ua = String(req?.headers?.['user-agent'] || '');
  return /mobile|android|iphone|ipad/i.test(ua) ? 'Mobile' : 'Desktop';
}

function mapBrandFromModel(modelRaw) {
  const m = String(modelRaw || '').trim();
  if (!m || /^K$/i.test(m)) return '';
  if (/^(SM-|SC-|SHV-|GT-|SGH-|Galaxy)/i.test(m)) return `Samsung ${m}`;
  if (/^(CPH|PE[A-Z]|PG[A-Z]|PH[A-Z]|OPPO)/i.test(m)) return `OPPO ${m}`;
  if (/^(RMX|Realme)/i.test(m)) return `Realme ${m}`;
  if (/^(Redmi|POCO|Mi\s|M2\d{3}|21\d{2}|22\d{2}|23\d{2}|24\d{2}|25\d{2}|Xiaomi)/i.test(m)) {
    return /Xiaomi|Redmi|POCO/i.test(m) ? m : `Xiaomi ${m}`;
  }
  if (/^(V2\d{3}|V1\d{3}|vivo|iQOO)/i.test(m)) return /vivo|iQOO/i.test(m) ? m : `vivo ${m}`;
  if (/^Pixel/i.test(m)) return `Google ${m}`;
  if (/^(TECNO|KL\d|KI\d|KJ\d|BG\d)/i.test(m)) return /TECNO/i.test(m) ? m : `TECNO ${m}`;
  if (/^(Infinix|X6\d{3})/i.test(m)) return /Infinix/i.test(m) ? m : `Infinix ${m}`;
  if (/^(ASUS|AI2\d{3}|ROG)/i.test(m)) return /ASUS/i.test(m) ? m : `ASUS ${m}`;
  if (/^(XQ-|SO-|Sony)/i.test(m)) return /Sony/i.test(m) ? m : `Sony ${m}`;
  if (/^(HUAWEI|ELS-|ANA-|NOH-|VOG-|ELE-)/i.test(m)) return /HUAWEI/i.test(m) ? m : `Huawei ${m}`;
  if (/^ABR-NX1$/i.test(m)) return `Honor 400 Lite (${m})`;
  if (/^(HONOR|ALI-|REA-|PGT-|ABR-|ALT-|CLK-|RMO-|BVL-|ELP-|FNE-|LLY-|CRT-|VNE-|ANY-|TFY-|CMA-)|-NX[1-9]|-N[0-9]{2}$/i.test(m)) {
    return /HONOR/i.test(m) ? m : `Honor ${m}`;
  }
  if (/^Nokia/i.test(m)) return m;
  return m;
}

function parseDeviceName(req, clientHint = '') {
  const ua = String(req?.headers?.['user-agent'] || '');
  const hint = String(clientHint || '').trim().slice(0, 60);

  let device = '';
  const androidModel = ua.match(/Android\s[\d.]+;\s*([^;)]+?)(?:\sBuild\/|[;)])/i);
  if (/iPhone/i.test(ua)) {
    const ios = ua.match(/OS (\d+)[._]/i);
    device = ios ? `Apple iPhone (iOS ${ios[1]})` : 'Apple iPhone';
  } else if (/iPad/i.test(ua)) {
    device = 'Apple iPad';
  } else if (hint && !/^\d+x\d+$/.test(hint)) {
    device = mapBrandFromModel(hint);
  } else if (androidModel && androidModel[1] && !/^K$/i.test(androidModel[1].trim())) {
    device = mapBrandFromModel(androidModel[1].trim());
  } else if (/Android/i.test(ua)) {
    device = 'Android Phone';
  } else if (/Windows NT 10\.0/i.test(ua)) {
    device = 'Windows 10/11 PC';
  } else if (/Windows/i.test(ua)) {
    device = 'Windows PC';
  } else if (/Macintosh|Mac OS X/i.test(ua)) {
    device = 'Apple MacBook / macOS';
  } else if (/Linux/i.test(ua)) {
    device = 'Linux PC';
  } else {
    device = 'Desktop';
  }

  let browser = '';
  if (/Zalo/i.test(ua)) browser = 'Zalo';
  else if (/FBAN|FBAV|Messenger/i.test(ua)) browser = 'Facebook/Messenger';
  else if (/TikTok|Bytedance/i.test(ua)) browser = 'TikTok';
  else if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/CriOS|Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua)) browser = 'Safari';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';

  const parts = [device, browser].filter(Boolean);
  return parts.join(' · ').slice(0, 100) || 'Unknown';
}

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, async () => {
    await closeStore();
    process.exit(0);
  });
}
const VOICE_NAME_MAP = {
  Xb7hH8MSUJpSbSDYk0k2: 'Alice',
  JBFqnCBsd6RMkjVDRZzb: 'George',
  EXAVITQu4vr4xnSDxMaL: 'Sarah',
  hpp4J3VqNfWAUOO0d1Us: 'Bella',
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.glb': 'model/gltf-binary',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

function sendJson(res, status, data, extraHeaders = {}) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(payload);
}

function readBodyJson(req, limitBytes = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limitBytes) {
        reject(new Error('Request payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function getServerConfig() {
  const routerBaseUrl =
    runtimeRouterOverride.baseUrl ||
    envVal('NINEROUTER_BASE_URL', 'VITE_NINEROUTER_BASE_URL') ||
    '';
  const routerApiKey = runtimeRouterOverride.apiKey || envVal('NINEROUTER_API_KEY', 'VITE_NINEROUTER_API_KEY');
  const routerModels = parseCsv(envVal('NINEROUTER_MODELS', 'VITE_NINEROUTER_MODELS'), DEFAULT_NINEROUTER_MODELS);
  const shopAiKeyBaseUrl =
    runtimeShopAiKeyOverride.baseUrl || envVal('SHOPAIKEY_BASE_URL') || '';
  const shopAiKeyApiKey = runtimeShopAiKeyOverride.apiKey || envVal('SHOPAIKEY_API_KEY');
  const shopAiKeyModels =
    runtimeShopAiKeyOverride.models.length > 0
      ? runtimeShopAiKeyOverride.models
      : parseCsv(envVal('SHOPAIKEY_MODELS'), DEFAULT_SHOPAIKEY_MODELS);
  const envGeminiKeys = parseCsv(envVal('GEMINI_API_KEYS', 'VITE_GEMINI_API_KEYS'), []);
  const geminiApiKeys = Array.from(new Set([...envGeminiKeys, ...runtimeAddedGeminiKeys]));
  const geminiModels = parseCsv(envVal('GEMINI_MODELS', 'VITE_GEMINI_MODELS'), DEFAULT_GEMINI_MODELS);
  const elevenApiKey = envVal('ELEVENLABS_API_KEY', 'VITE_ELEVENLABS_API_KEY');
  const elevenBackupKey = envVal('ELEVENLABS_BACKUP_KEY', 'VITE_ELEVENLABS_BACKUP_KEY');
  const elevenVoiceId = envVal('ELEVENLABS_VOICE_ID', 'VITE_ELEVENLABS_VOICE_ID') || 'Xb7hH8MSUJpSbSDYk0k2';
  return {
    routerBaseUrl: routerBaseUrl.replace(/\/+$/, ''),
    routerApiKey,
    routerSource: runtimeRouterOverride.apiKey || runtimeRouterOverride.baseUrl ? 'admin' : 'env',
    routerModels,
    shopAiKeyBaseUrl: shopAiKeyBaseUrl.replace(/\/+$/, ''),
    shopAiKeyApiKey,
    shopAiKeySource:
      runtimeShopAiKeyOverride.apiKey || runtimeShopAiKeyOverride.baseUrl || runtimeShopAiKeyOverride.models.length > 0
        ? 'admin'
        : 'env',
    shopAiKeyModels,
    envGeminiKeys,
    geminiApiKeys,
    geminiModels,
    elevenApiKey,
    elevenBackupKey,
    elevenVoiceId,
  };
}

async function handleAiChat(req, res) {
  let body;
  try {
    body = await readBodyJson(req);
  } catch (err) {
    return sendJson(res, 400, { error: err.message });
  }

  const messages = Array.isArray(body.messages) ? body.messages : [];
  if (messages.length === 0) {
    return sendJson(res, 400, { error: 'messages array is required' });
  }

  const cookies = parseCookies(req);
  const sessionId = String(body.sessionId || cookies[SESSION_COOKIE_NAME] || '').trim() || null;
  const userName = String(body.userName || '').trim();
  const feature = String(body.feature || 'AI Chat').trim();

  const srv = getServerConfig();
  const temperature = typeof body.temperature === 'number' ? body.temperature : 0.4;
  const maxTokens = typeof body.maxTokens === 'number' ? body.maxTokens : 600;
  const jsonMode = Boolean(body.jsonMode);
  const fastMode = Boolean(body.fastMode);
  const attempts = [];
  const overallT0 = Date.now();
  const estimatedPromptTokens = estimateMessagesTokens(messages);

  // 1. PRIMARY: official Google AI Studio (Gemini API) — fastest & most faithful. Rotate keys for load spreading.
  const systemParts = messages.filter((m) => m.role === 'system').map((m) => ({ text: String(m.content || '') }));
  const contents = messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(m.content || '') }],
    }));

  const keyCount = srv.geminiApiKeys.length;
  const keyOffset = keyCount ? rrGeminiCursor++ % keyCount : 0;
  for (const model of srv.geminiModels) {
    const modelStatKey = `Google AI Studio · ${model}`;
    const nowMs = Date.now();
    // Smart exhaustive round-robin: try ALL healthy AI Studio keys before ever falling back to 9Router!
    const healthyIndices = [];
    for (let n = 0; n < keyCount; n++) {
      const idx = (keyOffset + n) % keyCount;
      const k = srv.geminiApiKeys[idx];
      const coolUntil = Math.max(
        geminiKeyCooldown.get(`${model}#${k}`) || 0,
        geminiKeyCooldown.get(`*#${k}`) || 0
      );
      if (coolUntil <= nowMs) healthyIndices.push(idx);
    }
    // If every key is in cooldown for this model, still probe the next cursor key once as recovery check
    const orderedKeys = healthyIndices.length > 0 ? healthyIndices : keyCount > 0 ? [keyOffset] : [];

    for (const i of orderedKeys) {
      const apiKey = srv.geminiApiKeys[i];
      const tag = `gemini/${model}#${i + 1}`;
      const t0 = Date.now();
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), fastMode ? 8500 : 12000);
      try {
        const supportsThinkingBudget = /^gemini-(2\.5|3)/.test(model);
        const payload = {
          contents,
          generationConfig: {
            temperature,
            maxOutputTokens: Math.max(maxTokens, fastMode ? 480 : 800),
            ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
            ...(fastMode && supportsThinkingBudget ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
          },
          ...(systemParts.length ? { systemInstruction: { parts: systemParts } } : {}),
        };
        const upRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: ctrl.signal,
            body: JSON.stringify(payload),
          }
        );
        clearTimeout(timer);

        if (!upRes.ok) {
          const errText = (await upRes.text().catch(() => '')).slice(0, 140);
          const errMsg = `HTTP ${upRes.status}: ${errText}`;
          attempts.push({ model: tag, ok: false, error: errMsg });
          recordAttemptFailure(modelStatKey, 'gemini', errMsg);
          touchGeminiKeyStat(apiKey, { ok: false, error: errMsg });
          if (upRes.status === 401 || upRes.status === 403) {
            geminiKeyCooldown.set(`*#${apiKey}`, Date.now() + 15 * 60_000);
          } else if (upRes.status === 404) {
            geminiKeyCooldown.set(`${model}#${apiKey}`, Date.now() + 10 * 60_000);
          } else if (upRes.status === 429 || upRes.status === 503) {
            geminiKeyCooldown.set(`${model}#${apiKey}`, Date.now() + 60_000);
          }
          continue;
        }

        const j = await upRes.json();
        const content = j?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || '')
          .join('')
          .trim();
        if (!content) {
          attempts.push({ model: tag, ok: false, error: 'Empty candidate' });
          recordAttemptFailure(modelStatKey, 'gemini', 'Empty candidate');
          touchGeminiKeyStat(apiKey, { ok: false, error: 'Empty candidate' });
          continue;
        }

        const latencyMs = Date.now() - t0;
        const u = j?.usageMetadata;
        const hasRealUsage = Boolean(u && (u.promptTokenCount || u.candidatesTokenCount || u.totalTokenCount));
        const promptTokens = hasRealUsage ? Number(u.promptTokenCount || 0) : estimatedPromptTokens;
        const completionTokens = hasRealUsage ? Number(u.candidatesTokenCount || 0) : estimateTokensFromText(content);
        const totalTokens = hasRealUsage
          ? Number(u.totalTokenCount || promptTokens + completionTokens)
          : promptTokens + completionTokens;

        attempts.push({ model: tag, ok: true });
        touchGeminiKeyStat(apiKey, { ok: true, tokens: totalTokens, latencyMs, model });
        recordAiCallResult({
          sessionId,
          userName,
          feature,
          ok: true,
          provider: 'gemini',
          modelKey: modelStatKey,
          modelLabel: `${modelStatKey} (Key #${i + 1})`,
          latencyMs,
          promptTokens,
          completionTokens,
          totalTokens,
          estimated: !hasRealUsage,
          fallbackUsed: attempts.length > 1,
          attemptsCount: attempts.length,
        });

        return sendJson(res, 200, {
          content,
          meta: {
            provider: 'gemini',
            modelUsed: `${modelStatKey} (Key #${i + 1})`,
            keyTag: `Key #${i + 1} (${maskKey(apiKey)})`,
            latencyMs,
            viaProxy: true,
            fallbackNote: attempts.length > 1 ? 'Tự xoay sang key/model AI Studio khỏe' : undefined,
            usage: { promptTokens, completionTokens, totalTokens, estimated: !hasRealUsage },
            attempts,
          },
        });
      } catch (err) {
        clearTimeout(timer);
        const errMsg = err instanceof Error ? err.message : String(err);
        attempts.push({ model: tag, ok: false, error: errMsg });
        recordAttemptFailure(modelStatKey, 'gemini', errMsg);
        touchGeminiKeyStat(apiKey, { ok: false, error: errMsg });
      }
    }
  }

  // 2. TIER 2 BACKUP: ShopAIKey lightweight Gemini models (gemini-3.1-flash-lite → gemini-3.5-flash-lite)
  if (srv.shopAiKeyBaseUrl && srv.shopAiKeyApiKey) {
    for (const model of srv.shopAiKeyModels.slice(0, 3)) {
      const modelStatKey = `ShopAIKey · ${model}`;
      const t0 = Date.now();
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 16000);
      try {
        const upRes = await fetch(`${srv.shopAiKeyBaseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${srv.shopAiKeyApiKey}`,
          },
          signal: ctrl.signal,
          body: JSON.stringify({
            model,
            messages,
            temperature,
            max_tokens: Math.max(maxTokens, fastMode ? 480 : 800),
            stream: false,
            ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
          }),
        });
        clearTimeout(timer);

        if (!upRes.ok) {
          const errText = (await upRes.text().catch(() => '')).slice(0, 140);
          const errMsg = `HTTP ${upRes.status}: ${errText}`;
          attempts.push({ model: `shopaikey/${model}`, ok: false, error: errMsg });
          recordAttemptFailure(modelStatKey, 'shopaikey', errMsg);
          if (upRes.status === 401 || upRes.status === 402 || upRes.status === 403) break;
          continue;
        }

        const { content, usage } = extractChatPayload(await upRes.text());
        if (!content) {
          attempts.push({ model: `shopaikey/${model}`, ok: false, error: 'Empty content' });
          recordAttemptFailure(modelStatKey, 'shopaikey', 'Empty content');
          continue;
        }

        const latencyMs = Date.now() - t0;
        const hasRealUsage = Boolean(usage && (usage.prompt_tokens || usage.completion_tokens || usage.total_tokens));
        const promptTokens = hasRealUsage ? Number(usage.prompt_tokens || 0) : estimatedPromptTokens;
        const completionTokens = hasRealUsage ? Number(usage.completion_tokens || 0) : estimateTokensFromText(content);
        const totalTokens = hasRealUsage
          ? Number(usage.total_tokens || promptTokens + completionTokens)
          : promptTokens + completionTokens;

        attempts.push({ model: `shopaikey/${model}`, ok: true });
        recordAiCallResult({
          sessionId,
          userName,
          feature,
          ok: true,
          provider: 'shopaikey',
          modelKey: modelStatKey,
          modelLabel: modelStatKey,
          latencyMs,
          promptTokens,
          completionTokens,
          totalTokens,
          estimated: !hasRealUsage,
          fallbackUsed: true,
          attemptsCount: attempts.length,
        });

        return sendJson(res, 200, {
          content,
          meta: {
            provider: 'shopaikey',
            modelUsed: modelStatKey,
            latencyMs,
            viaProxy: true,
            fallbackNote: 'AI Studio bận → tự chuyển ShopAIKey (Tầng 2)',
            usage: { promptTokens, completionTokens, totalTokens, estimated: !hasRealUsage },
            attempts,
          },
        });
      } catch (err) {
        clearTimeout(timer);
        const errMsg = err instanceof Error ? err.message : String(err);
        attempts.push({ model: `shopaikey/${model}`, ok: false, error: errMsg });
        recordAttemptFailure(modelStatKey, 'shopaikey', errMsg);
      }
    }
  }

  // 3. TIER 3 BACKUP: 9Router (Antigravity → Free models)
  if (srv.routerBaseUrl && srv.routerApiKey) {
    for (const model of srv.routerModels.slice(0, 4)) {
      const modelStatKey = `9Router · ${model}`;
      const t0 = Date.now();
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 16000);
      try {
        const upRes = await fetch(`${srv.routerBaseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${srv.routerApiKey}`,
          },
          signal: ctrl.signal,
          body: JSON.stringify({ model, messages, temperature, max_tokens: maxTokens, stream: false }),
        });
        clearTimeout(timer);

        if (!upRes.ok) {
          const errText = (await upRes.text().catch(() => '')).slice(0, 140);
          const errMsg = `HTTP ${upRes.status}: ${errText}`;
          attempts.push({ model, ok: false, error: errMsg });
          recordAttemptFailure(modelStatKey, '9router', errMsg);
          if (upRes.status === 401 || upRes.status === 403) break;
          continue;
        }

        const { content, usage } = extractChatPayload(await upRes.text());
        if (!content) {
          attempts.push({ model, ok: false, error: 'Empty content' });
          recordAttemptFailure(modelStatKey, '9router', 'Empty content');
          continue;
        }

        const latencyMs = Date.now() - t0;
        const hasRealUsage = Boolean(usage && (usage.prompt_tokens || usage.completion_tokens || usage.total_tokens));
        const promptTokens = hasRealUsage ? Number(usage.prompt_tokens || 0) : estimatedPromptTokens;
        const completionTokens = hasRealUsage ? Number(usage.completion_tokens || 0) : estimateTokensFromText(content);
        const totalTokens = hasRealUsage
          ? Number(usage.total_tokens || promptTokens + completionTokens)
          : promptTokens + completionTokens;

        attempts.push({ model, ok: true });
        recordAiCallResult({
          sessionId,
          userName,
          feature,
          ok: true,
          provider: '9router',
          modelKey: modelStatKey,
          modelLabel: modelStatKey,
          latencyMs,
          promptTokens,
          completionTokens,
          totalTokens,
          estimated: !hasRealUsage,
          fallbackUsed: true,
          attemptsCount: attempts.length,
        });

        return sendJson(res, 200, {
          content,
          meta: {
            provider: '9router',
            modelUsed: modelStatKey,
            latencyMs,
            viaProxy: true,
            fallbackNote: 'AI Studio bận → dùng 9Router dự phòng',
            usage: { promptTokens, completionTokens, totalTokens, estimated: !hasRealUsage },
            attempts,
          },
        });
      } catch (err) {
        clearTimeout(timer);
        const errMsg = err instanceof Error ? err.message : String(err);
        attempts.push({ model, ok: false, error: errMsg });
        recordAttemptFailure(modelStatKey, '9router', errMsg);
      }
    }
  }

  const finalError = `Tất cả model AI đều thất bại (${attempts
    .slice(-3)
    .map((a) => `${a.model}: ${a.error}`)
    .join(' | ')})`;

  recordAiCallResult({
    sessionId,
    userName,
    feature,
    ok: false,
    provider: 'none',
    modelKey: '',
    modelLabel: 'Thất bại toàn bộ',
    latencyMs: Date.now() - overallT0,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    estimated: false,
    fallbackUsed: attempts.length > 1,
    attemptsCount: attempts.length,
    error: finalError,
  });

  return sendJson(res, 502, {
    error: finalError,
    attempts,
  });
}
async function handleTts(req, res) {
  let body;
  try {
    body = await readBodyJson(req);
  } catch (err) {
    return sendJson(res, 400, { error: err.message });
  }

  const text = String(body.text || '').trim().slice(0, 1200);
  if (!text) return sendJson(res, 400, { error: 'text is required' });

  const sessionId = parseCookies(req)[SESSION_COOKIE_NAME] || null;
  const srv = getServerConfig();
  const voiceId = String(body.voiceId || srv.elevenVoiceId).trim();
  const lang = body.lang === 'vi' ? 'vi' : 'en';
  const shortName = VOICE_NAME_MAP[voiceId] || 'HD';
  const langSuffix = lang === 'vi' ? ' VI' : '';

  const keysToTry = [];
  if (srv.elevenApiKey) {
    keysToTry.push({ key: srv.elevenApiKey, provider: 'elevenlabs-primary', label: `ElevenLabs · ${shortName}${langSuffix} (#1)` });
  }
  if (srv.elevenBackupKey && srv.elevenBackupKey !== srv.elevenApiKey) {
    keysToTry.push({ key: srv.elevenBackupKey, provider: 'elevenlabs-backup', label: `ElevenLabs · ${shortName}${langSuffix} (#2)` });
  }

  if (keysToTry.length === 0) {
    return sendJson(res, 503, { error: 'Chưa cấu hình ElevenLabs key trên server', reason: 'Server chưa có key ElevenLabs' });
  }

  // Prioritize healthy non-cooled-down ElevenLabs keys first so we don't waste 200ms hitting an exhausted key every turn
  const nowMs = Date.now();
  const orderedKeys = [...keysToTry].sort((a, b) => {
    const aCool = (elevenKeyCooldown.get(a.key) || 0) > nowMs ? 1 : 0;
    const bCool = (elevenKeyCooldown.get(b.key) || 0) > nowMs ? 1 : 0;
    return aCool - bCool;
  });

  const reasons = [];
  for (const entry of orderedKeys) {
    const keyLabel = entry.provider === 'elevenlabs-primary' ? 'ElevenLabs Key #1' : 'ElevenLabs Key #2';
    const t0 = Date.now();
    try {
      const upRes = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
        method: 'POST',
        headers: {
          'xi-api-key': entry.key,
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
        },
        body: JSON.stringify({
          text,
          model_id: 'eleven_flash_v2_5',
          language_code: lang,
          voice_settings: {
            stability: 0.58,
            similarity_boost: 0.78,
            style: 0.15,
            use_speaker_boost: true,
          },
        }),
      });

      if (!upRes.ok) {
        const errRaw = (await upRes.text().catch(() => '')).slice(0, 140);
        const isQuota = upRes.status === 401 || upRes.status === 402 || upRes.status === 429 || /quota|credit|limit|exceeded/i.test(errRaw);
        const reasonText = isQuota ? `Hết hạn mức ElevenLabs (HTTP ${upRes.status})` : `Lỗi ElevenLabs HTTP ${upRes.status}`;
        if (isQuota) {
          elevenKeyCooldown.set(entry.key, Date.now() + 10 * 60_000);
        }
        reasons.push(reasonText);
        void recordTtsCall({ sessionId, keyLabel, ok: false, chars: text.length, latencyMs: Date.now() - t0, voice: shortName, lang, error: reasonText });
        continue;
      }

      const audioBuf = Buffer.from(await upRes.arrayBuffer());
      void recordTtsCall({
        sessionId,
        keyLabel,
        ok: true,
        chars: text.length,
        latencyMs: Date.now() - t0,
        voice: shortName,
        lang,
        fallbackUsed: reasons.length > 0,
      });
      const headers = {
        'Content-Type': 'audio/mpeg',
        'Content-Length': String(audioBuf.length),
        'Cache-Control': 'private, max-age=3600',
        'X-Voice-Provider': entry.provider,
        'X-Voice-Label': encodeURIComponent(entry.label),
      };
      if (entry.provider === 'elevenlabs-backup' && reasons.length > 0) {
        headers['X-Voice-Fallback-Reason'] = encodeURIComponent(`Key #1 gặp lỗi (${reasons[0]}) → Tự chuyển Key #2`);
      }
      res.writeHead(200, headers);
      res.end(audioBuf);
      return;
    } catch (err) {
      const netReason = `Mất kết nối ElevenLabs (${err instanceof Error ? err.message : 'network'})`;
      reasons.push(netReason);
      void recordTtsCall({ sessionId, keyLabel, ok: false, chars: text.length, latencyMs: Date.now() - t0, voice: shortName, lang, error: netReason });
    }
  }

  return sendJson(res, 502, {
    error: reasons[reasons.length - 1] || 'ElevenLabs failed',
    reason: reasons[reasons.length - 1] || 'Lỗi ElevenLabs',
  });
}

async function handleTtsQuota(res) {
  const srv = getServerConfig();
  if (!srv.elevenApiKey) {
    return sendJson(res, 200, { configured: false, error: 'Chưa có key ElevenLabs trên server' });
  }
  try {
    const upRes = await fetch('https://api.elevenlabs.io/v1/user/subscription', {
      headers: { 'xi-api-key': srv.elevenApiKey },
    });
    if (!upRes.ok) {
      return sendJson(res, 200, {
        tier: 'unknown',
        used: 0,
        limit: 0,
        remaining: 0,
        checkedAt: Date.now(),
        error: `HTTP ${upRes.status}`,
      });
    }
    const sub = await upRes.json();
    const used = sub.character_count ?? 0;
    const limit = sub.character_limit ?? 0;
    return sendJson(res, 200, {
      tier: sub.tier || 'free',
      used,
      limit,
      remaining: Math.max(0, limit - used),
      checkedAt: Date.now(),
    });
  } catch (err) {
    return sendJson(res, 200, {
      tier: 'error',
      used: 0,
      limit: 0,
      remaining: 0,
      checkedAt: Date.now(),
      error: err instanceof Error ? err.message : 'Network error',
    });
  }
}

const COMPRESSIBLE_EXTS = new Set(['.html', '.js', '.mjs', '.css', '.svg', '.json', '.txt']);
const staticCompressCache = new Map(); // `${filePath}:${mtimeMs}:${enc}` -> Buffer

function getCompressedAsset(filePath, mtimeMs, enc) {
  const key = `${filePath}:${mtimeMs}:${enc}`;
  const hit = staticCompressCache.get(key);
  if (hit) return hit;
  const raw = fs.readFileSync(filePath);
  const out =
    enc === 'br'
      ? zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } })
      : enc === 'gzip'
      ? zlib.gzipSync(raw, { level: 6 })
      : raw;
  if (staticCompressCache.size > 160) {
    staticCompressCache.clear();
  }
  staticCompressCache.set(key, out);
  return out;
}

function serveStaticFile(req, res, pathname) {
  const safePath = path.normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(DIST_DIR, safePath === '/' ? 'index.html' : safePath);

  if (!filePath.startsWith(DIST_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // Never fall back to index.html for missing static assets (JS/CSS/media) — return 404 so Vite can recover cleanly
    const reqExt = path.extname(pathname).toLowerCase();
    if (pathname.startsWith('/assets/') || (reqExt && reqExt !== '.html')) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('Asset not found');
      return;
    }
    // SPA fallback to index.html for client-side routes (e.g. /admin)
    filePath = path.join(DIST_DIR, 'index.html');
    if (!fs.existsSync(filePath)) {
      res.writeHead(404);
      res.end('Build not found — run npm run build first.');
      return;
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const stat = fs.statSync(filePath);
  const cacheControl =
    ext === '.html'
      ? 'no-cache'
      : pathname.startsWith('/assets/')
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=86400';

  // Support HTTP Range Requests (crucial for smooth HTML5 MP3 audio seeking on Chrome/iOS/Safari!)
  const range = req.headers.range;
  if (range) {
    const match = range.match(/bytes=(\d*)-(\d*)/);
    if (match) {
      const start = match[1] ? parseInt(match[1], 10) : 0;
      const end = match[2] ? Math.min(parseInt(match[2], 10), stat.size - 1) : stat.size - 1;
      if (start <= end && start < stat.size) {
        res.writeHead(206, {
          'Content-Type': contentType,
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(end - start + 1),
          'Cache-Control': cacheControl,
        });
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        fs.createReadStream(filePath, { start, end }).pipe(res);
        return;
      }
    }
  }

  const etag = `W/"${stat.size}-${Math.floor(stat.mtimeMs)}"`;
  if (req.headers['if-none-match'] === etag && !req.headers.range) {
    res.writeHead(304, { ETag: etag, 'Cache-Control': cacheControl });
    res.end();
    return;
  }

  // Brotli / Gzip compression with RAM cache for text/code assets (cuts JS/CSS transfer by ~70%!)
  if (COMPRESSIBLE_EXTS.has(ext) && stat.size > 1024 && !req.headers.range) {
    const acceptEnc = String(req.headers['accept-encoding'] || '');
    const enc = acceptEnc.includes('br') ? 'br' : acceptEnc.includes('gzip') ? 'gzip' : '';
    if (enc) {
      const buf = getCompressedAsset(filePath, stat.mtimeMs, enc);
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Encoding': enc,
        'Content-Length': String(buf.length),
        Vary: 'Accept-Encoding',
        ETag: etag,
        'Cache-Control': cacheControl,
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      res.end(buf);
      return;
    }
  }

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': String(stat.size),
    'Accept-Ranges': 'bytes',
    ETag: etag,
    'Cache-Control': cacheControl,
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(filePath).pipe(res);
}

const VN_LETTER_CLASS = 'A-Za-zÀÁÂÃÈÉÊÌÍÒÓÔÕÙÚÝàáâãèéêìíòóôõùúýĂăĐđĨĩŨũƠơƯưẠ-ỹ';
const VN_NAME_REGEX = new RegExp(`^[${VN_LETTER_CLASS}]+(?:\\s+[${VN_LETTER_CLASS}]+)*$`);
const NON_VN_LETTER_REGEX = /[fjwzFJWZ]/;
const REPEATED_CHAR_REGEX = /(.)\1{2,}/i;
const VN_VOWEL_CHAR = 'aăâeêioôơuưyàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ';
const VN_TONED_VOWEL_REGEX = /[àáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/g;
const VN_ONSET = '(?:ngh|ch|gh|gi|kh|ng|nh|ph|qu|th|tr|[bcdđghklmnprstvx])?';
const VN_CODA = '(?:ch|ng|nh|[cmnpt])?';
const VN_SYLLABLE_REGEX = new RegExp(`^${VN_ONSET}[${VN_VOWEL_CHAR}]{1,3}${VN_CODA}$`);
const VN_INITIAL_PREFIX_REGEX = /^[A-ZĐ]([A-ZĐ][a-zà-ỹ]+)$/;
const BLOCKED_JUNK_WORDS = new Set([
  'ok', 'okay', 'like', 'test', 'admin', 'user', 'guest', 'hello', 'hi', 'hey',
  'lol', 'lmao', 'haha', 'hehe', 'hihi', 'abc', 'xyz', 'none', 'null', 'bot',
  'yes', 'no', 'good', 'nice', 'pro', 'vip', 'bro', 'bruh', 'name', 'ten',
  'khong', 'ko', 'cc', 'dm', 'vl', 'cl',
  'cứt', 'cut', 'cục', 'địt', 'dit', 'đụ', 'du', 'lồn', 'lon', 'cặc', 'cac',
  'buồi', 'buoi', 'đéo', 'deo', 'vãi', 'vai', 'chó', 'cho', 'ngu', 'điên',
  'dien', 'khùng', 'khung', 'đĩ', 'di', 'phò', 'pho', 'súc', 'vật', 'óc',
]);

function isValidVietnameseSyllable(word) {
  const nfc = String(word || '').normalize('NFC');
  const lower = nfc.toLowerCase();
  if (BLOCKED_JUNK_WORDS.has(lower)) return false;
  const checkCore = (s) => {
    const low = s.toLowerCase();
    if (BLOCKED_JUNK_WORDS.has(low)) return false;
    if (!VN_SYLLABLE_REGEX.test(low)) return false;
    const toneMatches = low.match(VN_TONED_VOWEL_REGEX);
    if (toneMatches && toneMatches.length > 1) return false;
    return true;
  };
  if (checkCore(nfc)) return true;
  const prefixMatch = nfc.match(VN_INITIAL_PREFIX_REGEX);
  if (prefixMatch && checkCore(prefixMatch[1])) return true;
  return false;
}

function validateVietnameseName(raw) {
  const normalized = String(raw || '').normalize('NFC').trim().replace(/\s+/g, ' ');
  if (normalized.length < 2) {
    return { valid: false, normalized, error: 'Vui lòng nhập tên tiếng Việt ít nhất 2 ký tự (ví dụ: Minh Trí, MThư).' };
  }
  if (normalized.length > 40) return { valid: false, normalized, error: 'Tên quá dài (tối đa 40 ký tự).' };
  if (!VN_NAME_REGEX.test(normalized)) {
    return { valid: false, normalized, error: 'Tên chỉ được chứa chữ cái tiếng Việt và dấu cách (không số/ký tự đặc biệt như ???).' };
  }
  if (NON_VN_LETTER_REGEX.test(normalized)) {
    return { valid: false, normalized, error: 'Vui lòng nhập tên tiếng Việt chuẩn (không chứa f, j, w, z).' };
  }
  if (REPEATED_CHAR_REGEX.test(normalized)) {
    return { valid: false, normalized, error: 'Tên không hợp lệ (không lặp ký tự liên tiếp).' };
  }
  const words = normalized.split(' ');
  if (words.length > 5) return { valid: false, normalized, error: 'Tên tối đa 5 từ (ví dụ: Nguyễn Minh Trí).' };
  for (const w of words) {
    if (w.length > 7 || !isValidVietnameseSyllable(w)) {
      return { valid: false, normalized, error: `Từ "${w}" chưa đúng âm tiết tiếng Việt. Hãy nhập tên thật nhé (ví dụ: Minh Trí, MThư, Kiều).` };
    }
  }
  return { valid: true, normalized };
}

function validateSimpleName(raw) {
  const normalized = String(raw || '').normalize('NFC').trim().replace(/\s+/g, ' ');
  if (!normalized) {
    return { valid: false, normalized, error: 'Vui lòng nhập tên của bạn nhé!' };
  }
  if (normalized.length > 50) {
    return { valid: false, normalized: normalized.slice(0, 50), error: 'Tên tối đa 50 ký tự nhé!' };
  }
  return { valid: true, normalized };
}

async function handleSessionStart(req, res) {
  let body;
  try {
    body = await readBodyJson(req);
  } catch (err) {
    return sendJson(res, 400, { error: err.message });
  }

  const check = validateSimpleName(body.name);
  if (!check.valid) {
    const cookies = parseCookies(req);
    const deviceId = getRequestDeviceId(req, cookies, body.deviceId);
    const deviceFp = computeDeviceFingerprint(req);
    const deviceName = parseDeviceName(req, body.deviceHint);
    void recordFailedNameAttempt({
      attemptedName: body.name,
      reason: check.error,
      deviceId,
      deviceName,
      deviceFp,
    });
    return sendJson(res, 400, { error: check.error });
  }
  const name = check.normalized;

  const cookies = parseCookies(req);
  const existingId = cookies[SESSION_COOKIE_NAME];
  const deviceId = getRequestDeviceId(req, cookies, body.deviceId);
  const deviceFp = computeDeviceFingerprint(req);
  const session = await startOrResumeSession({
    existingId,
    deviceId,
    deviceFp,
    name,
    currentTab: body.currentTab,
    device: detectDevice(req),
    deviceName: parseDeviceName(req, body.deviceHint || req.headers['x-device-hint']),
  });
  triggerGeoLookupForSession(req, session.id);

  recordActivityEvent({
    sessionId: session.id,
    userName: session.name,
    eventType: 'join',
    label: `Vào học (${detectDevice(req)})`,
    detail: body.currentTab
      ? `Bắt đầu tại mục ${TAB_NAME_VN[body.currentTab] || body.currentTab}`
      : 'Bắt đầu phiên ôn tập',
    tab: body.currentTab || 'dashboard',
  }).catch(() => {});

  return sendJson(res, 200, { session }, { 'Set-Cookie': buildSessionCookies(session.id, deviceId || session.id) });
}

async function handleSessionMe(req, res) {
  const cookies = parseCookies(req);
  if (cookies[LOGGED_OUT_COOKIE] === '1') {
    return sendJson(
      res,
      200,
      { session: null },
      {
        'Set-Cookie': [
          'ket6_sid=; Path=/; SameSite=Lax; Max-Age=0',
          'ket6_uname=; Path=/; SameSite=Lax; Max-Age=0',
          `${SESSION_COOKIE_NAME}=; Path=/; SameSite=Lax; Max-Age=0`,
          `${USER_NAME_COOKIE}=; Path=/; SameSite=Lax; Max-Age=0`,
        ],
      }
    );
  }
  const sid = cookies[SESSION_COOKIE_NAME];
  const deviceId = getRequestDeviceId(req, cookies, '');
  const deviceFp = computeDeviceFingerprint(req);
  const rawUname = cookies[USER_NAME_COOKIE];
  const unameCheck = validateSimpleName(rawUname);
  const validUname = unameCheck.valid ? unameCheck.normalized : '';
  if (!sid && !validUname) {
    return sendJson(res, 200, { session: null });
  }
  const session = await rehydrateOrTouchSession({
    sid,
    deviceId,
    deviceFp,
    name: validUname,
    currentTab: 'dashboard',
    device: detectDevice(req),
    deviceName: parseDeviceName(req, req.headers['x-device-hint']),
  });
  if (session && validateSimpleName(session.name).valid) {
    triggerGeoLookupForSession(req, session.id);
    return sendJson(res, 200, { session }, { 'Set-Cookie': buildSessionCookies(session.id, deviceId || session.id) });
  }
  return sendJson(
    res,
    200,
    { session: null },
    {
      'Set-Cookie': [
        'ket6_sid=; Path=/; SameSite=Lax; Max-Age=0',
        'ket6_uname=; Path=/; SameSite=Lax; Max-Age=0',
        `${SESSION_COOKIE_NAME}=; Path=/; SameSite=Lax; Max-Age=0`,
        `${USER_NAME_COOKIE}=; Path=/; SameSite=Lax; Max-Age=0`,
      ],
    }
  );
}

async function handleSessionHeartbeat(req, res) {
  let body = {};
  try {
    body = await readBodyJson(req);
  } catch {
    // allow empty or beacon body
  }
  const cookies = parseCookies(req);
  const sid = String(body.sessionId || cookies[SESSION_COOKIE_NAME] || '').trim();
  const rawUname = String(body.userName || cookies[USER_NAME_COOKIE] || '').trim();
  const nameCheck = validateSimpleName(rawUname);
  if (!sid || !nameCheck.valid) {
    return sendJson(res, 200, { ok: false, reason: 'require_relogin' });
  }
  const result = await heartbeatSession({
    sid,
    name: nameCheck.normalized,
    currentTab: body.currentTab,
    device: detectDevice(req),
    deviceName: parseDeviceName(req, body.deviceHint || req.headers['x-device-hint']),
    activeDeltaSec: body.activeDeltaSec,
    ending: Boolean(body.ending),
  });
  if (result.ok) {
    triggerGeoLookupForSession(req, sid);
  }
  return sendJson(res, 200, result);
}

async function handleSessionEnd(req, res) {
  let body = {};
  try {
    body = await readBodyJson(req);
  } catch {
    // ignore
  }
  const cookies = parseCookies(req);
  const sid = String(body.sessionId || cookies[SESSION_COOKIE_NAME] || '').trim();
  if (sid) {
    await endSession(sid);
  }
  return sendJson(
    res,
    200,
    { ok: true },
    {
      'Set-Cookie': [
        'ket6_sid=; Path=/; SameSite=Lax; Max-Age=0',
        'ket6_uname=; Path=/; SameSite=Lax; Max-Age=0',
        `${SESSION_COOKIE_NAME}=; Path=/; SameSite=Lax; Max-Age=0`,
        `${USER_NAME_COOKIE}=; Path=/; SameSite=Lax; Max-Age=0`,
        `${LOGGED_OUT_COOKIE}=1; Path=/; SameSite=Lax; Max-Age=2592000`,
      ],
    }
  );
}

function isAdminAuthorized(req) {
  const expected = getAdminPasscode();
  const provided = String(req.headers['x-admin-passcode'] || '').trim();
  return Boolean(expected && provided && provided === expected);
}

async function handleAdminStats(req, res) {
  if (!isAdminAuthorized(req)) {
    return sendJson(res, 401, { error: 'Unauthorized: sai mật khẩu quản trị' });
  }
  const stats = await getAdminStats(ONLINE_WINDOW_MS);
  return sendJson(res, 200, stats);
}

function maskKey(k) {
  const s = String(k || '');
  return s.length > 8 ? `…${s.slice(-4)}` : '…';
}

async function timedFetchJson(url, init, timeoutMs = 12000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const t0 = Date.now();
  try {
    const r = await fetch(url, { ...init, signal: ctrl.signal });
    const text = await r.text().catch(() => '');
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      // not json
    }
    return { status: r.status, ok: r.ok, json, text: text.slice(0, 160), ms: Date.now() - t0 };
  } catch (err) {
    return { status: 0, ok: false, json: null, text: err instanceof Error ? err.message : String(err), ms: Date.now() - t0 };
  } finally {
    clearTimeout(timer);
  }
}

// Admin "Test hạn mức": checks every ElevenLabs key (real quota), every Gemini key and 9Router with a tiny live ping.
async function handleAdminQuotaTest(req, res) {
  if (!isAdminAuthorized(req)) {
    return sendJson(res, 401, { error: 'Unauthorized: sai mật khẩu quản trị' });
  }
  const srv = getServerConfig();

  const elevenKeys = [srv.elevenApiKey, srv.elevenBackupKey].filter(Boolean);
  const elevenJobs = elevenKeys.map(async (key, i) => {
    const r = await timedFetchJson('https://api.elevenlabs.io/v1/user/subscription', { headers: { 'xi-api-key': key } });
    const used = Number(r.json?.character_count ?? 0);
    const limit = Number(r.json?.character_limit ?? 0);
    const remaining = Math.max(0, limit - used);

    // If subscription returns HTTP 200 but 0 remaining chars, mark clearly as exhausted!
    if (r.ok) {
      const exhausted = limit > 0 && remaining <= 0;
      if (exhausted) elevenKeyCooldown.set(key, Date.now() + 10 * 60_000);
      return {
        label: `ElevenLabs Key #${i + 1}`,
        key: maskKey(key),
        ok: !exhausted,
        status: r.status,
        exhausted,
        tier: r.json?.tier || null,
        used,
        limit,
        remaining,
        resetAt: r.json?.next_character_count_reset_unix ? r.json.next_character_count_reset_unix * 1000 : null,
        latencyMs: r.ms,
        error: exhausted ? `Hết hạn mức (${used}/${limit} ký tự)` : undefined,
      };
    }

    // Scoped key without `user_read` permission: probe actual TTS endpoint with 2 chars to verify if voice works!
    if (r.status === 401 && /user_read/i.test(r.text)) {
      const probe = await timedFetchJson(
        `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(srv.elevenVoiceId)}`,
        {
          method: 'POST',
          headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
          body: JSON.stringify({ text: 'Hi', model_id: 'eleven_flash_v2_5', language_code: 'en' }),
        }
      );
      return {
        label: `ElevenLabs Key #${i + 1}`,
        key: maskKey(key),
        model: probe.ok ? 'TTS OK (key ẩn quyền xem quota)' : undefined,
        ok: probe.ok,
        status: probe.status,
        exhausted: probe.status === 402 || probe.status === 429,
        latencyMs: probe.ms,
        error: probe.ok ? undefined : probe.text,
      };
    }

    return {
      label: `ElevenLabs Key #${i + 1}`,
      key: maskKey(key),
      ok: false,
      status: r.status,
      exhausted: r.status === 402 || r.status === 429,
      latencyMs: r.ms,
      error: r.text,
    };
  });

  const geminiModel = srv.geminiModels[0];
  const geminiJobs = srv.geminiApiKeys.map(async (key, i) => {
    const r = await timedFetchJson(
      `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: 'Reply OK' }] }],
          generationConfig: { maxOutputTokens: 8, temperature: 0 },
        }),
      }
    );
    return {
      label: `Gemini Key #${i + 1}`,
      key: maskKey(key),
      model: geminiModel,
      ok: r.ok,
      status: r.status,
      exhausted: r.status === 429,
      latencyMs: r.ms,
      error: r.ok ? undefined : r.text,
    };
  });

  const routerJobs = [];
  if (srv.shopAiKeyBaseUrl && srv.shopAiKeyApiKey) {
    const model = srv.shopAiKeyModels[0] || 'gemini-3.1-flash-lite';
    routerJobs.push(
      (async () => {
        const r = await timedFetchJson(
          `${srv.shopAiKeyBaseUrl}/chat/completions`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.shopAiKeyApiKey}` },
            body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Reply OK' }], max_tokens: 12, stream: false }),
          },
          16000
        );
        return {
          label: 'ShopAIKey (Tầng 2 · Gemini nhẹ)',
          key: maskKey(srv.shopAiKeyApiKey),
          model,
          ok: r.ok,
          status: r.status,
          exhausted: r.status === 402 || r.status === 429,
          latencyMs: r.ms,
          error: r.ok ? undefined : r.text,
        };
      })()
    );
  }
  if (srv.routerBaseUrl && srv.routerApiKey) {
    const model = srv.routerModels[0];
    routerJobs.push(
      (async () => {
        const r = await timedFetchJson(`${srv.routerBaseUrl}/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.routerApiKey}` },
          body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Reply OK' }], max_tokens: 8, stream: false }),
        }, 16000);
        return {
          label: '9Router',
          key: maskKey(srv.routerApiKey),
          model,
          ok: r.ok,
          status: r.status,
          exhausted: r.status === 429,
          latencyMs: r.ms,
          error: r.ok ? undefined : r.text,
        };
      })()
    );
  }

  const [elevenlabs, gemini, router] = await Promise.all([
    Promise.all(elevenJobs),
    Promise.all(geminiJobs),
    Promise.all(routerJobs),
  ]);

  return sendJson(res, 200, { testedAt: Date.now(), elevenlabs, gemini, router });
}

function buildAdminKeysPayload() {
  const srv = getServerConfig();
  const envSet = new Set(srv.envGeminiKeys);
  const now = Date.now();
  const primaryModel = srv.geminiModels[0] || 'gemini-3.1-flash-lite';

  const geminiKeys = srv.geminiApiKeys.map((k, idx) => {
    const stat = geminiKeyTelemetry.get(k);
    const coolUntil = Math.max(
      geminiKeyCooldown.get(`${primaryModel}#${k}`) || 0,
      geminiKeyCooldown.get(`*#${k}`) || 0
    );
    const cooldownSec = coolUntil > now ? Math.ceil((coolUntil - now) / 1000) : 0;
    const avgLatencyMs = stat && stat.okCount > 0 ? Math.round(stat.totalLatencyMs / stat.okCount) : 0;
    return {
      index: idx + 1,
      mask: maskKey(k),
      source: envSet.has(k) ? 'env' : 'admin',
      removable: !envSet.has(k),
      okCount: stat?.okCount || 0,
      failCount: stat?.failCount || 0,
      tokens: stat?.tokens || 0,
      avgLatencyMs,
      cooldownSec,
      lastModel: stat?.lastModel || '',
      lastError: stat?.lastError || '',
      lastUsedAt: stat?.lastUsedAt || 0,
    };
  });

  return {
    routingOrder: [
      {
        tier: 1,
        providerKey: 'gemini',
        name: 'Google AI Studio (Free)',
        configured: geminiKeys.length > 0,
        keyMask: `${geminiKeys.length} key`,
        detail: `Xoay vòng ${geminiKeys.length} key · ${srv.geminiModels.join(' → ')}`,
      },
      {
        tier: 2,
        providerKey: 'shopaikey',
        name: 'ShopAIKey (Gemini nhẹ)',
        configured: Boolean(srv.shopAiKeyBaseUrl && srv.shopAiKeyApiKey),
        keyMask: srv.shopAiKeyApiKey ? maskKey(srv.shopAiKeyApiKey) : '',
        detail: srv.shopAiKeyModels.join(' → '),
      },
      {
        tier: 3,
        providerKey: '9router_ag',
        name: '9Router Antigravity',
        configured: Boolean(srv.routerBaseUrl && srv.routerApiKey),
        keyMask: srv.routerApiKey ? maskKey(srv.routerApiKey) : '',
        detail: srv.routerModels.filter((m) => !m.includes('free')).join(' → ') || 'ag/claude-sonnet-5-5-low',
      },
      {
        tier: 4,
        providerKey: '9router_free',
        name: '9Router Free (Cuối cùng)',
        configured: Boolean(srv.routerBaseUrl && srv.routerApiKey),
        keyMask: srv.routerApiKey ? maskKey(srv.routerApiKey) : '',
        detail: srv.routerModels.filter((m) => m.includes('free')).join(' → ') || 'oc/nemotron-3.5-lightning-free',
      },
    ],
    nextCursorIndex: geminiKeys.length > 0 ? (rrGeminiCursor % geminiKeys.length) + 1 : 0,
    geminiModels: srv.geminiModels,
    shopAiKeyBaseUrl: srv.shopAiKeyBaseUrl,
    shopAiKeySource: srv.shopAiKeySource,
    shopAiKeyModels: srv.shopAiKeyModels,
    shopAiKeyConfigured: Boolean(srv.shopAiKeyBaseUrl && srv.shopAiKeyApiKey),
    shopAiKeyMask: srv.shopAiKeyApiKey ? maskKey(srv.shopAiKeyApiKey) : '',
    routerBaseUrl: srv.routerBaseUrl,
    routerSource: srv.routerSource,
    routerMask: srv.routerApiKey ? maskKey(srv.routerApiKey) : '',
    routerModels: srv.routerModels,
    routerConfigured: Boolean(srv.routerBaseUrl && srv.routerApiKey),
    elevenKeysCount: [srv.elevenApiKey, srv.elevenBackupKey].filter(Boolean).length,
    geminiKeys,
  };
}

function handleAdminKeysGet(req, res) {
  if (!isAdminAuthorized(req)) {
    return sendJson(res, 401, { error: 'Unauthorized: sai mật khẩu quản trị' });
  }
  return sendJson(res, 200, buildAdminKeysPayload());
}

async function handleAdminKeysPost(req, res) {
  if (!isAdminAuthorized(req)) {
    return sendJson(res, 401, { error: 'Unauthorized: sai mật khẩu quản trị' });
  }
  let body = {};
  try {
    body = await readBodyJson(req);
  } catch (err) {
    return sendJson(res, 400, { error: err.message });
  }

  const action = String(body.action || '');
  if (action === 'add_gemini') {
    const incoming = String(body.keysText || '')
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 20);
    if (incoming.length === 0) {
      return sendJson(res, 400, { error: 'Không tìm thấy Gemini API key hợp lệ (dán key AIza...)' });
    }
    const srv = getServerConfig();
    const existing = new Set(srv.geminiApiKeys);
    let added = 0;
    for (const k of incoming) {
      if (!existing.has(k)) {
        runtimeAddedGeminiKeys.push(k);
        existing.add(k);
        added += 1;
      }
    }
    saveRuntimeKeys();
    return sendJson(res, 200, { ok: true, added, pool: buildAdminKeysPayload() });
  }

  if (action === 'remove_gemini') {
    const mask = String(body.mask || '');
    const before = runtimeAddedGeminiKeys.length;
    runtimeAddedGeminiKeys = runtimeAddedGeminiKeys.filter((k) => maskKey(k) !== mask);
    saveRuntimeKeys();
    return sendJson(res, 200, { ok: true, removed: before - runtimeAddedGeminiKeys.length, pool: buildAdminKeysPayload() });
  }

  if (action === 'clear_cooldowns') {
    geminiKeyCooldown.clear();
    elevenKeyCooldown.clear();
    return sendJson(res, 200, { ok: true, pool: buildAdminKeysPayload() });
  }

  if (action === 'rotate_cursor') {
    rrGeminiCursor += 1;
    return sendJson(res, 200, { ok: true, pool: buildAdminKeysPayload() });
  }

  if (action === 'set_shopaikey') {
    const apiKey = String(body.apiKey || '').trim();
    const baseUrl = String(body.baseUrl || '').trim();
    const modelsText = String(body.modelsText || '').trim();
    if (apiKey) runtimeShopAiKeyOverride.apiKey = apiKey;
    if (baseUrl) runtimeShopAiKeyOverride.baseUrl = baseUrl.replace(/\/+$/, '');
    if (modelsText) {
      runtimeShopAiKeyOverride.models = modelsText
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
    }
    saveRuntimeKeys();
    return sendJson(res, 200, { ok: true, pool: buildAdminKeysPayload() });
  }

  if (action === 'reset_shopaikey') {
    runtimeShopAiKeyOverride = { apiKey: '', baseUrl: '', models: [] };
    saveRuntimeKeys();
    return sendJson(res, 200, { ok: true, pool: buildAdminKeysPayload() });
  }

  if (action === 'set_router') {
    const apiKey = String(body.apiKey || '').trim();
    const baseUrl = String(body.baseUrl || '').trim();
    if (apiKey) runtimeRouterOverride.apiKey = apiKey;
    if (baseUrl) runtimeRouterOverride.baseUrl = baseUrl.replace(/\/+$/, '');
    saveRuntimeKeys();
    return sendJson(res, 200, { ok: true, pool: buildAdminKeysPayload() });
  }

  if (action === 'reset_router') {
    runtimeRouterOverride = { apiKey: '', baseUrl: '' };
    saveRuntimeKeys();
    return sendJson(res, 200, { ok: true, pool: buildAdminKeysPayload() });
  }

  if (action === 'test_tier') {
    const tier = String(body.tier || '').trim();
    const prompt =
      String(body.prompt || '').trim() ||
      'Giải thích thật ngắn (1 câu tiếng Việt): vì sao "phone and book" nghĩa là gọi điện đặt chỗ trước?';
    const srv = getServerConfig();
    const t0 = Date.now();

    if (tier === 'gemini') {
      if (srv.geminiApiKeys.length === 0) {
        return sendJson(res, 200, { ok: false, tier, provider: 'gemini', latencyMs: 0, error: 'Chưa gắn key Google AI Studio nào.' });
      }
      const keyIdx = rrGeminiCursor % srv.geminiApiKeys.length;
      const apiKey = srv.geminiApiKeys[keyIdx];
      const model = String(body.model || '').trim() || srv.geminiModels[0] || 'gemini-3.1-flash-lite';
      const r = await timedFetchJson(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.2, maxOutputTokens: 120 },
          }),
        },
        15000
      );
      const latencyMs = Date.now() - t0;
      let content = '';
      let promptTokens = 0;
      let completionTokens = 0;
      let totalTokens = 0;
      if (r.ok) {
        try {
          const j = JSON.parse(r.text);
          content = (j?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
          promptTokens = Number(j?.usageMetadata?.promptTokenCount || 0);
          completionTokens = Number(j?.usageMetadata?.candidatesTokenCount || 0);
          totalTokens = Number(j?.usageMetadata?.totalTokenCount || promptTokens + completionTokens);
        } catch {
          // ignore
        }
      }
      touchGeminiKeyStat(apiKey, { ok: r.ok && Boolean(content), tokens: totalTokens, latencyMs, model, error: r.ok ? '' : r.text });
      await recordAiCall({
        sessionId: null,
        userName: 'Admin Test',
        feature: 'Admin Test Tầng 1',
        provider: 'gemini',
        modelUsed: `Google AI Studio · ${model}`,
        ok: r.ok && Boolean(content),
        latencyMs,
        promptTokens,
        completionTokens,
        totalTokens,
        error: r.ok ? '' : `HTTP ${r.status}: ${r.text.slice(0, 140)}`,
      });
      return sendJson(res, 200, {
        ok: r.ok && Boolean(content),
        tier,
        provider: 'gemini',
        modelUsed: `Google AI Studio · ${model}`,
        keyMask: `Key #${keyIdx + 1} (${maskKey(apiKey)})`,
        status: r.status,
        latencyMs,
        tokens: totalTokens,
        content,
        error: r.ok && content ? undefined : `HTTP ${r.status}: ${r.text.slice(0, 200)}`,
      });
    }

    if (tier === 'shopaikey') {
      if (!srv.shopAiKeyBaseUrl || !srv.shopAiKeyApiKey) {
        return sendJson(res, 200, { ok: false, tier, provider: 'shopaikey', latencyMs: 0, error: 'Chưa cấu hình ShopAIKey API Key.' });
      }
      const model = String(body.model || '').trim() || srv.shopAiKeyModels[0] || 'gemini-3.1-flash-lite';
      const r = await timedFetchJson(
        `${srv.shopAiKeyBaseUrl}/chat/completions`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.shopAiKeyApiKey}` },
          body: JSON.stringify({
            model,
            messages: [{ role: 'user', content: prompt }],
            temperature: 0.2,
            max_tokens: 140,
            stream: false,
          }),
        },
        18000
      );
      const latencyMs = Date.now() - t0;
      const parsed = r.ok ? extractChatPayload(r.text) : { content: '', usage: null };
      const promptTokens = Number(parsed.usage?.prompt_tokens || 0);
      const completionTokens = Number(parsed.usage?.completion_tokens || 0);
      const totalTokens = Number(parsed.usage?.total_tokens || promptTokens + completionTokens);
      await recordAiCall({
        sessionId: null,
        userName: 'Admin Test',
        feature: 'Admin Test Tầng 2',
        provider: 'shopaikey',
        modelUsed: `ShopAIKey · ${model}`,
        ok: r.ok && Boolean(parsed.content),
        latencyMs,
        promptTokens,
        completionTokens,
        totalTokens,
        error: r.ok ? '' : `HTTP ${r.status}: ${r.text.slice(0, 140)}`,
      });
      return sendJson(res, 200, {
        ok: r.ok && Boolean(parsed.content),
        tier,
        provider: 'shopaikey',
        modelUsed: `ShopAIKey · ${model}`,
        keyMask: maskKey(srv.shopAiKeyApiKey),
        status: r.status,
        latencyMs,
        tokens: totalTokens,
        content: parsed.content,
        error: r.ok && parsed.content ? undefined : `HTTP ${r.status}: ${r.text.slice(0, 200)}`,
      });
    }

    if (tier === '9router_ag' || tier === '9router_free') {
      if (!srv.routerBaseUrl || !srv.routerApiKey) {
        return sendJson(res, 200, { ok: false, tier, provider: '9router', latencyMs: 0, error: 'Chưa cấu hình 9Router API Key.' });
      }
      const candidates =
        tier === '9router_ag'
          ? srv.routerModels.filter((m) => !m.includes('free'))
          : srv.routerModels.filter((m) => m.includes('free'));
      const model =
        String(body.model || '').trim() ||
        candidates[0] ||
        (tier === '9router_ag' ? 'ag/claude-sonnet-5-5-low' : 'oc/nemotron-3.5-lightning-free');
      const r = await timedFetchJson(
        `${srv.routerBaseUrl}/chat/completions`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.routerApiKey}` },
          body: JSON.stringify({
            model,
            messages: [{ role: 'user', content: prompt }],
            temperature: 0.2,
            max_tokens: 140,
            stream: false,
          }),
        },
        20000
      );
      const latencyMs = Date.now() - t0;
      const parsed = r.ok ? extractChatPayload(r.text) : { content: '', usage: null };
      const promptTokens = Number(parsed.usage?.prompt_tokens || 0);
      const completionTokens = Number(parsed.usage?.completion_tokens || 0);
      const totalTokens = Number(parsed.usage?.total_tokens || promptTokens + completionTokens);
      await recordAiCall({
        sessionId: null,
        userName: 'Admin Test',
        feature: tier === '9router_ag' ? 'Admin Test Tầng 3' : 'Admin Test Tầng 4',
        provider: '9router',
        modelUsed: model,
        ok: r.ok && Boolean(parsed.content),
        latencyMs,
        promptTokens,
        completionTokens,
        totalTokens,
        error: r.ok ? '' : `HTTP ${r.status}: ${r.text.slice(0, 140)}`,
      });
      return sendJson(res, 200, {
        ok: r.ok && Boolean(parsed.content),
        tier,
        provider: '9router',
        modelUsed: model,
        keyMask: maskKey(srv.routerApiKey),
        status: r.status,
        latencyMs,
        tokens: totalTokens,
        content: parsed.content,
        error: r.ok && parsed.content ? undefined : `HTTP ${r.status}: ${r.text.slice(0, 200)}`,
      });
    }

    return sendJson(res, 400, { error: `Unknown tier: ${tier}` });
  }

  return sendJson(res, 400, { error: 'Unknown action' });
}

async function handleAdminReset(req, res) {
  if (!isAdminAuthorized(req)) {
    return sendJson(res, 401, { error: 'Unauthorized: sai mật khẩu quản trị' });
  }
  let body = {};
  try {
    body = await readBodyJson(req);
  } catch {
    // ignore
  }

  if (body.action === 'rename' && body.sessionId && body.name) {
    const ok = await renameAdminSession(String(body.sessionId), String(body.name));
    return sendJson(res, ok ? 200 : 404, { ok });
  }

  if (body.sessionId) {
    await deleteAdminSession(String(body.sessionId));
    return sendJson(res, 200, { ok: true, deletedSessionId: String(body.sessionId) });
  }

  if (body.scope === 'all' || body.scope === 'calls') {
    await resetAdminData(body.scope);
    return sendJson(res, 200, { ok: true, cleared: body.scope });
  }

  return sendJson(res, 400, { error: 'Missing sessionId or scope' });
}

const TAB_NAME_VN = {
  dashboard: 'Trang chủ',
  rw: 'Đọc & Viết',
  listening: 'Luyện Nghe',
  speaking: 'Nói với AI',
  study: 'Tài liệu & Mẹo',
  admin: 'Quản trị',
};
const recentEventDedup = new Map();

function isRecentDuplicate(map, key, windowMs) {
  const now = Date.now();
  const prev = map.get(key) || 0;
  if (now - prev < windowMs) return true;
  map.set(key, now);
  if (map.size > 400) {
    for (const [k, ts] of map.entries()) {
      if (now - ts > windowMs * 2) map.delete(k);
    }
  }
  return false;
}

const server = http.createServer(async (req, res) => {
  try {
    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;

    if (pathname === '/api/status' && req.method === 'GET') {
      const srv = getServerConfig();
      const storage = getStorageInfo();
      return sendJson(res, 200, {
        ok: true,
        mode: 'railway-proxy',
        storageMode: storage.mode,
        storagePersistent: storage.persistent,
        storageLabel: storage.label,
        hasNineRouter: Boolean(srv.routerBaseUrl && srv.routerApiKey),
        hasShopAiKey: Boolean(srv.shopAiKeyBaseUrl && srv.shopAiKeyApiKey),
        shopAiKeyModels: srv.shopAiKeyModels,
        hasGemini: srv.geminiApiKeys.length > 0,
        geminiKeyCount: srv.geminiApiKeys.length,
        hasElevenLabs: Boolean(srv.elevenApiKey || srv.elevenBackupKey),
        elevenKeyCount: [srv.elevenApiKey, srv.elevenBackupKey].filter(Boolean).length,
        defaultModels: srv.routerModels,
      });
    }

    if (pathname === '/api/session/start' && req.method === 'POST') {
      return await handleSessionStart(req, res);
    }

    if (pathname === '/api/session/me' && req.method === 'GET') {
      return await handleSessionMe(req, res);
    }

    if (pathname === '/api/session/heartbeat' && req.method === 'POST') {
      return await handleSessionHeartbeat(req, res);
    }

    if (pathname === '/api/session/end' && req.method === 'POST') {
      return await handleSessionEnd(req, res);
    }

    if (pathname === '/api/track/name-fail' && req.method === 'POST') {
      let body = {};
      try {
        body = await readBodyJson(req);
      } catch {
        // ignore empty
      }
      const cookies = parseCookies(req);
      const deviceId = getRequestDeviceId(req, cookies, body.deviceId);
      const deviceFp = computeDeviceFingerprint(req);
      const deviceName = parseDeviceName(req, body.deviceHint);
      await recordFailedNameAttempt({
        attemptedName: body.attemptedName,
        reason: body.reason,
        deviceId,
        deviceName,
        deviceFp,
      });
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === '/api/session/event' && req.method === 'POST') {
      let body = {};
      try {
        body = await readBodyJson(req);
      } catch {
        // ignore empty
      }
      const cookies = parseCookies(req);
      const evSid = String(body.sessionId || cookies[SESSION_COOKIE_NAME] || '').trim() || null;
      const evName = String(body.userName || cookies[USER_NAME_COOKIE] || '').trim();
      const evType = String(body.eventType || 'action').trim();
      const evLabel = String(body.label || '').trim();
      const evDetail = String(body.detail || '').trim();
      const dedupKey = `${evSid || evName}|${evType}|${evLabel}|${evDetail}`;
      if (!isRecentDuplicate(recentEventDedup, dedupKey, 5000)) {
        await recordActivityEvent({
          sessionId: evSid,
          userName: evName,
          eventType: evType,
          label: evLabel,
          detail: evDetail,
          tab: String(body.tab || '').trim(),
        });
      }
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === '/api/admin/verify' && req.method === 'POST') {
      if (!isAdminAuthorized(req)) {
        return sendJson(res, 401, { ok: false, error: 'Mật khẩu quản trị chưa đúng!' });
      }
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === '/api/admin/stats' && req.method === 'GET') {
      return await handleAdminStats(req, res);
    }

    if (pathname === '/api/admin/quota-test' && req.method === 'POST') {
      return await handleAdminQuotaTest(req, res);
    }

    if (pathname === '/api/admin/keys' && req.method === 'GET') {
      return handleAdminKeysGet(req, res);
    }

    if (pathname === '/api/admin/keys' && req.method === 'POST') {
      return await handleAdminKeysPost(req, res);
    }

    if (pathname === '/api/admin/reset' && req.method === 'POST') {
      return await handleAdminReset(req, res);
    }

    if (pathname === '/api/ai/chat' && req.method === 'POST') {
      return await handleAiChat(req, res);
    }

    if (pathname === '/api/tts' && req.method === 'POST') {
      return await handleTts(req, res);
    }

    if (pathname === '/api/tts/quota' && req.method === 'GET') {
      return await handleTtsQuota(res);
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendJson(res, 405, { error: 'Method Not Allowed' });
    }

    return serveStaticFile(req, res, pathname);
  } catch (err) {
    console.error('[KET 6 Studio] Unhandled request error:', err);
    if (!res.headersSent) {
      return sendJson(res, 500, { error: err instanceof Error ? err.message : 'Internal Server Error' });
    }
  }
});

const storage = await initStore();
server.listen(PORT, '0.0.0.0', () => {
  const srv = getServerConfig();
  console.log(
    `[KET 6 Studio] Server listening on http://0.0.0.0:${PORT} | Storage=${storage.mode} | 9Router=${Boolean(srv.routerApiKey)} | GeminiKeys=${srv.geminiApiKeys.length} | ElevenLabsKeys=${[srv.elevenApiKey, srv.elevenBackupKey].filter(Boolean).length}`
  );
});
