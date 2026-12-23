import { Fragment, useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Cookie,
  Cpu,
  Database,
  Download,
  Filter,
  Flame,
  Gauge,
  KeyRound,
  Loader2,
  Lock,
  MapPin,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Smartphone,
  Sparkles,
  Trash2,
  Trophy,
  Users,
  Volume2,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { useAiEngine } from '../contexts/AiEngineContext';
import {
  deleteAdminSession,
  fetchAdminKeyPool,
  fetchAdminStats,
  manageAdminKeys,
  renameAdminSession,
  runAdminTierTest,
  runLiveAiChainTest,
  runLiveTtsTest,
  runQuotaTest,
  type AdminKeyPoolResponse,
  type AdminModelStat,
  type AdminSessionRow,
  type AdminStatsResponse,
  type AdminTierTestResult,
  type LiveAiChainTestResult,
  type LiveTtsTestResult,
  type QuotaTestItem,
  type QuotaTestResult,
} from '../services/sessionTracker';

interface AdminDashboardViewProps {
  onBack: () => void;
}

const TAB_LABELS: Record<string, string> = {
  dashboard: 'Trang chủ',
  rw: 'Đọc & Viết',
  listening: 'Luyện Nghe',
  speaking: 'Nói với AI',
  study: 'Tài liệu & Mẹo',
  admin: 'Quản trị',
};

const TAB_COLORS: Record<string, string> = {
  rw: 'bg-indigo-600',
  listening: 'bg-amber-500',
  speaking: 'bg-violet-600',
  study: 'bg-emerald-600',
  dashboard: 'bg-sky-500',
  admin: 'bg-slate-500',
};

function getSessionTabBreakdown(s: AdminSessionRow): { tab: string; sec: number; pct: number }[] {
  const raw = s.tabSeconds && typeof s.tabSeconds === 'object' ? s.tabSeconds : {};
  const entries = Object.entries(raw)
    .map(([tab, sec]) => ({ tab, sec: Math.max(0, Number(sec) || 0) }))
    .filter((e) => e.sec > 0);
  if (entries.length === 0 && s.activeSeconds > 0) {
    entries.push({ tab: s.currentTab || 'dashboard', sec: s.activeSeconds });
  }
  entries.sort((a, b) => b.sec - a.sec);
  const total = entries.reduce((acc, e) => acc + e.sec, 0) || 1;
  return entries.map((e) => ({
    tab: e.tab,
    sec: e.sec,
    pct: Math.round((e.sec / total) * 100),
  }));
}

function getSessionTopTab(s: AdminSessionRow): { tab: string; sec: number; pct: number } | null {
  const list = getSessionTabBreakdown(s);
  if (list.length === 0) return null;
  const studyOnly = list.filter((e) => e.tab !== 'admin');
  return studyOnly[0] || list[0];
}

function formatDeviceLabel(raw?: string, fallback = 'Desktop'): string {
  const s = String(raw || '').trim();
  if (!s) return fallback;
  return s
    .replace(/\bABR-NX1\b/i, 'Honor 400 Lite (ABR-NX1)')
    .replace(/^([A-Z]{3}-NX\d)\b/, 'Honor $1');
}

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const remS = s % 60;
  if (m < 60) return `${m}p ${remS}s`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  return `${h}g ${remM}p`;
}

function formatNumber(n: number): string {
  return new Intl.NumberFormat('vi-VN').format(Math.round(n || 0));
}

function formatTime(ts: number): string {
  if (!ts) return '—';
  const d = new Date(ts);
  const datePart = d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
  const timePart = d.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  return `${datePart} · ${timePart}`;
}

function formatRelative(ts: number, now: number): string {
  if (!ts) return '—';
  const diffSec = Math.max(0, Math.floor((now - ts) / 1000));
  if (diffSec < 5) return `vừa xong (${diffSec}s)`;
  if (diffSec < 60) return `${diffSec} giây trước`;
  if (diffSec < 3600) {
    const m = Math.floor(diffSec / 60);
    const s = diffSec % 60;
    return s > 0 ? `${m} phút ${s} giây trước` : `${m} phút trước`;
  }
  if (diffSec < 86400) {
    const h = Math.floor(diffSec / 3600);
    const remM = Math.floor((diffSec % 3600) / 60);
    return remM > 0 ? `${h} giờ ${remM} phút trước` : `${h} giờ trước`;
  }
  const d = Math.floor(diffSec / 86400);
  const remH = Math.floor((diffSec % 86400) / 3600);
  return remH > 0 ? `${d} ngày ${remH} giờ trước` : `${d} ngày trước`;
}

function ModelHealthBadge({ health }: { health: AdminModelStat['health'] }) {
  if (health === 'great') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700">
        <CheckCircle2 className="w-3 h-3" /> Rất OK
      </span>
    );
  }
  if (health === 'ok') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300 border border-sky-300 dark:border-sky-700">
        <Zap className="w-3 h-3" /> Ổn định
      </span>
    );
  }
  if (health === 'warn') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
        <AlertTriangle className="w-3 h-3" /> Hay lỗi
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300 border border-rose-300 dark:border-rose-700">
      <XCircle className="w-3 h-3" /> Lỗi nhiều
    </span>
  );
}

export function AdminDashboardView({ onBack }: AdminDashboardViewProps) {
  const { adminUnlocked, adminPasscode, unlockAdmin, lockAdmin } = useAiEngine();

  const [passInput, setPassInput] = useState('');
  const [passError, setPassError] = useState<string | null>(null);

  const [stats, setStats] = useState<AdminStatsResponse | null>(null);
  const [liveNow, setLiveNow] = useState<number>(() => Date.now());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [activeSubTab, setActiveSubTab] = useState<'sessions' | 'events' | 'failed_names' | 'models' | 'logs' | 'tts' | 'quota'>('sessions');
  const [eventSearch, setEventSearch] = useState('');
  const [eventTypeFilter, setEventTypeFilter] = useState<string>('all');
  const [groupSimilarEvents, setGroupSimilarEvents] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [sessionSearch, setSessionSearch] = useState('');
  const [sessionFilter, setSessionFilter] = useState<'all' | 'online' | 'offline'>('all');
  const [sessionTabFilter, setSessionTabFilter] = useState<string>('all');
  const [sessionDeviceFilter, setSessionDeviceFilter] = useState<'all' | 'Mobile' | 'Desktop'>('all');
  const [sessionAiFilter, setSessionAiFilter] = useState<'all' | 'has_ai' | 'no_ai'>('all');
  const [sessionSort, setSessionSort] = useState<'stable' | 'active' | 'ai' | 'tokens' | 'name'>('stable');
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);
  const [renamingSessionId, setRenamingSessionId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const [modelSearch, setModelSearch] = useState('');
  const [modelProviderFilter, setModelProviderFilter] = useState<'all' | 'gemini' | 'router'>('all');

  const [logSearch, setLogSearch] = useState('');
  const [logStatusFilter, setLogStatusFilter] = useState<'all' | 'ok' | 'err'>('all');
  const [logProviderFilter, setLogProviderFilter] = useState<'all' | 'gemini' | 'shopaikey' | 'router'>('all');
  const [logFeatureFilter, setLogFeatureFilter] = useState<string>('all');

  const [ttsSearch, setTtsSearch] = useState('');
  const [ttsStatusFilter, setTtsStatusFilter] = useState<'all' | 'ok' | 'err'>('all');

  const [quota, setQuota] = useState<QuotaTestResult | null>(null);
  const [quotaLoading, setQuotaLoading] = useState(false);
  const [quotaError, setQuotaError] = useState<string | null>(null);

  const [keyPool, setKeyPool] = useState<AdminKeyPoolResponse | null>(null);
  const [keyPoolLoading, setKeyPoolLoading] = useState(false);
  const [newKeysText, setNewKeysText] = useState('');
  const [keyActionNotice, setKeyActionNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [liveAiResult, setLiveAiResult] = useState<LiveAiChainTestResult | null>(null);
  const [liveAiTesting, setLiveAiTesting] = useState(false);
  const [liveTtsResult, setLiveTtsResult] = useState<LiveTtsTestResult | null>(null);
  const [liveTtsTesting, setLiveTtsTesting] = useState(false);

  const [selectedApiTier, setSelectedApiTier] = useState<'gemini' | 'shopaikey' | '9router_ag' | '9router_free'>('gemini');
  const [tierTestPrompt, setTierTestPrompt] = useState(
    'Giải thích thật ngắn (1 câu tiếng Việt): vì sao "phone and book" nghĩa là gọi điện đặt chỗ trước?'
  );
  const [tierTestModel, setTierTestModel] = useState('');
  const [tierTesting, setTierTesting] = useState(false);
  const [tierTestResults, setTierTestResults] = useState<Record<string, AdminTierTestResult>>({});
  const [shopAiKeyInput, setShopAiKeyInput] = useState('');
  const [shopAiModelsInput, setShopAiModelsInput] = useState('');
  const [routerKeyInput, setRouterKeyInput] = useState('');
  const [routerUrlInput, setRouterUrlInput] = useState('');

  const loadKeyPool = useCallback(async (silent = false) => {
    if (!silent) setKeyPoolLoading(true);
    try {
      const data = await fetchAdminKeyPool(adminPasscode);
      setKeyPool(data);
    } catch {
      // Ignore silent key pool errors when stats already shows connection banner
    } finally {
      if (!silent) setKeyPoolLoading(false);
    }
  }, [adminPasscode]);

  const handleQuotaTest = async () => {
    setQuotaLoading(true);
    setQuotaError(null);
    try {
      setQuota(await runQuotaTest(adminPasscode));
      await loadKeyPool(true);
    } catch (err) {
      setQuotaError(err instanceof Error ? err.message : 'Test hạn mức thất bại');
    } finally {
      setQuotaLoading(false);
    }
  };

  const handleLiveAiTest = async () => {
    setLiveAiTesting(true);
    setLiveAiResult(null);
    try {
      const res = await runLiveAiChainTest();
      setLiveAiResult(res);
      await Promise.all([loadStats(true), loadKeyPool(true)]);
    } finally {
      setLiveAiTesting(false);
    }
  };

  const handleLiveTtsTest = async () => {
    setLiveTtsTesting(true);
    setLiveTtsResult(null);
    try {
      const res = await runLiveTtsTest();
      setLiveTtsResult(res);
      await loadStats(true);
    } finally {
      setLiveTtsTesting(false);
    }
  };

  const handleAddGeminiKeys = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = newKeysText.trim();
    if (!cleaned) return;
    setBusyAction('add_gemini');
    setKeyActionNotice(null);
    try {
      const res = await manageAdminKeys(adminPasscode, { action: 'add_gemini', keysText: cleaned });
      setKeyPool(res.pool);
      setNewKeysText('');
      setKeyActionNotice({
        ok: true,
        text: `Đã gắn thêm ${res.added ?? 0} key Google AI Studio (tổng ${res.pool.geminiKeys.length} key sẵn sàng xoay).`,
      });
    } catch (err) {
      setKeyActionNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Không thể gắn key mới.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleKeyPoolAction = async (
    payload:
      | { action: 'clear_cooldowns' }
      | { action: 'rotate_cursor' }
      | { action: 'remove_gemini'; mask: string }
      | { action: 'set_shopaikey'; apiKey?: string; baseUrl?: string; modelsText?: string }
      | { action: 'reset_shopaikey' }
      | { action: 'set_router'; apiKey?: string; baseUrl?: string }
      | { action: 'reset_router' }
  ) => {
    setBusyAction(payload.action);
    setKeyActionNotice(null);
    try {
      const res = await manageAdminKeys(adminPasscode, payload);
      setKeyPool(res.pool);
      if (payload.action === 'clear_cooldowns') {
        setKeyActionNotice({ ok: true, text: 'Đã xóa toàn bộ thời gian nghỉ (cooldown) của tất cả key.' });
      } else if (payload.action === 'rotate_cursor') {
        setKeyActionNotice({
          ok: true,
          text: `Đã xoay con trỏ sang Key #${res.pool.nextCursorIndex} cho lượt gọi AI tiếp theo.`,
        });
      } else if (payload.action === 'remove_gemini') {
        setKeyActionNotice({ ok: true, text: `Đã gỡ key ${payload.mask} khỏi danh sách xoay.` });
      } else if (payload.action === 'set_shopaikey') {
        setShopAiKeyInput('');
        setShopAiModelsInput('');
        setKeyActionNotice({ ok: true, text: 'Đã cập nhật cấu hình ShopAIKey (Tầng 2) thành công.' });
      } else if (payload.action === 'reset_shopaikey') {
        setKeyActionNotice({ ok: true, text: 'Đã khôi phục ShopAIKey (Tầng 2) về cấu hình Railway ENV.' });
      } else if (payload.action === 'set_router') {
        setRouterKeyInput('');
        setRouterUrlInput('');
        setKeyActionNotice({ ok: true, text: 'Đã cập nhật cấu hình 9Router (Tầng 3 & 4) thành công.' });
      } else if (payload.action === 'reset_router') {
        setKeyActionNotice({ ok: true, text: 'Đã khôi phục 9Router về cấu hình Railway ENV.' });
      }
    } catch (err) {
      setKeyActionNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Thao tác thất bại.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunTierTest = async (
    tier: 'gemini' | 'shopaikey' | '9router_ag' | '9router_free',
    customPrompt?: string,
    customModel?: string
  ) => {
    setTierTesting(true);
    try {
      const res = await runAdminTierTest(adminPasscode, tier, {
        prompt: (customPrompt ?? tierTestPrompt).trim() || undefined,
        model: (customModel ?? tierTestModel).trim() || undefined,
      });
      setTierTestResults((prev) => ({ ...prev, [tier]: res }));
      await Promise.all([loadStats(true), loadKeyPool(true)]);
    } finally {
      setTierTesting(false);
    }
  };

  const loadStats = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await fetchAdminStats(adminPasscode);
      setStats(data);
      setError(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/unauthorized|401|sai mật khẩu/i.test(msg)) {
        lockAdmin();
        return;
      }
      setError(
        msg
          ? `${msg} (Lưu ý: trang quản trị cần chạy qua Node server \`npm start\` hoặc trên Railway).`
          : 'Không thể tải dữ liệu quản trị.'
      );
    } finally {
      if (!silent) setLoading(false);
    }
  }, [adminPasscode, lockAdmin]);

  useEffect(() => {
    if (!adminUnlocked || !adminPasscode) return;
    let cancelled = false;
    fetchAdminStats(adminPasscode)
      .then((data) => {
        if (cancelled) return;
        setStats(data);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : '';
        if (/unauthorized|401|sai mật khẩu/i.test(msg)) {
          lockAdmin();
          return;
        }
        setError(
          msg
            ? `${msg} (Lưu ý: trang quản trị cần chạy qua Node server \`npm start\` hoặc trên Railway).`
            : 'Không thể tải dữ liệu quản trị.'
        );
      });
    fetchAdminKeyPool(adminPasscode)
      .then((pool) => {
        if (!cancelled) setKeyPool(pool);
      })
      .catch(() => {
        // handled by stats error
      });
    return () => {
      cancelled = true;
    };
  }, [adminUnlocked, adminPasscode, lockAdmin]);

  useEffect(() => {
    if (!adminUnlocked) return;
    const tickId = window.setInterval(() => {
      setLiveNow(Date.now());
    }, 1000);
    return () => window.clearInterval(tickId);
  }, [adminUnlocked]);

  useEffect(() => {
    if (!adminUnlocked || !autoRefresh) return;
    const id = window.setInterval(() => {
      loadStats(true);
      if (activeSubTab === 'quota') {
        loadKeyPool(true);
      }
    }, 5000);
    return () => window.clearInterval(id);
  }, [adminUnlocked, autoRefresh, activeSubTab, loadStats, loadKeyPool]);

  const handleUnlock = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await unlockAdmin(passInput);
    if (ok) {
      setPassError(null);
      setPassInput('');
    } else {
      setPassError('Mật khẩu quản trị chưa đúng!');
    }
  };

  const handleDeleteSession = async (sessionId: string, name: string) => {
    if (!window.confirm(`Xóa phiên học của "${name}" (cookie #${sessionId})?`)) return;
    setBusyAction(sessionId);
    try {
      await deleteAdminSession(adminPasscode, sessionId);
      if (expandedSessionId === sessionId) setExpandedSessionId(null);
      await loadStats(true);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Xóa phiên thất bại');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAdminRenameSession = async (sessionId: string) => {
    const clean = renameDraft.trim();
    if (!clean) return;
    setBusyAction(`rename-${sessionId}`);
    try {
      await renameAdminSession(adminPasscode, sessionId, clean);
      setRenamingSessionId(null);
      setRenameDraft('');
      await loadStats(true);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Đổi tên thất bại');
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportSessionsCsv = (rows: AdminSessionRow[]) => {
    const header = ['Tên', 'Cookie ID', 'Trạng thái', 'Thiết bị', 'Đang ở mục', 'Học nhiều nhất', 'Hoạt động (giây)', 'Lượt gọi AI', 'Tổng Token'];
    const escape = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      header.map(escape).join(','),
      ...rows.map((s) => {
        const top = getSessionTopTab(s);
        return [
          s.name,
          s.id,
          s.online ? 'Online' : 'Offline',
          s.device,
          TAB_LABELS[s.currentTab] || s.currentTab,
          top ? `${TAB_LABELS[top.tab] || top.tab} (${formatDuration(top.sec)})` : 'Chưa có',
          s.activeSeconds,
          s.aiCalls,
          s.totalTokens,
        ]
          .map(escape)
          .join(',');
      }),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `englisha2-studio-hoc-vien-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!adminUnlocked) {
    return (
      <div className="max-w-md mx-auto py-10">
        <div className="rounded-2xl bg-white dark:bg-[#0e1e33] border border-sky-200 dark:border-sky-800 shadow-lg overflow-hidden">
          <div className="bg-gradient-to-br from-sky-600 via-blue-700 to-cyan-700 px-6 py-5 text-white flex items-center gap-3 border-b border-sky-500/30">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center">
              <Shield className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold">Quản trị EnglishA2 Studio</h1>
              <p className="text-xs text-slate-300 font-semibold">
                Theo dõi học viên online, cookie phiên, lượt gọi AI &amp; Token
              </p>
            </div>
          </div>

          <form onSubmit={handleUnlock} className="p-6 space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-indigo-600" />
                <span>Mật khẩu quản trị</span>
              </label>
              <input
                type="password"
                autoFocus
                value={passInput}
                onChange={(e) => {
                  setPassInput(e.target.value);
                  if (passError) setPassError(null);
                }}
                placeholder="Nhập mật khẩu quản trị..."
                className="w-full px-4 py-3 rounded-2xl border-2 border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold text-sm focus:outline-none focus:border-indigo-600"
              />
              {passError && <p className="text-xs font-bold text-rose-600">{passError}</p>}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onBack}
                className="px-4 py-2.5 rounded-2xl border-2 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Quay lại</span>
              </button>
              <button
                type="submit"
                className="tactile-btn flex-1 py-2.5 px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-900 font-black text-sm cursor-pointer"
              >
                Mở Trang Quản Trị
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  const now = Math.max(stats?.serverTime ?? 0, liveNow);
  const summary = stats?.summary;
  const uniqueUsersCount = stats
    ? new Set(stats.sessions.map((s) => s.name.trim().toLowerCase()).filter(Boolean)).size
    : 0;
  const onlineUsersCount = stats
    ? new Set(stats.sessions.filter((s) => s.online).map((s) => s.name.trim().toLowerCase()).filter(Boolean)).size
    : 0;

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="rounded-3xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white p-5 border-[3px] border-indigo-800 shadow-md flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-500/20 border-2 border-indigo-400/40 flex items-center justify-center shrink-0">
            <Shield className="w-6 h-6 text-amber-300" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-black tracking-tight">Quản trị phiên học &amp; AI Token</h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                Live {autoRefresh ? '5s' : 'Paused'}
              </span>
              {stats && (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                    stats.storageMode === 'postgres'
                      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                      : stats.storagePersistent
                      ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/40'
                      : 'bg-amber-500/20 text-amber-200 border-amber-400/40'
                  }`}
                  title={
                    stats.storageMode === 'postgres'
                      ? 'Đang lưu trực tiếp vào Railway PostgreSQL — giữ nguyên 100% dữ liệu qua mọi lần đẩy code'
                      : stats.storagePersistent
                      ? 'Đang lưu trên Volume bền vững — giữ dữ liệu qua mọi lần deploy'
                      : 'Chưa gắn PostgreSQL/Volume — dữ liệu file JSON sẽ reset khi deploy bản mới'
                  }
                >
                  <Database className="w-3 h-3" />
                  {stats.storageLabel ||
                    (stats.storagePersistent ? 'Lưu vĩnh viễn (DB)' : 'Lưu tạm file JSON (chưa gắn DB)')}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-300 font-semibold mt-0.5">
              Xem ai đang làm, làm bao lâu, gọi AI bao nhiêu lần, model nào trả lời &amp; thống kê Token
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
              autoRefresh
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                : 'bg-white/10 border-white/20 text-slate-300'
            }`}
          >
            {autoRefresh ? 'Tự động cập nhật: BẬT' : 'Tự động cập nhật: TẮT'}
          </button>

          <button
            type="button"
            onClick={() => {
              loadStats(false);
              loadKeyPool(false);
            }}
            disabled={loading}
            className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>

          <button
            type="button"
            onClick={lockAdmin}
            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
            title="Khóa trang quản trị"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Khóa</span>
          </button>

          <button
            type="button"
            onClick={onBack}
            className="px-3 py-1.5 rounded-xl bg-white text-slate-900 hover:bg-slate-100 text-xs font-black inline-flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Về Web</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border-2 border-rose-300 dark:border-rose-700 p-4 text-xs font-bold text-rose-800 dark:text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Cards (all interactive) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => {
            setActiveSubTab('sessions');
            setSessionFilter((prev) => (prev === 'online' ? 'all' : 'online'));
          }}
          className="text-left rounded-2xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 hover:border-emerald-400 p-4 shadow-xs transition cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-extrabold text-slate-500 dark:text-slate-400">
            <span>NGƯỜI DÙNG &amp; ONLINE</span>
            <Users className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2 flex-wrap">
            <span className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400 font-mono-num">
              {uniqueUsersCount}
            </span>
            <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
              user
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              {onlineUsersCount} online
            </span>
          </div>
          <p className="mt-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Tổng <strong>{summary?.totalSessions ?? 0}</strong> phiên · bấm lọc Online
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('logs')}
          className="text-left rounded-2xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 hover:border-indigo-400 p-4 shadow-xs transition cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-extrabold text-slate-500 dark:text-slate-400">
            <span>TỔNG LƯỢT GỌI AI</span>
            <Bot className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-black text-indigo-600 dark:text-indigo-400 font-mono-num">
              {formatNumber(summary?.totalAiCalls ?? 0)}
            </span>
            <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
              {summary?.totalSuccessCalls ?? 0} OK
            </span>
            {(summary?.totalFailCalls ?? 0) > 0 && (
              <span className="text-xs font-bold text-rose-500">{summary?.totalFailCalls} lỗi</span>
            )}
          </div>
          <p className="mt-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Bấm xem nhật ký gọi AI →
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('models')}
          className="text-left rounded-2xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 hover:border-amber-400 p-4 shadow-xs transition cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-extrabold text-slate-500 dark:text-slate-400">
            <span>TỔNG TOKEN ĐÃ DÙNG</span>
            <Sparkles className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-black text-amber-600 dark:text-amber-400 font-mono-num">
            {formatNumber(summary?.totalTokens ?? 0)}
          </div>
          <p className="mt-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            In: <strong>{formatNumber(summary?.totalPromptTokens ?? 0)}</strong> · Out:{' '}
            <strong>{formatNumber(summary?.totalCompletionTokens ?? 0)}</strong>
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveSubTab('quota');
            loadKeyPool(true);
          }}
          className="text-left rounded-2xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 hover:border-violet-400 p-4 shadow-xs transition cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-extrabold text-slate-500 dark:text-slate-400">
            <span>MODEL OK NHẤT</span>
            <Cpu className="w-4 h-4 text-violet-500" />
          </div>
          <div className="mt-2 text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
            {summary?.bestModelName || 'Chưa có dữ liệu'}
          </div>
          <p className="mt-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {summary?.bestModelName
              ? `Tỉ lệ OK: ${summary.bestModelRate}% · TB ${summary.bestModelLatencyMs}ms`
              : 'Bấm vào quản lý Key & API'}
          </p>
        </button>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap rounded-2xl bg-slate-100 dark:bg-slate-800 p-1 border-2 border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={() => setActiveSubTab('sessions')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1.5 cursor-pointer transition ${
              activeSubTab === 'sessions'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-700 dark:text-slate-300 hover:text-slate-950'
            }`}
          >
            <Cookie className="w-3.5 h-3.5" />
            <span>Ai đang làm ({stats?.sessions.length ?? 0})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('events')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1.5 cursor-pointer transition ${
              activeSubTab === 'events'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-emerald-700 dark:text-emerald-300 hover:text-emerald-950'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Hoạt động Realtime ({stats?.recentEvents?.length ?? 0})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('failed_names')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1.5 cursor-pointer transition ${
              activeSubTab === 'failed_names'
                ? 'bg-rose-600 text-white shadow-xs'
                : 'text-rose-700 dark:text-rose-300 hover:text-rose-950'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Nhập sai tên ({stats?.failedNames?.total ?? 0})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('models')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1.5 cursor-pointer transition ${
              activeSubTab === 'models'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-700 dark:text-slate-300 hover:text-slate-950'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>Model nào OK &amp; Token ({stats?.modelStats.length ?? 0})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('logs')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1.5 cursor-pointer transition ${
              activeSubTab === 'logs'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-700 dark:text-slate-300 hover:text-slate-950'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Nhật ký gọi AI ({stats?.recentCalls.length ?? 0})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('tts')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1.5 cursor-pointer transition ${
              activeSubTab === 'tts'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-700 dark:text-slate-300 hover:text-slate-950'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>Giọng đọc ({stats?.tts?.recent.length ?? 0})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveSubTab('quota');
              loadKeyPool(true);
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1.5 cursor-pointer transition ${
              activeSubTab === 'quota'
                ? 'bg-amber-500 text-white shadow-xs'
                : 'text-amber-700 dark:text-amber-300 hover:text-amber-900'
            }`}
          >
            <Gauge className="w-3.5 h-3.5" />
            <span>
              API &amp; Test hạn mức{keyPool ? ` (${keyPool.geminiKeys.length} key)` : ''}
            </span>
          </button>
        </div>
      </div>

      {loading && !stats && (
        <div className="py-12 flex items-center justify-center gap-2 text-xs font-bold text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
          <span>Đang tải thống kê từ server...</span>
        </div>
      )}

      {/* TAB: Failed Name Attempts Tracker */}
      {stats && activeSubTab === 'failed_names' && (() => {
        const fn = stats.failedNames || { total: 0, uniqueDevices: 0, recent: [] };
        return (
          <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-rose-200 dark:border-rose-800 p-4">
                <div className="text-xs font-extrabold text-rose-600 dark:text-rose-400">TỔNG LẦN NHẬP SAI TÊN</div>
                <div className="mt-1 text-2xl font-black text-rose-600 dark:text-rose-400 font-mono-num">
                  {formatNumber(fn.total)}
                </div>
                <div className="text-[11px] font-semibold text-slate-500">Bị chặn không có trong danh sách 119 SV</div>
              </div>
              <div className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-amber-200 dark:border-amber-800 p-4">
                <div className="text-xs font-extrabold text-amber-700 dark:text-amber-300">SỐ THIẾT BỊ THỬ NHẬP SAI</div>
                <div className="mt-1 text-2xl font-black text-amber-600 dark:text-amber-400 font-mono-num">
                  {formatNumber(fn.uniqueDevices)}
                </div>
                <div className="text-[11px] font-semibold text-slate-500">Nhận diện theo mã máy &amp; trình duyệt</div>
              </div>
              <div className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 p-4 col-span-2 lg:col-span-1">
                <div className="text-xs font-extrabold text-slate-500">TÊN BỊ GÕ GẦN NHẤT</div>
                <div className="mt-1 text-lg font-black text-slate-900 dark:text-white truncate">
                  {fn.recent[0]?.attemptedName || 'Chưa có'}
                </div>
                <div className="text-[11px] font-semibold text-slate-500 truncate">
                  {fn.recent[0] ? `${fn.recent[0].deviceName} · ${formatRelative(fn.recent[0].ts, now)}` : '—'}
                </div>
              </div>
            </div>

            <div className="rounded-3xl bg-white dark:bg-slate-900 border-2 border-rose-200 dark:border-rose-800/80 overflow-hidden shadow-xs">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600" />
                  <span>Nhật ký nhập sai tên &amp; thiết bị ({fn.recent.length})</span>
                </h2>
                <span className="text-[11px] font-bold text-slate-500">
                  Tự động ghi lại tên đã gõ + tên thiết bị (iPhone, Android, Windows, Zalo...)
                </span>
              </div>
              {fn.recent.length === 0 ? (
                <div className="p-10 text-center text-xs font-bold text-slate-500">
                  Chưa có ai nhập sai tên danh sách thi.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-rose-50/60 dark:bg-rose-950/30 text-[11px] uppercase tracking-wide text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                        <th className="py-3 px-4 font-extrabold">Thời gian</th>
                        <th className="py-3 px-4 font-extrabold">Tên đã gõ</th>
                        <th className="py-3 px-4 font-extrabold">Tên thiết bị &amp; Số lần thử</th>
                        <th className="py-3 px-4 font-extrabold">Lý do bị chặn</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {fn.recent.map((item) => (
                        <tr key={item.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 px-4 whitespace-nowrap font-mono-num text-slate-600 dark:text-slate-300">
                            <div>{formatTime(item.ts)}</div>
                            <div className="text-[10px] text-slate-400">{formatRelative(item.ts, now)}</div>
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            <span className="inline-flex items-center px-2.5 py-1 rounded-xl bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-200 font-black text-xs border border-rose-200 dark:border-rose-800">
                              {item.attemptedName}
                            </span>
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                              <Smartphone className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                              <span>{item.deviceName}</span>
                              <span className="px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 text-[10px] font-black font-mono-num">
                                {item.attemptsByDevice} lần
                              </span>
                            </div>
                            {item.deviceId && (
                              <div className="text-[10px] font-mono text-slate-400 mt-0.5">#{item.deviceId}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300 font-semibold max-w-md">
                            {item.reason}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* TAB: Realtime Activity Events Stream */}
      {stats && activeSubTab === 'events' && (() => {
        const formatEventDetail = (raw: string) =>
          String(raw || '')
            .replace(/Vị trí:\s*dashboard_banner/gi, 'Banner trang chủ')
            .replace(/Vị trí:\s*promo_popup/gi, 'Popup quảng bá')
            .replace(/Vị trí:\s*navbar/gi, 'Thanh trên (Top bar)')
            .replace(/Vị trí:\s*footer/gi, 'Chân trang')
            .replace(/\bdashboard_banner\b/gi, 'Banner trang chủ')
            .replace(/\bpromo_popup\b/gi, 'Popup quảng bá')
            .replace(/\bnavbar\b/gi, 'Thanh trên (Top bar)')
            .replace(/\bmục dashboard\b/gi, 'mục Trang chủ')
            .replace(/\bmục rw\b/gi, 'mục Đọc & Viết')
            .replace(/\bmục listening\b/gi, 'mục Luyện Nghe')
            .replace(/\bmục speaking\b/gi, 'mục Nói với AI')
            .replace(/\bmục study\b/gi, 'mục Tài liệu & Mẹo');

        const eq = eventSearch.trim().toLowerCase();
        const allEvents = stats.recentEvents ?? [];
        const filteredEvents = allEvents.filter((ev) => {
          if (eventTypeFilter !== 'all') {
            if (eventTypeFilter === 'exam' && ev.eventType !== 'exam_start' && ev.eventType !== 'exam_submit') {
              return false;
            } else if (
              eventTypeFilter === 'study_act' &&
              ev.eventType !== 'translate' &&
              ev.eventType !== 'study_tip' &&
              ev.eventType !== 'audio_play'
            ) {
              return false;
            } else if (eventTypeFilter !== 'exam' && eventTypeFilter !== 'study_act' && ev.eventType !== eventTypeFilter) {
              return false;
            }
          }
          const cleanDetail = formatEventDetail(ev.detail);
          if (
            eq &&
            !ev.userName.toLowerCase().includes(eq) &&
            !ev.label.toLowerCase().includes(eq) &&
            !cleanDetail.toLowerCase().includes(eq)
          ) {
            return false;
          }
          return true;
        });

        // Smart grouping: collapse consecutive duplicate events from same user within 60s
        type GroupedEvent = (typeof filteredEvents)[number] & {
          count: number;
          firstTs: number;
          cleanDetail: string;
        };
        const displayEvents: GroupedEvent[] = [];
        for (const ev of filteredEvents) {
          const cleanDetail = formatEventDetail(ev.detail);
          const prev = displayEvents[displayEvents.length - 1];
          if (
            groupSimilarEvents &&
            prev &&
            prev.userName.toLowerCase() === ev.userName.toLowerCase() &&
            prev.eventType === ev.eventType &&
            prev.label === ev.label &&
            prev.cleanDetail === cleanDetail &&
            Math.abs(prev.firstTs - ev.ts) <= 60_000
          ) {
            prev.count += 1;
            prev.firstTs = Math.min(prev.firstTs, ev.ts);
          } else {
            displayEvents.push({ ...ev, count: 1, firstTs: ev.ts, cleanDetail });
          }
        }

        const uniqueActiveUsers = new Set(allEvents.map((e) => e.userName.toLowerCase())).size;
        const studyActionCount = allEvents.filter((e) =>
          ['progress', 'exam_start', 'exam_submit', 'translate', 'study_tip', 'audio_play'].includes(e.eventType)
        ).length;
        const aiEventCount = allEvents.filter((e) => e.eventType === 'ai_call').length;

        const hasEvFilter = Boolean(eq || eventTypeFilter !== 'all');
        const eventMeta = (type: string) => {
          switch (type) {
            case 'join':
              return { label: 'Vào học', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' };
            case 'navigate':
              return { label: 'Chuyển mục', cls: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300' };
            case 'exam_start':
            case 'exam_submit':
              return { label: 'Thi thử', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' };
            case 'progress':
              return { label: 'Tiến độ', cls: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300' };
            case 'ai_call':
              return { label: 'Gọi AI', cls: 'bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300' };
            case 'translate':
              return { label: 'Dịch Việt', cls: 'bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300' };
            case 'study_tip':
              return { label: 'Lời giải & Mẹo', cls: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300' };
            case 'audio_play':
              return { label: 'Nghe Audio', cls: 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300' };
            case 'test_switch':
              return { label: 'Đổi đề', cls: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-300' };
            default:
              return { label: 'Hoạt động', cls: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' };
          }
        };

        return (
          <div className="space-y-4">
            {/* Compact Realtime Summary Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-emerald-200 dark:border-emerald-800 p-3.5">
                <div className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-400">HỌC VIÊN HOẠT ĐỘNG</div>
                <div className="mt-1 text-xl font-black text-slate-900 dark:text-white font-mono-num">
                  {uniqueActiveUsers} <span className="text-xs font-bold text-slate-500">người</span>
                </div>
                <div className="text-[11px] font-semibold text-slate-500">Bấm tên học viên để lọc nhanh</div>
              </div>
              <div className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-indigo-200 dark:border-indigo-800 p-3.5">
                <div className="text-[11px] font-extrabold text-indigo-700 dark:text-indigo-400">TƯƠNG TÁC HỌC BÀI</div>
                <div className="mt-1 text-xl font-black text-slate-900 dark:text-white font-mono-num">
                  {formatNumber(studyActionCount)} <span className="text-xs font-bold text-slate-500">lượt</span>
                </div>
                <div className="text-[11px] font-semibold text-slate-500">Làm bài, dịch, lời giải, nghe audio</div>
              </div>
              <div className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-violet-200 dark:border-violet-800 p-3.5">
                <div className="text-[11px] font-extrabold text-violet-700 dark:text-violet-400">LƯỢT GỌI AI</div>
                <div className="mt-1 text-xl font-black text-slate-900 dark:text-white font-mono-num">
                  {formatNumber(aiEventCount)} <span className="text-xs font-bold text-slate-500">lượt</span>
                </div>
                <div className="text-[11px] font-semibold text-slate-500">Speaking AI &amp; Gia sư câu hỏi</div>
              </div>
            </div>

            <div className="rounded-3xl bg-white dark:bg-slate-900 border-2 border-emerald-200 dark:border-emerald-800 overflow-hidden shadow-xs">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <Zap className="w-4 h-4 text-emerald-600" />
                    <span>Dòng sự kiện học tập Realtime</span>
                    <span className="text-[11px] font-bold text-slate-500">
                      ({displayEvents.length} dòng{displayEvents.length !== filteredEvents.length ? ` · gộp từ ${filteredEvents.length}` : ''})
                    </span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => setGroupSimilarEvents((v) => !v)}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold border transition cursor-pointer ${
                      groupSimilarEvents
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                        : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {groupSimilarEvents ? 'Gộp sự kiện trùng: BẬT' : 'Gộp sự kiện trùng: TẮT'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={eventSearch}
                      onChange={(e) => setEventSearch(e.target.value)}
                      placeholder="Lọc tên học viên, hành động..."
                      className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-emerald-500 w-52"
                    />
                  </div>
                  <div className="inline-flex flex-wrap rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700 text-[11px] font-extrabold">
                    {(
                      [
                        ['all', 'Tất cả'],
                        ['ai_call', 'Gọi AI'],
                        ['study_act', 'Dịch/Mẹo/Nghe'],
                        ['progress', 'Tiến độ'],
                        ['exam', 'Thi thử'],
                        ['navigate', 'Chuyển mục'],
                        ['join', 'Vào học'],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setEventTypeFilter(key)}
                        className={`px-2.5 py-1 rounded-lg cursor-pointer transition ${
                          eventTypeFilter === key
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {hasEvFilter && (
                    <button
                      type="button"
                      onClick={() => {
                        setEventSearch('');
                        setEventTypeFilter('all');
                      }}
                      className="px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-3 h-3" /> Bỏ lọc
                    </button>
                  )}
                </div>
              </div>

              {displayEvents.length === 0 ? (
                <div className="p-10 text-center text-xs font-bold text-slate-500">
                  {allEvents.length === 0
                    ? 'Chưa có sự kiện realtime mới. Khi học viên chuyển mục, làm bài hoặc nộp thi thử, sự kiện sẽ hiện ngay lập tức tại đây!'
                    : 'Không có sự kiện nào khớp bộ lọc hiện tại.'}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/70 text-[10px] uppercase tracking-wide text-slate-500 border-b border-slate-200 dark:border-slate-700">
                        <th className="py-2.5 px-4 font-extrabold">Thời gian</th>
                        <th className="py-2.5 px-4 font-extrabold">Học viên</th>
                        <th className="py-2.5 px-4 font-extrabold">Loại</th>
                        <th className="py-2.5 px-4 font-extrabold">Hành động &amp; Chi tiết</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {displayEvents.map((ev) => {
                        const badge = eventMeta(ev.eventType);
                        return (
                          <tr key={ev.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                            <td className="py-2.5 px-4 whitespace-nowrap font-mono-num text-slate-600 dark:text-slate-300">
                              <div>{formatTime(ev.ts)}</div>
                              <div className="text-[10px] text-slate-400">{formatRelative(ev.ts, now)}</div>
                            </td>
                            <td className="py-2.5 px-4 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setEventSearch(ev.userName)}
                                className="font-black text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer text-left"
                                title={`Bấm để lọc riêng sự kiện của ${ev.userName}`}
                              >
                                {ev.userName}
                              </button>
                            </td>
                            <td className="py-2.5 px-4 whitespace-nowrap">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${badge.cls}`}>
                                {badge.label}
                              </span>
                            </td>
                            <td className="py-2.5 px-4">
                              <div className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 flex-wrap">
                                <span>{ev.label}</span>
                                {ev.count > 1 && (
                                  <span
                                    className="px-1.5 py-0.5 rounded-md text-[10px] font-black bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 font-mono-num"
                                    title={`Bấm liên tiếp ${ev.count} lần trong ${Math.max(1, Math.round((ev.ts - ev.firstTs) / 1000))} giây`}
                                  >
                                    ×{ev.count}
                                  </span>
                                )}
                              </div>
                              {ev.cleanDetail && <div className="text-[11px] text-slate-500">{ev.cleanDetail}</div>}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* TAB: ElevenLabs voice (TTS) usage */}
      {stats && activeSubTab === 'tts' && (() => {
        const q = ttsSearch.trim().toLowerCase();
        const recentTts = stats.tts?.recent ?? [];
        const filteredTts = recentTts.filter((c) => {
          if (ttsStatusFilter === 'ok' && !c.ok) return false;
          if (ttsStatusFilter === 'err' && c.ok) return false;
          if (
            q &&
            !c.userName.toLowerCase().includes(q) &&
            !c.keyLabel.toLowerCase().includes(q) &&
            !c.voice.toLowerCase().includes(q) &&
            !(c.error || '').toLowerCase().includes(q)
          ) {
            return false;
          }
          return true;
        });
        const hasTtsFilter = Boolean(q || ttsStatusFilter !== 'all');
        return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 p-4">
              <div className="text-xs font-extrabold text-slate-500">TỔNG LƯỢT ĐỌC</div>
              <div className="mt-1 text-2xl font-black text-indigo-600 dark:text-indigo-400 font-mono-num">
                {formatNumber(stats.tts?.totalCalls ?? 0)}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 p-4">
              <div className="text-xs font-extrabold text-slate-500">KÝ TỰ ELEVENLABS ĐÃ DÙNG</div>
              <div className="mt-1 text-2xl font-black text-amber-600 dark:text-amber-400 font-mono-num">
                {formatNumber(stats.tts?.totalChars ?? 0)}
              </div>
            </div>
            {(stats.tts?.keys ?? []).map((k) => (
              <div key={k.key} className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 p-4">
                <div className="text-xs font-extrabold text-slate-500 uppercase">{k.key}</div>
                <div className="mt-1 text-sm font-black text-slate-900 dark:text-white font-mono-num">
                  {formatNumber(k.chars)} ký tự
                </div>
                <div className="text-[11px] font-semibold text-slate-500">
                  <span className="text-emerald-600">{k.successCount} OK</span> ·{' '}
                  <span className={k.failCount ? 'text-rose-500' : ''}>{k.failCount} lỗi</span>
                </div>
                {k.lastError && (
                  <div className="mt-1 text-[10px] font-semibold text-rose-600 truncate" title={k.lastError}>
                    {k.lastError}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="rounded-3xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 overflow-hidden shadow-xs">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-indigo-600" />
                <span>Nhật ký gọi giọng đọc ElevenLabs</span>
                <span className="text-[11px] font-bold text-slate-500">
                  ({filteredTts.length}/{recentTts.length})
                </span>
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={ttsSearch}
                    onChange={(e) => setTtsSearch(e.target.value)}
                    placeholder="Lọc tên, key, giọng..."
                    className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500 w-44"
                  />
                </div>
                <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700 text-[11px] font-extrabold">
                  {(
                    [
                      ['all', 'Tất cả'],
                      ['ok', 'OK'],
                      ['err', 'Lỗi'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setTtsStatusFilter(key)}
                      className={`px-2.5 py-1 rounded-lg cursor-pointer transition ${
                        ttsStatusFilter === key
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {hasTtsFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setTtsSearch('');
                      setTtsStatusFilter('all');
                    }}
                    className="px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3 h-3" /> Bỏ lọc
                  </button>
                )}
              </div>
            </div>
            {filteredTts.length === 0 ? (
              <div className="p-10 text-center text-xs font-bold text-slate-500">
                {recentTts.length === 0 ? 'Chưa có lượt đọc nào qua server.' : 'Không có lượt đọc nào khớp bộ lọc.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase tracking-wide text-slate-500 border-b border-slate-200 dark:border-slate-700">
                      <th className="py-3 px-4 font-extrabold">Thời gian</th>
                      <th className="py-3 px-4 font-extrabold">Người dùng</th>
                      <th className="py-3 px-4 font-extrabold">Key / Giọng</th>
                      <th className="py-3 px-4 font-extrabold text-right">Ký tự</th>
                      <th className="py-3 px-4 font-extrabold text-right">Tốc độ</th>
                      <th className="py-3 px-4 font-extrabold">Kết quả</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredTts.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-4 whitespace-nowrap font-mono-num text-slate-600 dark:text-slate-300">
                          <div>{formatTime(c.ts)}</div>
                          <div className="text-[10px] text-slate-400">{formatRelative(c.ts, now)}</div>
                        </td>
                        <td className="py-2.5 px-4 font-black text-slate-900 dark:text-white whitespace-nowrap">{c.userName}</td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <div className="font-bold text-slate-800 dark:text-slate-200">{c.keyLabel}</div>
                          <div className="text-[10px] text-slate-500">
                            {c.voice} · {c.lang.toUpperCase()}
                            {c.fallbackUsed && <span className="text-amber-600 font-bold"> · Fallback</span>}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono-num font-bold">{formatNumber(c.chars)}</td>
                        <td className="py-2.5 px-4 text-right font-mono-num font-bold">{formatNumber(c.latencyMs)} ms</td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          {c.ok ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                              <CheckCircle2 className="w-3 h-3" /> OK
                            </span>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-black bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300"
                              title={c.error}
                            >
                              <XCircle className="w-3 h-3" /> {c.error || 'Lỗi'}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
        );
      })()}

      {/* TAB: API Routing, Key Pool & Quota Test */}
      {activeSubTab === 'quota' && (
        <div className="space-y-4">
          {/* 4-Tier Smart AI Routing Pipeline with Live Telemetry */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border-2 border-indigo-200 dark:border-indigo-800 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-indigo-600" />
                  <span>Phân tầng quản lý API AI (AI Studio → ShopAIKey → Antigravity → Free)</span>
                </h2>
                <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                  Tự động xoay vòng qua 6 key AI Studio, hết hạn mức tự sang ShopAIKey (Tầng 2) → Antigravity (Tầng 3) → 9Router Free (Tầng 4).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold">
                <span className="px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700">
                  {keyPool?.geminiKeys.length ?? 0} key AI Studio
                </span>
                <span
                  className={`px-2.5 py-1 rounded-full border ${
                    keyPool?.shopAiKeyConfigured
                      ? 'bg-cyan-50 dark:bg-cyan-950/50 text-cyan-700 dark:text-cyan-300 border-cyan-200 dark:border-cyan-700'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  ShopAIKey: {keyPool?.shopAiKeyConfigured ? 'Sẵn sàng' : 'Chưa gắn'}
                </span>
                <span
                  className={`px-2.5 py-1 rounded-full border ${
                    keyPool?.routerConfigured
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  9Router: {keyPool?.routerConfigured ? 'Sẵn sàng' : 'Chưa gắn'}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-700">
                  {keyPool?.elevenKeysCount ?? 0} key ElevenLabs
                </span>
              </div>
            </div>

            {keyPool?.routingOrder && (
              <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
                {keyPool.routingOrder.map((step) => {
                  const matchedModels = (stats?.modelStats || []).filter((m) => {
                    if (step.providerKey === 'gemini') return m.provider === 'gemini';
                    if (step.providerKey === 'shopaikey') return m.provider === 'shopaikey';
                    if (step.providerKey === '9router_ag') return m.provider === '9router' && !m.model.includes('free');
                    if (step.providerKey === '9router_free') return m.provider === '9router' && m.model.includes('free');
                    return false;
                  });
                  const okCount = matchedModels.reduce((a, m) => a + m.successCount, 0);
                  const failCount = matchedModels.reduce((a, m) => a + m.failCount, 0);
                  const totalTok = matchedModels.reduce((a, m) => a + m.totalTokens, 0);
                  const weightedLat = matchedModels.reduce((a, m) => a + m.avgLatencyMs * m.successCount, 0);
                  const avgMs = okCount > 0 ? Math.round(weightedLat / okCount) : 0;
                  const lastUsed = matchedModels.reduce((a, m) => Math.max(a, m.lastUsedAt || 0), 0);
                  const lastErr = matchedModels.find((m) => m.lastError)?.lastError || '';
                  const targetLogFilter: 'gemini' | 'shopaikey' | 'router' =
                    step.providerKey === 'gemini'
                      ? 'gemini'
                      : step.providerKey === 'shopaikey'
                      ? 'shopaikey'
                      : 'router';

                  const tierKey = (
                    step.providerKey === 'gemini' ||
                    step.providerKey === 'shopaikey' ||
                    step.providerKey === '9router_ag' ||
                    step.providerKey === '9router_free'
                      ? step.providerKey
                      : step.tier === 1
                      ? 'gemini'
                      : step.tier === 2
                      ? 'shopaikey'
                      : step.tier === 3
                      ? '9router_ag'
                      : '9router_free'
                  ) as 'gemini' | 'shopaikey' | '9router_ag' | '9router_free';
                  const isSelected = selectedApiTier === tierKey;

                  const cardTheme =
                    step.tier === 1
                      ? isSelected
                        ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-600 ring-2 ring-indigo-500/40 shadow-md'
                        : 'bg-indigo-50/50 dark:bg-indigo-950/20 border-indigo-200 dark:border-indigo-800 hover:border-indigo-400'
                      : step.tier === 2
                      ? isSelected
                        ? 'bg-cyan-50 dark:bg-cyan-950/50 border-cyan-600 ring-2 ring-cyan-500/40 shadow-md'
                        : 'bg-cyan-50/50 dark:bg-cyan-950/20 border-cyan-200 dark:border-cyan-800 hover:border-cyan-400'
                      : step.tier === 3
                      ? isSelected
                        ? 'bg-violet-50 dark:bg-violet-950/50 border-violet-600 ring-2 ring-violet-500/40 shadow-md'
                        : 'bg-violet-50/50 dark:bg-violet-950/20 border-violet-200 dark:border-violet-800 hover:border-violet-400'
                      : isSelected
                      ? 'bg-slate-100 dark:bg-slate-800 border-slate-700 ring-2 ring-slate-500/40 shadow-md'
                      : 'bg-slate-50/80 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 hover:border-slate-400';

                  const badgeBg =
                    step.tier === 1
                      ? 'bg-indigo-600'
                      : step.tier === 2
                      ? 'bg-cyan-600'
                      : step.tier === 3
                      ? 'bg-violet-600'
                      : 'bg-slate-700';

                  return (
                    <div
                      key={step.tier}
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        setSelectedApiTier(tierKey);
                        setTierTestModel('');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedApiTier(tierKey);
                          setTierTestModel('');
                        }
                      }}
                      className={`rounded-2xl p-3.5 border-2 flex flex-col justify-between gap-2.5 cursor-pointer transition text-left ${cardTheme}`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className={`w-6 h-6 rounded-lg text-[11px] font-black flex items-center justify-center text-white shrink-0 ${badgeBg}`}>
                              {step.tier}
                            </span>
                            <span className="text-xs font-black text-slate-900 dark:text-white truncate">{step.name}</span>
                          </div>
                          {isSelected ? (
                            <span className="px-1.5 py-0.5 rounded-md text-[9.5px] font-black shrink-0 bg-indigo-600 text-white">
                              Đang mở
                            </span>
                          ) : (
                            <span
                              className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-black shrink-0 ${
                                step.configured !== false
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                                  : 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                              }`}
                            >
                              {step.configured !== false ? (step.keyMask || 'Sẵn sàng') : 'Chưa gắn'}
                            </span>
                          )}
                        </div>

                        <p className="mt-1.5 text-[10.5px] font-mono font-semibold text-slate-600 dark:text-slate-300 leading-snug break-words">
                          {step.detail}
                        </p>
                      </div>

                      <div className="rounded-xl bg-white/85 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700/80 p-2.5 space-y-1 text-[11px]">
                        <div className="flex items-center justify-between font-mono-num">
                          <span className="text-slate-500 font-bold">Lượt gọi:</span>
                          <span className="font-black">
                            <span className="text-emerald-600 dark:text-emerald-400">{okCount} OK</span>
                            <span className="text-slate-400 mx-1">/</span>
                            <span className={failCount > 0 ? 'text-rose-600' : 'text-slate-400'}>{failCount} lỗi</span>
                          </span>
                        </div>
                        <div className="flex items-center justify-between font-mono-num">
                          <span className="text-slate-500 font-bold">Tốc độ TB:</span>
                          <span
                            className={`font-black ${
                              avgMs === 0
                                ? 'text-slate-400'
                                : avgMs <= 2000
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : avgMs <= 4500
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-rose-600'
                            }`}
                          >
                            {avgMs > 0 ? `${formatNumber(avgMs)} ms` : '—'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between font-mono-num">
                          <span className="text-slate-500 font-bold">Token:</span>
                          <span className="font-black text-slate-800 dark:text-slate-100">{formatNumber(totalTok)}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500 font-bold">Gần nhất:</span>
                          <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300">
                            {lastUsed ? formatRelative(lastUsed, now) : 'Chưa gọi'}
                          </span>
                        </div>
                        {lastErr && (
                          <div className="text-[10px] font-semibold text-rose-600 truncate pt-0.5" title={lastErr}>
                            Lỗi: {lastErr}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={tierTesting}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedApiTier(tierKey);
                            setTierTestModel('');
                            void handleRunTierTest(tierKey);
                          }}
                          className="flex-1 py-1.5 px-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-black cursor-pointer transition disabled:opacity-50"
                        >
                          ⚡ Test tầng {step.tier}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setLogProviderFilter(targetLogFilter);
                            setActiveSubTab('logs');
                          }}
                          className="py-1.5 px-2.5 rounded-xl bg-white/90 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-indigo-400 text-[11px] font-extrabold text-indigo-700 dark:text-indigo-300 cursor-pointer transition"
                        >
                          Log →
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Interactive Action Buttons */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleLiveAiTest}
                disabled={liveAiTesting}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {liveAiTesting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                <span>{liveAiTesting ? 'Đang gọi AI...' : 'Test 1 lượt AI thực tế'}</span>
              </button>

              <button
                type="button"
                onClick={handleQuotaTest}
                disabled={quotaLoading}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {quotaLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Gauge className="w-3.5 h-3.5" />}
                <span>{quotaLoading ? 'Đang test hạn mức...' : 'Test hạn mức tất cả Key'}</span>
              </button>

              <button
                type="button"
                onClick={handleLiveTtsTest}
                disabled={liveTtsTesting}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {liveTtsTesting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Volume2 className="w-3.5 h-3.5" />}
                <span>{liveTtsTesting ? 'Đang test giọng...' : 'Test giọng ElevenLabs'}</span>
              </button>

              <button
                type="button"
                onClick={() => handleKeyPoolAction({ action: 'rotate_cursor' })}
                disabled={busyAction !== null || (keyPool?.geminiKeys.length ?? 0) < 2}
                className="px-3 py-2 rounded-xl border-2 border-indigo-200 dark:border-indigo-700 bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Xoay sang Key kế tiếp</span>
              </button>

              <button
                type="button"
                onClick={() => handleKeyPoolAction({ action: 'clear_cooldowns' })}
                disabled={busyAction !== null}
                className="px-3 py-2 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Xóa Cooldown tất cả Key</span>
              </button>
            </div>

            {keyActionNotice && (
              <div
                className={`rounded-2xl px-4 py-2.5 text-xs font-bold border flex items-center justify-between gap-2 ${
                  keyActionNotice.ok
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200'
                    : 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200'
                }`}
              >
                <span>{keyActionNotice.text}</span>
                <button
                  type="button"
                  onClick={() => setKeyActionNotice(null)}
                  className="p-0.5 rounded hover:bg-black/5 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Live AI / TTS Test Results */}
            {(liveAiResult || liveTtsResult) && (
              <div className="grid md:grid-cols-2 gap-3">
                {liveAiResult && (
                  <div
                    className={`rounded-2xl border-2 p-3.5 text-xs ${
                      liveAiResult.ok
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-700'
                        : 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-300 dark:border-rose-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-black">
                      <span className="inline-flex items-center gap-1.5">
                        {liveAiResult.ok ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <XCircle className="w-4 h-4 text-rose-600" />
                        )}
                        <span>Kết quả Test 1 lượt AI thực tế</span>
                      </span>
                      <span className="font-mono-num text-[11px]">{liveAiResult.latencyMs}ms</span>
                    </div>
                    {liveAiResult.ok ? (
                      <div className="mt-1.5 space-y-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        <div>
                          Model: <strong className="text-indigo-700 dark:text-indigo-300">{liveAiResult.modelUsed}</strong>
                          {liveAiResult.keyTag ? ` · ${liveAiResult.keyTag}` : ''} · {formatNumber(liveAiResult.tokens ?? 0)} token ·{' '}
                          {liveAiResult.attemptsCount ?? 1} lượt thử
                        </div>
                        <div className="font-mono bg-white/80 dark:bg-slate-900/70 px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 truncate">
                          {liveAiResult.content}
                        </div>
                      </div>
                    ) : (
                      <div className="mt-1.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                        {liveAiResult.error}
                      </div>
                    )}
                  </div>
                )}

                {liveTtsResult && (
                  <div
                    className={`rounded-2xl border-2 p-3.5 text-xs ${
                      liveTtsResult.ok
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-700'
                        : 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-300 dark:border-rose-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-black">
                      <span className="inline-flex items-center gap-1.5">
                        {liveTtsResult.ok ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <XCircle className="w-4 h-4 text-rose-600" />
                        )}
                        <span>Kết quả Test giọng ElevenLabs</span>
                      </span>
                      <span className="font-mono-num text-[11px]">{liveTtsResult.latencyMs}ms</span>
                    </div>
                    {liveTtsResult.ok ? (
                      <div className="mt-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        Provider: <strong>{liveTtsResult.provider}</strong> ({liveTtsResult.label}) ·{' '}
                        {formatNumber(liveTtsResult.bytes ?? 0)} bytes audio MP3
                        {liveTtsResult.fallbackReason && (
                          <div className="text-amber-700 dark:text-amber-300 mt-0.5">
                            Fallback: {liveTtsResult.fallbackReason}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="mt-1.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                        {liveTtsResult.error}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Selected Tier: Dedicated Test Case Runner */}
          {(() => {
            const tierMeta =
              selectedApiTier === 'gemini'
                ? {
                    num: 1,
                    title: 'Tầng 1 · Google AI Studio (Free)',
                    models: keyPool?.geminiModels || ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-2.5-flash-lite'],
                    logFilter: 'gemini' as const,
                    accent: 'border-indigo-300 dark:border-indigo-700',
                    btnBg: 'bg-indigo-600 hover:bg-indigo-700',
                  }
                : selectedApiTier === 'shopaikey'
                ? {
                    num: 2,
                    title: 'Tầng 2 · ShopAIKey (Gemini nhẹ)',
                    models: keyPool?.shopAiKeyModels || ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite'],
                    logFilter: 'shopaikey' as const,
                    accent: 'border-cyan-300 dark:border-cyan-700',
                    btnBg: 'bg-cyan-600 hover:bg-cyan-700',
                  }
                : selectedApiTier === '9router_ag'
                ? {
                    num: 3,
                    title: 'Tầng 3 · 9Router Antigravity',
                    models: (keyPool?.routerModels || []).filter((m) => !m.includes('free')),
                    logFilter: 'router' as const,
                    accent: 'border-violet-300 dark:border-violet-700',
                    btnBg: 'bg-violet-600 hover:bg-violet-700',
                  }
                : {
                    num: 4,
                    title: 'Tầng 4 · 9Router Free (Cuối cùng)',
                    models: (keyPool?.routerModels || []).filter((m) => m.includes('free')),
                    logFilter: 'router' as const,
                    accent: 'border-slate-300 dark:border-slate-700',
                    btnBg: 'bg-slate-800 hover:bg-slate-900',
                  };
            const currentResult = tierTestResults[selectedApiTier];
            const presets = [
              {
                label: 'KET A2 Ngữ pháp',
                prompt: 'Giải thích thật ngắn (1 câu tiếng Việt): vì sao "phone and book" nghĩa là gọi điện đặt chỗ trước?',
              },
              {
                label: 'Dịch nhanh câu đề',
                prompt: 'Dịch ngắn gọn sang tiếng Việt: "Some people play loud music on campsites so it can be very noisy."',
              },
              {
                label: 'Ping tốc độ (OK)',
                prompt: 'Reply with: OK - Ready',
              },
            ];
            return (
              <div className={`rounded-3xl bg-white dark:bg-slate-900 border-2 ${tierMeta.accent} p-5 space-y-3.5 shadow-xs`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                      <Zap className="w-4 h-4 text-amber-500" />
                      <span>Test Case trực tiếp — {tierMeta.title}</span>
                    </h3>
                    <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                      Gọi thẳng riêng tầng {tierMeta.num} (không tự nhảy sang tầng khác) để đo tốc độ phản hồi (ms), token &amp; chất lượng trả lời thật.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setLogProviderFilter(tierMeta.logFilter);
                      setActiveSubTab('logs');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 text-xs font-extrabold text-indigo-700 dark:text-indigo-300 cursor-pointer"
                  >
                    Xem log tầng {tierMeta.num} →
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-extrabold text-slate-500 mr-1">Mẫu test nhanh:</span>
                  {presets.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setTierTestPrompt(p.prompt)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                        tierTestPrompt === p.prompt
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2">
                  <input
                    type="text"
                    value={tierTestPrompt}
                    onChange={(e) => setTierTestPrompt(e.target.value)}
                    placeholder="Nhập câu hỏi test case cho tầng này..."
                    className="flex-1 px-3.5 py-2 rounded-xl border-2 border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                  />
                  {tierMeta.models.length > 0 && (
                    <select
                      value={tierTestModel}
                      onChange={(e) => setTierTestModel(e.target.value)}
                      className="px-3 py-2 rounded-xl border-2 border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-mono font-bold text-slate-800 dark:text-slate-100 cursor-pointer"
                    >
                      <option value="">Mặc định ({tierMeta.models[0]})</option>
                      {tierMeta.models.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    disabled={tierTesting}
                    onClick={() => handleRunTierTest(selectedApiTier)}
                    className={`px-4 py-2 rounded-xl ${tierMeta.btnBg} text-white text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0`}
                  >
                    {tierTesting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{tierTesting ? `Đang test tầng ${tierMeta.num}...` : `Chạy Test Tầng ${tierMeta.num}`}</span>
                  </button>
                </div>

                {currentResult && (
                  <div
                    className={`rounded-2xl border-2 p-3.5 text-xs space-y-1.5 ${
                      currentResult.ok
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-700'
                        : 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-300 dark:border-rose-700'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 font-black">
                      <span className="inline-flex items-center gap-1.5">
                        {currentResult.ok ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <XCircle className="w-4 h-4 text-rose-600" />
                        )}
                        <span>
                          {currentResult.ok ? 'PASS' : 'FAIL'} · {currentResult.modelUsed || tierMeta.title}
                        </span>
                        {currentResult.keyMask && (
                          <span className="px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-900 font-mono text-[10px] font-bold text-slate-600 dark:text-slate-300">
                            {currentResult.keyMask}
                          </span>
                        )}
                      </span>
                      <div className="flex items-center gap-2 font-mono-num text-[11px]">
                        {currentResult.status ? (
                          <span className="px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-900 text-slate-700 dark:text-slate-200">
                            HTTP {currentResult.status}
                          </span>
                        ) : null}
                        <span className="px-2 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-200 font-black">
                          {formatNumber(currentResult.latencyMs)} ms
                        </span>
                        <span className="text-slate-600 dark:text-slate-300">
                          {formatNumber(currentResult.tokens ?? 0)} token
                        </span>
                      </div>
                    </div>
                    {currentResult.ok ? (
                      <div className="bg-white/90 dark:bg-slate-900/80 px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 text-slate-800 dark:text-slate-100 font-semibold leading-relaxed">
                        {currentResult.content}
                      </div>
                    ) : (
                      <div className="text-rose-700 dark:text-rose-300 font-semibold break-words">
                        {currentResult.error}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Tier 2 Key Manager: ShopAIKey */}
          {selectedApiTier === 'shopaikey' && (
            <div className="rounded-3xl bg-white dark:bg-slate-900 border-2 border-cyan-200 dark:border-cyan-800 p-5 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-cyan-600" />
                    <span>Quản lý Key &amp; Model ShopAIKey (Tầng 2)</span>
                  </h3>
                  <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                    Endpoint: <code className="font-mono text-cyan-700 dark:text-cyan-300">{keyPool?.shopAiKeyBaseUrl || 'Chưa cấu hình'}</code> · Key hiện tại:{' '}
                    <code className="font-mono font-bold text-slate-800 dark:text-slate-100">{keyPool?.shopAiKeyMask || 'Chưa gắn'}</code>{' '}
                    <span className="uppercase px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-black">
                      {keyPool?.shopAiKeySource || 'env'}
                    </span>
                  </p>
                </div>
                {keyPool?.shopAiKeySource === 'admin' && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => handleKeyPoolAction({ action: 'reset_shopaikey' })}
                    className="px-3 py-1.5 rounded-xl border border-rose-300 text-rose-700 hover:bg-rose-50 text-xs font-extrabold cursor-pointer"
                  >
                    Khôi phục ENV Railway
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-extrabold text-slate-500">Chuỗi model đang chạy:</span>
                {(keyPool?.shopAiKeyModels || []).map((m) => (
                  <span
                    key={m}
                    className="px-2.5 py-1 rounded-lg bg-cyan-50 dark:bg-cyan-950/50 border border-cyan-200 dark:border-cyan-800 text-[11px] font-mono font-bold text-cyan-800 dark:text-cyan-200"
                  >
                    {m}
                  </span>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!shopAiKeyInput.trim() && !shopAiModelsInput.trim()) return;
                  void handleKeyPoolAction({
                    action: 'set_shopaikey',
                    apiKey: shopAiKeyInput.trim() || undefined,
                    modelsText: shopAiModelsInput.trim() || undefined,
                  });
                }}
                className="grid sm:grid-cols-2 gap-2.5 bg-slate-50 dark:bg-slate-800/40 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700"
              >
                <input
                  type="text"
                  value={shopAiKeyInput}
                  onChange={(e) => setShopAiKeyInput(e.target.value)}
                  placeholder="Dán ShopAIKey mới (sk-...) nếu muốn đổi nóng..."
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-slate-900 dark:text-white"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={shopAiModelsInput}
                    onChange={(e) => setShopAiModelsInput(e.target.value)}
                    placeholder="Đổi model (vd: gemini-3.1-flash-lite, gemini-3.5-flash-lite)"
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={busyAction === 'set_shopaikey' || (!shopAiKeyInput.trim() && !shopAiModelsInput.trim())}
                    className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-black cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    Lưu Tầng 2
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Tier 3 & 4 Key Manager: 9Router */}
          {(selectedApiTier === '9router_ag' || selectedApiTier === '9router_free') && (
            <div className="rounded-3xl bg-white dark:bg-slate-900 border-2 border-violet-200 dark:border-violet-800 p-5 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-violet-600" />
                    <span>
                      Quản lý Key &amp; Endpoint 9Router ({selectedApiTier === '9router_ag' ? 'Tầng 3 · Antigravity' : 'Tầng 4 · Free'})
                    </span>
                  </h3>
                  <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                    Endpoint: <code className="font-mono text-violet-700 dark:text-violet-300">{keyPool?.routerBaseUrl || '—'}</code> · Key:{' '}
                    <code className="font-mono font-bold text-slate-800 dark:text-slate-100">{keyPool?.routerMask || 'Chưa gắn'}</code>{' '}
                    <span className="uppercase px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-black">
                      {keyPool?.routerSource || 'env'}
                    </span>
                  </p>
                </div>
                {keyPool?.routerSource === 'admin' && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => handleKeyPoolAction({ action: 'reset_router' })}
                    className="px-3 py-1.5 rounded-xl border border-rose-300 text-rose-700 hover:bg-rose-50 text-xs font-extrabold cursor-pointer"
                  >
                    Khôi phục ENV Railway
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-extrabold text-slate-500">Model thuộc tầng này:</span>
                {(keyPool?.routerModels || [])
                  .filter((m) => (selectedApiTier === '9router_ag' ? !m.includes('free') : m.includes('free')))
                  .map((m) => (
                    <span
                      key={m}
                      className="px-2.5 py-1 rounded-lg bg-violet-50 dark:bg-violet-950/50 border border-violet-200 dark:border-violet-800 text-[11px] font-mono font-bold text-violet-800 dark:text-violet-200"
                    >
                      {m}
                    </span>
                  ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!routerKeyInput.trim() && !routerUrlInput.trim()) return;
                  void handleKeyPoolAction({
                    action: 'set_router',
                    apiKey: routerKeyInput.trim() || undefined,
                    baseUrl: routerUrlInput.trim() || undefined,
                  });
                }}
                className="grid sm:grid-cols-2 gap-2.5 bg-slate-50 dark:bg-slate-800/40 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700"
              >
                <input
                  type="text"
                  value={routerKeyInput}
                  onChange={(e) => setRouterKeyInput(e.target.value)}
                  placeholder="Dán 9Router API Key mới nếu cần đổi nóng..."
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-slate-900 dark:text-white"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={routerUrlInput}
                    onChange={(e) => setRouterUrlInput(e.target.value)}
                    placeholder="Endpoint mới (https://.../v1)"
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={busyAction === 'set_router' || (!routerKeyInput.trim() && !routerUrlInput.trim())}
                    className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    Lưu 9Router
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Tier 1 Key Manager: Google AI Studio Key Pool & Add New Key */}
          {selectedApiTier === 'gemini' && (
          <div className="rounded-3xl bg-white dark:bg-slate-900 border-2 border-indigo-200 dark:border-indigo-800 overflow-hidden shadow-xs">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-indigo-600" />
                <span>Kho Key Google AI Studio ({keyPool?.geminiKeys.length ?? 0} key xoay vòng)</span>
              </h3>
              <button
                type="button"
                onClick={() => loadKeyPool(false)}
                disabled={keyPoolLoading}
                className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-[11px] font-extrabold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${keyPoolLoading ? 'animate-spin' : ''}`} />
                <span>Cập nhật kho key</span>
              </button>
            </div>

            {/* Add Key Form */}
            <form
              onSubmit={handleAddGeminiKeys}
              className="p-4 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
            >
              <input
                type="text"
                value={newKeysText}
                onChange={(e) => setNewKeysText(e.target.value)}
                placeholder="Dán 1 hoặc nhiều key Google AI Studio (AIzaSy..., cách nhau bằng dấu phẩy)..."
                className="flex-1 px-3.5 py-2 rounded-xl border-2 border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                disabled={busyAction === 'add_gemini' || !newKeysText.trim()}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
              >
                {busyAction === 'add_gemini' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                <span>Gắn Key AI Studio</span>
              </button>
            </form>

            {(keyPool?.geminiKeys.length ?? 0) === 0 ? (
              <div className="p-8 text-center text-xs font-bold text-slate-500">
                Chưa có key Google AI Studio nào. Hãy dán key <code className="text-indigo-600">AIza...</code> ở ô trên để kích hoạt ngay!
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase tracking-wide text-slate-500 border-b border-slate-200 dark:border-slate-700">
                      <th className="py-2.5 px-4 font-extrabold">Key #</th>
                      <th className="py-2.5 px-4 font-extrabold">Mã Key &amp; Nguồn</th>
                      <th className="py-2.5 px-4 font-extrabold">Trạng thái</th>
                      <th className="py-2.5 px-4 font-extrabold text-right">OK / Lỗi</th>
                      <th className="py-2.5 px-4 font-extrabold text-right">Token</th>
                      <th className="py-2.5 px-4 font-extrabold text-right">Tốc độ TB</th>
                      <th className="py-2.5 px-4 font-extrabold">Model / Lỗi gần nhất</th>
                      <th className="py-2.5 px-4 font-extrabold text-right">Gỡ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {keyPool?.geminiKeys.map((k) => {
                      const isNext = k.index - 1 === keyPool.nextCursorIndex;
                      return (
                        <tr key={`${k.index}-${k.mask}`} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 px-4 whitespace-nowrap font-black text-slate-900 dark:text-white">
                            <span>Key #{k.index}</span>
                            {isNext && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded-md text-[10px] font-black bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                                Kế tiếp
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            <span className="font-mono font-bold text-slate-700 dark:text-slate-200">{k.mask}</span>
                            <span
                              className={`ml-2 px-1.5 py-0.5 rounded text-[10px] font-black uppercase ${
                                k.source === 'admin'
                                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                              }`}
                            >
                              {k.source}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            {k.cooldownSec > 0 ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-black bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                                <Clock className="w-3 h-3" /> Nghỉ {k.cooldownSec}s
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                                <CheckCircle2 className="w-3 h-3" /> Sẵn sàng
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap font-mono-num">
                            <span className="font-black text-emerald-600 dark:text-emerald-400">{k.okCount}</span>
                            <span className="text-slate-400 mx-1">/</span>
                            <span className={`font-bold ${k.failCount > 0 ? 'text-rose-500' : 'text-slate-400'}`}>
                              {k.failCount}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap font-mono-num font-bold">
                            {formatNumber(k.tokens)}
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap font-mono-num font-bold">
                            {k.avgLatencyMs > 0 ? `${formatNumber(k.avgLatencyMs)} ms` : '—'}
                          </td>
                          <td className="py-2.5 px-4 max-w-[220px]">
                            {k.lastError ? (
                              <div className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 truncate" title={k.lastError}>
                                {k.lastError}
                              </div>
                            ) : k.lastModel ? (
                              <div className="text-[11px] font-bold text-slate-700 dark:text-slate-300 truncate">
                                {k.lastModel}
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">Chưa gọi</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            {k.removable ? (
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => handleKeyPoolAction({ action: 'remove_gemini', mask: k.mask })}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                                title="Gỡ key gắn từ Admin"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <span className="text-[10px] font-bold text-slate-400">ENV</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          )}

          {quotaError && (
            <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border-2 border-rose-300 p-4 text-xs font-bold text-rose-800 dark:text-rose-200">
              {quotaError}
            </div>
          )}

          {quota && (
            <div className="space-y-4">
              <div className="text-[11px] font-bold text-slate-500">Kết quả test hạn mức lúc {formatTime(quota.testedAt)}</div>
              {([
                ['ElevenLabs (giọng đọc)', quota.elevenlabs],
                ['Google AI Studio (Gemini)', quota.gemini],
                ['9Router (dự phòng)', quota.router],
              ] as [string, QuotaTestItem[]][]).map(([title, items]) => (
                <div key={title}>
                  <h3 className="text-xs font-black text-slate-700 dark:text-slate-200 mb-2">{title}</h3>
                  {items.length === 0 ? (
                    <div className="text-xs font-semibold text-slate-500">Chưa cấu hình key trên server.</div>
                  ) : (
                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {items.map((it) => {
                        const pct = it.limit ? Math.min(100, Math.round(((it.used ?? 0) / it.limit) * 100)) : 0;
                        const bad = !it.ok;
                        return (
                          <div
                            key={it.label}
                            className={`rounded-2xl border-2 p-4 bg-white dark:bg-slate-900 ${
                              bad ? 'border-rose-300 dark:border-rose-800' : 'border-emerald-300 dark:border-emerald-800'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="font-black text-sm text-slate-900 dark:text-white">{it.label}</div>
                              {bad ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-black bg-rose-100 text-rose-800">
                                  <XCircle className="w-3 h-3" /> {it.exhausted ? 'Hết hạn mức' : `Lỗi ${it.status || ''}`}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-black bg-emerald-100 text-emerald-800">
                                  <CheckCircle2 className="w-3 h-3" /> Còn dùng được
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                              key {it.key}
                              {it.model ? ` · ${it.model}` : ''} · {it.latencyMs}ms
                            </div>
                            {it.limit ? (
                              <div className="mt-3">
                                <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${pct >= 90 ? 'bg-rose-500' : pct >= 70 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <div className="mt-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 font-mono-num">
                                  Còn {formatNumber(it.remaining ?? 0)} / {formatNumber(it.limit)} ký tự ({100 - pct}%)
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  Gói {it.tier || '?'}
                                  {it.resetAt ? ` · reset ${new Date(it.resetAt).toLocaleDateString('vi-VN')}` : ''}
                                </div>
                              </div>
                            ) : null}
                            {bad && it.error && (
                              <div className="mt-2 text-[10px] font-semibold text-rose-600 line-clamp-3" title={it.error}>
                                {it.error}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 1: Active & Past Sessions (Cookie-based + Smart Expandable Analytics) */}
      {stats && activeSubTab === 'sessions' && (() => {
        const q = sessionSearch.trim().toLowerCase();
        const filteredSessions = stats.sessions
          .filter((s) => {
            if (sessionFilter === 'online' && !s.online) return false;
            if (sessionFilter === 'offline' && s.online) return false;
            if (sessionDeviceFilter !== 'all' && s.device !== sessionDeviceFilter) return false;
            if (sessionAiFilter === 'has_ai' && (s.aiCalls || 0) <= 0) return false;
            if (sessionAiFilter === 'no_ai' && (s.aiCalls || 0) > 0) return false;
            if (sessionTabFilter !== 'all') {
              const top = getSessionTopTab(s);
              const matchCurrent = (s.currentTab || 'dashboard') === sessionTabFilter;
              const matchTop = top?.tab === sessionTabFilter;
              if (!matchCurrent && !matchTop) return false;
            }
            if (q && !s.name.toLowerCase().includes(q) && !s.id.toLowerCase().includes(q)) return false;
            return true;
          })
          .sort((a, b) => {
            if (sessionSort === 'active') {
              const diff = (b.activeSeconds || 0) - (a.activeSeconds || 0);
              return diff !== 0 ? diff : a.id.localeCompare(b.id);
            }
            if (sessionSort === 'ai') {
              const diff = (b.aiCalls || 0) - (a.aiCalls || 0);
              return diff !== 0 ? diff : (b.totalTokens || 0) - (a.totalTokens || 0) || a.id.localeCompare(b.id);
            }
            if (sessionSort === 'tokens') {
              const diff = (b.totalTokens || 0) - (a.totalTokens || 0);
              return diff !== 0 ? diff : a.id.localeCompare(b.id);
            }
            if (sessionSort === 'name') {
              return a.name.localeCompare(b.name, 'vi') || a.id.localeCompare(b.id);
            }
            // Stable default sort: Online users stay fixed by startedAt (never jump on heartbeat!)
            if (a.online !== b.online) return a.online ? -1 : 1;
            if (a.online && b.online) {
              const diff = (b.startedAt || 0) - (a.startedAt || 0);
              return diff !== 0 ? diff : a.id.localeCompare(b.id);
            }
            const diff = (b.lastSeenAt || 0) - (a.lastSeenAt || 0);
            return diff !== 0 ? diff : a.id.localeCompare(b.id);
          });

        // Smart class-wide insights
        const studySessions = stats.sessions.filter((s) => (s.currentTab || '') !== 'admin');
        const mostStudious = [...(studySessions.length ? studySessions : stats.sessions)].sort(
          (a, b) => (b.activeSeconds || 0) - (a.activeSeconds || 0)
        )[0];
        const mostAiUser = [...stats.sessions].sort((a, b) => (b.aiCalls || 0) - (a.aiCalls || 0))[0];
        const globalTabTotals: Record<string, number> = {};
        for (const s of stats.sessions) {
          for (const item of getSessionTabBreakdown(s)) {
            if (item.tab === 'admin') continue;
            globalTabTotals[item.tab] = (globalTabTotals[item.tab] || 0) + item.sec;
          }
        }
        const topGlobalTabEntry = Object.entries(globalTabTotals).sort((a, b) => b[1] - a[1])[0];
        const mobileCount = stats.sessions.filter((s) => s.device === 'Mobile').length;
        const desktopCount = Math.max(0, stats.sessions.length - mobileCount);
        const hasSessionFilter = Boolean(
          q ||
            sessionFilter !== 'all' ||
            sessionTabFilter !== 'all' ||
            sessionDeviceFilter !== 'all' ||
            sessionAiFilter !== 'all'
        );

        return (
        <div className="space-y-4">
          {/* Smart Overview Insights */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-emerald-200 dark:border-emerald-800 p-3.5">
              <div className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5" /> CHĂM HỌC NHẤT
              </div>
              <div className="mt-1 text-sm font-black text-slate-900 dark:text-white truncate">
                {mostStudious && mostStudious.activeSeconds > 0 ? mostStudious.name : 'Chưa có'}
              </div>
              <div className="text-[11px] font-semibold text-slate-500">
                {mostStudious && mostStudious.activeSeconds > 0
                  ? `Hoạt động ${formatDuration(mostStudious.activeSeconds)}`
                  : 'Đang theo dõi thời gian học'}
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-indigo-200 dark:border-indigo-800 p-3.5">
              <div className="text-[11px] font-extrabold text-indigo-700 dark:text-indigo-400 flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5" /> MỤC HỌC NHIỀU NHẤT
              </div>
              <div className="mt-1 text-sm font-black text-slate-900 dark:text-white truncate">
                {topGlobalTabEntry ? TAB_LABELS[topGlobalTabEntry[0]] || topGlobalTabEntry[0] : 'Chưa có'}
              </div>
              <div className="text-[11px] font-semibold text-slate-500">
                {topGlobalTabEntry ? `Tổng ${formatDuration(topGlobalTabEntry[1])} toàn lớp` : 'Đang tổng hợp theo mục'}
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-violet-200 dark:border-violet-800 p-3.5">
              <div className="text-[11px] font-extrabold text-violet-700 dark:text-violet-400 flex items-center gap-1.5">
                <Bot className="w-3.5 h-3.5" /> GỌI AI NHIỀU NHẤT
              </div>
              <div className="mt-1 text-sm font-black text-slate-900 dark:text-white truncate">
                {mostAiUser && mostAiUser.aiCalls > 0 ? mostAiUser.name : 'Chưa có'}
              </div>
              <div className="text-[11px] font-semibold text-slate-500">
                {mostAiUser && mostAiUser.aiCalls > 0
                  ? `${mostAiUser.aiCalls} lượt · ${formatNumber(mostAiUser.totalTokens)} token`
                  : 'Chưa có lượt gọi AI'}
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 p-3.5">
              <div className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-sky-500" /> THIẾT BỊ TRUY CẬP
              </div>
              <div className="mt-1 text-sm font-black text-slate-900 dark:text-white font-mono-num">
                {mobileCount} Mobile · {desktopCount} Desktop
              </div>
              <div className="text-[11px] font-semibold text-slate-500">
                Bấm từng dòng để xổ chi tiết học
              </div>
            </div>
          </div>

          <div className="rounded-3xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 overflow-hidden shadow-xs">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-indigo-600" />
                  <span>Danh sách học viên &amp; Cookie phiên học</span>
                  <span className="text-[11px] font-bold text-slate-500">
                    ({filteredSessions.length}/{stats.sessions.length})
                  </span>
                </h2>
                <div className="flex items-center gap-2">
                  <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700 text-[11px] font-extrabold">
                    {(
                      [
                        ['all', `Tất cả (${stats.sessions.length})`],
                        ['online', `Online (${stats.summary.onlineCount})`],
                        ['offline', `Offline (${Math.max(0, stats.sessions.length - stats.summary.onlineCount)})`],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setSessionFilter(key)}
                        className={`px-2.5 py-1 rounded-lg cursor-pointer transition ${
                          sessionFilter === key
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleExportSessionsCsv(filteredSessions)}
                    disabled={filteredSessions.length === 0}
                    className="px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    title="Tải danh sách học viên ra file Excel/CSV"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Xuất CSV</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={sessionSearch}
                    onChange={(e) => setSessionSearch(e.target.value)}
                    placeholder="Tìm tên hoặc #id..."
                    className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500 w-40"
                  />
                </div>
                <select
                  value={sessionTabFilter}
                  onChange={(e) => setSessionTabFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
                >
                  <option value="all">Tất cả mục học</option>
                  {Object.entries(TAB_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
                <select
                  value={sessionDeviceFilter}
                  onChange={(e) => setSessionDeviceFilter(e.target.value as 'all' | 'Mobile' | 'Desktop')}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
                >
                  <option value="all">Tất cả thiết bị</option>
                  <option value="Mobile">Mobile</option>
                  <option value="Desktop">Desktop</option>
                </select>
                <select
                  value={sessionAiFilter}
                  onChange={(e) => setSessionAiFilter(e.target.value as 'all' | 'has_ai' | 'no_ai')}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
                >
                  <option value="all">Lượt AI: Tất cả</option>
                  <option value="has_ai">Có gọi AI</option>
                  <option value="no_ai">Chưa gọi AI</option>
                </select>
                <select
                  value={sessionSort}
                  onChange={(e) => setSessionSort(e.target.value as 'stable' | 'active' | 'ai' | 'tokens' | 'name')}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
                >
                  <option value="stable">Sắp xếp: Ổn định (không nhảy)</option>
                  <option value="active">Sắp xếp: Học lâu nhất</option>
                  <option value="ai">Sắp xếp: Gọi AI nhiều nhất</option>
                  <option value="tokens">Sắp xếp: Tốn Token nhất</option>
                  <option value="name">Sắp xếp: Tên A → Z</option>
                </select>
                {hasSessionFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setSessionSearch('');
                      setSessionFilter('all');
                      setSessionTabFilter('all');
                      setSessionDeviceFilter('all');
                      setSessionAiFilter('all');
                    }}
                    className="px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3 h-3" /> Bỏ lọc
                  </button>
                )}
              </div>
            </div>

            {filteredSessions.length === 0 ? (
              <div className="p-10 text-center text-xs font-bold text-slate-500">
                {stats.sessions.length === 0
                  ? 'Chưa có ai nhập tên vào làm bài. Khi có học viên vào web nhập tên, phiên cookie sẽ hiện ngay tại đây!'
                  : 'Không tìm thấy phiên học nào khớp bộ lọc hiện tại.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/70 text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                      <th className="py-2.5 px-3 font-extrabold">Trạng thái</th>
                      <th className="py-2.5 px-3 font-extrabold">Học viên &amp; Thiết bị</th>
                      <th className="py-2.5 px-3 font-extrabold">Mục đang / nhiều nhất</th>
                      <th className="py-2.5 px-3 font-extrabold">Thời gian</th>
                      <th className="py-2.5 px-3 font-extrabold">Off bao lâu</th>
                      <th className="py-2.5 px-3 font-extrabold">Nhập sai tên</th>
                      <th className="py-2.5 px-3 font-extrabold text-right">AI &amp; Token</th>
                      <th className="py-2.5 px-3 font-extrabold">AI gần nhất</th>
                      <th className="py-2.5 px-3 font-extrabold text-right">Quản lý</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredSessions.map((s) => {
                      const isExpanded = expandedSessionId === s.id;
                      const breakdown = getSessionTabBreakdown(s);
                      const topTab = getSessionTopTab(s);
                      const studentCalls = stats.recentCalls
                        .filter((c) => c.sessionId === s.id || c.userName.toLowerCase() === s.name.toLowerCase())
                        .slice(0, 5);
                      const startClock = s.startedAt
                        ? new Date(s.startedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
                        : '';

                      return (
                        <Fragment key={s.id}>
                          <tr
                            onClick={() => setExpandedSessionId(isExpanded ? null : s.id)}
                            className={`cursor-pointer transition ${
                              isExpanded
                                ? 'bg-indigo-50/70 dark:bg-indigo-950/30'
                                : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                            }`}
                          >
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <div className="flex items-center gap-1">
                                {isExpanded ? (
                                  <ChevronDown className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                )}
                                {s.online ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                    Đang làm
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                                    <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                                    Offline
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 max-w-[230px]">
                              <div className="font-black text-slate-900 dark:text-white text-[13px] truncate" title={s.name}>
                                {s.name}
                              </div>
                              <div
                                className="text-[10px] font-semibold text-slate-600 dark:text-slate-300 truncate flex items-center gap-1"
                                title={formatDeviceLabel(s.deviceName, s.device)}
                              >
                                <Smartphone className="w-3 h-3 text-indigo-500 shrink-0" />
                                <span className="truncate">{formatDeviceLabel(s.deviceName, s.device)}</span>
                              </div>
                              {s.ipGeo?.areaRef && (
                                <div
                                  className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 truncate flex items-center gap-1"
                                  title={`Tham khảo theo IP (${s.ipGeo.ip || ''}): ${s.ipGeo.areaRef} · ${s.ipGeo.isp || ''} (${s.ipGeo.isMobileNet ? '4G/5G' : 'WiFi/Cáp quang'})${s.ipGeo.lat && s.ipGeo.lon ? ` · ${s.ipGeo.lat}, ${s.ipGeo.lon}` : ''}`}
                                >
                                  <MapPin className="w-2.5 h-2.5 text-emerald-500 shrink-0" />
                                  <span className="truncate">
                                    {s.ipGeo.areaRef}
                                    {s.ipGeo.isp ? ` · ${s.ipGeo.isp}` : ''}
                                  </span>
                                </div>
                              )}
                              <div className="text-[10px] font-mono text-slate-400 whitespace-nowrap">
                                #{s.id.slice(0, 6)} · {startClock}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <div className="flex flex-col items-start gap-0.5">
                                <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold text-[10px]">
                                  {TAB_LABELS[s.currentTab] || s.currentTab || 'Trang chủ'}
                                </span>
                                {topTab && topTab.sec > 0 && topTab.tab !== 'admin' && (
                                  <span className="text-[10px] font-bold text-amber-700 dark:text-amber-400">
                                    ★ {TAB_LABELS[topTab.tab] || topTab.tab} ({formatDuration(topTab.sec)})
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <div className="font-black text-slate-900 dark:text-white inline-flex items-center gap-1 font-mono-num">
                                <Clock className="w-3 h-3 text-indigo-500" />
                                <span>{formatDuration(Math.max(s.activeSeconds, s.wallDurationSec))}</span>
                              </div>
                              {s.activeSeconds > 0 && s.wallDurationSec > s.activeSeconds + 30 && (
                                <div className="text-[10px] text-slate-500">
                                  HĐ: {formatDuration(s.activeSeconds)}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              {s.online ? (
                                <span className="text-[11px] font-extrabold text-emerald-600 dark:text-emerald-400">
                                  Đang online
                                </span>
                              ) : (
                                <div>
                                  <div className="font-black text-slate-700 dark:text-slate-200 text-[11px] font-mono-num">
                                    {formatDuration(Math.max(0, Math.floor((now - (s.endedAt || s.lastSeenAt || now)) / 1000)))}
                                  </div>
                                  <div className="text-[10px] font-mono text-slate-400">
                                    lúc{' '}
                                    {new Date(s.endedAt || s.lastSeenAt).toLocaleTimeString('vi-VN', {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </div>
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 max-w-[180px]">
                              {(s.failedNameCount ?? 0) > 0 ? (
                                <div className="space-y-0.5">
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300 font-mono-num">
                                    {s.failedNameCount} lần
                                  </span>
                                  {s.failedNamesList && s.failedNamesList.length > 0 && (
                                    <div
                                      className="text-[10px] font-bold text-rose-700 dark:text-rose-300 truncate"
                                      title={s.failedNamesList.join(', ')}
                                    >
                                      {s.failedNamesList.join(', ')}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-[11px] font-bold text-slate-400">0</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap font-mono-num">
                              <div className="font-black text-slate-900 dark:text-white">
                                <span className="text-indigo-600 dark:text-indigo-400">{s.aiCalls}</span>
                                <span className="text-[10px] text-slate-400 font-bold ml-0.5">AI</span>
                                <span className="text-slate-300 mx-1">·</span>
                                <span>{formatNumber(s.totalTokens)}</span>
                                <span className="text-[10px] text-slate-400 font-bold ml-0.5">tk</span>
                              </div>
                              {(s.ttsCalls ?? 0) > 0 ? (
                                <div className="text-[10px] text-amber-600 dark:text-amber-400 font-bold">
                                  {s.ttsCalls} đọc · {formatNumber(s.ttsChars ?? 0)} kt
                                </div>
                              ) : s.totalTokens > 0 ? (
                                <div className="text-[10px] text-slate-500">
                                  In {formatNumber(s.promptTokens)} / Out {formatNumber(s.completionTokens)}
                                </div>
                              ) : null}
                            </td>
                            <td className="py-2.5 px-3 max-w-[160px]">
                              {s.lastModelUsed ? (
                                <div>
                                  <div className="font-bold text-slate-800 dark:text-slate-200 truncate text-[11px]" title={s.lastModelUsed}>
                                    {s.lastModelUsed}
                                  </div>
                                  <div className="text-[10px] text-slate-500">{formatRelative(s.lastAiAt, now)}</div>
                                </div>
                              ) : (
                                <span className="text-slate-400 text-[11px]">Chưa gọi</span>
                              )}
                            </td>
                            <td
                              className="py-2.5 px-3 text-right whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center gap-0.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setExpandedSessionId(s.id);
                                    setRenamingSessionId(s.id);
                                    setRenameDraft(s.name);
                                  }}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 cursor-pointer"
                                  title="Đổi tên học viên này"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={busyAction === s.id}
                                  onClick={() => handleDeleteSession(s.id, s.name)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                                  title="Xóa phiên cookie này"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>

                          {/* Expanded Smart Student Detail Drawer */}
                          {isExpanded && (
                            <tr className="bg-slate-50/90 dark:bg-slate-900/80">
                              <td colSpan={10} className="p-4 sm:p-5 border-t border-indigo-200/70 dark:border-indigo-800/70">
                                <div className="grid lg:grid-cols-2 gap-4">
                                  {/* Left: Per-Tab Study Time Breakdown */}
                                  <div className="rounded-2xl bg-white dark:bg-slate-950/60 border border-slate-200 dark:border-slate-700 p-4 space-y-3">
                                    <div className="flex items-center justify-between gap-2">
                                      <h4 className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                                        <Flame className="w-3.5 h-3.5 text-amber-500" />
                                        <span>Phân bổ thời gian học theo từng mục</span>
                                      </h4>
                                      {topTab && (
                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                                          Học nhiều nhất: {TAB_LABELS[topTab.tab] || topTab.tab} ({topTab.pct}%)
                                        </span>
                                      )}
                                    </div>

                                    {breakdown.length === 0 ? (
                                      <p className="text-[11px] font-semibold text-slate-500">
                                        Mới vào trang — hệ thống sẽ tự ghi nhận thời gian theo từng mục sau mỗi 15 giây học.
                                      </p>
                                    ) : (
                                      <div className="space-y-2.5">
                                        {breakdown.map((item, idx) => (
                                          <div key={item.tab} className="space-y-1">
                                            <div className="flex items-center justify-between text-[11px] font-bold">
                                              <span className="text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                                                {idx === 0 && <Trophy className="w-3 h-3 text-amber-500" />}
                                                <span>{TAB_LABELS[item.tab] || item.tab}</span>
                                              </span>
                                              <span className="font-mono-num text-slate-600 dark:text-slate-300">
                                                {formatDuration(item.sec)} ({item.pct}%)
                                              </span>
                                            </div>
                                            <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                                              <div
                                                className={`h-full rounded-full ${TAB_COLORS[item.tab] || 'bg-indigo-500'}`}
                                                style={{ width: `${Math.max(4, item.pct)}%` }}
                                              />
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    )}

                                    {/* Inline Admin Rename Control */}
                                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                                      {renamingSessionId === s.id ? (
                                        <>
                                          <input
                                            type="text"
                                            value={renameDraft}
                                            onChange={(e) => setRenameDraft(e.target.value)}
                                            placeholder="Nhập tên mới chuẩn..."
                                            className="flex-1 min-w-[160px] px-3 py-1.5 rounded-xl border border-indigo-400 bg-slate-50 dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white focus:outline-none"
                                          />
                                          <button
                                            type="button"
                                            disabled={busyAction === `rename-${s.id}` || !renameDraft.trim()}
                                            onClick={() => handleAdminRenameSession(s.id)}
                                            className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-black cursor-pointer disabled:opacity-50"
                                          >
                                            Lưu tên
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setRenamingSessionId(null)}
                                            className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-bold cursor-pointer"
                                          >
                                            Hủy
                                          </button>
                                        </>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setRenamingSessionId(s.id);
                                            setRenameDraft(s.name);
                                          }}
                                          className="px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 text-[11px] font-extrabold inline-flex items-center gap-1.5 hover:bg-indigo-100 cursor-pointer"
                                        >
                                          <Pencil className="w-3 h-3" />
                                          <span>Đổi tên hiển thị của thiết bị này</span>
                                        </button>
                                      )}
                                    </div>

                                    {s.ipGeo && (s.ipGeo.areaRef || s.ipGeo.isp) && (
                                      <div className="pt-2 border-t border-emerald-200/70 dark:border-emerald-800/60 space-y-1.5">
                                        <div className="flex items-center justify-between gap-2">
                                          <div className="text-[11px] font-black text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                                            <MapPin className="w-3.5 h-3.5 shrink-0" />
                                            <span>Mạng &amp; Khu vực tham khảo (theo IP)</span>
                                          </div>
                                          {s.ipGeo.lat && s.ipGeo.lon && (
                                            <a
                                              href={`https://www.google.com/maps?q=${s.ipGeo.lat},${s.ipGeo.lon}`}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className="text-[10.5px] font-extrabold text-indigo-600 dark:text-indigo-400 hover:underline"
                                            >
                                              Xem vùng trên Maps ↗
                                            </a>
                                          )}
                                        </div>
                                        <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 px-3 py-2 text-[11px] space-y-1">
                                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-bold text-slate-800 dark:text-slate-100">
                                            <span>Khu vực: <strong>{s.ipGeo.areaRef || s.ipGeo.city || '—'}</strong></span>
                                            <span>·</span>
                                            <span>Nhà mạng: <strong>{s.ipGeo.isp || '—'}</strong> ({s.ipGeo.isMobileNet ? '4G/5G' : 'WiFi / Cáp quang'})</span>
                                          </div>
                                          <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                                            IP: {s.ipGeo.ip || '—'}
                                            {s.ipGeo.lat && s.ipGeo.lon ? ` · Tọa độ trạm: ${s.ipGeo.lat}, ${s.ipGeo.lon}` : ''}
                                          </div>
                                          <div className="text-[10px] italic text-slate-400">
                                            * Tọa độ ước tính theo trạm IP nhà mạng, chỉ mang tính tham khảo khu vực.
                                          </div>
                                        </div>
                                      </div>
                                    )}

                                    {s.failedNameAttempts && s.failedNameAttempts.length > 0 && (
                                      <div className="pt-2 border-t border-rose-200/70 dark:border-rose-800/60 space-y-1.5">
                                        <div className="text-[11px] font-black text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                          <span>Chi tiết nhập sai tên ({s.failedNameCount} lần)</span>
                                        </div>
                                        <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                                          {s.failedNameAttempts.map((fa) => (
                                            <div
                                              key={fa.id}
                                              className="rounded-lg bg-rose-50/80 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 px-2.5 py-1.5 text-[11px] flex flex-wrap items-center justify-between gap-1.5"
                                            >
                                              <div className="min-w-0">
                                                <span className="font-black text-rose-800 dark:text-rose-200 mr-1.5">
                                                  “{fa.attemptedName}”
                                                </span>
                                                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                                                  {fa.deviceName}
                                                </span>
                                              </div>
                                              <span className="text-[10px] font-mono text-slate-400 shrink-0">
                                                {formatTime(fa.ts)}
                                              </span>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    )}
                                  </div>

                                  {/* Right: Student's Recent Realtime Events & AI Calls */}
                                  <div className="rounded-2xl bg-white dark:bg-slate-950/60 border border-slate-200 dark:border-slate-700 p-4 space-y-3">
                                    {(() => {
                                      const studentEvents = (stats.recentEvents ?? [])
                                        .filter((ev) => ev.sessionId === s.id || ev.userName.toLowerCase() === s.name.toLowerCase())
                                        .slice(0, 4);
                                      return (
                                        <div className="space-y-1.5">
                                          <div className="flex items-center justify-between gap-2">
                                            <h4 className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                                              <Zap className="w-3.5 h-3.5 text-emerald-600" />
                                              <span>Hoạt động Realtime gần nhất</span>
                                            </h4>
                                            {studentEvents.length > 0 && (
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setEventSearch(s.name);
                                                  setActiveSubTab('events');
                                                }}
                                                className="text-[11px] font-extrabold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                                              >
                                                Xem tất cả →
                                              </button>
                                            )}
                                          </div>
                                          {studentEvents.length === 0 ? (
                                            <p className="text-[11px] font-semibold text-slate-500">
                                              Đang chờ sự kiện mới (chuyển mục, làm câu hỏi, thi thử...).
                                            </p>
                                          ) : (
                                            <div className="space-y-1">
                                              {studentEvents.map((ev) => (
                                                <div
                                                  key={ev.id}
                                                  className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-800/50 text-[11px]"
                                                >
                                                  <div className="min-w-0">
                                                    <span className="font-bold text-slate-800 dark:text-slate-100">{ev.label}</span>
                                                    {ev.detail && <span className="text-slate-500"> · {ev.detail}</span>}
                                                  </div>
                                                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                                                    {formatRelative(ev.ts, now)}
                                                  </span>
                                                </div>
                                              ))}
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })()}

                                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                                      <div className="flex items-center justify-between gap-2">
                                        <h4 className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                                          <Activity className="w-3.5 h-3.5 text-indigo-600" />
                                          <span>Lịch sử gọi AI gần nhất của {s.name}</span>
                                        </h4>
                                        {studentCalls.length > 0 && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setLogSearch(s.name);
                                              setActiveSubTab('logs');
                                            }}
                                            className="text-[11px] font-extrabold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                                          >
                                            Xem tất cả log →
                                          </button>
                                        )}
                                      </div>

                                      {studentCalls.length === 0 ? (
                                        <p className="text-[11px] font-semibold text-slate-500">
                                          Học viên này chưa gọi AI lần nào (chỉ mới làm bài hoặc đọc tài liệu).
                                        </p>
                                      ) : (
                                        <div className="space-y-1.5">
                                          {studentCalls.map((c) => (
                                            <div
                                              key={c.id}
                                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 text-[11px]"
                                            >
                                              <div className="min-w-0">
                                                <div className="font-bold text-slate-800 dark:text-slate-200 truncate">
                                                  {c.feature} · <span className="text-indigo-600 dark:text-indigo-400">{c.modelUsed}</span>
                                                </div>
                                                <div className="text-[10px] text-slate-500">
                                                  {formatTime(c.ts)} · {formatNumber(c.latencyMs)}ms · {formatNumber(c.totalTokens)} token
                                                </div>
                                              </div>
                                              {c.ok ? (
                                                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-700 shrink-0">
                                                  OK
                                                </span>
                                              ) : (
                                                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-700 shrink-0">
                                                  Lỗi
                                                </span>
                                              )}
                                            </div>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
        );
      })()}

      {/* TAB 2: Model Performance & Token Usage */}
      {stats && activeSubTab === 'models' && (() => {
        const mq = modelSearch.trim().toLowerCase();
        const filteredModels = stats.modelStats.filter((m) => {
          const isGemini = m.provider.toLowerCase().includes('gemini') || m.model.toLowerCase().includes('google ai studio');
          if (modelProviderFilter === 'gemini' && !isGemini) return false;
          if (modelProviderFilter === 'router' && isGemini) return false;
          if (mq && !m.model.toLowerCase().includes(mq) && !m.provider.toLowerCase().includes(mq)) return false;
          return true;
        });
        return (
        <div className="rounded-3xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Cpu className="w-4 h-4 text-violet-600" />
              <span>Đánh giá từng Model AI (Tỉ lệ OK, Tốc độ &amp; Token)</span>
              <span className="text-[11px] font-bold text-slate-500">
                ({filteredModels.length}/{stats.modelStats.length})
              </span>
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={modelSearch}
                  onChange={(e) => setModelSearch(e.target.value)}
                  placeholder="Tìm tên model..."
                  className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500 w-40"
                />
              </div>
              <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700 text-[11px] font-extrabold">
                {(
                  [
                    ['all', 'Tất cả'],
                    ['gemini', 'AI Studio'],
                    ['router', '9Router'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setModelProviderFilter(key)}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer transition ${
                      modelProviderFilter === key
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredModels.length === 0 ? (
            <div className="p-10 text-center text-xs font-bold text-slate-500">
              {stats.modelStats.length === 0
                ? 'Chưa có lượt gọi AI nào. Hãy thử hỏi Gia sư AI hoặc luyện Nói để xem bảng so sánh model!'
                : 'Không có model nào khớp bộ lọc hiện tại.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                    <th className="py-3 px-4 font-extrabold">Model AI</th>
                    <th className="py-3 px-4 font-extrabold">Đánh giá</th>
                    <th className="py-3 px-4 font-extrabold text-right">OK / Lỗi</th>
                    <th className="py-3 px-4 font-extrabold text-right">Tỉ lệ OK</th>
                    <th className="py-3 px-4 font-extrabold text-right">Tốc độ TB</th>
                    <th className="py-3 px-4 font-extrabold text-right">Tổng Token</th>
                    <th className="py-3 px-4 font-extrabold text-right">TB Token/lượt</th>
                    <th className="py-3 px-4 font-extrabold">Ghi chú / Lỗi gần nhất</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredModels.map((m) => (
                    <tr key={m.model} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4">
                        <div className="font-black text-slate-900 dark:text-white">{m.model}</div>
                        <div className="text-[10px] uppercase font-bold text-slate-500">
                          Provider: {m.provider}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <ModelHealthBadge health={m.health} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap font-mono-num">
                        <span className="font-black text-emerald-600 dark:text-emerald-400">{m.successCount}</span>
                        <span className="text-slate-400 mx-1">/</span>
                        <span className={`font-bold ${m.failCount > 0 ? 'text-rose-500' : 'text-slate-400'}`}>
                          {m.failCount}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap font-mono-num">
                        <span
                          className={`font-black ${
                            m.successRate >= 85
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : m.successRate >= 60
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {m.successRate}%
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap font-mono-num font-bold text-slate-800 dark:text-slate-200">
                        {m.avgLatencyMs > 0 ? `${formatNumber(m.avgLatencyMs)} ms` : '—'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap font-mono-num">
                        <div className="font-black text-slate-900 dark:text-white">{formatNumber(m.totalTokens)}</div>
                        <div className="text-[10px] text-slate-500">
                          In {formatNumber(m.promptTokens)} · Out {formatNumber(m.completionTokens)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap font-mono-num font-bold text-indigo-600 dark:text-indigo-400">
                        {m.avgTokensPerCall > 0 ? formatNumber(m.avgTokensPerCall) : '—'}
                      </td>
                      <td className="py-3 px-4 max-w-[260px]">
                        {m.lastError ? (
                          <div className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 truncate" title={m.lastError}>
                            {m.lastError}
                          </div>
                        ) : (
                          <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                            Chưa ghi nhận lỗi
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        );
      })()}

      {/* TAB 3: Recent AI Call Log with Rich Filters */}
      {stats && activeSubTab === 'logs' && (() => {
        const lq = logSearch.trim().toLowerCase();
        const uniqueFeatures = Array.from(new Set(stats.recentCalls.map((c) => c.feature).filter(Boolean)));
        const filteredCalls = stats.recentCalls.filter((c) => {
          if (logStatusFilter === 'ok' && !c.ok) return false;
          if (logStatusFilter === 'err' && c.ok) return false;
          const providerLower = c.provider.toLowerCase();
          const modelLower = c.modelUsed.toLowerCase();
          const isShopAiKey = providerLower.includes('shopaikey') || modelLower.includes('shopaikey');
          const isGemini = !isShopAiKey && (providerLower.includes('gemini') || modelLower.includes('google ai studio'));
          if (logProviderFilter === 'gemini' && !isGemini) return false;
          if (logProviderFilter === 'shopaikey' && !isShopAiKey) return false;
          if (logProviderFilter === 'router' && (isGemini || isShopAiKey)) return false;
          if (logFeatureFilter !== 'all' && c.feature !== logFeatureFilter) return false;
          if (
            lq &&
            !c.userName.toLowerCase().includes(lq) &&
            !c.modelUsed.toLowerCase().includes(lq) &&
            !c.feature.toLowerCase().includes(lq) &&
            !(c.error || '').toLowerCase().includes(lq)
          ) {
            return false;
          }
          return true;
        });
        const hasLogFilter = Boolean(
          lq || logStatusFilter !== 'all' || logProviderFilter !== 'all' || logFeatureFilter !== 'all'
        );
        return (
        <div className="rounded-3xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-indigo-600" />
                <span>Nhật ký các lần gọi AI gần đây</span>
                <span className="text-[11px] font-bold text-slate-500">
                  ({filteredCalls.length}/{stats.recentCalls.length})
                </span>
              </h2>
              <span className="text-[11px] font-bold text-slate-500 inline-flex items-center gap-1">
                <Filter className="w-3 h-3 text-indigo-500" />
                Bộ lọc theo tên, chức năng, model &amp; trạng thái
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="Tìm tên, model, lỗi..."
                  className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500 w-44"
                />
              </div>

              <select
                value={logProviderFilter}
                onChange={(e) => setLogProviderFilter(e.target.value as 'all' | 'gemini' | 'shopaikey' | 'router')}
                className="px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
              >
                <option value="all">Tất cả nguồn AI</option>
                <option value="gemini">Google AI Studio (Tầng 1)</option>
                <option value="shopaikey">ShopAIKey (Tầng 2)</option>
                <option value="router">9Router (Tầng 3 &amp; 4)</option>
              </select>

              <select
                value={logFeatureFilter}
                onChange={(e) => setLogFeatureFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-indigo-500 cursor-pointer max-w-[190px]"
              >
                <option value="all">Tất cả chức năng</option>
                {uniqueFeatures.map((feat) => (
                  <option key={feat} value={feat}>
                    {feat}
                  </option>
                ))}
              </select>

              <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700 text-[11px] font-extrabold">
                {(
                  [
                    ['all', 'Tất cả'],
                    ['ok', 'OK'],
                    ['err', 'Lỗi'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setLogStatusFilter(key)}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer transition ${
                      logStatusFilter === key
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {hasLogFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setLogSearch('');
                    setLogStatusFilter('all');
                    setLogProviderFilter('all');
                    setLogFeatureFilter('all');
                  }}
                  className="px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3 h-3" /> Bỏ lọc
                </button>
              )}
            </div>
          </div>

          {filteredCalls.length === 0 ? (
            <div className="p-10 text-center text-xs font-bold text-slate-500">
              {stats.recentCalls.length === 0 ? 'Chưa có lượt gọi AI nào.' : 'Không có lượt gọi AI nào khớp bộ lọc.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                    <th className="py-3 px-4 font-extrabold">Thời gian</th>
                    <th className="py-3 px-4 font-extrabold">Người dùng</th>
                    <th className="py-3 px-4 font-extrabold">Chức năng</th>
                    <th className="py-3 px-4 font-extrabold">AI trả lời</th>
                    <th className="py-3 px-4 font-extrabold text-right">Tốc độ</th>
                    <th className="py-3 px-4 font-extrabold text-right">Token (In / Out)</th>
                    <th className="py-3 px-4 font-extrabold">Kết quả</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredCalls.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 whitespace-nowrap font-mono-num text-slate-600 dark:text-slate-300">
                        <div>{formatTime(c.ts)}</div>
                        <div className="text-[10px] text-slate-400">{formatRelative(c.ts, now)}</div>
                      </td>
                      <td className="py-2.5 px-4 font-black text-slate-900 dark:text-white whitespace-nowrap">
                        {c.userName}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-[11px]">
                          {c.feature}
                        </span>
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-bold text-slate-800 dark:text-slate-200">{c.modelUsed}</div>
                        {c.fallbackUsed && (
                          <div className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                            Fallback (thử {c.attemptsCount} lượt)
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap font-mono-num font-bold text-slate-700 dark:text-slate-300">
                        {formatNumber(c.latencyMs)} ms
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap font-mono-num">
                        <div className="font-black text-slate-900 dark:text-white">
                          {formatNumber(c.totalTokens)}
                          {c.estimated && <span className="text-[10px] text-slate-400 ml-0.5">~</span>}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {formatNumber(c.promptTokens)} / {formatNumber(c.completionTokens)}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        {c.ok ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                            <CheckCircle2 className="w-3 h-3" /> OK
                          </span>
                        ) : (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-black bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300"
                            title={c.error}
                          >
                            <XCircle className="w-3 h-3" /> Lỗi
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        );
      })()}
    </div>
  );
}
