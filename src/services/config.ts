export type VoiceMode = 'auto' | 'elevenlabs' | 'local';

export interface VoicePreset {
  id: string;
  name: string;
  accent: string;
  descVi: string;
}

export const ELEVENLABS_VOICES: VoicePreset[] = [
  {
    id: 'Xb7hH8MSUJpSbSDYk0k2',
    name: 'Alice (Giám khảo Nữ · Anh-Anh)',
    accent: 'British',
    descVi: 'Phát âm chuẩn Cambridge, rõ chữ, hỗ trợ đọc cả tiếng Việt',
  },
  {
    id: 'JBFqnCBsd6RMkjVDRZzb',
    name: 'George (Giám khảo Nam · Anh-Anh)',
    accent: 'British',
    descVi: 'Giọng trầm ấm, chậm rãi, chuẩn Anh-Anh',
  },
  {
    id: 'EXAVITQu4vr4xnSDxMaL',
    name: 'Sarah (Nữ · Anh-Mỹ)',
    accent: 'American',
    descVi: 'Tự nhiên, thân thiện, rõ ràng',
  },
  {
    id: 'hpp4J3VqNfWAUOO0d1Us',
    name: 'Bella (Nữ · Sáng rõ)',
    accent: 'American',
    descVi: 'Tươi sáng, thân thiện, dễ nghe',
  },
];

// Tier 2 (Free 9Router verified live) → Tier 3 (Antigravity last-resort backup)
export const DEFAULT_NINEROUTER_MODELS = [
  'oc/nemotron-3.5-lightning-free',
  'oc/subq-savant-1.4-free',
  'ag/claude-sonnet-5-5-low',
  'ag/gemini-4-hydrogen-low',
];

// Tier 1 (Primary): Official Google AI Studio Free Tier (sharp reasoning + fast 1.3s, cleanest JSON)
export const DEFAULT_GEMINI_MODELS = ['gemini-3.1-flash-lite', 'gemini-2.5-flash-lite', 'gemini-2.5-flash'];

export interface SpeakingEngineConfig {
  routerBaseUrl: string;
  routerApiKey: string;
  routerModels: string[];
  geminiApiKeys: string[];
  geminiModels: string[];
  elevenApiKey: string;
  elevenBackupKey: string;
  elevenVoiceId: string;
  voiceMode: VoiceMode;
  speechRate: number;
  autoSpeak: boolean;
}

// v3: default voiceMode='local' for instant zero-latency browser voice + tight lip-sync (1-click switch to ElevenLabs HD).
const STORAGE_KEY = 'ket6_speaking_engine_cfg_v3';
const LEGACY_STORAGE_KEY_V2 = 'ket6_speaking_engine_cfg_v2';

function parseCsvList(raw: string | undefined, fallback: string[] = []): string[] {
  const list = (raw || '')
    .split(/[,\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length > 0 ? list : fallback;
}

function getEnvDefaults(): SpeakingEngineConfig {
  const env = import.meta.env;
  return {
    routerBaseUrl: (env.VITE_NINEROUTER_BASE_URL || '').replace(/\/+$/, ''),
    routerApiKey: (env.VITE_NINEROUTER_API_KEY || '').trim(),
    routerModels: parseCsvList(env.VITE_NINEROUTER_MODELS, DEFAULT_NINEROUTER_MODELS),
    geminiApiKeys: parseCsvList(env.VITE_GEMINI_API_KEYS, []),
    geminiModels: parseCsvList(env.VITE_GEMINI_MODELS, DEFAULT_GEMINI_MODELS),
    elevenApiKey: (env.VITE_ELEVENLABS_API_KEY || '').trim(),
    elevenBackupKey: (env.VITE_ELEVENLABS_BACKUP_KEY || '').trim(),
    elevenVoiceId: (env.VITE_ELEVENLABS_VOICE_ID || ELEVENLABS_VOICES[0].id).trim(),
    voiceMode: 'local',
    speechRate: 0.95,
    autoSpeak: true,
  };
}

export function loadEngineConfig(): SpeakingEngineConfig {
  const defaults = getEnvDefaults();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      // One-time migration from v2: preserve user's custom keys/rate, switch voiceMode to instant 'local'
      const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY_V2);
      if (!legacyRaw) return defaults;
      const legacy = JSON.parse(legacyRaw) as Partial<SpeakingEngineConfig>;
      const migrated: SpeakingEngineConfig = {
        ...defaults,
        ...legacy,
        voiceMode: 'local',
      };
      saveEngineConfig(migrated);
      return migrated;
    }
    const saved = JSON.parse(raw) as Partial<SpeakingEngineConfig>;
    return {
      ...defaults,
      ...saved,
      routerBaseUrl: (saved.routerBaseUrl || defaults.routerBaseUrl).replace(/\/+$/, ''),
      routerApiKey: saved.routerApiKey || defaults.routerApiKey,
      routerModels:
        Array.isArray(saved.routerModels) && saved.routerModels.length > 0
          ? saved.routerModels
          : defaults.routerModels,
      geminiApiKeys:
        Array.isArray(saved.geminiApiKeys) && saved.geminiApiKeys.length > 0
          ? saved.geminiApiKeys
          : defaults.geminiApiKeys,
      geminiModels:
        Array.isArray(saved.geminiModels) && saved.geminiModels.length > 0
          ? saved.geminiModels
          : defaults.geminiModels,
      elevenApiKey: saved.elevenApiKey || defaults.elevenApiKey,
      elevenBackupKey: saved.elevenBackupKey || defaults.elevenBackupKey,
      elevenVoiceId: saved.elevenVoiceId || defaults.elevenVoiceId,
    };
  } catch {
    return defaults;
  }
}

export function saveEngineConfig(cfg: SpeakingEngineConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage quota errors
  }
}

export function resetEngineConfig(): SpeakingEngineConfig {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  return getEnvDefaults();
}

export function maskSecret(secret: string): string {
  if (!secret) return '(chưa cấu hình)';
  if (secret.length <= 12) return '••••••••';
  return `${secret.slice(0, 7)}••••${secret.slice(-4)}`;
}
