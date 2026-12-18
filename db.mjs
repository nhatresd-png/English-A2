import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Pool } = pg;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PERSISTENT_DATA_DIR = (process.env.RAILWAY_VOLUME_MOUNT_PATH || process.env.DATA_DIR || '').trim();
const DATA_DIR = PERSISTENT_DATA_DIR || path.join(__dirname, 'data');
const TELEMETRY_FILE = path.join(DATA_DIR, 'telemetry.json');

const MAX_SESSIONS_RETURNED = 400;
const MAX_LOGS_RETURNED = 120;
const MAX_LOGS_STORED_PG = 2000;
const MAX_LOGS_STORED_FILE = 600;

let pool = null;
let storageMode = PERSISTENT_DATA_DIR ? 'volume' : 'ephemeral';
let storageError = '';
let writeCounter = 0;

// Excluded owner/test accounts: can use the app normally, never tracked or shown in Admin
const EXCLUDED_TRACKING_NAMES_ASCII = new Set([
  'le minh tri',
  'minh tri',
  'chau ngoc minh thu',
  'minh thu',
]);
const excludedSessionIds = new Set();

function normalizeAsciiName(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function isExcludedFromTracking(name, sessionId = '') {
  if (sessionId && excludedSessionIds.has(String(sessionId).trim())) return true;
  const ascii = normalizeAsciiName(name);
  return Boolean(ascii && EXCLUDED_TRACKING_NAMES_ASCII.has(ascii));
}

// ---------------------------------------------------------------------------
// File-based fallback store (used only when DATABASE_URL is not configured)
// ---------------------------------------------------------------------------
const mem = {
  sessions: {},
  modelStats: {},
  recentCalls: [],
  ttsCalls: [],
  ttsStats: {},
  recentEvents: [],
  failedNames: [],
};

let persistTimer = null;

function loadFileFallback() {
  try {
    if (!fs.existsSync(TELEMETRY_FILE)) return;
    const raw = fs.readFileSync(TELEMETRY_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      if (parsed.sessions && typeof parsed.sessions === 'object') mem.sessions = parsed.sessions;
      if (parsed.modelStats && typeof parsed.modelStats === 'object') mem.modelStats = parsed.modelStats;
      if (Array.isArray(parsed.recentCalls)) mem.recentCalls = parsed.recentCalls.slice(-MAX_LOGS_STORED_FILE);
      if (Array.isArray(parsed.ttsCalls)) mem.ttsCalls = parsed.ttsCalls.slice(-MAX_LOGS_STORED_FILE);
      if (parsed.ttsStats && typeof parsed.ttsStats === 'object') mem.ttsStats = parsed.ttsStats;
      if (Array.isArray(parsed.recentEvents)) mem.recentEvents = parsed.recentEvents.slice(-MAX_LOGS_STORED_FILE);
      if (Array.isArray(parsed.failedNames)) mem.failedNames = parsed.failedNames.slice(-MAX_LOGS_STORED_FILE);
    }
  } catch (err) {
    console.warn('[KET 6 DB] Failed to load telemetry.json:', err instanceof Error ? err.message : err);
  }
}

function persistFileSync() {
  if (pool) return;
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${TELEMETRY_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(mem), 'utf8');
    fs.renameSync(tmp, TELEMETRY_FILE);
  } catch (err) {
    console.warn('[KET 6 DB] File persist failed:', err instanceof Error ? err.message : err);
  }
}

function scheduleFilePersist() {
  if (pool || persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    persistFileSync();
  }, 1200);
}

function pruneMemSessions() {
  const entries = Object.values(mem.sessions);
  if (entries.length <= MAX_SESSIONS_RETURNED) return;
  entries.sort((a, b) => (b.lastSeenAt || 0) - (a.lastSeenAt || 0));
  const keep = new Set(entries.slice(0, MAX_SESSIONS_RETURNED).map((s) => s.id));
  for (const id of Object.keys(mem.sessions)) {
    if (!keep.has(id)) delete mem.sessions[id];
  }
}

// ---------------------------------------------------------------------------
// PostgreSQL Row Mappers
// ---------------------------------------------------------------------------
function mapSessionRow(r) {
  if (!r) return null;
  return {
    id: r.id,
    name: r.name,
    startedAt: Number(r.started_at) || 0,
    lastSeenAt: Number(r.last_seen_at) || 0,
    endedAt: r.ended_at !== null && r.ended_at !== undefined ? Number(r.ended_at) : null,
    activeSeconds: Number(r.active_seconds) || 0,
    currentTab: r.current_tab || 'dashboard',
    device: r.device || 'Desktop',
    deviceName: r.device_name || '',
    deviceFp: r.device_fp || '',
    ipGeo: r.ip_geo && typeof r.ip_geo === 'object' && Object.keys(r.ip_geo).length > 0 ? r.ip_geo : null,
    tabSeconds: r.tab_seconds && typeof r.tab_seconds === 'object' ? r.tab_seconds : {},
    aiCalls: Number(r.ai_calls) || 0,
    aiSuccessCalls: Number(r.ai_success_calls) || 0,
    aiFailCalls: Number(r.ai_fail_calls) || 0,
    promptTokens: Number(r.prompt_tokens) || 0,
    completionTokens: Number(r.completion_tokens) || 0,
    totalTokens: Number(r.total_tokens) || 0,
    ttsCalls: Number(r.tts_calls) || 0,
    ttsChars: Number(r.tts_chars) || 0,
    lastModelUsed: r.last_model_used || '',
    lastAiAt: Number(r.last_ai_at) || 0,
  };
}

function mapModelStatRow(r) {
  return {
    model: r.model,
    provider: r.provider,
    successCount: Number(r.success_count) || 0,
    failCount: Number(r.fail_count) || 0,
    totalLatencyMs: Number(r.total_latency_ms) || 0,
    promptTokens: Number(r.prompt_tokens) || 0,
    completionTokens: Number(r.completion_tokens) || 0,
    totalTokens: Number(r.total_tokens) || 0,
    lastUsedAt: Number(r.last_used_at) || 0,
    lastError: r.last_error || '',
    lastErrorAt: Number(r.last_error_at) || 0,
  };
}

function mapAiCallRow(r) {
  return {
    id: r.id,
    ts: Number(r.ts) || 0,
    sessionId: r.session_id || null,
    userName: r.user_name || 'Khách (chưa nhập tên)',
    feature: r.feature || 'AI Chat',
    ok: Boolean(r.ok),
    provider: r.provider || 'unknown',
    modelUsed: r.model_used || 'N/A',
    latencyMs: Number(r.latency_ms) || 0,
    promptTokens: Number(r.prompt_tokens) || 0,
    completionTokens: Number(r.completion_tokens) || 0,
    totalTokens: Number(r.total_tokens) || 0,
    estimated: Boolean(r.estimated),
    fallbackUsed: Boolean(r.fallback_used),
    attemptsCount: Number(r.attempts_count) || 1,
    error: r.error || undefined,
  };
}

function mapTtsStatRow(r) {
  return {
    key: r.key_label,
    successCount: Number(r.success_count) || 0,
    failCount: Number(r.fail_count) || 0,
    chars: Number(r.chars) || 0,
    totalLatencyMs: Number(r.total_latency_ms) || 0,
    lastUsedAt: Number(r.last_used_at) || 0,
    lastError: r.last_error || '',
    lastErrorAt: Number(r.last_error_at) || 0,
  };
}

function mapTtsCallRow(r) {
  return {
    id: r.id,
    ts: Number(r.ts) || 0,
    userName: r.user_name || 'Khách (chưa nhập tên)',
    keyLabel: r.key_label || '',
    voice: r.voice || '',
    lang: r.lang || 'en',
    ok: Boolean(r.ok),
    chars: Number(r.chars) || 0,
    latencyMs: Number(r.latency_ms) || 0,
    fallbackUsed: Boolean(r.fallback_used),
    error: r.error || undefined,
  };
}

// ---------------------------------------------------------------------------
// PostgreSQL Initialization & Schema Migration
// ---------------------------------------------------------------------------
const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  started_at BIGINT NOT NULL,
  last_seen_at BIGINT NOT NULL,
  ended_at BIGINT,
  active_seconds INTEGER NOT NULL DEFAULT 0,
  current_tab TEXT NOT NULL DEFAULT 'dashboard',
  device TEXT NOT NULL DEFAULT 'Desktop',
  device_fp TEXT NOT NULL DEFAULT '',
  tab_seconds JSONB NOT NULL DEFAULT '{}'::jsonb,
  ai_calls INTEGER NOT NULL DEFAULT 0,
  ai_success_calls INTEGER NOT NULL DEFAULT 0,
  ai_fail_calls INTEGER NOT NULL DEFAULT 0,
  prompt_tokens BIGINT NOT NULL DEFAULT 0,
  completion_tokens BIGINT NOT NULL DEFAULT 0,
  total_tokens BIGINT NOT NULL DEFAULT 0,
  tts_calls INTEGER NOT NULL DEFAULT 0,
  tts_chars BIGINT NOT NULL DEFAULT 0,
  last_model_used TEXT NOT NULL DEFAULT '',
  last_ai_at BIGINT NOT NULL DEFAULT 0
);
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS device_fp TEXT NOT NULL DEFAULT '';
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS device_name TEXT NOT NULL DEFAULT '';
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS ip_geo JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS tab_seconds JSONB NOT NULL DEFAULT '{}'::jsonb;
CREATE INDEX IF NOT EXISTS idx_sessions_last_seen ON sessions (last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_device_fp ON sessions (device_fp);

CREATE TABLE IF NOT EXISTS model_stats (
  model TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  success_count INTEGER NOT NULL DEFAULT 0,
  fail_count INTEGER NOT NULL DEFAULT 0,
  total_latency_ms BIGINT NOT NULL DEFAULT 0,
  prompt_tokens BIGINT NOT NULL DEFAULT 0,
  completion_tokens BIGINT NOT NULL DEFAULT 0,
  total_tokens BIGINT NOT NULL DEFAULT 0,
  last_used_at BIGINT NOT NULL DEFAULT 0,
  last_error TEXT NOT NULL DEFAULT '',
  last_error_at BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS ai_calls (
  id TEXT PRIMARY KEY,
  ts BIGINT NOT NULL,
  session_id TEXT,
  user_name TEXT NOT NULL,
  feature TEXT NOT NULL,
  ok BOOLEAN NOT NULL,
  provider TEXT NOT NULL,
  model_used TEXT NOT NULL,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  estimated BOOLEAN NOT NULL DEFAULT FALSE,
  fallback_used BOOLEAN NOT NULL DEFAULT FALSE,
  attempts_count INTEGER NOT NULL DEFAULT 1,
  error TEXT
);
CREATE INDEX IF NOT EXISTS idx_ai_calls_ts ON ai_calls (ts DESC);

CREATE TABLE IF NOT EXISTS tts_stats (
  key_label TEXT PRIMARY KEY,
  success_count INTEGER NOT NULL DEFAULT 0,
  fail_count INTEGER NOT NULL DEFAULT 0,
  chars BIGINT NOT NULL DEFAULT 0,
  total_latency_ms BIGINT NOT NULL DEFAULT 0,
  last_used_at BIGINT NOT NULL DEFAULT 0,
  last_error TEXT NOT NULL DEFAULT '',
  last_error_at BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tts_calls (
  id TEXT PRIMARY KEY,
  ts BIGINT NOT NULL,
  session_id TEXT,
  user_name TEXT NOT NULL,
  key_label TEXT NOT NULL,
  voice TEXT NOT NULL,
  lang TEXT NOT NULL,
  ok BOOLEAN NOT NULL,
  chars INTEGER NOT NULL DEFAULT 0,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  fallback_used BOOLEAN NOT NULL DEFAULT FALSE,
  error TEXT
);
CREATE INDEX IF NOT EXISTS idx_tts_calls_ts ON tts_calls (ts DESC);

CREATE TABLE IF NOT EXISTS activity_events (
  id TEXT PRIMARY KEY,
  ts BIGINT NOT NULL,
  session_id TEXT,
  user_name TEXT NOT NULL,
  event_type TEXT NOT NULL,
  label TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  tab TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_activity_events_ts ON activity_events (ts DESC);

CREATE TABLE IF NOT EXISTS failed_name_attempts (
  id TEXT PRIMARY KEY,
  ts BIGINT NOT NULL,
  attempted_name TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  device_id TEXT NOT NULL DEFAULT '',
  device_name TEXT NOT NULL DEFAULT 'Unknown',
  device_fp TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_failed_name_ts ON failed_name_attempts (ts DESC);
`;

function resolveDatabaseUrl() {
  return (
    process.env.DATABASE_URL ||
    process.env.DATABASE_PRIVATE_URL ||
    process.env.DATABASE_PUBLIC_URL ||
    ''
  ).trim();
}

function shouldUseSsl(connectionString) {
  if (/sslmode=disable/i.test(connectionString)) return false;
  if (/localhost|127\.0\.0\.1|\.railway\.internal/i.test(connectionString)) return false;
  return { rejectUnauthorized: false };
}

export async function initStore() {
  const dbUrl = resolveDatabaseUrl();
  if (dbUrl) {
    try {
      const candidatePool = new Pool({
        connectionString: dbUrl,
        ssl: shouldUseSsl(dbUrl),
        max: 10,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 8_000,
      });
      candidatePool.on('error', (err) => {
        console.error('[KET 6 DB] Unexpected idle PG client error:', err instanceof Error ? err.message : err);
      });
      await candidatePool.query(SCHEMA_SQL);
      pool = candidatePool;
      storageMode = 'postgres';
      storageError = '';
      console.log('[KET 6 DB] Connected to PostgreSQL and verified schema.');
      return getStorageInfo();
    } catch (err) {
      storageError = err instanceof Error ? err.message : String(err);
      console.error('[KET 6 DB] PostgreSQL connection failed, falling back to local JSON:', storageError);
      pool = null;
    }
  }

  storageMode = PERSISTENT_DATA_DIR ? 'volume' : 'ephemeral';
  loadFileFallback();
  console.log(`[KET 6 DB] Running with file storage (${storageMode}: ${TELEMETRY_FILE})`);
  return getStorageInfo();
}

export async function closeStore() {
  if (pool) {
    try {
      await pool.end();
    } catch {
      // ignore
    }
    pool = null;
  } else {
    persistFileSync();
  }
}

export function getStorageInfo() {
  if (storageMode === 'postgres') {
    return {
      mode: 'postgres',
      persistent: true,
      label: 'PostgreSQL (Railway DB)',
      dataDir: 'PostgreSQL',
      error: '',
    };
  }
  if (storageMode === 'volume') {
    return {
      mode: 'volume',
      persistent: true,
      label: 'Lưu vĩnh viễn (Volume)',
      dataDir: DATA_DIR,
      error: storageError,
    };
  }
  return {
    mode: 'ephemeral',
    persistent: false,
    label: 'Lưu tạm file JSON (chưa gắn DB)',
    dataDir: DATA_DIR,
    error: storageError,
  };
}

async function maybePruneLogsPg() {
  writeCounter += 1;
  if (!pool || writeCounter % 100 !== 0) return;
  try {
    await Promise.all([
      pool.query(
        `DELETE FROM ai_calls WHERE id NOT IN (SELECT id FROM ai_calls ORDER BY ts DESC LIMIT $1)`,
        [MAX_LOGS_STORED_PG]
      ),
      pool.query(
        `DELETE FROM tts_calls WHERE id NOT IN (SELECT id FROM tts_calls ORDER BY ts DESC LIMIT $1)`,
        [MAX_LOGS_STORED_PG]
      ),
    ]);
  } catch (err) {
    console.warn('[KET 6 DB] Log prune skipped:', err instanceof Error ? err.message : err);
  }
}

// ---------------------------------------------------------------------------
// Session Operations
// ---------------------------------------------------------------------------
function makeFreshSessionObj({ id, name, now, currentTab, device, deviceName, deviceFp }) {
  return {
    id,
    name,
    startedAt: now,
    lastSeenAt: now,
    endedAt: null,
    activeSeconds: 0,
    currentTab: String(currentTab || 'dashboard').slice(0, 32),
    device: device || 'Desktop',
    deviceName: String(deviceName || '').slice(0, 100),
    deviceFp: String(deviceFp || '').slice(0, 64),
    tabSeconds: {},
    aiCalls: 0,
    aiSuccessCalls: 0,
    aiFailCalls: 0,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    ttsCalls: 0,
    ttsChars: 0,
    lastModelUsed: '',
    lastAiAt: 0,
  };
}

export async function startOrResumeSession({ existingId, deviceId, deviceFp, name, currentTab, device, deviceName }) {
  const cleanName = String(name || '').trim().slice(0, 50);
  const cleanTab = String(currentTab || 'dashboard').slice(0, 32);
  const cleanDeviceId = String(deviceId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
  const cleanExistingId = String(existingId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
  const cleanFp = String(deviceFp || '').trim().slice(0, 64);
  const cleanDeviceName = String(deviceName || '').trim().slice(0, 100);
  const now = Date.now();

  if (isExcludedFromTracking(cleanName)) {
    const id = cleanDeviceId || cleanExistingId || crypto.randomBytes(6).toString('hex');
    excludedSessionIds.add(id);
    if (pool) {
      pool.query('DELETE FROM sessions WHERE id = $1', [id]).catch(() => {});
    } else {
      delete mem.sessions[id];
    }
    return makeFreshSessionObj({
      id,
      name: cleanName,
      now,
      currentTab: cleanTab,
      device,
      deviceName: cleanDeviceName,
      deviceFp: cleanFp,
    });
  }

  if (pool) {
    // 1 device = 1 single user session row.
    // Lookup priority: existingId -> deviceId -> deviceFp (most recent)
    let matchedId = '';
    const candidateIds = [cleanExistingId, cleanDeviceId].filter(Boolean);
    if (candidateIds.length > 0) {
      const found = await pool.query(
        `SELECT id FROM sessions WHERE id = ANY($1::text[]) ORDER BY last_seen_at DESC LIMIT 1`,
        [candidateIds]
      );
      if (found.rows[0]?.id) matchedId = found.rows[0].id;
    }
    if (!matchedId && cleanFp) {
      const foundByFp = await pool.query(
        `SELECT id FROM sessions WHERE device_fp = $1 ORDER BY last_seen_at DESC LIMIT 1`,
        [cleanFp]
      );
      if (foundByFp.rows[0]?.id) matchedId = foundByFp.rows[0].id;
    }

    if (matchedId) {
      const updated = await pool.query(
        `UPDATE sessions
         SET name = $2,
             last_seen_at = $3,
             ended_at = NULL,
             current_tab = COALESCE($4, current_tab),
             device = COALESCE($5, device),
             device_fp = CASE WHEN $6 <> '' THEN $6 ELSE device_fp END,
             device_name = CASE WHEN $7 <> '' THEN $7 ELSE device_name END
         WHERE id = $1
         RETURNING *`,
        [matchedId, cleanName, now, currentTab ? cleanTab : null, device || null, cleanFp, cleanDeviceName]
      );
      return mapSessionRow(updated.rows[0]);
    }

    const id = cleanDeviceId || cleanExistingId || crypto.randomBytes(6).toString('hex');
    const inserted = await pool.query(
      `INSERT INTO sessions (id, name, started_at, last_seen_at, ended_at, current_tab, device, device_fp, device_name)
       VALUES ($1, $2, $3, $3, NULL, $4, $5, $6, $7)
       ON CONFLICT (id) DO UPDATE
       SET name = EXCLUDED.name,
           last_seen_at = EXCLUDED.last_seen_at,
           ended_at = NULL,
           current_tab = EXCLUDED.current_tab,
           device_fp = CASE WHEN EXCLUDED.device_fp <> '' THEN EXCLUDED.device_fp ELSE sessions.device_fp END,
           device_name = CASE WHEN EXCLUDED.device_name <> '' THEN EXCLUDED.device_name ELSE sessions.device_name END
       RETURNING *`,
      [id, cleanName, now, cleanTab, device || 'Desktop', cleanFp, cleanDeviceName]
    );
    return mapSessionRow(inserted.rows[0]);
  }

  // In-memory / JSON fallback: strictly bind 1 device = 1 session
  let session =
    (cleanExistingId && mem.sessions[cleanExistingId]) ||
    (cleanDeviceId && mem.sessions[cleanDeviceId]) ||
    null;
  if (!session && cleanFp) {
    session =
      Object.values(mem.sessions)
        .filter((s) => s.deviceFp && s.deviceFp === cleanFp)
        .sort((a, b) => b.lastSeenAt - a.lastSeenAt)[0] || null;
  }

  if (session) {
    session.name = cleanName;
    session.lastSeenAt = now;
    session.endedAt = null;
    if (currentTab) session.currentTab = cleanTab;
    if (device) session.device = device;
    if (cleanDeviceName) session.deviceName = cleanDeviceName;
    if (cleanFp) session.deviceFp = cleanFp;
    scheduleFilePersist();
    return session;
  }

  const id = cleanDeviceId || cleanExistingId || crypto.randomBytes(6).toString('hex');
  session = makeFreshSessionObj({
    id,
    name: cleanName,
    now,
    currentTab: cleanTab,
    device,
    deviceName: cleanDeviceName,
    deviceFp: cleanFp,
  });
  mem.sessions[id] = session;
  pruneMemSessions();
  scheduleFilePersist();
  return session;
}

export async function rehydrateOrTouchSession({ sid, deviceId, deviceFp, name, currentTab, device, deviceName }) {
  const cleanSid = String(sid || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
  const cleanDeviceId = String(deviceId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
  const cleanFp = String(deviceFp || '').trim().slice(0, 64);
  const cleanName = String(name || '').trim().slice(0, 50);
  const cleanTab = String(currentTab || 'dashboard').slice(0, 32);
  const cleanDeviceName = String(deviceName || '').trim().slice(0, 100);
  const now = Date.now();

  if (isExcludedFromTracking(cleanName)) {
    const id = cleanDeviceId || cleanSid || crypto.randomBytes(6).toString('hex');
    excludedSessionIds.add(id);
    return makeFreshSessionObj({
      id,
      name: cleanName,
      now,
      currentTab: cleanTab,
      device,
      deviceName: cleanDeviceName,
      deviceFp: cleanFp,
    });
  }

  if (pool) {
    const candidateIds = [cleanSid, cleanDeviceId].filter(Boolean);
    if (candidateIds.length > 0) {
      const found = await pool.query(
        `SELECT id FROM sessions WHERE id = ANY($1::text[]) ORDER BY last_seen_at DESC LIMIT 1`,
        [candidateIds]
      );
      if (found.rows[0]?.id) {
        const updated = await pool.query(
          `UPDATE sessions
           SET last_seen_at = $2, ended_at = NULL,
               device_fp = CASE WHEN $3 <> '' THEN $3 ELSE device_fp END,
               device_name = CASE WHEN $4 <> '' THEN $4 ELSE device_name END
           WHERE id = $1
           RETURNING *`,
          [found.rows[0].id, now, cleanFp, cleanDeviceName]
        );
        if (updated.rows[0]) return mapSessionRow(updated.rows[0]);
      }
    }
    if (cleanFp) {
      const foundByFp = await pool.query(
        `SELECT id FROM sessions WHERE device_fp = $1 ORDER BY last_seen_at DESC LIMIT 1`,
        [cleanFp]
      );
      if (foundByFp.rows[0]?.id) {
        const updated = await pool.query(
          `UPDATE sessions
           SET last_seen_at = $2, ended_at = NULL,
               device_name = CASE WHEN $3 <> '' THEN $3 ELSE device_name END
           WHERE id = $1 RETURNING *`,
          [foundByFp.rows[0].id, now, cleanDeviceName]
        );
        if (updated.rows[0]) return mapSessionRow(updated.rows[0]);
      }
    }
    if (!cleanName) return null;
    const newId = cleanDeviceId || cleanSid || crypto.randomBytes(6).toString('hex');
    const inserted = await pool.query(
      `INSERT INTO sessions (id, name, started_at, last_seen_at, ended_at, current_tab, device, device_fp, device_name)
       VALUES ($1, $2, $3, $3, NULL, $4, $5, $6, $7)
       ON CONFLICT (id) DO UPDATE SET last_seen_at = EXCLUDED.last_seen_at, ended_at = NULL,
         device_name = CASE WHEN EXCLUDED.device_name <> '' THEN EXCLUDED.device_name ELSE sessions.device_name END
       RETURNING *`,
      [newId, cleanName, now, cleanTab, device || 'Desktop', cleanFp, cleanDeviceName]
    );
    return mapSessionRow(inserted.rows[0]);
  }

  let session =
    (cleanSid && mem.sessions[cleanSid]) ||
    (cleanDeviceId && mem.sessions[cleanDeviceId]) ||
    null;
  if (!session && cleanFp) {
    session =
      Object.values(mem.sessions)
        .filter((s) => s.deviceFp && s.deviceFp === cleanFp)
        .sort((a, b) => b.lastSeenAt - a.lastSeenAt)[0] || null;
  }
  if (!session && cleanName) {
    const newId = cleanDeviceId || cleanSid || crypto.randomBytes(6).toString('hex');
    session = makeFreshSessionObj({ id: newId, name: cleanName, now, currentTab: cleanTab, device, deviceFp: cleanFp });
    mem.sessions[newId] = session;
    pruneMemSessions();
  }
  if (session) {
    session.lastSeenAt = now;
    session.endedAt = null;
    if (cleanFp) session.deviceFp = cleanFp;
    scheduleFilePersist();
  }
  return session;
}

const TAB_VN_LABELS = {
  dashboard: 'Trang chủ',
  rw: 'Đọc & Viết',
  listening: 'Luyện Nghe',
  speaking: 'Nói với AI',
  study: 'Tài liệu & Mẹo',
  admin: 'Quản trị',
};
const lastSeenTabBySid = new Map();

export async function heartbeatSession({ sid, name, currentTab, device, deviceName, activeDeltaSec, ending }) {
  const cleanSid = String(sid || '').trim();
  if (!cleanSid) return { ok: false, reason: 'session_not_found' };
  const cleanName = String(name || '').trim().slice(0, 50);
  if (isExcludedFromTracking(cleanName, cleanSid)) {
    excludedSessionIds.add(cleanSid);
    return { ok: true, activeSeconds: 0 };
  }
  const cleanTab = currentTab ? String(currentTab).slice(0, 32) : null;
  const cleanDeviceName = String(deviceName || '').trim().slice(0, 100);
  const delta = Math.max(0, Math.min(60, Math.round(Number(activeDeltaSec) || 0)));
  const now = Date.now();

  const prevTab = lastSeenTabBySid.get(cleanSid) || '';
  if (cleanTab) lastSeenTabBySid.set(cleanSid, cleanTab);
  if (cleanTab && cleanTab !== 'admin' && prevTab && prevTab !== cleanTab) {
    recordActivityEvent({
      sessionId: cleanSid,
      userName: cleanName,
      eventType: 'navigate',
      label: `Chuyển sang mục ${TAB_VN_LABELS[cleanTab] || cleanTab}`,
      detail: `Từ ${TAB_VN_LABELS[prevTab] || prevTab}`,
      tab: cleanTab,
    }).catch(() => {});
  }

  if (pool) {
    const tabForAccum = cleanTab || 'dashboard';
    let res = await pool.query(
      `UPDATE sessions
       SET active_seconds = active_seconds + $2,
           last_seen_at = $3,
           current_tab = COALESCE($4, current_tab),
           ended_at = $5,
           device_name = CASE WHEN $7 <> '' THEN $7 ELSE device_name END,
           tab_seconds = CASE
             WHEN $2 > 0 THEN jsonb_set(
               COALESCE(tab_seconds, '{}'::jsonb),
               ARRAY[$6::text],
               to_jsonb(COALESCE((tab_seconds->>$6)::int, 0) + $2::int),
               true
             )
             ELSE COALESCE(tab_seconds, '{}'::jsonb)
           END
       WHERE id = $1
       RETURNING active_seconds`,
      [cleanSid, delta, now, cleanTab, ending ? now : null, tabForAccum, cleanDeviceName]
    );

    if (!res.rows[0] && cleanName) {
      const initTabSec = delta > 0 ? JSON.stringify({ [tabForAccum]: delta }) : '{}';
      res = await pool.query(
        `INSERT INTO sessions (id, name, started_at, last_seen_at, ended_at, active_seconds, current_tab, device, tab_seconds)
         VALUES ($1, $2, $3, $3, $4, $5, $6, $7, $8::jsonb)
         ON CONFLICT (id) DO UPDATE
           SET active_seconds = sessions.active_seconds + EXCLUDED.active_seconds,
               last_seen_at = EXCLUDED.last_seen_at,
               current_tab = EXCLUDED.current_tab,
               ended_at = EXCLUDED.ended_at
         RETURNING active_seconds`,
        [cleanSid, cleanName, now, ending ? now : null, delta, tabForAccum, device || 'Desktop', initTabSec]
      );
    }

    if (!res.rows[0]) return { ok: false, reason: 'session_not_found' };
    return { ok: true, activeSeconds: Number(res.rows[0].active_seconds) || 0 };
  }

  if (!mem.sessions[cleanSid] && cleanName) {
    mem.sessions[cleanSid] = makeFreshSessionObj({
      id: cleanSid,
      name: cleanName,
      now,
      currentTab: cleanTab || 'dashboard',
      device,
    });
    pruneMemSessions();
  }
  const sess = mem.sessions[cleanSid];
  if (!sess) return { ok: false, reason: 'session_not_found' };
  sess.activeSeconds = (sess.activeSeconds || 0) + delta;
  sess.lastSeenAt = now;
  if (cleanTab) sess.currentTab = cleanTab;
  if (delta > 0) {
    if (!sess.tabSeconds || typeof sess.tabSeconds !== 'object') sess.tabSeconds = {};
    const tabKey = cleanTab || sess.currentTab || 'dashboard';
    sess.tabSeconds[tabKey] = (Number(sess.tabSeconds[tabKey]) || 0) + delta;
  }
  sess.endedAt = ending ? now : null;
  scheduleFilePersist();
  return { ok: true, activeSeconds: sess.activeSeconds };
}

export async function updateSessionGeo(sessionId, geo) {
  const cleanId = String(sessionId || '').trim();
  if (!cleanId || !geo || typeof geo !== 'object') return;
  if (pool) {
    try {
      await pool.query('UPDATE sessions SET ip_geo = $2::jsonb WHERE id = $1', [cleanId, JSON.stringify(geo)]);
    } catch (err) {
      console.warn('[KET 6 DB] updateSessionGeo error:', err instanceof Error ? err.message : err);
    }
    return;
  }
  if (mem.sessions[cleanId]) {
    mem.sessions[cleanId].ipGeo = geo;
    scheduleFilePersist();
  }
}

export async function endSession(sid) {
  const cleanSid = String(sid || '').trim();
  if (!cleanSid) return;
  const now = Date.now();
  if (pool) {
    await pool.query('UPDATE sessions SET ended_at = $2 WHERE id = $1', [cleanSid, now]);
    return;
  }
  if (mem.sessions[cleanSid]) {
    mem.sessions[cleanSid].endedAt = now;
    scheduleFilePersist();
  }
}

// ---------------------------------------------------------------------------
// AI & TTS Telemetry Operations
// ---------------------------------------------------------------------------
export async function recordAttemptFailure(modelKey, provider, errorMsg) {
  const now = Date.now();
  const cleanErr = String(errorMsg || 'Unknown error').slice(0, 180);

  if (pool) {
    try {
      await pool.query(
        `INSERT INTO model_stats (model, provider, fail_count, last_error, last_error_at)
         VALUES ($1, $2, 1, $3, $4)
         ON CONFLICT (model) DO UPDATE SET
           fail_count = model_stats.fail_count + 1,
           last_error = EXCLUDED.last_error,
           last_error_at = EXCLUDED.last_error_at`,
        [modelKey, provider || 'unknown', cleanErr, now]
      );
    } catch (err) {
      console.warn('[KET 6 DB] recordAttemptFailure error:', err instanceof Error ? err.message : err);
    }
    return;
  }

  if (!mem.modelStats[modelKey]) {
    mem.modelStats[modelKey] = {
      model: modelKey,
      provider,
      successCount: 0,
      failCount: 0,
      totalLatencyMs: 0,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      lastUsedAt: 0,
      lastError: '',
      lastErrorAt: 0,
    };
  }
  mem.modelStats[modelKey].failCount += 1;
  mem.modelStats[modelKey].lastError = cleanErr;
  mem.modelStats[modelKey].lastErrorAt = now;
  scheduleFilePersist();
}

export async function recordAiCallResult({
  sessionId,
  userName,
  feature,
  ok,
  provider,
  modelKey,
  modelLabel,
  latencyMs,
  promptTokens,
  completionTokens,
  totalTokens,
  estimated,
  fallbackUsed,
  attemptsCount,
  error,
}) {
  if (isExcludedFromTracking(userName, sessionId)) return;
  const now = Date.now();
  const cleanLatency = Math.max(0, Math.round(Number(latencyMs) || 0));
  const cleanPrompt = Math.max(0, Math.round(Number(promptTokens) || 0));
  const cleanComp = Math.max(0, Math.round(Number(completionTokens) || 0));
  const cleanTotal = Math.max(0, Math.round(Number(totalTokens) || 0));
  const cleanFeature = String(feature || 'AI Chat').slice(0, 60);
  const cleanModelUsed = modelLabel || modelKey || 'N/A';
  const cleanErr = error ? String(error).slice(0, 180) : null;
  let resolvedName = String(userName || '').trim();

  if (pool) {
    try {
      if (ok && modelKey) {
        await pool.query(
          `INSERT INTO model_stats (model, provider, success_count, total_latency_ms, prompt_tokens, completion_tokens, total_tokens, last_used_at)
           VALUES ($1, $2, 1, $3, $4, $5, $6, $7)
           ON CONFLICT (model) DO UPDATE SET
             success_count = model_stats.success_count + 1,
             total_latency_ms = model_stats.total_latency_ms + EXCLUDED.total_latency_ms,
             prompt_tokens = model_stats.prompt_tokens + EXCLUDED.prompt_tokens,
             completion_tokens = model_stats.completion_tokens + EXCLUDED.completion_tokens,
             total_tokens = model_stats.total_tokens + EXCLUDED.total_tokens,
             last_used_at = EXCLUDED.last_used_at`,
          [modelKey, provider || 'unknown', cleanLatency, cleanPrompt, cleanComp, cleanTotal, now]
        );
      }

      if (sessionId) {
        let sessRes = await pool.query(
          `UPDATE sessions
           SET ai_calls = ai_calls + 1,
               ai_success_calls = ai_success_calls + $2,
               ai_fail_calls = ai_fail_calls + $3,
               prompt_tokens = prompt_tokens + $4,
               completion_tokens = completion_tokens + $5,
               total_tokens = total_tokens + $6,
               last_model_used = CASE WHEN $7 <> '' THEN $7 ELSE last_model_used END,
               last_ai_at = $8,
               last_seen_at = $8
           WHERE id = $1
           RETURNING name`,
          [
            sessionId,
            ok ? 1 : 0,
            ok ? 0 : 1,
            ok ? cleanPrompt : 0,
            ok ? cleanComp : 0,
            ok ? cleanTotal : 0,
            ok ? cleanModelUsed : '',
            now,
          ]
        );

        if (!sessRes.rows[0] && resolvedName) {
          sessRes = await pool.query(
            `INSERT INTO sessions (
               id, name, started_at, last_seen_at, ended_at,
               ai_calls, ai_success_calls, ai_fail_calls,
               prompt_tokens, completion_tokens, total_tokens, last_model_used, last_ai_at
             ) VALUES ($1, $2, $3, $3, NULL, 1, $4, $5, $6, $7, $8, $9, $3)
             ON CONFLICT (id) DO NOTHING
             RETURNING name`,
            [
              sessionId,
              resolvedName.slice(0, 50),
              now,
              ok ? 1 : 0,
              ok ? 0 : 1,
              ok ? cleanPrompt : 0,
              ok ? cleanComp : 0,
              ok ? cleanTotal : 0,
              ok ? cleanModelUsed : '',
            ]
          );
        }
        if (sessRes.rows[0]?.name) {
          resolvedName = sessRes.rows[0].name;
        }
      }

      const id = crypto.randomBytes(6).toString('hex');
      await pool.query(
        `INSERT INTO ai_calls (
           id, ts, session_id, user_name, feature, ok, provider, model_used,
           latency_ms, prompt_tokens, completion_tokens, total_tokens,
           estimated, fallback_used, attempts_count, error
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
        [
          id,
          now,
          sessionId || null,
          resolvedName || 'Khách (chưa nhập tên)',
          cleanFeature,
          Boolean(ok),
          provider || 'unknown',
          cleanModelUsed,
          cleanLatency,
          cleanPrompt,
          cleanComp,
          cleanTotal,
          Boolean(estimated),
          Boolean(fallbackUsed),
          Math.max(1, Number(attemptsCount) || 1),
          cleanErr,
        ]
      );
      await maybePruneLogsPg();
    } catch (err) {
      console.warn('[KET 6 DB] recordAiCallResult error:', err instanceof Error ? err.message : err);
    }
    return;
  }

  if (ok && modelKey) {
    if (!mem.modelStats[modelKey]) {
      mem.modelStats[modelKey] = {
        model: modelKey,
        provider,
        successCount: 0,
        failCount: 0,
        totalLatencyMs: 0,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        lastUsedAt: 0,
        lastError: '',
        lastErrorAt: 0,
      };
    }
    const stat = mem.modelStats[modelKey];
    stat.successCount += 1;
    stat.totalLatencyMs += cleanLatency;
    stat.promptTokens += cleanPrompt;
    stat.completionTokens += cleanComp;
    stat.totalTokens += cleanTotal;
    stat.lastUsedAt = now;
  }

  if (sessionId && !mem.sessions[sessionId] && resolvedName) {
    mem.sessions[sessionId] = makeFreshSessionObj({
      id: sessionId,
      name: resolvedName.slice(0, 50),
      now,
      currentTab: 'dashboard',
      device: 'Desktop',
    });
    pruneMemSessions();
  }
  if (sessionId && mem.sessions[sessionId]) {
    const sess = mem.sessions[sessionId];
    resolvedName = sess.name || resolvedName;
    sess.aiCalls = (sess.aiCalls || 0) + 1;
    if (ok) {
      sess.aiSuccessCalls = (sess.aiSuccessCalls || 0) + 1;
      sess.promptTokens = (sess.promptTokens || 0) + cleanPrompt;
      sess.completionTokens = (sess.completionTokens || 0) + cleanComp;
      sess.totalTokens = (sess.totalTokens || 0) + cleanTotal;
      sess.lastModelUsed = cleanModelUsed || sess.lastModelUsed;
    } else {
      sess.aiFailCalls = (sess.aiFailCalls || 0) + 1;
    }
    sess.lastAiAt = now;
    sess.lastSeenAt = now;
  }

  mem.recentCalls.push({
    id: crypto.randomBytes(4).toString('hex'),
    ts: now,
    sessionId: sessionId || null,
    userName: resolvedName || 'Khách (chưa nhập tên)',
    feature: cleanFeature,
    ok: Boolean(ok),
    provider: provider || 'unknown',
    modelUsed: cleanModelUsed,
    latencyMs: cleanLatency,
    promptTokens: cleanPrompt,
    completionTokens: cleanComp,
    totalTokens: cleanTotal,
    estimated: Boolean(estimated),
    fallbackUsed: Boolean(fallbackUsed),
    attemptsCount: Math.max(1, Number(attemptsCount) || 1),
    error: cleanErr || undefined,
  });
  if (mem.recentCalls.length > MAX_LOGS_STORED_FILE) {
    mem.recentCalls = mem.recentCalls.slice(-MAX_LOGS_STORED_FILE);
  }
  scheduleFilePersist();
}

export async function recordTtsCall({ sessionId, keyLabel, ok, chars, latencyMs, voice, lang, error, fallbackUsed }) {
  if (isExcludedFromTracking('', sessionId)) return;
  const now = Date.now();
  const cleanChars = Math.max(0, Math.round(Number(chars) || 0));
  const cleanLatency = Math.max(0, Math.round(Number(latencyMs) || 0));
  const cleanErr = ok ? null : String(error || '').slice(0, 160);

  if (pool) {
    try {
      if (ok) {
        await pool.query(
          `INSERT INTO tts_stats (key_label, success_count, chars, total_latency_ms, last_used_at)
           VALUES ($1, 1, $2, $3, $4)
           ON CONFLICT (key_label) DO UPDATE SET
             success_count = tts_stats.success_count + 1,
             chars = tts_stats.chars + EXCLUDED.chars,
             total_latency_ms = tts_stats.total_latency_ms + EXCLUDED.total_latency_ms,
             last_used_at = EXCLUDED.last_used_at`,
          [keyLabel, cleanChars, cleanLatency, now]
        );
      } else {
        await pool.query(
          `INSERT INTO tts_stats (key_label, fail_count, last_error, last_error_at)
           VALUES ($1, 1, $2, $3)
           ON CONFLICT (key_label) DO UPDATE SET
             fail_count = tts_stats.fail_count + 1,
             last_error = EXCLUDED.last_error,
             last_error_at = EXCLUDED.last_error_at`,
          [keyLabel, cleanErr || '', now]
        );
      }

      let userName = 'Khách (chưa nhập tên)';
      if (sessionId) {
        if (ok) {
          const sRes = await pool.query(
            `UPDATE sessions
             SET tts_calls = tts_calls + 1, tts_chars = tts_chars + $2, last_seen_at = $3
             WHERE id = $1
             RETURNING name`,
            [sessionId, cleanChars, now]
          );
          if (sRes.rows[0]?.name) userName = sRes.rows[0].name;
        } else {
          const sRes = await pool.query('SELECT name FROM sessions WHERE id = $1', [sessionId]);
          if (sRes.rows[0]?.name) userName = sRes.rows[0].name;
        }
      }

      const id = crypto.randomBytes(6).toString('hex');
      await pool.query(
        `INSERT INTO tts_calls (id, ts, session_id, user_name, key_label, voice, lang, ok, chars, latency_ms, fallback_used, error)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          id,
          now,
          sessionId || null,
          userName,
          keyLabel,
          voice || '',
          lang || 'en',
          Boolean(ok),
          cleanChars,
          cleanLatency,
          Boolean(fallbackUsed),
          cleanErr,
        ]
      );
      await maybePruneLogsPg();
    } catch (err) {
      console.warn('[KET 6 DB] recordTtsCall error:', err instanceof Error ? err.message : err);
    }
    return;
  }

  const sess = sessionId ? mem.sessions[sessionId] : null;
  const stat = mem.ttsStats[keyLabel] || {
    key: keyLabel,
    successCount: 0,
    failCount: 0,
    chars: 0,
    totalLatencyMs: 0,
    lastUsedAt: 0,
    lastError: '',
    lastErrorAt: 0,
  };
  if (ok) {
    stat.successCount += 1;
    stat.chars += cleanChars;
    stat.totalLatencyMs += cleanLatency;
    stat.lastUsedAt = now;
  } else {
    stat.failCount += 1;
    stat.lastError = cleanErr || '';
    stat.lastErrorAt = now;
  }
  mem.ttsStats[keyLabel] = stat;

  if (ok && sess) {
    sess.ttsCalls = (sess.ttsCalls || 0) + 1;
    sess.ttsChars = (sess.ttsChars || 0) + cleanChars;
    sess.lastSeenAt = now;
  }

  mem.ttsCalls.push({
    id: crypto.randomBytes(4).toString('hex'),
    ts: now,
    userName: sess?.name || 'Khách (chưa nhập tên)',
    keyLabel,
    voice,
    lang,
    ok: Boolean(ok),
    chars: cleanChars,
    latencyMs: cleanLatency,
    fallbackUsed: Boolean(fallbackUsed),
    error: cleanErr || undefined,
  });
  if (mem.ttsCalls.length > MAX_LOGS_STORED_FILE) {
    mem.ttsCalls = mem.ttsCalls.slice(-MAX_LOGS_STORED_FILE);
  }
  scheduleFilePersist();
}

// ---------------------------------------------------------------------------
// Admin Queries & Reset Operations
// ---------------------------------------------------------------------------
function formatSessionsList(rawSessions, now, onlineWindowMs) {
  return rawSessions
    .map((s) => {
      const online = !s.endedAt && now - (s.lastSeenAt || 0) <= onlineWindowMs;
      const wallDurationSec = Math.max(0, Math.round(((s.endedAt || s.lastSeenAt || now) - s.startedAt) / 1000));
      const activeSeconds = Math.max(s.activeSeconds || 0, Math.min(wallDurationSec, s.activeSeconds || 0));
      return {
        ...s,
        online,
        wallDurationSec,
        activeSeconds,
      };
    })
    .sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      return (b.lastSeenAt || 0) - (a.lastSeenAt || 0);
    });
}

function formatModelStatsList(rawModelStats) {
  return rawModelStats
    .map((m) => {
      const totalAttempts = m.successCount + m.failCount;
      const successRate = totalAttempts > 0 ? Math.round((m.successCount / totalAttempts) * 1000) / 10 : 0;
      const avgLatencyMs = m.successCount > 0 ? Math.round(m.totalLatencyMs / m.successCount) : 0;
      const avgTokensPerCall = m.successCount > 0 ? Math.round(m.totalTokens / m.successCount) : 0;
      let health = 'unknown';
      if (m.successCount === 0 && m.failCount > 0) health = 'bad';
      else if (successRate >= 90 && avgLatencyMs <= 4500) health = 'great';
      else if (successRate >= 70) health = 'ok';
      else health = 'warn';
      return {
        ...m,
        totalAttempts,
        successRate,
        avgLatencyMs,
        avgTokensPerCall,
        health,
      };
    })
    .sort((a, b) => b.successCount - a.successCount || b.successRate - a.successRate);
}

export async function recordActivityEvent({ sessionId, userName, eventType, label, detail, tab }) {
  if (isExcludedFromTracking(userName, sessionId)) return;
  const now = Date.now();
  const cleanType = String(eventType || 'action').slice(0, 32);
  const cleanLabel = String(label || '').trim().slice(0, 120);
  if (!cleanLabel) return;
  const cleanDetail = String(detail || '').trim().slice(0, 180);
  const cleanTab = String(tab || '').trim().slice(0, 32);
  let resolvedName = String(userName || '').trim().slice(0, 50);

  if (pool) {
    try {
      if (sessionId && !resolvedName) {
        const sRes = await pool.query('SELECT name FROM sessions WHERE id = $1', [sessionId]);
        if (sRes.rows[0]?.name) resolvedName = sRes.rows[0].name;
      }
      const id = crypto.randomBytes(6).toString('hex');
      await pool.query(
        `INSERT INTO activity_events (id, ts, session_id, user_name, event_type, label, detail, tab)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [id, now, sessionId || null, resolvedName || 'Khách', cleanType, cleanLabel, cleanDetail, cleanTab]
      );
      writeCounter += 1;
      if (writeCounter % 120 === 0) {
        pool
          .query(`DELETE FROM activity_events WHERE id NOT IN (SELECT id FROM activity_events ORDER BY ts DESC LIMIT 600)`)
          .catch(() => {});
      }
    } catch (err) {
      console.warn('[KET 6 DB] recordActivityEvent error:', err instanceof Error ? err.message : err);
    }
    return;
  }

  const sess = sessionId ? mem.sessions[sessionId] : null;
  if (!resolvedName && sess?.name) resolvedName = sess.name;
  mem.recentEvents.push({
    id: crypto.randomBytes(4).toString('hex'),
    ts: now,
    sessionId: sessionId || null,
    userName: resolvedName || 'Khách',
    eventType: cleanType,
    label: cleanLabel,
    detail: cleanDetail,
    tab: cleanTab,
  });
  if (mem.recentEvents.length > 300) {
    mem.recentEvents = mem.recentEvents.slice(-300);
  }
  scheduleFilePersist();
}

export async function recordFailedNameAttempt({ attemptedName, reason, deviceId, deviceName, deviceFp }) {
  if (isExcludedFromTracking(attemptedName, deviceId)) return;
  const now = Date.now();
  const cleanAttempt = String(attemptedName || '(trống)').trim().slice(0, 80) || '(trống)';
  const cleanReason = String(reason || '').trim().slice(0, 180);
  const cleanDeviceId = String(deviceId || '').trim().slice(0, 48);
  const cleanDeviceName = String(deviceName || 'Unknown').trim().slice(0, 100);
  const cleanFp = String(deviceFp || '').trim().slice(0, 64);

  if (pool) {
    try {
      const id = crypto.randomBytes(6).toString('hex');
      await pool.query(
        `INSERT INTO failed_name_attempts (id, ts, attempted_name, reason, device_id, device_name, device_fp)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [id, now, cleanAttempt, cleanReason, cleanDeviceId, cleanDeviceName, cleanFp]
      );
    } catch (err) {
      console.warn('[KET 6 DB] recordFailedNameAttempt error:', err instanceof Error ? err.message : err);
    }
    return;
  }

  mem.failedNames.push({
    id: crypto.randomBytes(4).toString('hex'),
    ts: now,
    attemptedName: cleanAttempt,
    reason: cleanReason,
    deviceId: cleanDeviceId,
    deviceName: cleanDeviceName,
    deviceFp: cleanFp,
  });
  if (mem.failedNames.length > MAX_LOGS_STORED_FILE) {
    mem.failedNames = mem.failedNames.slice(-MAX_LOGS_STORED_FILE);
  }
  scheduleFilePersist();
}

export async function getAdminStats(onlineWindowMs) {
  const now = Date.now();
  const storage = getStorageInfo();

  let rawSessions;
  let rawModelStats;
  let recentCalls;
  let ttsStats;
  let ttsCalls;
  let totalAiCalls;
  let totalSuccessCalls;
  let recentEvents = [];
  let failedNames = { total: 0, uniqueDevices: 0, recent: [] };

  if (pool) {
    const [
      sessRes,
      modelRes,
      callsAggRes,
      recentRes,
      ttsStatRes,
      ttsCallRes,
      eventsRes,
      failAggRes,
      failRecentRes,
    ] = await Promise.all([
      pool.query('SELECT * FROM sessions ORDER BY last_seen_at DESC LIMIT $1', [MAX_SESSIONS_RETURNED]),
      pool.query('SELECT * FROM model_stats'),
      pool.query('SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE ok)::int AS ok_count FROM ai_calls'),
      pool.query('SELECT * FROM ai_calls ORDER BY ts DESC LIMIT $1', [MAX_LOGS_RETURNED]),
      pool.query('SELECT * FROM tts_stats ORDER BY key_label ASC'),
      pool.query('SELECT * FROM tts_calls ORDER BY ts DESC LIMIT $1', [MAX_LOGS_RETURNED]),
      pool.query('SELECT * FROM activity_events ORDER BY ts DESC LIMIT 150'),
      pool.query(
        `SELECT COUNT(*)::int AS total, COUNT(DISTINCT COALESCE(NULLIF(device_id, ''), NULLIF(device_fp, ''), device_name))::int AS uniq FROM failed_name_attempts`
      ),
      pool.query(
        'SELECT id, ts, attempted_name, reason, device_id, device_name, device_fp FROM failed_name_attempts ORDER BY ts DESC LIMIT 150'
      ),
    ]);

    rawSessions = sessRes.rows.map(mapSessionRow);
    rawModelStats = modelRes.rows.map(mapModelStatRow);
    totalAiCalls = Number(callsAggRes.rows[0]?.total) || 0;
    totalSuccessCalls = Number(callsAggRes.rows[0]?.ok_count) || 0;
    recentCalls = recentRes.rows.map(mapAiCallRow);
    ttsStats = ttsStatRes.rows.map(mapTtsStatRow);
    ttsCalls = ttsCallRes.rows.map(mapTtsCallRow);
    recentEvents = eventsRes.rows.map((r) => ({
      id: r.id,
      ts: Number(r.ts) || 0,
      sessionId: r.session_id || null,
      userName: r.user_name || 'Khách',
      eventType: r.event_type || 'action',
      label: r.label || '',
      detail: r.detail || '',
      tab: r.tab || '',
    }));
    const devCounts = new Map();
    for (const r of failRecentRes.rows) {
      const k = r.device_id || r.device_fp || r.device_name || 'unknown';
      devCounts.set(k, (devCounts.get(k) || 0) + 1);
    }
    failedNames = {
      total: Number(failAggRes.rows[0]?.total) || 0,
      uniqueDevices: Number(failAggRes.rows[0]?.uniq) || 0,
      recent: failRecentRes.rows.map((r) => {
        const k = r.device_id || r.device_fp || r.device_name || 'unknown';
        return {
          id: r.id,
          ts: Number(r.ts) || 0,
          attemptedName: r.attempted_name || '',
          reason: r.reason || '',
          deviceId: r.device_id || r.device_fp || '',
          deviceFp: r.device_fp || '',
          deviceName: r.device_name || 'Unknown',
          attemptsByDevice: devCounts.get(k) || 1,
        };
      }),
    };
  } else {
    rawSessions = Object.values(mem.sessions);
    rawModelStats = Object.values(mem.modelStats);
    totalAiCalls = mem.recentCalls.length;
    totalSuccessCalls = mem.recentCalls.filter((c) => c.ok).length;
    recentCalls = [...mem.recentCalls].reverse().slice(0, MAX_LOGS_RETURNED);
    ttsStats = Object.values(mem.ttsStats).sort((a, b) => a.key.localeCompare(b.key));
    ttsCalls = [...mem.ttsCalls].reverse().slice(0, MAX_LOGS_RETURNED);
    recentEvents = [...mem.recentEvents].reverse().slice(0, 150);
    const devCounts = new Map();
    for (const f of mem.failedNames) {
      const k = f.deviceId || f.deviceFp || f.deviceName || 'unknown';
      devCounts.set(k, (devCounts.get(k) || 0) + 1);
    }
    failedNames = {
      total: mem.failedNames.length,
      uniqueDevices: devCounts.size,
      recent: [...mem.failedNames]
        .reverse()
        .slice(0, 150)
        .map((f) => {
          const k = f.deviceId || f.deviceFp || f.deviceName || 'unknown';
          return {
            id: f.id,
            ts: f.ts,
            attemptedName: f.attemptedName,
            reason: f.reason,
            deviceId: f.deviceId || f.deviceFp || '',
            deviceName: f.deviceName,
            attemptsByDevice: devCounts.get(k) || 1,
          };
        }),
    };
  }

  const rawFailedForMatch = failedNames.recent;
  const sessions = formatSessionsList(rawSessions, now, onlineWindowMs).map((s) => {
    const matched = rawFailedForMatch.filter(
      (f) => (f.deviceId && f.deviceId === s.id) || (s.deviceFp && f.deviceFp && f.deviceFp === s.deviceFp)
    );
    const counts = new Map();
    for (const m of matched) {
      if (!m.attemptedName) continue;
      counts.set(m.attemptedName, (counts.get(m.attemptedName) || 0) + 1);
    }
    const failedNamesList = Array.from(counts.entries())
      .map(([name, cnt]) => (cnt > 1 ? `${name} (×${cnt})` : name))
      .slice(0, 6);
    return {
      ...s,
      deviceName: s.deviceName || matched[0]?.deviceName || '',
      failedNameCount: matched.length,
      failedNamesList,
      failedNameAttempts: matched.slice(0, 10).map((m) => ({
        id: m.id,
        ts: m.ts,
        attemptedName: m.attemptedName,
        reason: m.reason,
        deviceName: m.deviceName,
      })),
    };
  });
  const modelStats = formatModelStatsList(rawModelStats);
  const ttsTotalChars = ttsStats.reduce((acc, s) => acc + (s.chars || 0), 0);
  const ttsTotalCalls = ttsStats.reduce((acc, s) => acc + (s.successCount || 0), 0);

  const onlineCount = sessions.filter((s) => s.online).length;
  const totalPromptTokens = rawModelStats.reduce((acc, m) => acc + (m.promptTokens || 0), 0);
  const totalCompletionTokens = rawModelStats.reduce((acc, m) => acc + (m.completionTokens || 0), 0);
  const totalTokens = totalPromptTokens + totalCompletionTokens;
  const bestModel = modelStats.find((m) => m.successCount > 0) || null;

  // Merge stored realtime events with AI calls and Session joins
  // so the Realtime feed is ALWAYS complete (including existing history + live actions)
  const mergedEvents = [...recentEvents];
  const hasSimilar = (type, name, ts) =>
    mergedEvents.some(
      (e) =>
        e.eventType === type &&
        e.userName.toLowerCase() === String(name || '').toLowerCase() &&
        Math.abs(e.ts - ts) < 6000
    );

  for (const c of recentCalls.slice(0, 60)) {
    if (!hasSimilar('ai_call', c.userName, c.ts)) {
      mergedEvents.push({
        id: `ai_${c.id}`,
        ts: c.ts,
        sessionId: c.sessionId || null,
        userName: c.userName,
        eventType: 'ai_call',
        label: `Gọi AI: ${c.feature}`,
        detail: `${c.modelUsed} · ${c.totalTokens} token · ${c.latencyMs}ms · ${c.ok ? 'OK' : 'Lỗi'}`,
        tab: 'speaking',
      });
    }
  }
  for (const s of rawSessions.slice(0, 40)) {
    if (s.startedAt && !hasSimilar('join', s.name, s.startedAt)) {
      mergedEvents.push({
        id: `jn_${s.id}`,
        ts: s.startedAt,
        sessionId: s.id,
        userName: s.name,
        eventType: 'join',
        label: `Vào học (${s.device})`,
        detail: `Bắt đầu phiên ôn tập #${s.id.slice(0, 6)}`,
        tab: s.currentTab || 'dashboard',
      });
    }
  }
  mergedEvents.sort((a, b) => b.ts - a.ts);
  const finalEvents = mergedEvents.slice(0, 150);

  return {
    serverTime: now,
    onlineWindowMs,
    storagePersistent: storage.persistent,
    storageMode: storage.mode,
    storageLabel: storage.label,
    dataDir: storage.dataDir,
    summary: {
      onlineCount,
      totalSessions: sessions.length,
      totalAiCalls,
      totalSuccessCalls,
      totalFailCalls: Math.max(0, totalAiCalls - totalSuccessCalls),
      totalPromptTokens,
      totalCompletionTokens,
      totalTokens,
      bestModelName: bestModel ? bestModel.model : null,
      bestModelRate: bestModel ? bestModel.successRate : 0,
      bestModelLatencyMs: bestModel ? bestModel.avgLatencyMs : 0,
    },
    sessions,
    modelStats,
    recentCalls,
    tts: { totalCalls: ttsTotalCalls, totalChars: ttsTotalChars, keys: ttsStats, recent: ttsCalls },
    recentEvents: finalEvents,
    failedNames,
  };
}

export async function renameAdminSession(sessionId, newName) {
  const cleanId = String(sessionId || '').trim();
  const cleanName = String(newName || '').trim().slice(0, 50);
  if (!cleanId || !cleanName) return false;
  if (pool) {
    const res = await pool.query('UPDATE sessions SET name = $2 WHERE id = $1 RETURNING id', [cleanId, cleanName]);
    return Boolean(res.rows[0]);
  }
  if (!mem.sessions[cleanId]) return false;
  mem.sessions[cleanId].name = cleanName;
  scheduleFilePersist();
  return true;
}

export async function pruneNonRosterSessions(validNames) {
  const validSet = new Set((validNames || []).filter((n) => !isExcludedFromTracking(n)));
  if (validSet.size === 0) return 0;
  if (pool) {
    try {
      const excludedNames = ['Lê Minh Trí', 'Châu Ngọc Minh Thư', 'Minh Trí', 'Minh Thư', 'trí', 'MThư nè'];
      await Promise.all([
        pool.query('DELETE FROM activity_events WHERE LOWER(user_name) = ANY($1::text[])', [
          excludedNames.map((n) => n.toLowerCase()),
        ]),
        pool.query('DELETE FROM ai_calls WHERE LOWER(user_name) = ANY($1::text[])', [
          excludedNames.map((n) => n.toLowerCase()),
        ]),
        pool.query('DELETE FROM tts_calls WHERE LOWER(user_name) = ANY($1::text[])', [
          excludedNames.map((n) => n.toLowerCase()),
        ]),
      ]);
      const res = await pool.query('DELETE FROM sessions WHERE name <> ALL($1::text[])', [[...validSet]]);
      return res.rowCount || 0;
    } catch (err) {
      console.warn('[KET 6 DB] pruneNonRosterSessions error:', err instanceof Error ? err.message : err);
      return 0;
    }
  }
  let removed = 0;
  for (const [id, s] of Object.entries(mem.sessions)) {
    if (!validSet.has(s.name)) {
      delete mem.sessions[id];
      removed += 1;
    }
  }
  if (removed > 0) scheduleFilePersist();
  return removed;
}

export async function deleteAdminSession(sessionId) {
  const cleanId = String(sessionId || '').trim();
  if (!cleanId) return;
  if (pool) {
    await pool.query('DELETE FROM sessions WHERE id = $1', [cleanId]);
    return;
  }
  delete mem.sessions[cleanId];
  scheduleFilePersist();
}

export async function resetAdminData(scope) {
  if (pool) {
    if (scope === 'all') {
      await pool.query('TRUNCATE TABLE sessions, model_stats, ai_calls, tts_stats, tts_calls');
      return;
    }
    if (scope === 'calls') {
      await pool.query('TRUNCATE TABLE model_stats, ai_calls, tts_stats, tts_calls');
      return;
    }
    return;
  }

  if (scope === 'all') {
    mem.sessions = {};
    mem.modelStats = {};
    mem.recentCalls = [];
    mem.ttsCalls = [];
    mem.ttsStats = {};
    scheduleFilePersist();
  } else if (scope === 'calls') {
    mem.modelStats = {};
    mem.recentCalls = [];
    mem.ttsCalls = [];
    mem.ttsStats = {};
    scheduleFilePersist();
  }
}
