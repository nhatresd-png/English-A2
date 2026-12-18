import { ELEVENLABS_VOICES, type SpeakingEngineConfig } from './config';
import {
  startAudioElementLipSync,
  startPhoneticLipSync,
  stopLipSyncLoop,
  unlockLipSyncAudioContext,
} from './lipSyncEngine';
import { getBackendProxyStatus } from './serverStatus';

export type VoiceProvider = 'elevenlabs-primary' | 'elevenlabs-backup' | 'local-browser';
export type VoiceLang = 'en' | 'vi';

export interface VoicePlaybackResult {
  provider: VoiceProvider;
  voiceLabel: string;
  cached: boolean;
  latencyMs: number;
  fallbackReason?: string;
}

export interface ElevenLabsQuota {
  tier: string;
  used: number;
  limit: number;
  remaining: number;
  checkedAt: number;
  error?: string;
}

// In-memory Blob URL cache so replaying spoken lines uses ZERO extra ElevenLabs characters!
const audioCache = new Map<string, { url: string; provider: VoiceProvider; voiceLabel: string }>();
// Single persistent HTMLAudioElement unlocked once on user tap so iOS Safari / Android Chrome NEVER block async playback!
let sharedAudioEl: HTMLAudioElement | null = null;
let activeAudioEl: HTMLAudioElement | null = null;
let chromeKeepAliveTimer: number | null = null;

// Tiny 44-byte silent WAV data URI used solely to unlock iOS/Android HTMLAudioElement inside a tap gesture
const SILENT_WAV_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

// Pre-warm browser SpeechSynthesis voice list on load so the very first sentence never falls back to default male voice!
let voicesReadyPromise: Promise<SpeechSynthesisVoice[]> | null = null;
let mobileAudioUnlocked = false;

function isMobileBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod|android|mobile/i.test(navigator.userAgent || '');
}

function getSharedAudioElement(): HTMLAudioElement {
  if (!sharedAudioEl) {
    sharedAudioEl = new Audio();
    sharedAudioEl.crossOrigin = 'anonymous';
    sharedAudioEl.preload = 'auto';
    sharedAudioEl.setAttribute('playsinline', 'true');
  }
  return sharedAudioEl;
}

/**
 * MUST be called SYNCHRONOUSLY inside a real user tap/click handler (e.g. "Gọi Giám khảo ngay")
 * so iOS Safari & Android Chrome unlock BOTH the persistent HTMLAudioElement AND Web AudioContext!
 */
export function unlockAudioForMobile(): void {
  unlockLipSyncAudioContext();
  if (typeof window === 'undefined') return;
  try {
    const audio = getSharedAudioElement();
    if (!mobileAudioUnlocked) {
      audio.src = SILENT_WAV_URI;
      audio.muted = true;
      const p = audio.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          audio.pause();
          audio.currentTime = 0;
          audio.muted = false;
        }).catch(() => {
          audio.muted = false;
        });
      } else {
        audio.muted = false;
      }
    }
  } catch {
    // ignore
  }
  if ('speechSynthesis' in window) {
    window.speechSynthesis.getVoices();
  }
  mobileAudioUnlocked = true;
}

function ensureVoicesLoaded(): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return Promise.resolve([]);
  }
  const existing = window.speechSynthesis.getVoices();
  if (existing.length > 0) return Promise.resolve(existing);

  if (!voicesReadyPromise) {
    voicesReadyPromise = new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve(window.speechSynthesis.getVoices());
      };
      window.speechSynthesis.addEventListener?.('voiceschanged', finish, { once: true });
      window.setTimeout(finish, 700);
    });
  }
  return voicesReadyPromise;
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  void ensureVoicesLoaded();
}

function clearChromeKeepAlive() {
  if (chromeKeepAliveTimer !== null) {
    window.clearInterval(chromeKeepAliveTimer);
    chromeKeepAliveTimer = null;
  }
}

export function stopAllVoice(): void {
  clearChromeKeepAlive();
  stopLipSyncLoop();
  if (activeAudioEl) {
    activeAudioEl.onplaying = null;
    activeAudioEl.onwaiting = null;
    activeAudioEl.onstalled = null;
    activeAudioEl.onpause = null;
    activeAudioEl.onended = null;
    activeAudioEl.onerror = null;
    activeAudioEl.pause();
    activeAudioEl.currentTime = 0;
    activeAudioEl = null;
  }
  if (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    (window.speechSynthesis.speaking || window.speechSynthesis.pending)
  ) {
    window.speechSynthesis.cancel();
  }
}

export async function fetchElevenLabsQuota(
  apiKey: string,
  signal?: AbortSignal
): Promise<ElevenLabsQuota | null> {
  // Prefer secure Railway server proxy if available and user hasn't supplied a custom key
  const backend = await getBackendProxyStatus();
  if (backend?.hasElevenLabs && !apiKey) {
    try {
      const res = await fetch('./api/tts/quota', { signal });
      if (!res.ok) return null;
      return (await res.json()) as ElevenLabsQuota;
    } catch {
      return null;
    }
  }

  if (!apiKey) return null;
  try {
    const res = await fetch('https://api.elevenlabs.io/v1/user/subscription', {
      headers: { 'xi-api-key': apiKey },
      signal,
    });
    if (!res.ok) {
      return {
        tier: 'unknown',
        used: 0,
        limit: 0,
        remaining: 0,
        checkedAt: Date.now(),
        error: `HTTP ${res.status}`,
      };
    }
    const sub = (await res.json()) as {
      tier?: string;
      character_count?: number;
      character_limit?: number;
    };
    const used = sub.character_count ?? 0;
    const limit = sub.character_limit ?? 0;
    return {
      tier: sub.tier || 'free',
      used,
      limit,
      remaining: Math.max(0, limit - used),
      checkedAt: Date.now(),
    };
  } catch (err) {
    if (signal?.aborted) return null;
    return {
      tier: 'error',
      used: 0,
      limit: 0,
      remaining: 0,
      checkedAt: Date.now(),
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

function playAudioUrl(url: string, rate: number, fallbackText?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    stopAllVoice();
    // Reuse the single unlocked HTMLAudioElement so iOS Safari & Android Chrome allow playback after async AI fetch!
    const audio = getSharedAudioElement();
    audio.muted = false;
    audio.src = url;
    audio.playbackRate = Math.max(0.75, Math.min(1.25, rate));
    activeAudioEl = audio;
    // Use `onplaying` (not `onplay`) so lip-sync begins ONLY when audio frames actually start outputting!
    audio.onplaying = () => {
      if (activeAudioEl === audio) {
        startAudioElementLipSync(audio, fallbackText);
      }
    };
    audio.onwaiting = () => {
      stopLipSyncLoop();
    };
    audio.onstalled = () => {
      stopLipSyncLoop();
    };
    audio.onpause = () => {
      if (!audio.ended) stopLipSyncLoop();
    };
    audio.onended = () => {
      stopLipSyncLoop();
      if (activeAudioEl === audio) activeAudioEl = null;
      resolve();
    };
    audio.onerror = () => {
      stopLipSyncLoop();
      if (activeAudioEl === audio) activeAudioEl = null;
      reject(new Error('Audio element playback error'));
    };
    audio.play().catch((err) => {
      stopLipSyncLoop();
      if (activeAudioEl === audio) activeAudioEl = null;
      reject(err);
    });
  });
}

const MALE_VOICE_BLOCKLIST =
  /\b(david|mark|george|guy|ryan|daniel|male|james|richard|sean|alex|fred|thomas|oliver|arthur|aaron|albert|bruce|ralph|namminh)\b/i;

function pickBestLocalVoice(lang: VoiceLang, loadedVoices?: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = loadedVoices && loadedVoices.length > 0 ? loadedVoices : window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  if (lang === 'vi') {
    const viPatterns = [
      /Microsoft HoaiMy/i,
      /Google Tiếng Việt|Google Vietnamese/i,
      /Linh/i,
      /vi[-_]VN/i,
      /^vi/i,
    ];
    for (const pat of viPatterns) {
      const found = voices.find((v) => !MALE_VOICE_BLOCKLIST.test(v.name) && (pat.test(v.name) || pat.test(v.lang)));
      if (found) return found;
    }
    return voices.find((v) => v.lang.toLowerCase().startsWith('vi')) || null;
  }

  // Strictly pick a clear FEMALE English voice for Ms. Emma (never Windows Microsoft David/Mark/George!)
  const femalePool = voices.filter((v) => !MALE_VOICE_BLOCKLIST.test(v.name));
  const enPatterns = [
    /Google UK English Female/i,
    /Microsoft Sonia|Microsoft Libby|Microsoft Mia/i,
    /Microsoft Aria|Microsoft Jenny|Microsoft Ava|Microsoft Emma/i,
    /Google US English/i,
    /Samantha|Karen|Moira|Tessa|Victoria|Serena|Kate/i,
    /Microsoft Hazel|Microsoft Zira|Microsoft Susan|Microsoft Catherine/i,
    /Female/i,
    /en[-_]GB/i,
    /en[-_]US/i,
    /^en/i,
  ];
  for (const pat of enPatterns) {
    const found = femalePool.find((v) => pat.test(v.name) || pat.test(v.lang));
    if (found) return found;
  }
  return femalePool.find((v) => v.lang.toLowerCase().startsWith('en')) || voices.find((v) => v.lang.toLowerCase().startsWith('en')) || null;
}

async function speakLocalBrowser(
  text: string,
  rate: number,
  lang: VoiceLang
): Promise<{ voiceLabel: string }> {
  const mobile = isMobileBrowser();
  // CRITICAL: On mobile (iOS/Android), NEVER `await` before calling `speechSynthesis.speak()`
  // or iOS drops the user-tap gesture and mutes speech completely!
  const loadedVoices = mobile
    ? (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis.getVoices() : [])
    : await ensureVoicesLoaded();

  return new Promise((resolve, reject) => {
    const wasSpeaking =
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      (window.speechSynthesis.speaking || window.speechSynthesis.pending);

    stopAllVoice();
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      reject(new Error('Trình duyệt không hỗ trợ SpeechSynthesis'));
      return;
    }

    const utter = new SpeechSynthesisUtterance(text);
    const chosen = pickBestLocalVoice(lang, loadedVoices);
    if (chosen) {
      utter.voice = chosen;
      utter.lang = chosen.lang;
    } else {
      utter.lang = lang === 'vi' ? 'vi-VN' : 'en-GB';
    }
    const effectiveRate = Math.max(0.75, Math.min(1.2, lang === 'vi' ? Math.max(0.96, rate) : rate));
    utter.rate = effectiveRate;
    utter.pitch = 1.0;
    utter.volume = 1.0;

    const prefix = lang === 'vi' ? 'Nhanh VI' : 'Nhanh EN';
    const shortLocalName = chosen
      ? chosen.name.split(' - ')[0].replace(/\s*\(.*?\)\s*/g, '').replace(/Microsoft\s+/i, '').trim().slice(0, 22)
      : '';
    const voiceLabel = shortLocalName
      ? `${prefix} · ${shortLocalName}`
      : `${prefix} · ${lang === 'vi' ? 'Tiếng Việt' : 'Trình duyệt'}`;

    let lipStarted = false;
    let settled = false;
    let mobileStartWatchdog: number | null = null;

    const clearWatchdog = () => {
      if (mobileStartWatchdog !== null) {
        window.clearTimeout(mobileStartWatchdog);
        mobileStartWatchdog = null;
      }
    };

    const finish = () => {
      if (settled) return;
      settled = true;
      clearWatchdog();
      clearChromeKeepAlive();
      stopLipSyncLoop();
      resolve({ voiceLabel });
    };

    const ensureLipSyncStarted = () => {
      clearWatchdog();
      if (lipStarted || settled) return;
      lipStarted = true;
      startPhoneticLipSync(text, effectiveRate, utter);
    };

    // Start lip-sync ONLY when speech audio actually starts (never before!)
    utter.onstart = () => {
      ensureLipSyncStarted();
    };
    utter.onboundary = () => {
      ensureLipSyncStarted();
    };
    utter.onend = finish;
    utter.onerror = (ev) => {
      if (mobile && !lipStarted && !settled) {
        settled = true;
        clearWatchdog();
        stopLipSyncLoop();
        reject(new Error(`mobile_tts_blocked:${ev?.error || 'error'}`));
        return;
      }
      finish();
    };

    const triggerSpeak = () => {
      if (settled) return;
      window.speechSynthesis.speak(utter);
      if (mobile) {
        // If iOS/Android silently blocks speechSynthesis (onstart never fires in 1.1s), fail fast so we fall back to unlocked server MP3!
        mobileStartWatchdog = window.setTimeout(() => {
          if (!lipStarted && !settled) {
            settled = true;
            try {
              window.speechSynthesis.cancel();
            } catch {
              // ignore
            }
            stopLipSyncLoop();
            reject(new Error('mobile_tts_blocked:timeout'));
          }
        }, 1100);
      } else {
        // Desktop Chrome workaround only — NEVER call pause()/resume() on iOS/Android as it mutes mobile Safari!
        chromeKeepAliveTimer = window.setInterval(() => {
          if (!window.speechSynthesis.speaking) {
            clearChromeKeepAlive();
            return;
          }
          window.speechSynthesis.pause();
          window.speechSynthesis.resume();
        }, 12_000);
      }
    };

    // Call synchronously on mobile to preserve iOS/Android user-gesture audio unlock!
    if (!mobile && wasSpeaking) {
      window.setTimeout(triggerSpeak, 35);
    } else {
      triggerSpeak();
    }
  });
}

async function synthesizeElevenLabs(
  text: string,
  apiKey: string,
  voiceId: string,
  lang: VoiceLang
): Promise<{ ok: true; blobUrl: string } | { ok: false; status?: number; reason: string }> {
  try {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({
        text,
        // eleven_flash_v2_5 supports 32 languages including Vietnamese & English at 0.5x credits!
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

    if (!res.ok) {
      const errRaw = (await res.text().catch(() => '')).slice(0, 160);
      const isQuota =
        res.status === 401 ||
        res.status === 402 ||
        res.status === 429 ||
        /quota|credit|limit|exceeded/i.test(errRaw);
      return {
        ok: false,
        status: res.status,
        reason: isQuota
          ? `Hết hạn mức ElevenLabs (HTTP ${res.status})`
          : `Lỗi ElevenLabs HTTP ${res.status}`,
      };
    }

    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    return { ok: true, blobUrl };
  } catch (err) {
    return {
      ok: false,
      reason: `Mất kết nối ElevenLabs (${err instanceof Error ? err.message : 'network'})`,
    };
  }
}

export async function speakExaminerText(
  text: string,
  cfg: SpeakingEngineConfig,
  onStart?: (meta: VoicePlaybackResult) => void,
  options?: { lang?: VoiceLang }
): Promise<VoicePlaybackResult> {
  const cleanText = text.trim();
  const lang: VoiceLang = options?.lang ?? 'en';
  const t0 = performance.now();
  const voicePreset = ELEVENLABS_VOICES.find((v) => v.id === cfg.elevenVoiceId) || ELEVENLABS_VOICES[0];
  const shortVoiceName = voicePreset.name.split(' ')[0];
  const langSuffix = lang === 'vi' ? ' VI' : '';

  // 1. User explicitly chose Local Browser voice (with automatic mobile fallback to unlocked server MP3 if phone blocks speechSynthesis!)
  if (cfg.voiceMode === 'local') {
    const localMeta: VoicePlaybackResult = {
      provider: 'local-browser',
      voiceLabel: lang === 'vi' ? 'Local VI TTS' : 'Local Browser TTS',
      cached: false,
      latencyMs: 0,
      fallbackReason: 'Đang chọn chế độ giọng Local (0 tốn quota)',
    };
    onStart?.(localMeta);
    try {
      const { voiceLabel } = await speakLocalBrowser(cleanText, cfg.speechRate, lang);
      return { ...localMeta, voiceLabel, latencyMs: Math.round(performance.now() - t0) };
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.startsWith('mobile_tts_blocked')) {
        throw err;
      }
      // Phone blocked speechSynthesis -> seamlessly fall through to unlocked persistent HTMLAudioElement via /api/tts!
    }
  }

  // 2. Check cache first (0 quota cost!)
  const cacheKey = `${cfg.elevenVoiceId}::${lang}::${cleanText.toLowerCase()}`;
  const cached = audioCache.get(cacheKey);
  if (cached) {
    const meta: VoicePlaybackResult = {
      provider: cached.provider,
      voiceLabel: cached.voiceLabel,
      cached: true,
      latencyMs: 0,
    };
    onStart?.(meta);
    try {
      await playAudioUrl(cached.url, lang === 'vi' ? Math.max(0.96, cfg.speechRate) : cfg.speechRate, cleanText);
      return meta;
    } catch {
      audioCache.delete(cacheKey);
    }
  }

  // 3. Try Railway Server TTS Proxy first when deployed on Railway (keeps keys safe server-side!)
  const failureReasons: string[] = [];
  const backend = await getBackendProxyStatus();
  if (backend?.hasElevenLabs && !cfg.elevenApiKey) {
    try {
      const res = await fetch('./api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: cleanText, voiceId: cfg.elevenVoiceId, lang }),
      });
      if (res.ok) {
        const blob = await res.blob();
        const blobUrl = URL.createObjectURL(blob);
        const provider = (res.headers.get('x-voice-provider') as VoiceProvider) || 'elevenlabs-primary';
        const rawLabel = res.headers.get('x-voice-label');
        const voiceLabel = rawLabel
          ? decodeURIComponent(rawLabel)
          : `ElevenLabs · ${shortVoiceName}${langSuffix} (Server)`;
        const rawReason = res.headers.get('x-voice-fallback-reason');
        const fallbackReason = rawReason ? decodeURIComponent(rawReason) : undefined;
        const latencyMs = Math.round(performance.now() - t0);

        audioCache.set(cacheKey, { url: blobUrl, provider, voiceLabel });
        const meta: VoicePlaybackResult = {
          provider,
          voiceLabel,
          cached: false,
          latencyMs,
          fallbackReason,
        };
        onStart?.(meta);
        await playAudioUrl(blobUrl, lang === 'vi' ? Math.max(0.96, cfg.speechRate) : cfg.speechRate, cleanText);
        return meta;
      } else {
        const errJson = (await res.json().catch(() => ({}))) as { reason?: string; error?: string };
        failureReasons.push(errJson.reason || errJson.error || `Server TTS HTTP ${res.status}`);
      }
    } catch (err) {
      failureReasons.push(`Mất kết nối Server TTS (${err instanceof Error ? err.message : 'network'})`);
    }
  }

  // 4. Try direct ElevenLabs Primary Key -> Backup Key -> Automatic Fallback to Local Browser TTS
  const keysToTry: { key: string; provider: VoiceProvider; tag: string }[] = [];
  if (cfg.elevenApiKey) {
    keysToTry.push({
      key: cfg.elevenApiKey,
      provider: 'elevenlabs-primary',
      tag: `ElevenLabs · ${shortVoiceName}${langSuffix} (#1)`,
    });
  }
  if (cfg.elevenBackupKey && cfg.elevenBackupKey !== cfg.elevenApiKey) {
    keysToTry.push({
      key: cfg.elevenBackupKey,
      provider: 'elevenlabs-backup',
      tag: `ElevenLabs · ${shortVoiceName}${langSuffix} (#2)`,
    });
  }

  for (const entry of keysToTry) {
    const res = await synthesizeElevenLabs(cleanText, entry.key, cfg.elevenVoiceId, lang);
    if (res.ok) {
      const latencyMs = Math.round(performance.now() - t0);
      audioCache.set(cacheKey, { url: res.blobUrl, provider: entry.provider, voiceLabel: entry.tag });
      const meta: VoicePlaybackResult = {
        provider: entry.provider,
        voiceLabel: entry.tag,
        cached: false,
        latencyMs,
        fallbackReason:
          entry.provider === 'elevenlabs-backup' && failureReasons.length > 0
            ? `Key #1 gặp lỗi (${failureReasons[0]}) → Tự chuyển Key #2`
            : undefined,
      };
      onStart?.(meta);
      await playAudioUrl(res.blobUrl, lang === 'vi' ? Math.max(0.96, cfg.speechRate) : cfg.speechRate, cleanText);
      return meta;
    } else {
      failureReasons.push(res.reason);
    }
  }

  // 4. Seamless fallback to Local Browser TTS with explicit diagnostic reason for Dev!
  const reason =
    failureReasons.length > 0
      ? `${failureReasons[failureReasons.length - 1]} → Tự động chuyển giọng Local`
      : 'Chưa nhập API Key ElevenLabs → Dùng giọng Local';

  const fallbackMeta: VoicePlaybackResult = {
    provider: 'local-browser',
    voiceLabel: lang === 'vi' ? 'Local VI TTS' : 'Local Browser TTS',
    cached: false,
    latencyMs: Math.round(performance.now() - t0),
    fallbackReason: reason,
  };
  onStart?.(fallbackMeta);
  const { voiceLabel } = await speakLocalBrowser(cleanText, cfg.speechRate, lang);
  return { ...fallbackMeta, voiceLabel };
}
