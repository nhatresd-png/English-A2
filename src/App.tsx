import { Component, lazy, Suspense, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import {
  Award,
  BookOpen,
  Clock,
  GraduationCap,
  Headphones,
  Layers,
  LayoutDashboard,
  Loader2,
  LogOut,
  Mic,
  Moon,
  RefreshCw,
  Settings2,
  Shield,
  Sun,
  UserRound,
  X,
} from 'lucide-react';
import { DashboardView } from './components/DashboardView';
import { EngineSettingsModal } from './components/EngineSettingsModal';
import { ExamResultModal } from './components/ExamResultModal';
import { MockExamFullscreenView } from './components/MockExamFullscreenView';
import { NameEntryModal } from './components/NameEntryModal';
import type { StudySubMode } from './components/StudyResourcesView';
import { AiEngineContext } from './contexts/AiEngineContext';
import { ALL_QUESTIONS, isTextAnswerCorrect, TESTS } from './data/examUtils';
import { buildMixedExamData, buildShuffledExamData, type ShuffledExamData } from './utils/examShuffler';
import { loadEngineConfig, saveEngineConfig, type SpeakingEngineConfig } from './services/config';
import {
  endUserSession,
  fetchCurrentSession,
  sendSessionHeartbeat,
  startUserSession,
  trackStudentEvent,
  type UserSessionInfo,
} from './services/sessionTracker';
import type { AppTab, PaperId, TestId } from './types/exam';

const CHUNK_RELOAD_KEY = 'ket6_chunk_reload_ts';

function tryRecoverStaleChunk(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
    if (Date.now() - last > 15_000) {
      sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
      window.location.reload();
      return true;
    }
  } catch {
    // ignore storage errors
  }
  return false;
}

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    tryRecoverStaleChunk();
  });
}

function lazyWithRetry<T extends ComponentType<any>>(factory: () => Promise<{ default: T }>) {
  return lazy(() =>
    factory().catch((err) => {
      if (tryRecoverStaleChunk()) {
        return new Promise<{ default: T }>(() => {});
      }
      throw err;
    })
  );
}

class ViewErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="py-16 max-w-md mx-auto text-center space-y-3">
          <div className="tactile-card p-6 space-y-3 border-amber-400">
            <p className="text-sm font-black text-slate-900 dark:text-white">
              Web vừa có bản cập nhật mới nên cần tải lại trang!
            </p>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Dữ liệu bài làm của bạn vẫn được lưu nguyên vẹn.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="tactile-btn px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-900 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Tải lại ngay</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const ReadingWritingView = lazyWithRetry(() =>
  import('./components/ReadingWritingView').then((m) => ({ default: m.ReadingWritingView }))
);
const ListeningView = lazyWithRetry(() =>
  import('./components/ListeningView').then((m) => ({ default: m.ListeningView }))
);
const SpeakingView = lazyWithRetry(() =>
  import('./components/SpeakingView').then((m) => ({ default: m.SpeakingView }))
);
const StudyResourcesView = lazyWithRetry(() =>
  import('./components/StudyResourcesView').then((m) => ({ default: m.StudyResourcesView }))
);
const AdminDashboardView = lazyWithRetry(() =>
  import('./components/AdminDashboardView').then((m) => ({ default: m.AdminDashboardView }))
);

function isAdminUrl(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.pathname === '/admin' || window.location.hash === '#admin';
}

const STORAGE_ANSWERS = 'ket6_studio_answers_v1';
const STORAGE_MASTERED = 'ket6_studio_mastered_v1';
const STORAGE_THEME = 'ket6_studio_theme_v1';
const SESSION_ADMIN = 'ket6_studio_admin_unlocked_v2';
const EXAM_TOTAL_SECONDS = 85 * 60; // 85 minutes full mock exam (R&W + Listening)

function getUserStorageKey(prefix: string, name?: string): string {
  const clean = (name || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
  if (!clean) return '';
  return `${prefix}_u_${encodeURIComponent(clean).slice(0, 80)}`;
}

function readJsonFromStorage<T>(key: string, fallback: T): T {
  if (!key) return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

const NAV_ITEMS: {
  id: AppTab;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
  activeCls: string;
  mobileActiveCls: string;
}[] = [
  {
    id: 'dashboard',
    label: 'Trang chủ',
    shortLabel: 'Chính',
    icon: LayoutDashboard,
    activeCls: 'bg-sky-600 text-white border-sky-600 dark:bg-sky-500 dark:text-slate-950 dark:border-sky-400',
    mobileActiveCls: 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950',
  },
  {
    id: 'rw',
    label: '1. Đọc & Viết',
    shortLabel: 'Đọc-Viết',
    icon: BookOpen,
    activeCls: 'bg-sky-600 text-white border-sky-600 dark:bg-sky-500 dark:text-slate-950',
    mobileActiveCls: 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950',
  },
  {
    id: 'listening',
    label: '2. Luyện Nghe',
    shortLabel: 'Nghe',
    icon: Headphones,
    activeCls: 'bg-sky-600 text-white border-sky-600 dark:bg-sky-500 dark:text-slate-950',
    mobileActiveCls: 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950',
  },
  {
    id: 'speaking',
    label: '3. Nói với AI',
    shortLabel: 'Nói AI',
    icon: Mic,
    activeCls: 'bg-sky-600 text-white border-sky-600 dark:bg-sky-500 dark:text-slate-950',
    mobileActiveCls: 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950',
  },
  {
    id: 'study',
    label: 'Tài liệu & Mẹo',
    shortLabel: 'Tài liệu',
    icon: Layers,
    activeCls: 'bg-sky-600 text-white border-sky-600 dark:bg-sky-500 dark:text-slate-950',
    mobileActiveCls: 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950',
  },
];

function formatCountdown(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>(() => (isAdminUrl() ? 'admin' : 'dashboard'));
  const [selectedTest, setSelectedTest] = useState<TestId>(1);
  const [studyMode, setStudyMode] = useState<StudySubMode>('paper');
  const [paperJumpPage, setPaperJumpPage] = useState<number | undefined>(undefined);
  const [studyNavKey, setStudyNavKey] = useState<number>(0);

  // Cookie-based student session (no login required — just enter name once per visit)
  const [userSession, setUserSession] = useState<UserSessionInfo | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const activeTabRef = useRef<AppTab>(activeTab);
  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [masteredIds, setMasteredIds] = useState<string[]>([]);
  const loadedUserRef = useRef<string>('');
  const loadUserProgress = (name?: string) => {
    const clean = (name || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
    loadedUserRef.current = clean;
    if (!clean) {
      setAnswers({});
      setMasteredIds([]);
      return;
    }
    setAnswers(readJsonFromStorage<Record<string, string>>(getUserStorageKey(STORAGE_ANSWERS, clean), {}));
    setMasteredIds(readJsonFromStorage<string[]>(getUserStorageKey(STORAGE_MASTERED, clean), []));
  };

  useEffect(() => {
    let cancelled = false;
    fetchCurrentSession()
      .then((sess) => {
        if (cancelled) return;
        loadUserProgress(sess?.name);
        setUserSession(sess);
        setSessionChecked(true);
      })
      .catch(() => {
        if (cancelled) return;
        loadUserProgress(undefined);
        setUserSession(null);
        setSessionChecked(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const syncFromUrl = () => {
      if (isAdminUrl()) {
        setActiveTab('admin');
      } else if (activeTabRef.current === 'admin') {
        setActiveTab('dashboard');
      }
    };
    window.addEventListener('popstate', syncFromUrl);
    window.addEventListener('hashchange', syncFromUrl);
    return () => {
      window.removeEventListener('popstate', syncFromUrl);
      window.removeEventListener('hashchange', syncFromUrl);
    };
  }, []);

  // Heartbeat every 15s while user session is active + immediate ping on tab change / page leave
  useEffect(() => {
    if (!userSession) return;
    sendSessionHeartbeat(activeTab, 0, false);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        sendSessionHeartbeat(activeTabRef.current, 15, false);
      }
    }, 15_000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        sendSessionHeartbeat(activeTabRef.current, 0, false);
      }
    };
    const handleLeave = () => {
      sendSessionHeartbeat(activeTabRef.current, 0, true);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handleLeave);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handleLeave);
    };
  }, [userSession, activeTab]);

  const handleSessionNameSubmit = async (name: string) => {
    const sess = await startUserSession(name, activeTab === 'admin' ? 'dashboard' : activeTab, false);
    loadUserProgress(sess.name);
    setUserSession(sess);
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await endUserSession();
    } finally {
      loadUserProgress(undefined);
      setExamMode(false);
      setExamSubmitted(false);
      setExamResultOpen(false);
      setMockArenaOpen(false);
      setUserSession(null);
      setLoggingOut(false);
    }
  };

  // Target part & question jump for MOS-style Review Quiz mode
  const [reviewJump, setReviewJump] = useState<{
    key: number;
    paper?: PaperId;
    partNumber?: number;
    questionId?: string;
  }>({ key: 0 });

  const [engineCfg, setEngineCfg] = useState<SpeakingEngineConfig>(() => loadEngineConfig());
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [adminPasscode, setAdminPasscode] = useState<string>(() => {
    try {
      return sessionStorage.getItem(SESSION_ADMIN) || '';
    } catch {
      return '';
    }
  });
  const adminUnlocked = Boolean(adminPasscode);

  const unlockAdmin = async (password: string): Promise<boolean> => {
    const clean = password.trim();
    if (!clean) return false;
    try {
      const res = await fetch('/api/admin/verify', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'X-Admin-Passcode': clean },
      });
      if (res.ok) {
        setAdminPasscode(clean);
        try {
          sessionStorage.setItem(SESSION_ADMIN, clean);
        } catch {
          // ignore
        }
        return true;
      }
    } catch {
      // network error
    }
    return false;
  };

  const lockAdmin = () => {
    setAdminPasscode('');
    try {
      sessionStorage.removeItem(SESSION_ADMIN);
    } catch {
      // ignore
    }
  };

  const handleUpdateEngine = (next: SpeakingEngineConfig) => {
    setEngineCfg(next);
    saveEngineConfig(next);
  };

  // Header: shadow/border when scrolled, auto-hide on scroll down, reveal on scroll up
  const [headerScrolled, setHeaderScrolled] = useState(false);
  const [headerHidden, setHeaderHidden] = useState(false);
  useEffect(() => {
    let lastY = window.scrollY;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        const y = window.scrollY;
        setHeaderScrolled(y > 8);
        if (y < 80) setHeaderHidden(false);
        else if (y > lastY + 6) setHeaderHidden(true);
        else if (y < lastY - 6) setHeaderHidden(false);
        lastY = y;
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const [dark, setDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_THEME) === 'dark';
    } catch {
      return false;
    }
  });

  const [examMode, setExamMode] = useState(false);
  const [examSubmitted, setExamSubmitted] = useState(false);
  const [examResultOpen, setExamResultOpen] = useState(false);
  const [examSecondsLeft, setExamSecondsLeft] = useState(EXAM_TOTAL_SECONDS);
  const [examDurationSec, setExamDurationSec] = useState(0);
  const [mockArenaOpen, setMockArenaOpen] = useState(false);
  const [mockExamData, setMockExamData] = useState<ShuffledExamData | null>(null);
  const [mockAnswers, setMockAnswers] = useState<Record<string, string>>({});
  const [mockWritingDraft, setMockWritingDraft] = useState('');
  const [mockFlaggedIds, setMockFlaggedIds] = useState<string[]>([]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try {
      localStorage.setItem(STORAGE_THEME, dark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [dark]);

  useEffect(() => {
    if (!loadedUserRef.current) return;
    const key = getUserStorageKey(STORAGE_ANSWERS, loadedUserRef.current);
    try {
      localStorage.setItem(key, JSON.stringify(answers));
    } catch {
      // ignore
    }
  }, [answers]);

  useEffect(() => {
    if (!loadedUserRef.current) return;
    const key = getUserStorageKey(STORAGE_MASTERED, loadedUserRef.current);
    try {
      localStorage.setItem(key, JSON.stringify(masteredIds));
    } catch {
      // ignore
    }
  }, [masteredIds]);

  const submitMockExamRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (!examMode || examSubmitted) return;
    const id = window.setInterval(() => {
      setExamSecondsLeft((prev) => {
        if (prev <= 1) {
          window.setTimeout(() => submitMockExamRef.current(), 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [examMode, examSubmitted]);

  const currentTest = TESTS[selectedTest];

  const handleAnswerChange = (questionId: string, value: string) => {
    setAnswers((prev) => {
      const wasEmpty = !(prev[questionId] || '').trim();
      const next = { ...prev, [questionId]: value };
      if (wasEmpty && value.trim()) {
        const testQs = ALL_QUESTIONS.filter((q) => q.testId === selectedTest);
        const answeredCount = testQs.reduce((acc, q) => acc + ((next[q.id] || '').trim() ? 1 : 0), 0);
        if (answeredCount === 1 || answeredCount % 5 === 0 || answeredCount === testQs.length) {
          trackStudentEvent(
            'progress',
            `Đang làm Đề ${selectedTest} (${answeredCount}/${testQs.length} câu)`,
            `Câu vừa làm: ${questionId}`,
            activeTab
          );
        }
      }
      return next;
    });
  };

  const handleResetPart = (questionIds: string[]) => {
    setAnswers((prev) => {
      const next = { ...prev };
      questionIds.forEach((id) => delete next[id]);
      if (loadedUserRef.current) {
        try {
          localStorage.setItem(getUserStorageKey(STORAGE_ANSWERS, loadedUserRef.current), JSON.stringify(next));
        } catch {
          // ignore
        }
      }
      return next;
    });
    if (examMode && examSubmitted) {
      setExamMode(false);
      setExamSubmitted(false);
      setExamResultOpen(false);
    }
  };

  const handleFillPart = (pairs: [string, string][]) => {
    setAnswers((prev) => {
      const next = { ...prev };
      pairs.forEach(([id, val]) => {
        next[id] = val;
      });
      return next;
    });
  };

  const handleToggleMastered = (id: string) => {
    setMasteredIds((prev) => {
      const adding = !prev.includes(id);
      const next = adding ? [...prev, id] : prev.filter((x) => x !== id);
      if (adding && (next.length === 1 || next.length % 3 === 0)) {
        trackStudentEvent('progress', `Đã thuộc ${next.length} thẻ ghi nhớ`, `Thẻ: ${id}`, 'study');
      }
      return next;
    });
  };

  const handleJumpToPaper = (bookPage: number) => {
    if (bookPage >= 36 && bookPage <= 55) setSelectedTest(2);
    else if (bookPage >= 16 && bookPage <= 35) setSelectedTest(1);
    setPaperJumpPage(bookPage);
    setStudyMode('paper');
    setStudyNavKey((k) => k + 1);
    setActiveTab('study');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigate = (tab: AppTab, options?: { page?: number; studySubMode?: StudySubMode }) => {
    if (options?.page) {
      if (options.page >= 36 && options.page <= 55) setSelectedTest(2);
      else if (options.page >= 16 && options.page <= 35) setSelectedTest(1);
      setPaperJumpPage(options.page);
    }
    if (options?.studySubMode) {
      setStudyMode(options.studySubMode);
      setStudyNavKey((k) => k + 1);
    }
    setActiveTab(tab);
    if (tab !== 'admin' && tab !== activeTabRef.current) {
      const navLabel: Record<string, string> = {
        dashboard: 'Trang chủ',
        rw: 'Đọc & Viết',
        listening: 'Luyện Nghe',
        speaking: 'Nói với AI',
        study: 'Tài liệu & Mẹo',
      };
      trackStudentEvent('navigate', `Mở mục ${navLabel[tab] || tab}`, `Đang chọn Đề ${selectedTest}`, tab);
    }
    if (tab === 'admin') {
      if (window.location.pathname !== '/admin') {
        window.history.pushState(null, '', '/admin');
      }
    } else if (window.location.pathname === '/admin' || window.location.hash === '#admin') {
      window.history.pushState(null, '', '/');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const startMockExam = (_clearCurrentTestAnswers = true, targetTestId?: TestId | 'mix') => {
    const tid: TestId | 'mix' = targetTestId ?? selectedTest;
    if (tid !== 'mix' && tid !== selectedTest) {
      setSelectedTest(tid);
    }
    const nextData =
      tid === 'mix'
        ? buildMixedExamData(TESTS[1], TESTS[2], Date.now())
        : buildShuffledExamData(TESTS[tid], Date.now());
    setMockExamData(nextData);
    setMockAnswers({});
    setMockWritingDraft('');
    setMockFlaggedIds([]);
    setExamMode(true);
    setExamSubmitted(false);
    setExamResultOpen(false);
    setExamSecondsLeft(EXAM_TOTAL_SECONDS);
    setExamDurationSec(0);
    setMockArenaOpen(true);
    if (typeof document !== 'undefined') {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
    trackStudentEvent(
      'exam_start',
      tid === 'mix' ? 'Bắt đầu Thi thử Trộn 2 Đề (Đảo All)' : `Bắt đầu Thi thử Full Đề ${tid} (đã đảo đề)`,
      'Giao diện thi thử toàn màn hình 85 phút',
      activeTab
    );
  };

  const evaluateExamScore = (questionIds: string[], ansMap: Record<string, string>) => {
    const byId = new Map(ALL_QUESTIONS.map((q) => [q.id, q]));
    const qs = questionIds.map((id) => byId.get(id)).filter((q): q is (typeof ALL_QUESTIONS)[number] => Boolean(q));
    const correct = qs.reduce((acc, q) => {
      const val = (ansMap[q.id] || '').trim();
      if (!val) return acc;
      const isText = (q.paper === 'rw' && q.partNumber >= 6) || (q.paper === 'listening' && q.partNumber >= 4);
      const ok = isText
        ? isTextAnswerCorrect(val, q.explanation.acceptedAnswers)
        : val.toUpperCase() === q.explanation.acceptedAnswers[0].toUpperCase();
      return acc + (ok ? 1 : 0);
    }, 0);
    return {
      total: qs.length,
      correct,
      score1000: Math.round((correct / Math.max(1, qs.length)) * 1000),
    };
  };

  const submitMockExam = () => {
    const elapsed = Math.max(1, EXAM_TOTAL_SECONDS - examSecondsLeft);
    const tid = mockExamData?.testId ?? selectedTest;
    const qIds = mockExamData
      ? mockExamData.navigatorItems.map((x) => x.id)
      : ALL_QUESTIONS.filter((q) => q.testId === selectedTest).map((q) => q.id);
    const evalRes = evaluateExamScore(qIds, mockAnswers);
    // Sync mock answers into review store so post-exam Review mode shows exact student choices
    setAnswers((prev) => {
      const next = { ...prev };
      qIds.forEach((qid) => {
        if (mockAnswers[qid]) next[qid] = mockAnswers[qid];
        else delete next[qid];
      });
      return next;
    });
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    setMockArenaOpen(false);
    setExamDurationSec(elapsed);
    setExamSubmitted(true);
    setExamResultOpen(true);
    trackStudentEvent(
      'exam_submit',
      `Nộp bài Thi thử ${tid === 'mix' ? 'Trộn 2 Đề' : `Đề ${tid}`}: ${evalRes.score1000}/1000`,
      `Đúng ${evalRes.correct}/${evalRes.total} câu · Thời gian ${Math.floor(elapsed / 60)}p ${elapsed % 60}s`,
      activeTab
    );
  };
  submitMockExamRef.current = submitMockExam;

  const exitMockExam = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    setMockArenaOpen(false);
    setExamMode(false);
    setExamSubmitted(false);
    setExamResultOpen(false);
  };

  const handleHeaderExamButton = () => {
    if (!examMode) {
      startMockExam(true);
    } else if (examSubmitted) {
      setExamResultOpen(true);
    } else {
      setMockArenaOpen(true);
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
  };

  const handleStartReviewFromModal = (target?: { testId?: TestId; paper: PaperId; partNumber: number; questionId?: string }) => {
    setExamResultOpen(false);
    if (target?.testId) {
      setSelectedTest(target.testId);
    }
    if (target) {
      setReviewJump((prev) => ({
        key: prev.key + 1,
        paper: target.paper,
        partNumber: target.partNumber,
        questionId: target.questionId,
      }));
      setActiveTab(target.paper === 'listening' ? 'listening' : 'rw');
    } else if (activeTab !== 'rw' && activeTab !== 'listening') {
      setActiveTab('rw');
    }
  };

  const handleSwitchTest = (tid: TestId) => {
    if (selectedTest !== tid) {
      setSelectedTest(tid);
      if (examMode && examSubmitted && mockExamData?.testId !== 'mix' && mockExamData?.testId !== tid) {
        setExamMode(false);
        setExamSubmitted(false);
        setExamResultOpen(false);
      }
      trackStudentEvent('test_switch', `Chuyển sang Đề ${tid}`, '', activeTab);
    }
  };

  const examAppliesToCurrentTest =
    examMode &&
    (mockExamData?.testId === 'mix' || (mockExamData?.testId ?? selectedTest) === selectedTest);

  const currentTestQuestions = ALL_QUESTIONS.filter((q) => q.testId === selectedTest);
  const currentTestCorrect = currentTestQuestions.reduce((acc, q) => {
    const val = (answers[q.id] || '').trim();
    if (!val) return acc;
    const isText = (q.paper === 'rw' && q.partNumber >= 6) || (q.paper === 'listening' && q.partNumber >= 4);
    const ok = isText
      ? isTextAnswerCorrect(val, q.explanation.acceptedAnswers)
      : val.toUpperCase() === q.explanation.acceptedAnswers[0].toUpperCase();
    return acc + (ok ? 1 : 0);
  }, 0);
  const currentTestScore1000 = Math.round((currentTestCorrect / Math.max(1, currentTestQuestions.length)) * 1000);

  return (
    <AiEngineContext.Provider
      value={{
        config: engineCfg,
        updateConfig: handleUpdateEngine,
        openSettings: () => setSettingsOpen(true),
        adminUnlocked,
        adminPasscode,
        unlockAdmin,
        lockAdmin,
      }}
    >
      <div className="min-h-screen flex flex-col pb-20 lg:pb-3 overflow-x-clip">
        {/* Compact floating header: one row, rounded, separates from body on scroll, hides on scroll-down */}
        <header
          className={`sticky top-0 z-40 px-1.5 sm:px-4 pt-1.5 sm:pt-2 pb-1 transition-transform duration-300 ease-out ${
            headerHidden ? '-translate-y-[120%]' : 'translate-y-0'
          }`}
        >
          <div
            className={`max-w-7xl mx-auto h-11 sm:h-13 px-2 sm:px-3.5 rounded-2xl border flex items-center justify-between gap-1 sm:gap-2 xl:gap-3 backdrop-blur-xl transition-all duration-300 min-w-0 ${
              headerScrolled
                ? 'bg-white/95 dark:bg-[#0e1e33]/95 border-sky-200 dark:border-sky-800 shadow-md shadow-sky-900/10'
                : 'bg-white/85 dark:bg-[#0e1e33]/85 border-sky-100 dark:border-sky-900/70 shadow-xs'
            }`}
          >
            {/* Brand */}
            <button
              type="button"
              onClick={() => handleNavigate('dashboard')}
              className="flex items-center gap-2 text-left cursor-pointer group shrink min-w-0"
            >
              <div className="w-7 h-7 sm:w-8.5 sm:h-8.5 rounded-lg sm:rounded-xl bg-gradient-to-br from-sky-500 to-blue-700 text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition shrink-0">
                <GraduationCap className="w-3.5 h-3.5 sm:w-4.5 sm:h-4.5" />
              </div>
              <div className="leading-none whitespace-nowrap min-w-0">
                <div className="text-xs sm:text-[14.5px] font-black tracking-tight text-slate-900 dark:text-white">
                  EnglishA2 <span className="text-sky-600 dark:text-sky-400 font-bold">Studio</span>
                </div>
                <div className="text-[8.5px] sm:text-[9.5px] font-bold text-sky-600/80 dark:text-sky-300/80 mt-0.5 tracking-wide uppercase">
                  Personal Prep
                </div>
              </div>
            </button>

            {/* Desktop tabs inline */}
            <nav className="hidden lg:flex items-center gap-0.5 xl:gap-1 flex-1 justify-center min-w-0">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`px-2 xl:px-2.5 h-8.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition ${
                      isActive
                        ? `${item.mobileActiveCls} shadow-sm`
                        : 'text-slate-600 dark:text-sky-100/80 hover:bg-sky-50 dark:hover:bg-sky-900/40 hover:text-sky-700 dark:hover:text-sky-300'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="xl:hidden">{item.shortLabel}</span>
                    <span className="hidden xl:inline">{item.label.replace(/^\d+\.\s*/, '')}</span>
                  </button>
                );
              })}
            </nav>

            {/* Right controls */}
            <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
              <div className="inline-flex rounded-lg sm:rounded-xl bg-sky-50 dark:bg-sky-950/60 p-0.5 shrink-0">
                {([1, 2] as const).map((tid) => (
                  <button
                    key={tid}
                    type="button"
                    onClick={() => handleSwitchTest(tid)}
                    className={`px-1.5 sm:px-2 xl:px-2.5 py-0.5 sm:py-1 rounded-md sm:rounded-lg text-[10.5px] sm:text-xs font-black whitespace-nowrap transition cursor-pointer ${
                      selectedTest === tid
                        ? 'bg-sky-600 dark:bg-sky-500 text-white dark:text-slate-950 shadow-xs'
                        : 'text-slate-600 dark:text-sky-100/80 hover:text-sky-700 dark:hover:text-white'
                    }`}
                  >
                    Đề {tid}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleHeaderExamButton}
                className={`h-7 sm:h-8.5 px-1.5 sm:px-2 xl:px-2.5 rounded-lg sm:rounded-xl text-[10.5px] sm:text-xs font-extrabold whitespace-nowrap shrink-0 inline-flex items-center gap-0.5 sm:gap-1 cursor-pointer transition ${
                  examMode
                    ? examSubmitted
                      ? 'bg-emerald-600 text-white'
                      : 'bg-rose-600 text-white'
                    : 'bg-sky-100 hover:bg-sky-200/80 text-sky-900 dark:bg-sky-900/60 dark:hover:bg-sky-800/70 dark:text-sky-100'
                }`}
                title={examMode ? (examSubmitted ? 'Mở bảng điểm báo cáo' : 'Đang thi thử bấm giờ') : 'Bắt đầu Thi thử'}
              >
                {examMode && examSubmitted ? (
                  <>
                    <Award className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                    <span>Điểm</span>
                  </>
                ) : (
                  <>
                    <Clock className={`w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 ${examMode ? 'animate-pulse' : ''}`} />
                    {examMode ? (
                      <span className="font-mono-num">{formatCountdown(examSecondsLeft)}</span>
                    ) : (
                      <span>Thi thử</span>
                    )}
                  </>
                )}
              </button>

              {userSession && (
                <div className="hidden sm:inline-flex items-center gap-0.5 shrink-0">
                  <span
                    title={`Học viên: ${userSession.name}`}
                    className="inline-flex items-center justify-center gap-1.5 h-8.5 w-8.5 2xl:w-auto 2xl:px-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/70 border border-sky-200 dark:border-sky-800 text-sky-800 dark:text-sky-200 text-xs font-bold 2xl:max-w-[140px] shrink-0 select-none"
                  >
                    <UserRound className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden 2xl:inline truncate">{userSession.name}</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleLogout}
                    disabled={loggingOut}
                    aria-label="Đăng xuất"
                    title="Đăng xuất"
                    className="w-8.5 h-8.5 rounded-xl text-slate-500 dark:text-slate-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-600 dark:hover:text-rose-400 flex items-center justify-center cursor-pointer shrink-0 transition disabled:opacity-50"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                aria-label="Tùy chỉnh giọng đọc & Cài đặt"
                title="Tùy chỉnh giọng đọc & Cài đặt"
                className="w-7 h-7 sm:w-8.5 sm:h-8.5 rounded-lg sm:rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-indigo-600 flex items-center justify-center cursor-pointer shrink-0 transition"
              >
                <Settings2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>

              <button
                type="button"
                onClick={() => setDark((d) => !d)}
                aria-label={dark ? 'Giao diện sáng' : 'Giao diện tối'}
                title={dark ? 'Giao diện sáng' : 'Giao diện tối'}
                className="w-7 h-7 sm:w-8.5 sm:h-8.5 rounded-lg sm:rounded-xl text-slate-600 dark:text-amber-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer shrink-0 transition"
              >
                {dark ? <Sun className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Moon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
              </button>
            </div>
          </div>
        </header>

        {/* Exam Timer / MOS-Inspired Review Mode Banner (Only on R&W / Listening for the reviewed test) */}
        {examAppliesToCurrentTest && (activeTab === 'rw' || activeTab === 'listening') && (
          <div
            className={
              examSubmitted
                ? 'bg-gradient-to-r from-indigo-800 via-blue-700 to-teal-700 text-white border-b-[3px] border-indigo-950'
                : 'bg-gradient-to-r from-rose-600 to-orange-600 text-white border-b-[3px] border-rose-900'
            }
          >
            <div className="max-w-6xl mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-extrabold">
              {!examSubmitted ? (
                <>
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 animate-pulse" />
                    <span>
                      Đang thi thử Đề {selectedTest} • Còn lại:{' '}
                      <strong className="font-mono-num text-base">{formatCountdown(examSecondsLeft)}</strong>
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={submitMockExam}
                      className="tactile-btn px-3.5 py-1 rounded-xl bg-white text-rose-700 border-rose-200 text-xs font-black cursor-pointer"
                    >
                      🏁 Nộp bài &amp; Báo cáo
                    </button>
                    <button
                      type="button"
                      onClick={exitMockExam}
                      className="px-2.5 py-1 rounded-xl bg-slate-950/50 hover:bg-slate-950/75 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      Thoát
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <Award className="w-4 h-4 text-amber-300" />
                    <span>
                      CHẾ ĐỘ XEM LẠI BÀI THI — Đề {selectedTest}:{' '}
                      <strong className="font-mono-num text-amber-300">{currentTestScore1000}/1000đ</strong> (
                      {currentTestCorrect}/80 câu đúng)
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setExamResultOpen(true)}
                      className="tactile-btn px-3.5 py-1 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 border-amber-700 text-xs font-black cursor-pointer"
                    >
                      📊 Mở Báo cáo tổng kết
                    </button>
                    <button
                      type="button"
                      onClick={exitMockExam}
                      className="px-2.5 py-1 rounded-xl bg-slate-950/50 hover:bg-slate-950/75 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      Thoát Review
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Main Content */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-2.5 sm:px-4 py-2.5 sm:py-3">
          <ViewErrorBoundary key={`${activeTab}-${selectedTest}`}>
          <Suspense
            fallback={
              <div className="py-16 flex items-center justify-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                <span>Đang tải...</span>
              </div>
            }
          >
            {activeTab === 'dashboard' && (
              <DashboardView
                userName={userSession?.name}
                selectedTest={selectedTest}
                onSelectTest={handleSwitchTest}
                answers={answers}
                masteredFlashcards={masteredIds.length}
                onNavigate={handleNavigate}
                onStartMockExam={() => startMockExam(false)}
              />
            )}

            {activeTab === 'rw' && (
              <ReadingWritingView
                key={`rw-${selectedTest}-${reviewJump.paper === 'rw' ? reviewJump.key : 0}`}
                test={currentTest}
                answers={answers}
                onAnswerChange={handleAnswerChange}
                onResetPart={handleResetPart}
                onFillPart={handleFillPart}
                examMode={examAppliesToCurrentTest}
                examSubmitted={examAppliesToCurrentTest && examSubmitted}
                initialPart={reviewJump.paper === 'rw' ? reviewJump.partNumber : undefined}
                focusQuestionId={reviewJump.paper === 'rw' ? reviewJump.questionId : undefined}
                onJumpToPaper={handleJumpToPaper}
                onNextSection={() => handleNavigate('listening')}
              />
            )}

            {activeTab === 'listening' && (
              <ListeningView
                key={`l-${selectedTest}-${reviewJump.paper === 'listening' ? reviewJump.key : 0}`}
                test={currentTest}
                answers={answers}
                onAnswerChange={handleAnswerChange}
                onResetPart={handleResetPart}
                onFillPart={handleFillPart}
                examMode={examAppliesToCurrentTest}
                examSubmitted={examAppliesToCurrentTest && examSubmitted}
                initialPart={reviewJump.paper === 'listening' ? reviewJump.partNumber : undefined}
                focusQuestionId={reviewJump.paper === 'listening' ? reviewJump.questionId : undefined}
                onJumpToPaper={handleJumpToPaper}
                onNextSection={() => handleNavigate('speaking')}
              />
            )}

            {activeTab === 'speaking' && (
              <SpeakingView
                config={engineCfg}
                onUpdateConfig={handleUpdateEngine}
                onOpenSettings={() => setSettingsOpen(true)}
              />
            )}

            {activeTab === 'study' && (
              <StudyResourcesView
                key={`${studyNavKey}-${studyMode}`}
                initialMode={studyMode}
                initialPage={paperJumpPage}
                selectedTest={selectedTest}
                onSelectTest={setSelectedTest}
                masteredIds={masteredIds}
                onToggleMastered={handleToggleMastered}
                onJumpToQuestion={(target) => {
                  setSelectedTest(target.testId);
                  setReviewJump((prev) => ({
                    key: prev.key + 1,
                    paper: target.paper,
                    partNumber: target.partNumber,
                    questionId: target.questionId,
                  }));
                  setActiveTab(target.paper === 'listening' ? 'listening' : 'rw');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            )}

            {activeTab === 'admin' && (
              <AdminDashboardView onBack={() => handleNavigate('dashboard')} />
            )}
          </Suspense>
          </ViewErrorBoundary>
        </main>

        {/* Footer */}
        <footer className="max-w-6xl w-full mx-auto px-5 pt-1 pb-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
          <span>EnglishA2 Studio • Không gian ôn luyện cá nhân</span>
          {userSession && (
            <span className="sm:hidden inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
              <span className="inline-flex items-center gap-1">
                <UserRound className="w-3 h-3" />
                <span>{userSession.name}</span>
              </span>
              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="inline-flex items-center gap-1 text-rose-500 hover:text-rose-600 dark:text-rose-400 cursor-pointer disabled:opacity-50"
                title="Đăng xuất"
              >
                <LogOut className="w-3 h-3" />
                <span>Đăng xuất</span>
              </button>
            </span>
          )}
          <button
            type="button"
            onClick={() => handleNavigate('admin')}
            className="inline-flex items-center gap-1 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition cursor-pointer"
            title="Mở trang Quản trị phiên học & AI Token"
          >
            <Shield className="w-3 h-3" />
            <span>Quản trị</span>
          </button>
        </footer>

        {/* Cookie-based Name Entry Gate (shown once per visit when no session cookie exists, skipped on /admin) */}
        <NameEntryModal
          key={`entry-${userSession?.id || 'none'}`}
          open={sessionChecked && !userSession && activeTab !== 'admin'}
          initialName=""
          isRename={false}
          onSubmitName={handleSessionNameSubmit}
        />

        {/* Dedicated Full-Screen Shuffled CBT Mock Exam Arena */}
        {mockExamData && (
          <MockExamFullscreenView
            open={mockArenaOpen && examMode && !examSubmitted}
            examData={mockExamData}
            answers={mockAnswers}
            writingDraft={mockWritingDraft}
            flaggedIds={mockFlaggedIds}
            secondsLeft={examSecondsLeft}
            dark={dark}
            onChangeTestId={(tid) => startMockExam(true, tid)}
            onReshuffle={() => {
              setMockExamData(buildMixedExamData(TESTS[1], TESTS[2], Date.now()));
              setMockAnswers({});
              setMockWritingDraft('');
              setMockFlaggedIds([]);
              setExamSecondsLeft(EXAM_TOTAL_SECONDS);
            }}
            onAnswerChange={(qid, val) => setMockAnswers((prev) => ({ ...prev, [qid]: val }))}
            onWritingChange={setMockWritingDraft}
            onToggleFlag={(qid) =>
              setMockFlaggedIds((prev) => (prev.includes(qid) ? prev.filter((x) => x !== qid) : [...prev, qid]))
            }
            onToggleDark={() => setDark((d) => !d)}
            onSubmitExam={submitMockExam}
            onExitExam={exitMockExam}
          />
        )}

        {/* MOS-Inspired Exam Score Report & Question Review Modal */}
        <ExamResultModal
          open={examResultOpen}
          userName={userSession?.name}
          testId={mockExamData?.testId ?? selectedTest}
          questionIds={mockExamData?.navigatorItems.map((x) => x.id)}
          answers={examSubmitted ? mockAnswers : answers}
          writingDraft={mockWritingDraft}
          writingPart9={mockExamData?.rw.part9 ?? currentTest.rw.part9}
          durationSeconds={examDurationSec}
          onClose={() => setExamResultOpen(false)}
          onStartReview={handleStartReviewFromModal}
          onRetryExam={() => startMockExam(true, mockExamData?.testId ?? selectedTest)}
        />

        <EngineSettingsModal
          open={settingsOpen}
          config={engineCfg}
          onChange={handleUpdateEngine}
          onClose={() => setSettingsOpen(false)}
        />

        {/* Spacious 5-Tab Mobile Bottom Bar */}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-[#0e1e33]/95 backdrop-blur-md border-t border-sky-100 dark:border-sky-900 px-1.5 sm:px-2 py-1.5">
          <div className="grid grid-cols-5 gap-1 sm:gap-1.5 max-w-lg mx-auto">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`flex flex-col items-center justify-center py-1.5 px-0.5 sm:px-1 rounded-xl transition cursor-pointer min-w-0 ${
                    isActive
                      ? `${item.mobileActiveCls} shadow-xs`
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="text-[10.5px] sm:text-[11px] font-extrabold leading-tight mt-0.5 whitespace-nowrap">
                    {item.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </AiEngineContext.Provider>
  );
}
