export interface UserSessionInfo {
  id: string;
  name: string;
  startedAt: number;
  lastSeenAt: number;
  endedAt: number | null;
  activeSeconds: number;
  currentTab: string;
  device: string;
  deviceName?: string;
  ipGeo?: {
    ip?: string;
    city?: string;
    areaRef?: string;
    isp?: string;
    isMobileNet?: boolean;
    lat?: number | null;
    lon?: number | null;
  } | null;
  tabSeconds?: Record<string, number>;
  aiCalls: number;
  aiSuccessCalls: number;
  aiFailCalls: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  lastModelUsed: string;
  lastAiAt: number;
  ttsCalls?: number;
  ttsChars?: number;
  failedNameCount?: number;
  failedNamesList?: string[];
  failedNameAttempts?: {
    id: string;
    ts: number;
    attemptedName: string;
    reason: string;
    deviceName: string;
  }[];
}

export interface AdminTtsKeyStat {
  key: string;
  successCount: number;
  failCount: number;
  chars: number;
  totalLatencyMs: number;
  lastUsedAt: number;
  lastError: string;
  lastErrorAt: number;
}

export interface AdminTtsCallLog {
  id: string;
  ts: number;
  userName: string;
  keyLabel: string;
  voice: string;
  lang: string;
  ok: boolean;
  chars: number;
  latencyMs: number;
  fallbackUsed: boolean;
  error?: string;
}

export interface QuotaTestItem {
  label: string;
  key: string;
  model?: string;
  ok: boolean;
  status: number;
  exhausted?: boolean;
  latencyMs: number;
  error?: string;
  tier?: string | null;
  used?: number;
  limit?: number;
  remaining?: number;
  resetAt?: number | null;
}

export interface QuotaTestResult {
  testedAt: number;
  elevenlabs: QuotaTestItem[];
  gemini: QuotaTestItem[];
  router: QuotaTestItem[];
}

export interface AdminGeminiKeyInfo {
  index: number;
  mask: string;
  source: 'env' | 'admin';
  removable: boolean;
  okCount: number;
  failCount: number;
  tokens: number;
  avgLatencyMs: number;
  cooldownSec: number;
  lastModel: string;
  lastError: string;
  lastUsedAt: number;
}

export interface AdminKeyPoolResponse {
  routingOrder: {
    tier: number;
    providerKey?: 'gemini' | 'shopaikey' | '9router_ag' | '9router_free' | string;
    name: string;
    detail: string;
    configured?: boolean;
    keyMask?: string;
  }[];
  nextCursorIndex: number;
  geminiModels: string[];
  shopAiKeyBaseUrl?: string;
  shopAiKeySource?: 'admin' | 'env';
  shopAiKeyModels?: string[];
  shopAiKeyConfigured?: boolean;
  shopAiKeyMask?: string;
  routerBaseUrl?: string;
  routerSource?: 'admin' | 'env';
  routerMask?: string;
  routerModels: string[];
  routerConfigured: boolean;
  elevenKeysCount: number;
  geminiKeys: AdminGeminiKeyInfo[];
}

export interface AdminTierTestResult {
  ok: boolean;
  tier: string;
  provider?: string;
  modelUsed?: string;
  keyMask?: string;
  status?: number;
  latencyMs: number;
  tokens?: number;
  content?: string;
  error?: string;
}

export interface LiveAiChainTestResult {
  ok: boolean;
  content?: string;
  modelUsed?: string;
  keyTag?: string;
  provider?: string;
  latencyMs: number;
  tokens?: number;
  attemptsCount?: number;
  error?: string;
}

export interface LiveTtsTestResult {
  ok: boolean;
  provider?: string;
  label?: string;
  fallbackReason?: string;
  bytes?: number;
  latencyMs: number;
  error?: string;
}

export interface AdminSessionRow extends UserSessionInfo {
  online: boolean;
  wallDurationSec: number;
}

export interface AdminModelStat {
  model: string;
  provider: string;
  successCount: number;
  failCount: number;
  totalAttempts: number;
  successRate: number;
  avgLatencyMs: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  avgTokensPerCall: number;
  lastUsedAt: number;
  lastError: string;
  lastErrorAt: number;
  health: 'great' | 'ok' | 'warn' | 'bad' | 'unknown';
}

export interface AdminAiCallLog {
  id: string;
  ts: number;
  sessionId: string | null;
  userName: string;
  feature: string;
  ok: boolean;
  provider: string;
  modelUsed: string;
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimated: boolean;
  fallbackUsed: boolean;
  attemptsCount: number;
  error?: string;
}

export interface AdminActivityEvent {
  id: string;
  ts: number;
  sessionId: string | null;
  userName: string;
  eventType: string;
  label: string;
  detail: string;
  tab: string;
}

export interface AdminStatsResponse {
  serverTime: number;
  onlineWindowMs: number;
  storagePersistent?: boolean;
  storageMode?: 'postgres' | 'volume' | 'ephemeral';
  storageLabel?: string;
  dataDir?: string;
  summary: {
    onlineCount: number;
    totalSessions: number;
    totalAiCalls: number;
    totalSuccessCalls: number;
    totalFailCalls: number;
    totalPromptTokens: number;
    totalCompletionTokens: number;
    totalTokens: number;
    bestModelName: string | null;
    bestModelRate: number;
    bestModelLatencyMs: number;
  };
  sessions: AdminSessionRow[];
  modelStats: AdminModelStat[];
  recentCalls: AdminAiCallLog[];
  tts: {
    totalCalls: number;
    totalChars: number;
    keys: AdminTtsKeyStat[];
    recent: AdminTtsCallLog[];
  };
  recentEvents?: AdminActivityEvent[];
  failedNames?: {
    total: number;
    uniqueDevices: number;
    recent: {
      id: string;
      ts: number;
      attemptedName: string;
      reason: string;
      deviceId: string;
      deviceName: string;
      attemptsByDevice: number;
    }[];
  };
}

const COOKIE_NAME_KEY = 'ket6_uname_v2';
const SESSION_COOKIE_KEY = 'ket6_sid_v2';
const LOGGED_OUT_COOKIE_KEY = 'ket6_logged_out';
const VISIT_SESSION_KEY = 'ket6_visit_active_v1';
const DEVICE_ID_STORAGE_KEY = 'ket6_device_id';
const DEVICE_ID_COOKIE_KEY = 'ket6_did';
let activeSession: UserSessionInfo | null = null;

function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return '';
  let id = '';
  try {
    id = (localStorage.getItem(DEVICE_ID_STORAGE_KEY) || '').trim();
  } catch {
    // ignore storage blocked
  }
  if (!id) {
    id = readClientCookie(DEVICE_ID_COOKIE_KEY) || readClientCookie('ket6_sid') || '';
  }
  if (!id) {
    const bytes = new Uint8Array(6);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    id = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  try {
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, id);
  } catch {
    // ignore
  }
  writeClientCookie(DEVICE_ID_COOKIE_KEY, id, 31536000);
  return id;
}

function readClientCookie(name: string): string {
  if (typeof document === 'undefined') return '';
  const pairs = document.cookie.split(';');
  for (const p of pairs) {
    const idx = p.indexOf('=');
    if (idx < 0) continue;
    if (p.slice(0, idx).trim() === name) {
      try {
        return decodeURIComponent(p.slice(idx + 1).trim());
      } catch {
        return p.slice(idx + 1).trim();
      }
    }
  }
  return '';
}

function writeClientCookie(name: string, value: string, maxAgeSec = 43200) {
  if (typeof document === 'undefined') return;
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; SameSite=Lax; Max-Age=${maxAgeSec}`;
}

function clearClientCookie(name: string) {
  if (typeof document === 'undefined') return;
  document.cookie = `${name}=; Path=/; SameSite=Lax; Max-Age=0`;
}

export function getActiveSessionMeta(): { sessionId: string | null; userName: string } {
  if (activeSession) {
    return { sessionId: activeSession.id, userName: activeSession.name };
  }
  return {
    sessionId: readClientCookie(SESSION_COOKIE_KEY) || null,
    userName: readClientCookie(COOKIE_NAME_KEY) || '',
  };
}

function readLocalCookieFallbackSession(): UserSessionInfo | null {
  const fallbackName = readClientCookie(COOKIE_NAME_KEY);
  if (!fallbackName) return null;
  const fallback: UserSessionInfo = {
    id: readClientCookie(SESSION_COOKIE_KEY) || 'local',
    name: fallbackName,
    startedAt: Date.now(),
    lastSeenAt: Date.now(),
    endedAt: null,
    activeSeconds: 0,
    currentTab: 'dashboard',
    device: 'Browser',
    aiCalls: 0,
    aiSuccessCalls: 0,
    aiFailCalls: 0,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    lastModelUsed: '',
    lastAiAt: 0,
  };
  activeSession = fallback;
  return fallback;
}

function isVisitSessionActive(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return sessionStorage.getItem(VISIT_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

function setVisitSessionActive(active: boolean) {
  if (typeof window === 'undefined') return;
  try {
    if (active) sessionStorage.setItem(VISIT_SESSION_KEY, '1');
    else sessionStorage.removeItem(VISIT_SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}

export async function fetchCurrentSession(): Promise<UserSessionInfo | null> {
  clearClientCookie('ket6_sid');
  clearClientCookie('ket6_uname');
  if (readClientCookie(LOGGED_OUT_COOKIE_KEY) === '1' || !isVisitSessionActive()) {
    activeSession = null;
    return null;
  }
  const deviceId = getOrCreateDeviceId();
  const deviceHint = await getClientDeviceHint();
  try {
    const headers: Record<string, string> = {};
    if (deviceId) headers['X-Device-Id'] = deviceId;
    if (deviceHint) headers['X-Device-Hint'] = deviceHint;
    const res = await fetch('/api/session/me', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: Object.keys(headers).length ? headers : undefined,
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = (await res.json()) as { session: UserSessionInfo | null };
      if (data.session) {
        activeSession = data.session;
        writeClientCookie(COOKIE_NAME_KEY, data.session.name, 2592000);
        try {
          localStorage.setItem(DEVICE_ID_STORAGE_KEY, data.session.id);
        } catch {
          // ignore
        }
        return data.session;
      }
      clearClientCookie(COOKIE_NAME_KEY);
      clearClientCookie(SESSION_COOKIE_KEY);
      activeSession = null;
      return null;
    }
    // Non-JSON or 404/405 response means static hosting (e.g. GitHub Pages) without backend
    const fallback = readLocalCookieFallbackSession();
    if (fallback) return fallback;
  } catch {
    // Fallback to client cookie if running purely static without server.mjs
    const fallback = readLocalCookieFallbackSession();
    if (fallback) return fallback;
  }
  activeSession = null;
  return null;
}

export async function startUserSession(
  name: string,
  currentTab = 'dashboard',
  forceNew = false
): Promise<UserSessionInfo> {
  const cleanName = name.trim().slice(0, 50);
  const deviceId = getOrCreateDeviceId();
  const deviceHint = await getClientDeviceHint();
  try {
    const res = await fetch('/api/session/start', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...(deviceId ? { 'X-Device-Id': deviceId } : {}),
        ...(deviceHint ? { 'X-Device-Hint': deviceHint } : {}),
      },
      body: JSON.stringify({ name: cleanName, currentTab, forceNew, deviceId, deviceHint }),
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = (await res.json()) as { session: UserSessionInfo };
      activeSession = data.session;
      setVisitSessionActive(true);
      clearClientCookie(LOGGED_OUT_COOKIE_KEY);
      writeClientCookie(COOKIE_NAME_KEY, data.session.name, 2592000);
      try {
        localStorage.setItem(DEVICE_ID_STORAGE_KEY, data.session.id);
      } catch {
        // ignore
      }
      return data.session;
    }
    if (res.status === 400) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || 'Tên tiếng Việt chưa hợp lệ.');
    }
  } catch (err) {
    if (err instanceof Error && !/fetch|network/i.test(err.message)) {
      throw err;
    }
    // static fallback only when offline / no backend
  }

  const localId = `local_${Math.random().toString(36).slice(2, 10)}`;
  setVisitSessionActive(true);
  clearClientCookie(LOGGED_OUT_COOKIE_KEY);
  writeClientCookie(SESSION_COOKIE_KEY, localId);
  writeClientCookie(COOKIE_NAME_KEY, cleanName);
  const localSess: UserSessionInfo = {
    id: localId,
    name: cleanName,
    startedAt: Date.now(),
    lastSeenAt: Date.now(),
    endedAt: null,
    activeSeconds: 0,
    currentTab,
    device: 'Browser',
    aiCalls: 0,
    aiSuccessCalls: 0,
    aiFailCalls: 0,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    lastModelUsed: '',
    lastAiAt: 0,
  };
  activeSession = localSess;
  return localSess;
}

let cachedClientModelHint: string | null = null;

async function getClientDeviceHint(): Promise<string> {
  if (cachedClientModelHint !== null) return cachedClientModelHint;
  if (typeof navigator === 'undefined') return '';
  try {
    const uad = (navigator as unknown as {
      userAgentData?: { getHighEntropyValues?: (hints: string[]) => Promise<{ model?: string; platform?: string; platformVersion?: string }> };
    }).userAgentData;
    if (uad?.getHighEntropyValues) {
      const info = await uad.getHighEntropyValues(['model', 'platform', 'platformVersion']);
      if (info?.model && info.model.trim()) {
        cachedClientModelHint = info.model.trim();
        return cachedClientModelHint;
      }
      if (info?.platform === 'Windows' && info.platformVersion) {
        const major = parseInt(info.platformVersion.split('.')[0] || '0', 10);
        if (major >= 13) {
          cachedClientModelHint = 'Windows 11 PC';
          return cachedClientModelHint;
        }
      }
    }
  } catch {
    // ignore
  }
  cachedClientModelHint = '';
  return '';
}

export function trackFailedNameAttempt(attemptedName: string, reason: string): void {
  const deviceId = getOrCreateDeviceId();
  void getClientDeviceHint().then((deviceHint) => {
    const payload = JSON.stringify({
      attemptedName: String(attemptedName || '(trống)').slice(0, 80),
      reason: String(reason || '').slice(0, 180),
      deviceId,
      deviceHint,
    });
    fetch('/api/track/name-fail', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...(deviceId ? { 'X-Device-Id': deviceId } : {}),
      },
      body: payload,
      keepalive: true,
    }).catch(() => {
      // ignore
    });
  });
}

export function sendSessionHeartbeat(currentTab: string, activeDeltaSec: number, ending = false): void {
  const meta = getActiveSessionMeta();
  if (!meta.sessionId || meta.sessionId.startsWith('local_')) return;

  const payload = JSON.stringify({
    sessionId: meta.sessionId,
    userName: meta.userName,
    currentTab,
    activeDeltaSec: Math.max(0, Math.round(activeDeltaSec)),
    ending,
    deviceHint: cachedClientModelHint || '',
  });

  if (ending && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    try {
      const blob = new Blob([payload], { type: 'application/json' });
      navigator.sendBeacon('/api/session/heartbeat', blob);
      return;
    } catch {
      // fall through
    }
  }

  fetch('/api/session/heartbeat', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: payload,
    keepalive: ending,
  }).catch(() => {
    // ignore background ping failures
  });
}

let lastTrackedEventKey = '';
let lastTrackedEventAt = 0;

export function trackStudentEvent(
  eventType:
    | 'navigate'
    | 'test_switch'
    | 'exam_start'
    | 'exam_submit'
    | 'progress'
    | 'translate'
    | 'study_tip'
    | 'audio_play'
    | 'ai_ask'
    | 'action',
  label: string,
  detail = '',
  tab = ''
): void {
  const meta = getActiveSessionMeta();
  if (!meta.sessionId && !meta.userName) return;
  const dedupKey = `${eventType}|${label}|${detail}`;
  const now = Date.now();
  if (dedupKey === lastTrackedEventKey && now - lastTrackedEventAt < 3000) return;
  lastTrackedEventKey = dedupKey;
  lastTrackedEventAt = now;

  try {
    void fetch('/api/session/event', {
      method: 'POST',
      credentials: 'same-origin',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: meta.sessionId,
        userName: meta.userName,
        eventType,
        label,
        detail,
        tab,
      }),
    });
  } catch {
    // non-critical telemetry
  }
}

export async function endUserSession(): Promise<void> {
  const meta = getActiveSessionMeta();
  activeSession = null;
  setVisitSessionActive(false);
  writeClientCookie(LOGGED_OUT_COOKIE_KEY, '1', 2592000);
  clearClientCookie(COOKIE_NAME_KEY);
  clearClientCookie(SESSION_COOKIE_KEY);
  clearClientCookie('ket6_sid');
  clearClientCookie('ket6_uname');
  try {
    await fetch('/api/session/end', {
      method: 'POST',
      credentials: 'same-origin',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: meta.sessionId }),
    });
  } catch {
    // ignore
  }
}

export async function fetchAdminStats(passcode: string): Promise<AdminStatsResponse> {
  const res = await fetch('/api/admin/stats', {
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'X-Admin-Passcode': passcode },
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return (await res.json()) as AdminStatsResponse;
}

export async function runQuotaTest(passcode: string): Promise<QuotaTestResult> {
  const res = await fetch('/api/admin/quota-test', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'X-Admin-Passcode': passcode },
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return (await res.json()) as QuotaTestResult;
}

export async function fetchAdminKeyPool(passcode: string): Promise<AdminKeyPoolResponse> {
  const res = await fetch('/api/admin/keys', {
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'X-Admin-Passcode': passcode },
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return (await res.json()) as AdminKeyPoolResponse;
}

export async function manageAdminKeys(
  passcode: string,
  payload:
    | { action: 'add_gemini'; keysText: string }
    | { action: 'remove_gemini'; mask: string }
    | { action: 'clear_cooldowns' }
    | { action: 'rotate_cursor' }
    | { action: 'set_shopaikey'; apiKey?: string; baseUrl?: string; modelsText?: string }
    | { action: 'reset_shopaikey' }
    | { action: 'set_router'; apiKey?: string; baseUrl?: string }
    | { action: 'reset_router' }
): Promise<{ ok: boolean; added?: number; removed?: number; pool: AdminKeyPoolResponse }> {
  const res = await fetch('/api/admin/keys', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      'X-Admin-Passcode': passcode,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return (await res.json()) as { ok: boolean; added?: number; removed?: number; pool: AdminKeyPoolResponse };
}

export async function runAdminTierTest(
  passcode: string,
  tier: 'gemini' | 'shopaikey' | '9router_ag' | '9router_free',
  options?: { prompt?: string; model?: string }
): Promise<AdminTierTestResult> {
  const t0 = performance.now();
  try {
    const res = await fetch('/api/admin/keys', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Passcode': passcode,
      },
      body: JSON.stringify({
        action: 'test_tier',
        tier,
        prompt: options?.prompt,
        model: options?.model,
      }),
    });
    const j = (await res.json().catch(() => ({}))) as AdminTierTestResult;
    if (!res.ok) {
      return {
        ok: false,
        tier,
        latencyMs: Math.round(performance.now() - t0),
        error: j.error || `HTTP ${res.status}`,
      };
    }
    return j;
  } catch (err) {
    return {
      ok: false,
      tier,
      latencyMs: Math.round(performance.now() - t0),
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function runLiveAiChainTest(prompt = 'Reply with: OK - AI Studio Ready'): Promise<LiveAiChainTestResult> {
  const t0 = performance.now();
  try {
    const res = await fetch('/api/ai/chat', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [{ role: 'user', content: prompt }],
        maxTokens: 32,
        temperature: 0,
        fastMode: true,
        feature: 'Admin Test AI Chain',
        userName: 'Admin',
      }),
    });
    const j = (await res.json().catch(() => ({}))) as {
      content?: string;
      error?: string;
      meta?: {
        provider?: string;
        modelUsed?: string;
        keyTag?: string;
        latencyMs?: number;
        usage?: { totalTokens?: number };
        attempts?: unknown[];
      };
    };
    if (!res.ok) {
      return { ok: false, latencyMs: Math.round(performance.now() - t0), error: j.error || `HTTP ${res.status}` };
    }
    return {
      ok: true,
      content: j.content,
      provider: j.meta?.provider,
      modelUsed: j.meta?.modelUsed,
      keyTag: j.meta?.keyTag,
      latencyMs: j.meta?.latencyMs ?? Math.round(performance.now() - t0),
      tokens: j.meta?.usage?.totalTokens ?? 0,
      attemptsCount: j.meta?.attempts?.length ?? 1,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - t0),
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function runLiveTtsTest(): Promise<LiveTtsTestResult> {
  const t0 = performance.now();
  try {
    const res = await fetch('/api/tts', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Hi', lang: 'en' }),
    });
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as { error?: string; reason?: string };
      return {
        ok: false,
        latencyMs: Math.round(performance.now() - t0),
        error: j.reason || j.error || `HTTP ${res.status}`,
      };
    }
    const buf = await res.arrayBuffer();
    const rawLabel = res.headers.get('x-voice-label');
    const rawFallback = res.headers.get('x-voice-fallback-reason');
    return {
      ok: true,
      provider: res.headers.get('x-voice-provider') || 'elevenlabs',
      label: rawLabel ? decodeURIComponent(rawLabel) : 'ElevenLabs',
      fallbackReason: rawFallback ? decodeURIComponent(rawFallback) : undefined,
      bytes: buf.byteLength,
      latencyMs: Math.round(performance.now() - t0),
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - t0),
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function resetAdminStats(passcode: string, scope: 'all' | 'calls'): Promise<void> {
  const res = await fetch('/api/admin/reset', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      'X-Admin-Passcode': passcode,
    },
    body: JSON.stringify({ scope }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `HTTP ${res.status}`);
  }
}

export async function renameAdminSession(passcode: string, sessionId: string, name: string): Promise<void> {
  const res = await fetch('/api/admin/reset', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      'X-Admin-Passcode': passcode,
    },
    body: JSON.stringify({ action: 'rename', sessionId, name }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `HTTP ${res.status}`);
  }
}

export async function deleteAdminSession(passcode: string, sessionId: string): Promise<void> {
  const res = await fetch('/api/admin/reset', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      'X-Admin-Passcode': passcode,
    },
    body: JSON.stringify({ sessionId }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `HTTP ${res.status}`);
  }
}
