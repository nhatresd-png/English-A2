import { useEffect, useState } from 'react';
import {
  AudioLines,
  CheckCircle2,
  Cpu,
  Laptop,
  Loader2,
  Lock,
  LockOpen,
  RefreshCw,
  RotateCcw,
  Settings2,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import { useAiEngine } from '../contexts/AiEngineContext';
import { testNineRouterConnection } from '../services/aiRouter';
import {
  DEFAULT_GEMINI_MODELS,
  DEFAULT_NINEROUTER_MODELS,
  ELEVENLABS_VOICES,
  maskSecret,
  resetEngineConfig,
  type SpeakingEngineConfig,
  type VoiceMode,
} from '../services/config';
import { getBackendProxyStatus, type BackendProxyStatus } from '../services/serverStatus';
import {
  fetchElevenLabsQuota,
  speakExaminerText,
  type ElevenLabsQuota,
  type VoicePlaybackResult,
} from '../services/voiceEngine';
import { VoiceResultInline } from './VoiceBadge';

interface EngineSettingsModalProps {
  open: boolean;
  config: SpeakingEngineConfig;
  onChange: (next: SpeakingEngineConfig) => void;
  onClose: () => void;
}

const SPEED_PRESETS = [
  { label: 'Chậm rõ (0.85x)', value: 0.85 },
  { label: 'Chuẩn A2 (0.92x)', value: 0.92 },
  { label: 'Tự nhiên (1.0x)', value: 1.0 },
];

function EngineSettingsModalBody({ config, onChange, onClose }: Omit<EngineSettingsModalProps, 'open'>) {
  const { adminUnlocked, lockAdmin } = useAiEngine();

  const [draft, setDraft] = useState<SpeakingEngineConfig>(() =>
    adminUnlocked ? config : { ...config, voiceMode: 'local' }
  );
  const [modelsText, setModelsText] = useState(config.routerModels.join(', '));
  const [geminiKeysText, setGeminiKeysText] = useState(config.geminiApiKeys.join(', '));

  const [testingRouter, setTestingRouter] = useState(false);
  const [routerTestResult, setRouterTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [quota, setQuota] = useState<ElevenLabsQuota | null>(null);
  const [testingVoice, setTestingVoice] = useState(false);
  const [voiceTestResult, setVoiceTestResult] = useState<VoicePlaybackResult | null>(null);
  const [showEnvPaste, setShowEnvPaste] = useState(false);
  const [envPasteText, setEnvPasteText] = useState('');
  const [envPasteNotice, setEnvPasteNotice] = useState<string | null>(null);
  const [serverStatus, setServerStatus] = useState<BackendProxyStatus | null>(null);

  useEffect(() => {
    if (!adminUnlocked) return;
    const ctrl = new AbortController();
    getBackendProxyStatus().then((st) => {
      if (!ctrl.signal.aborted) setServerStatus(st);
    });
    fetchElevenLabsQuota(config.elevenApiKey, ctrl.signal).then((q) => {
      if (!ctrl.signal.aborted && q) setQuota(q);
    });
    return () => ctrl.abort();
  }, [adminUnlocked, config.elevenApiKey]);

  const buildNextConfig = (): SpeakingEngineConfig => {
    const parsedModels = modelsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const parsedGeminiKeys = geminiKeysText
      .split(/[,\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    return {
      ...draft,
      voiceMode: adminUnlocked ? draft.voiceMode : 'local',
      routerBaseUrl: draft.routerBaseUrl.trim().replace(/\/+$/, ''),
      routerApiKey: draft.routerApiKey.trim(),
      routerModels: parsedModels.length ? parsedModels : DEFAULT_NINEROUTER_MODELS,
      geminiApiKeys: parsedGeminiKeys,
      geminiModels: draft.geminiModels.length ? draft.geminiModels : DEFAULT_GEMINI_MODELS,
      elevenApiKey: draft.elevenApiKey.trim(),
      elevenBackupKey: draft.elevenBackupKey.trim(),
    };
  };

  const handleSave = () => {
    onChange(buildNextConfig());
    onClose();
  };

  const handleTestRouter = async () => {
    const next = buildNextConfig();
    setTestingRouter(true);
    setRouterTestResult(null);
    const res = await testNineRouterConnection(next);
    setTestingRouter(false);
    if (res.ok) {
      setRouterTestResult({
        ok: true,
        msg: `Kết nối tốt • ${res.modelUsed} (${res.latencyMs}ms)`,
      });
    } else {
      setRouterTestResult({ ok: false, msg: res.error || 'Không kết nối được AI' });
    }
  };

  const handleTestVoice = async () => {
    const next = buildNextConfig();
    setTestingVoice(true);
    try {
      const res = await speakExaminerText(
        'Hello! Welcome to your Cambridge A2 speaking practice.',
        next,
        (meta) => setVoiceTestResult(meta)
      );
      setVoiceTestResult(res);
      if (adminUnlocked) {
        fetchElevenLabsQuota(next.elevenApiKey).then((q) => {
          if (q) setQuota(q);
        });
      }
    } finally {
      setTestingVoice(false);
    }
  };

  const handleReset = () => {
    const fresh = resetEngineConfig();
    setDraft(fresh);
    setModelsText(fresh.routerModels.join(', '));
    setGeminiKeysText(fresh.geminiApiKeys.join(', '));
    onChange(fresh);
  };

  const handleImportEnvBlock = () => {
    const next = { ...draft };
    let nextModels = modelsText;
    let nextGemini = geminiKeysText;
    let matched = 0;

    for (const rawLine of envPasteText.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq < 0) continue;
      const key = line.slice(0, eq).trim().toUpperCase();
      const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
      if (!val) continue;

      if (key === 'VITE_NINEROUTER_BASE_URL' || key === 'QUESTION_AI_BASE_URL') {
        next.routerBaseUrl = val.replace(/\/+$/, '');
        matched++;
      } else if (key === 'VITE_NINEROUTER_API_KEY' || key === 'QUESTION_AI_API_KEY') {
        next.routerApiKey = val;
        matched++;
      } else if (key === 'VITE_NINEROUTER_MODELS') {
        nextModels = val;
        matched++;
      } else if (key === 'VITE_GEMINI_API_KEYS' || key === 'GEMINI_API_KEYS' || key === 'GEMINI_API_KEY') {
        nextGemini = val;
        next.geminiApiKeys = val.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
        matched++;
      } else if (key === 'VITE_ELEVENLABS_API_KEY' || key === 'ELEVENLABS_API_KEY') {
        next.elevenApiKey = val;
        matched++;
      } else if (key === 'VITE_ELEVENLABS_BACKUP_KEY') {
        next.elevenBackupKey = val;
        matched++;
      } else if (key === 'VITE_ELEVENLABS_VOICE_ID') {
        next.elevenVoiceId = val;
        matched++;
      }
    }

    if (matched > 0) {
      setDraft(next);
      setModelsText(nextModels);
      setGeminiKeysText(nextGemini);
      setEnvPasteNotice(`Đã điền ${matched} mục — bấm "Lưu" bên dưới để áp dụng.`);
      setEnvPasteText('');
      setShowEnvPaste(false);
    } else {
      setEnvPasteNotice('Không tìm thấy biến .env hợp lệ.');
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="animate-pop w-full max-w-lg tactile-card border-indigo-400 dark:border-indigo-600 overflow-hidden my-auto">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-indigo-600 to-violet-600 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Settings2 className="w-5 h-5" />
            <h3 className="text-sm sm:text-base font-black">Tùy chỉnh Giọng đọc</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-8 h-8 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
          {/* Friendly Student Settings */}
          <div className="space-y-4">
            <div>
              <label className="block text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-100 mb-2">
                Nguồn giọng đọc
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, voiceMode: 'local' })}
                  className={`tactile-btn rounded-xl p-2.5 text-left cursor-pointer ${
                    draft.voiceMode === 'local'
                      ? 'bg-indigo-600 text-white border-indigo-900'
                      : 'bg-slate-50 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600'
                  }`}
                >
                  <div className="text-xs font-black flex items-center gap-1.5">
                    <Laptop className="w-3.5 h-3.5" />
                    <span>Trình duyệt (Đọc liền)</span>
                  </div>
                  <div
                    className={`text-[10px] font-semibold mt-0.5 ${
                      draft.voiceMode === 'local' ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Siêu nhanh, khớp miệng, 0 tốn quota
                  </div>
                </button>
                <button
                  type="button"
                  disabled={!adminUnlocked}
                  onClick={() => {
                    if (adminUnlocked) setDraft({ ...draft, voiceMode: 'auto' });
                  }}
                  title={adminUnlocked ? 'Chuyển sang ElevenLabs HD' : 'Chỉ Admin mới được bật ElevenLabs HD'}
                  className={`rounded-xl p-2.5 text-left border-2 transition ${
                    !adminUnlocked
                      ? 'bg-slate-100/80 dark:bg-slate-800/50 text-slate-400 dark:text-slate-500 border-slate-200 dark:border-slate-700 opacity-75 cursor-not-allowed'
                      : draft.voiceMode !== 'local'
                      ? 'tactile-btn bg-indigo-600 text-white border-indigo-900 cursor-pointer'
                      : 'tactile-btn bg-slate-50 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600 cursor-pointer'
                  }`}
                >
                  <div className="text-xs font-black flex items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1.5">
                      <AudioLines className="w-3.5 h-3.5" />
                      <span>ElevenLabs HD</span>
                    </span>
                    {!adminUnlocked && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 text-[9.5px] font-black">
                        <Lock className="w-2.5 h-2.5" /> Chỉ Admin
                      </span>
                    )}
                  </div>
                  <div
                    className={`text-[10px] font-semibold mt-0.5 ${
                      !adminUnlocked
                        ? 'text-slate-400 dark:text-slate-500'
                        : draft.voiceMode !== 'local'
                        ? 'text-indigo-100'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {adminUnlocked ? 'Giọng Anh-Anh tự nhiên (chờ ~1s)' : 'Đã khóa — học viên dùng giọng trình duyệt'}
                  </div>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <label className="text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-100">
                {adminUnlocked ? 'Giọng giám khảo (ElevenLabs HD)' : 'Giọng đọc mặc định (Trình duyệt)'}
              </label>
              <button
                type="button"
                onClick={handleTestVoice}
                disabled={testingVoice}
                className="tactile-btn px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-900 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {testingVoice ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Volume2 className="w-3.5 h-3.5" />}
                Nghe thử
              </button>
            </div>

            {adminUnlocked ? (
              <select
                value={draft.elevenVoiceId}
                onChange={(e) => setDraft({ ...draft, elevenVoiceId: e.target.value })}
                className="w-full rounded-xl border-2 border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
              >
                {ELEVENLABS_VOICES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            ) : (
              <div className="rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/60 px-3.5 py-2.5 text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2">
                <span>Mặc định theo trình duyệt (Anh-Anh / Tiếng Việt)</span>
                <span className="inline-flex items-center gap-1 text-[10px] font-black text-amber-700 dark:text-amber-300 shrink-0">
                  <Lock className="w-3 h-3" /> Chỉ Admin chỉnh HD
                </span>
              </div>
            )}

            <div>
              <label className="block text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-100 mb-2">
                Tốc độ phát âm
              </label>
              <div className="grid grid-cols-3 gap-2">
                {SPEED_PRESETS.map((sp) => {
                  const active = Math.abs(draft.speechRate - sp.value) < 0.03;
                  return (
                    <button
                      key={sp.value}
                      type="button"
                      onClick={() => setDraft({ ...draft, speechRate: sp.value })}
                      className={`tactile-btn rounded-xl py-2 px-2 text-xs font-extrabold cursor-pointer ${
                        active
                          ? 'bg-indigo-600 text-white border-indigo-900'
                          : 'bg-slate-50 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600'
                      }`}
                    >
                      {sp.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="flex items-center justify-between rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 cursor-pointer">
              <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100">
                Tự động đọc câu hỏi &amp; lời giải AI
              </span>
              <input
                type="checkbox"
                checked={draft.autoSpeak}
                onChange={(e) => setDraft({ ...draft, autoSpeak: e.target.checked })}
                className="w-4 h-4 accent-indigo-600 cursor-pointer"
              />
            </label>
          </div>

          {/* Admin-only Technical / API Section (disabled for normal users) */}
          <div className="pt-4 border-t-2 border-slate-200 dark:border-slate-800 space-y-3">
            {!adminUnlocked ? (
              <div className="rounded-2xl border-2 border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/50 px-4 py-3 flex items-center justify-between gap-3 opacity-80 select-none">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-300 flex items-center justify-center shrink-0">
                    <Lock className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-700 dark:text-slate-200">
                      Chức năng Quản trị &amp; API Key
                    </div>
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Đã tắt với học viên — chỉ dành cho Admin.
                    </div>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 text-[10px] font-black shrink-0">
                  Chỉ Admin
                </span>
              </div>
            ) : (
              <div className="animate-reveal space-y-3.5 rounded-2xl border-2 border-indigo-300 dark:border-indigo-700 bg-indigo-50/50 dark:bg-slate-800/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-black text-indigo-900 dark:text-indigo-200">
                    <LockOpen className="w-3.5 h-3.5 text-emerald-600" />
                    Chế độ Quản trị (Admin đã mở khóa)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleTestRouter}
                      disabled={testingRouter}
                      className="tactile-btn px-2.5 py-1 rounded-lg bg-indigo-600 text-white border-indigo-900 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                    >
                      {testingRouter ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                      Test AI
                    </button>
                    <button
                      type="button"
                      onClick={lockAdmin}
                      className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Lock className="w-3 h-3" />
                      Khóa lại
                    </button>
                  </div>
                </div>

                {serverStatus?.ok && (
                  <div className="rounded-xl border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 dark:border-emerald-800 px-3 py-2 text-xs font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      Railway Server Proxy OK ({serverStatus.geminiKeyCount} Gemini · {serverStatus.elevenKeyCount} ElevenLabs).
                    </span>
                  </div>
                )}

                {quota && !quota.error && quota.limit > 0 && (
                  <div className="flex items-center justify-between rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-bold">
                    <span className="text-slate-600 dark:text-slate-300">Quota ElevenLabs #1:</span>
                    <span className="font-mono-num text-emerald-700 dark:text-emerald-300">
                      Còn {quota.remaining.toLocaleString()} / {quota.limit.toLocaleString()} kt
                    </span>
                  </div>
                )}

                {voiceTestResult && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2">
                    <VoiceResultInline result={voiceTestResult} />
                  </div>
                )}

                {routerTestResult && (
                  <div
                    className={`rounded-xl border px-3 py-2 text-xs font-bold flex items-center gap-2 ${
                      routerTestResult.ok
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200'
                        : 'border-rose-300 bg-rose-50 text-rose-900 dark:bg-rose-950/50 dark:text-rose-200'
                    }`}
                  >
                    {routerTestResult.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
                    <span>{routerTestResult.msg}</span>
                  </div>
                )}

                {/* Engine Voice Mode (Admin) */}
                <div>
                  <label className="block text-[11px] font-extrabold text-slate-600 dark:text-slate-300 mb-1.5">
                    Nguồn phát giọng (Dev)
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'auto', label: 'Auto HD', icon: AudioLines },
                        { id: 'elevenlabs', label: 'ElevenLabs', icon: Volume2 },
                        { id: 'local', label: 'Chỉ Local', icon: Laptop },
                      ] as { id: VoiceMode; label: string; icon: typeof AudioLines }[]
                    ).map((m) => {
                      const Icon = m.icon;
                      const active = draft.voiceMode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setDraft({ ...draft, voiceMode: m.id })}
                          className={`rounded-lg py-1.5 px-2 text-xs font-extrabold border inline-flex items-center justify-center gap-1 cursor-pointer ${
                            active
                              ? 'bg-emerald-600 text-white border-emerald-800'
                              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span>{m.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Quick .env Importer */}
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1">
                    <Cpu className="w-3.5 h-3.5" /> Cấu hình API Keys
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowEnvPaste((v) => !v)}
                    className="text-xs font-extrabold text-indigo-600 dark:text-indigo-300 hover:underline cursor-pointer"
                  >
                    {showEnvPaste ? 'Đóng ô dán' : 'Dán nhanh .env'}
                  </button>
                </div>

                {showEnvPaste && (
                  <div className="space-y-2">
                    <textarea
                      rows={3}
                      value={envPasteText}
                      onChange={(e) => setEnvPasteText(e.target.value)}
                      placeholder="Dán nội dung .env.local..."
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 p-2 text-xs font-mono-num"
                    />
                    <button
                      type="button"
                      onClick={handleImportEnvBlock}
                      className="px-3 py-1 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer"
                    >
                      Điền tự động
                    </button>
                  </div>
                )}
                {envPasteNotice && <div className="text-xs font-bold text-emerald-600">{envPasteNotice}</div>}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      9Router URL
                    </label>
                    <input
                      type="text"
                      value={draft.routerBaseUrl}
                      onChange={(e) => setDraft({ ...draft, routerBaseUrl: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      9Router Key ({maskSecret(draft.routerApiKey)})
                    </label>
                    <input
                      type="password"
                      value={draft.routerApiKey}
                      onChange={(e) => setDraft({ ...draft, routerApiKey: e.target.value })}
                      placeholder="Dùng key server nếu trống"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono-num"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Models 9Router
                  </label>
                  <input
                    type="text"
                    value={modelsText}
                    onChange={(e) => setModelsText(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono-num"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Gemini Keys dự phòng ({draft.geminiApiKeys.length} key)
                  </label>
                  <input
                    type="password"
                    value={geminiKeysText}
                    onChange={(e) => setGeminiKeysText(e.target.value)}
                    placeholder="AIzaSy..."
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono-num"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      ElevenLabs Key #1 ({maskSecret(draft.elevenApiKey)})
                    </label>
                    <input
                      type="password"
                      value={draft.elevenApiKey}
                      onChange={(e) => setDraft({ ...draft, elevenApiKey: e.target.value })}
                      placeholder="sk_..."
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      ElevenLabs Key #2 ({maskSecret(draft.elevenBackupKey)})
                    </label>
                    <input
                      type="password"
                      value={draft.elevenBackupKey}
                      onChange={(e) => setDraft({ ...draft, elevenBackupKey: e.target.value })}
                      placeholder="sk_..."
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono-num"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleReset}
                  className="text-xs font-bold text-slate-500 hover:text-rose-600 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Khôi phục cấu hình mặc định
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-900 border-t-2 border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border-2 border-slate-300 dark:border-slate-600 text-xs font-extrabold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            Đóng
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="tactile-btn px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-900 text-xs font-black cursor-pointer"
          >
            Lưu thay đổi
          </button>
        </div>
      </div>
    </div>
  );
}

export function EngineSettingsModal(props: EngineSettingsModalProps) {
  if (!props.open) return null;
  return <EngineSettingsModalBody config={props.config} onChange={props.onChange} onClose={props.onClose} />;
}
