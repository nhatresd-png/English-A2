import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Grid2x2,
  Headphones,
  Maximize2,
  Minimize2,
  Moon,
  PenTool,
  Send,
  Shuffle,
  Sun,
  X,
} from 'lucide-react';
import type { PaperId, TestId } from '../types/exam';
import type { ShuffledExamData } from '../utils/examShuffler';
import { AudioPlayer } from './AudioPlayer';
import { DialogueDragDropBoard } from './DialogueDragDropBoard';

export interface MockExamFullscreenViewProps {
  open: boolean;
  examData: ShuffledExamData;
  answers: Record<string, string>;
  writingDraft: string;
  flaggedIds: string[];
  secondsLeft: number;
  dark: boolean;
  onChangeTestId: (tid: TestId | 'mix') => void;
  onReshuffle: () => void;
  onAnswerChange: (questionId: string, value: string) => void;
  onWritingChange: (text: string) => void;
  onToggleFlag: (questionId: string) => void;
  onToggleDark: () => void;
  onSubmitExam: () => void;
  onExitExam: () => void;
}

const RW_PART_TABS = [
  { num: 1, label: 'P1', name: 'Biển báo' },
  { num: 2, label: 'P2', name: 'Từ vựng' },
  { num: 3, label: 'P3', name: 'Hội thoại' },
  { num: 4, label: 'P4', name: 'Đọc hiểu' },
  { num: 5, label: 'P5', name: 'Điền từ' },
  { num: 6, label: 'P6', name: 'Chính tả' },
  { num: 7, label: 'P7', name: 'Điền thư' },
  { num: 8, label: 'P8', name: 'Điền form' },
  { num: 9, label: 'P9', name: 'Viết' },
] as const;

const L_PART_TABS = [
  { num: 1, label: 'Nghe P1', name: 'Tranh A-C' },
  { num: 2, label: 'Nghe P2', name: 'Ghép cặp' },
  { num: 3, label: 'Nghe P3', name: 'Trắc nghiệm' },
  { num: 4, label: 'Nghe P4', name: 'Điền form 1' },
  { num: 5, label: 'Nghe P5', name: 'Điền form 2' },
] as const;

function formatClock(sec: number): string {
  const safe = Math.max(0, sec);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function MockExamFullscreenView({
  open,
  examData,
  answers,
  writingDraft,
  flaggedIds,
  secondsLeft,
  dark,
  onChangeTestId,
  onReshuffle,
  onAnswerChange,
  onWritingChange,
  onToggleFlag,
  onToggleDark,
  onSubmitExam,
  onExitExam,
}: MockExamFullscreenViewProps) {
  const [paper, setPaper] = useState<'rw' | 'listening'>('rw');
  const [rwPart, setRwPart] = useState<number>(1);
  const [lPart, setLPart] = useState<number>(1);
  const [activeQId, setActiveQId] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);
  const [pendingResetAction, setPendingResetAction] = useState<
    { type: 'reshuffle' } | { type: 'switch'; tid: TestId | 'mix' } | null
  >(null);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const bodyScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  const toggleBrowserFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        const el = rootRef.current || document.documentElement;
        await el.requestFullscreen?.();
      }
    } catch {
      // iOS Safari or blocked fullscreen — fixed inset-0 still fills 100dvh
    }
  };

  const scrollBodyTop = () => {
    bodyScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const jumpToQuestion = (targetPaper: PaperId, partNumber: number, qId: string) => {
    const cleanPaper: 'rw' | 'listening' = targetPaper === 'listening' ? 'listening' : 'rw';
    setPaper(cleanPaper);
    if (cleanPaper === 'rw') setRwPart(partNumber);
    else setLPart(partNumber);
    setActiveQId(qId);
    setMobileSheetOpen(false);
    setConfirmSubmitOpen(false);
    window.setTimeout(() => {
      const el = document.getElementById(`exam-qcard-${qId}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  const flaggedSet = useMemo(() => new Set(flaggedIds), [flaggedIds]);

  const stats = useMemo(() => {
    const rwItems = examData.navigatorItems.filter((x) => x.paper === 'rw');
    const lItems = examData.navigatorItems.filter((x) => x.paper === 'listening');
    const rwDone = rwItems.filter((x) => (answers[x.id] || '').trim().length > 0).length;
    const lDone = lItems.filter((x) => (answers[x.id] || '').trim().length > 0).length;
    const totalDone = rwDone + lDone;
    const totalQuestions = examData.navigatorItems.length; // 80
    return { rwDone, rwTotal: rwItems.length, lDone, lTotal: lItems.length, totalDone, totalQuestions };
  }, [examData.navigatorItems, answers]);

  const partCompletion = useMemo(() => {
    const map: Record<string, { done: number; total: number }> = {};
    for (const item of examData.navigatorItems) {
      const k = `${item.paper}-${item.partNumber}`;
      if (!map[k]) map[k] = { done: 0, total: 0 };
      map[k].total += 1;
      if ((answers[item.id] || '').trim().length > 0) map[k].done += 1;
    }
    return map;
  }, [examData.navigatorItems, answers]);

  const wordCount = writingDraft.trim() ? writingDraft.trim().split(/\s+/).length : 0;

  if (!open) return null;

  const isLowTime = secondsLeft <= 120;
  const isWarnTime = secondsLeft <= 600 && secondsLeft > 120;

  const currentListeningAudio =
    lPart === 1
      ? examData.listening.part1.audioSrc
      : lPart === 2
      ? examData.listening.part2.audioSrc
      : lPart === 3
      ? examData.listening.part3.audioSrc
      : lPart === 4
      ? examData.listening.part4.audioSrc
      : examData.listening.part5.audioSrc;

  const trackMatch = currentListeningAudio.match(/track(\d+)/i);
  const currentTrackNum = trackMatch
    ? Number(trackMatch[1])
    : ((examData.testId === 'mix' ? 1 : examData.testId) - 1) * 5 + lPart;
  const examLabel = examData.testId === 'mix' ? 'Trộn 2 đề' : `Đề ${examData.testId}`;

  const goPrevStep = () => {
    if (paper === 'rw') {
      if (rwPart > 1) {
        setRwPart(rwPart - 1);
        scrollBodyTop();
      }
    } else if (lPart > 1) {
      setLPart(lPart - 1);
      scrollBodyTop();
    } else {
      setPaper('rw');
      setRwPart(9);
      scrollBodyTop();
    }
  };

  const goNextStep = () => {
    if (paper === 'rw') {
      if (rwPart < 9) {
        setRwPart(rwPart + 1);
        scrollBodyTop();
      } else {
        setPaper('listening');
        setLPart(1);
        scrollBodyTop();
      }
    } else if (lPart < 5) {
      setLPart(lPart + 1);
      scrollBodyTop();
    } else {
      setConfirmSubmitOpen(true);
    }
  };

  const isAtVeryStart = paper === 'rw' && rwPart === 1;
  const isAtVeryEnd = paper === 'listening' && lPart === 5;

  const renderFlagBtn = (qId: string) => {
    const flagged = flaggedSet.has(qId);
    return (
      <button
        type="button"
        onClick={() => onToggleFlag(qId)}
        title={flagged ? 'Bỏ đánh dấu xem lại' : 'Đánh dấu xem lại sau'}
        className={`px-2 py-1 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1 border cursor-pointer transition shrink-0 ${
          flagged
            ? 'bg-amber-500 text-white border-amber-700 shadow-xs'
            : 'bg-slate-100 text-slate-600 border-slate-200 hover:border-amber-400 hover:text-amber-700 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
        }`}
      >
        <Flag className={`w-3 h-3 ${flagged ? 'fill-current' : ''}`} />
        <span className="hidden sm:inline">{flagged ? 'Đã gắn cờ' : 'Xem lại'}</span>
      </button>
    );
  };

  const renderNavigatorGrid = () => {
    const rwItems = examData.navigatorItems.filter((x) => x.paper === 'rw');
    const lItems = examData.navigatorItems.filter((x) => x.paper === 'listening');
    return (
      <div className="space-y-4">
        <div className="rounded-2xl bg-slate-100 dark:bg-slate-800/80 p-3 space-y-2 border border-slate-200 dark:border-slate-700">
          <div className="flex items-center justify-between text-xs font-black text-slate-800 dark:text-slate-100">
            <span>Tiến độ bài thi</span>
            <span className="font-mono-num text-indigo-700 dark:text-indigo-300">
              {stats.totalDone}/{stats.totalQuestions} câu
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-indigo-600 to-emerald-500 rounded-full transition-all"
              style={{ width: `${Math.round((stats.totalDone / Math.max(1, stats.totalQuestions)) * 100)}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] font-bold text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded bg-indigo-600 inline-block" /> Đã làm
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 inline-block" />{' '}
              Trống
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" /> Gắn cờ ({flaggedIds.length})
            </span>
          </div>
        </div>

        {/* R&W Section */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
            <span>Đọc &amp; Viết (1–55)</span>
            <span className="font-mono-num">
              {stats.rwDone}/{stats.rwTotal}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {rwItems.map((item) => {
              const answered = (answers[item.id] || '').trim().length > 0;
              const flagged = flaggedSet.has(item.id);
              const isCurrent = activeQId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => jumpToQuestion('rw', item.partNumber, item.id)}
                  className={`relative h-8 rounded-lg font-mono-num text-xs font-black border transition cursor-pointer ${
                    answered
                      ? 'bg-indigo-600 text-white border-indigo-800'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600 hover:border-indigo-400'
                  } ${isCurrent ? 'ring-2 ring-cyan-400 ring-offset-1' : ''}`}
                >
                  {item.displayLabel}
                  {flagged && (
                    <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-400 border border-white dark:border-slate-900" />
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setPaper('rw');
                setRwPart(9);
                setMobileSheetOpen(false);
                scrollBodyTop();
              }}
              className={`col-span-2 h-8 rounded-lg text-[11px] font-black border transition cursor-pointer ${
                wordCount > 0
                  ? 'bg-emerald-600 text-white border-emerald-800'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600'
              }`}
            >
              56 Viết ({wordCount}t)
            </button>
          </div>
        </div>

        {/* Listening Section */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-300">
            <span>Luyện Nghe (1–25)</span>
            <span className="font-mono-num">
              {stats.lDone}/{stats.lTotal}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {lItems.map((item) => {
              const answered = (answers[item.id] || '').trim().length > 0;
              const flagged = flaggedSet.has(item.id);
              const isCurrent = activeQId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => jumpToQuestion('listening', item.partNumber, item.id)}
                  className={`relative h-8 rounded-lg font-mono-num text-[11px] font-black border transition cursor-pointer ${
                    answered
                      ? 'bg-amber-500 text-white border-amber-700'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600 hover:border-amber-400'
                  } ${isCurrent ? 'ring-2 ring-cyan-400 ring-offset-1' : ''}`}
                >
                  {item.displayLabel}
                  {flagged && (
                    <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-rose-500 border border-white dark:border-slate-900" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 z-[60] h-[100dvh] w-screen bg-slate-100 dark:bg-slate-950 flex flex-col overflow-hidden select-none sm:select-auto"
    >
      {/* 1. DEDICATED FULL-SCREEN CBT TOP HEADER */}
      <header className="shrink-0 bg-slate-900 text-white border-b-2 border-indigo-500/40 px-2 sm:px-4 py-2">
        <div className="max-w-[1600px] mx-auto flex items-center justify-between gap-1.5 sm:gap-3">
          {/* Left: Exam Title + Test Selector + Shuffle */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
            <div className="hidden sm:flex items-center gap-2 px-2.5 py-1 rounded-xl bg-indigo-600/30 border border-indigo-400/40 shrink-0">
              <Award className="w-4 h-4 text-amber-300" />
              <span className="text-xs font-black tracking-wide">PHÒNG THI THỬ</span>
            </div>

            {/* Test 1 / Test 2 / Mix All Toggle */}
            <div className="inline-flex rounded-xl bg-slate-800 p-0.5 border border-slate-700 shrink-0">
              {([1, 2, 'mix'] as const).map((tid) => {
                const active = examData.testId === tid;
                return (
                <button
                  key={String(tid)}
                  type="button"
                  onClick={() => {
                    if (examData.testId !== tid) {
                      if (stats.totalDone > 0 || wordCount > 0) {
                        setPendingResetAction({ type: 'switch', tid });
                      } else {
                        onChangeTestId(tid);
                        setPaper('rw');
                        setRwPart(1);
                        setLPart(1);
                      }
                    }
                  }}
                  className={`px-2 sm:px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-black cursor-pointer transition whitespace-nowrap ${
                    active
                      ? tid === 'mix'
                        ? 'bg-rose-600 text-white shadow-md shadow-rose-500/40 ring-1 ring-rose-300'
                        : 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {tid === 'mix' ? 'Trộn 2 đề' : `Đề ${tid}`}
                </button>
                );
              })}
            </div>

            {/* Paper Switcher (Desktop inline) */}
            <div className="hidden md:inline-flex rounded-xl bg-slate-800 p-0.5 border border-slate-700 gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setPaper('rw');
                  scrollBodyTop();
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-black inline-flex items-center gap-1.5 cursor-pointer transition ${
                  paper === 'rw' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-300 hover:text-white'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Đọc &amp; Viết</span>
                <span className="font-mono-num text-[10px] opacity-80">
                  ({stats.rwDone}/{stats.rwTotal})
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaper('listening');
                  scrollBodyTop();
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-black inline-flex items-center gap-1.5 cursor-pointer transition ${
                  paper === 'listening' ? 'bg-amber-400 text-slate-950 shadow-xs' : 'text-slate-300 hover:text-white'
                }`}
              >
                <Headphones className="w-3.5 h-3.5" />
                <span>Nghe</span>
                <span className="font-mono-num text-[10px] opacity-80">
                  ({stats.lDone}/{stats.lTotal})
                </span>
              </button>
            </div>

            <span className="hidden xl:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[10.5px] font-extrabold shrink-0">
              <Shuffle className="w-3 h-3" />
              Đã đảo câu &amp; đáp án
            </span>
          </div>

          {/* Right: Countdown + Reshuffle + Theme + Fullscreen + Submit + Exit */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <div
              className={`h-8 sm:h-9 px-2 sm:px-3 rounded-xl border font-mono-num text-xs sm:text-sm font-black inline-flex items-center gap-1.5 ${
                isLowTime
                  ? 'bg-rose-600/30 border-rose-400 text-rose-200 animate-pulse'
                  : isWarnTime
                  ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                  : 'bg-slate-800 border-slate-700 text-emerald-300'
              }`}
              title="Thời gian làm bài còn lại"
            >
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>{formatClock(secondsLeft)}</span>
            </div>

            <button
              type="button"
              onClick={() => {
                if (stats.totalDone > 0 || wordCount > 0) {
                  setPendingResetAction({ type: 'reshuffle' });
                } else {
                  onReshuffle();
                }
              }}
              title="Đảo All bộ đề (trộn câu & đáp án mới)"
              className="h-8 w-8 sm:w-auto sm:px-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 border border-rose-400 text-white text-xs font-black inline-flex items-center justify-center gap-1 cursor-pointer shadow-md shadow-rose-500/40 ring-2 ring-rose-400/40 transition"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Đảo All</span>
            </button>

            <button
              type="button"
              onClick={onToggleDark}
              title={dark ? 'Giao diện sáng' : 'Giao diện tối'}
              className="hidden sm:inline-flex h-8 w-8 sm:h-9 sm:w-9 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 items-center justify-center cursor-pointer"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={toggleBrowserFullscreen}
              title={isFullscreen ? 'Thu gọn cửa sổ' : 'Phóng toàn màn hình (F11)'}
              className="hidden sm:inline-flex h-8 w-8 sm:h-9 sm:w-9 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 items-center justify-center cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setConfirmSubmitOpen(true)}
              className="h-8 sm:h-9 px-2.5 sm:px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[11px] sm:text-xs inline-flex items-center gap-1 cursor-pointer shadow-xs"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Nộp bài</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (stats.totalDone > 0 || wordCount > 0) setConfirmExitOpen(true);
                else {
                  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
                  onExitExam();
                }
              }}
              aria-label="Thoát thi thử"
              title="Thoát phòng thi thử"
              className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl bg-slate-800 hover:bg-rose-600/80 border border-slate-700 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mobile Paper Switcher Row (< md) */}
        <div className="md:hidden grid grid-cols-2 gap-1.5 mt-2">
          <button
            type="button"
            onClick={() => {
              setPaper('rw');
              scrollBodyTop();
            }}
            className={`py-1.5 px-2 rounded-xl text-[11px] font-black inline-flex items-center justify-center gap-1.5 cursor-pointer transition ${
              paper === 'rw' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>
              Đọc &amp; Viết ({stats.rwDone}/{stats.rwTotal})
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPaper('listening');
              scrollBodyTop();
            }}
            className={`py-1.5 px-2 rounded-xl text-[11px] font-black inline-flex items-center justify-center gap-1.5 cursor-pointer transition ${
              paper === 'listening' ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'
            }`}
          >
            <Headphones className="w-3.5 h-3.5" />
            <span>
              Nghe ({stats.lDone}/{stats.lTotal})
            </span>
          </button>
        </div>
      </header>

      {/* 2. PART NAVIGATION RIBBON */}
      <div className="shrink-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-2.5 sm:px-4 py-2">
        <div className="max-w-[1600px] mx-auto flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(paper === 'rw' ? RW_PART_TABS : L_PART_TABS).map((tab) => {
            const active = (paper === 'rw' ? rwPart : lPart) === tab.num;
            const st = partCompletion[`${paper}-${tab.num}`];
            const complete = st && st.total > 0 && st.done === st.total;
            return (
              <button
                key={tab.num}
                type="button"
                onClick={() => {
                  if (paper === 'rw') setRwPart(tab.num);
                  else setLPart(tab.num);
                  scrollBodyTop();
                }}
                className={`shrink-0 px-2.5 sm:px-3 py-1.5 rounded-xl border text-[11px] sm:text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition ${
                  active
                    ? paper === 'rw'
                      ? 'bg-indigo-600 text-white border-indigo-700 shadow-xs'
                      : 'bg-amber-500 text-white border-amber-600 shadow-xs'
                    : complete
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                }`}
              >
                <span>
                  {tab.label} · {tab.name}
                </span>
                {st ? (
                  <span
                    className={`font-mono-num text-[10px] px-1.5 py-0.2 rounded-md ${
                      active ? 'bg-white/25 text-white' : 'bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {st.done}/{st.total}
                  </span>
                ) : (
                  <span
                    className={`font-mono-num text-[10px] px-1.5 py-0.2 rounded-md ${
                      active ? 'bg-white/25 text-white' : 'bg-slate-200/80 dark:bg-slate-700'
                    }`}
                  >
                    {wordCount}t
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. MAIN WORKSPACE + DESKTOP QUESTION NAVIGATOR */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Scrollable Exam Canvas */}
        <div ref={bodyScrollRef} className="flex-1 min-w-0 overflow-y-auto px-2.5 sm:px-5 py-3.5 sm:py-5">
          <div className="max-w-6xl mx-auto space-y-4">
            {/* Sticky Listening Audio Player (only when in Listening paper) */}
            {paper === 'listening' && (
              <div className="sticky top-0 z-20 -mt-1 pb-1 bg-slate-100/95 dark:bg-slate-950/95 backdrop-blur-xs">
                <AudioPlayer
                  src={currentListeningAudio}
                  title={`Thi thử ${examLabel} · Listening Part ${lPart} (Track ${String(currentTrackNum).padStart(2, '0')})`}
                  compact
                />
              </div>
            )}

            {/* ==================== R&W PART 1: NOTICES (SHUFFLED) ==================== */}
            {paper === 'rw' && rwPart === 1 && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                <div className="lg:col-span-7 lg:sticky lg:top-0 lg:max-h-[calc(100dvh-11rem)] flex flex-col overflow-hidden tactile-card border-sky-300 dark:border-sky-800">
                  <div className="px-4 py-3 border-b border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-slate-900 shrink-0">
                    <div className="text-xs font-black uppercase tracking-wider text-sky-700 dark:text-sky-300">
                      Reading &amp; Writing • Part 1 (Questions 1–5)
                    </div>
                    <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mt-0.5">
                      {examData.rw.part1.instructions}
                    </p>
                  </div>
                  <div className="p-3.5 overflow-y-auto space-y-2.5">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/70 dark:border-slate-700">
                      <span className="font-extrabold text-indigo-700 dark:text-indigo-300">Example 0: </span>
                      {examData.rw.part1.example.statement}{' '}
                      <span className="inline-block ml-1 rounded-md bg-slate-900 text-white px-1.5 py-0.5 font-mono-num text-[11px] font-bold">
                        Answer: {examData.rw.part1.example.displayAnswer}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {examData.rw.part1.notices.map((n) => (
                        <div
                          key={n.displayLetter}
                          className="rounded-xl border-2 border-slate-200 bg-white p-2.5 dark:bg-slate-800 dark:border-slate-600"
                        >
                          <div className="flex items-start gap-2">
                            <span className="w-7 h-7 rounded-lg bg-sky-600 text-white font-black text-xs flex items-center justify-center shrink-0">
                              {n.displayLetter}
                            </span>
                            <div className="text-xs sm:text-[13px] leading-snug text-slate-800 dark:text-slate-100 min-w-0">
                              {n.title && <div className="font-extrabold text-slate-950 dark:text-white">{n.title}</div>}
                              {n.lines.map((line, i) => (
                                <div key={i}>{line}</div>
                              ))}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-5 space-y-3">
                  {examData.rw.part1.questions.map((q) => {
                    const chosenCanonical = answers[q.id] || '';
                    return (
                      <div
                        key={q.id}
                        id={`exam-qcard-${q.id}`}
                        className="tactile-card p-3.5 sm:p-4 border-slate-300 dark:border-slate-700 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-xl bg-indigo-600 text-white font-mono-num font-black text-sm flex items-center justify-center shrink-0">
                              {q.displayNumber}
                            </span>
                            <p className="text-sm font-bold leading-snug text-slate-900 dark:text-white pt-0.5">
                              {q.statement}
                            </p>
                          </div>
                          {renderFlagBtn(q.id)}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {examData.rw.part1.notices.map((n) => {
                            const selected = chosenCanonical === n.canonicalLetter;
                            return (
                              <button
                                key={n.displayLetter}
                                type="button"
                                onClick={() => {
                                  setActiveQId(q.id);
                                  onAnswerChange(q.id, n.canonicalLetter);
                                }}
                                className={`tactile-btn w-9 h-9 rounded-xl font-extrabold text-sm cursor-pointer ${
                                  selected
                                    ? 'bg-indigo-600 text-white border-indigo-800'
                                    : 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-indigo-50 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600'
                                }`}
                              >
                                {n.displayLetter}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ==================== R&W PART 2 & 3A (SHUFFLED MCQ) ==================== */}
            {paper === 'rw' && (rwPart === 2 || rwPart === 3) && (
              <div className="space-y-4">
                {rwPart === 2 && (
                  <>
                    <div className="tactile-card p-4 border-emerald-300 dark:border-emerald-800">
                      <div className="text-xs font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mb-1">
                        Part 2 • Questions 6–10 • {examData.rw.part2.topicVi}
                      </div>
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">
                        {examData.rw.part2.instructions}
                      </p>
                      <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/70 dark:border-slate-700">
                        <span className="font-extrabold text-emerald-700 dark:text-emerald-300">Example 0: </span>
                        {examData.rw.part2.example.prompt} →{' '}
                        <strong className="text-slate-900 dark:text-white">{examData.rw.part2.example.answerText}</strong>
                      </div>
                    </div>

                    {examData.rw.part2.questions.map((q) => {
                      const chosenCanonical = answers[q.id] || '';
                      return (
                        <div
                          key={q.id}
                          id={`exam-qcard-${q.id}`}
                          className="tactile-card p-4 border-slate-300 dark:border-slate-700 space-y-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <span className="w-8 h-8 rounded-xl bg-emerald-600 text-white font-mono-num font-black text-sm flex items-center justify-center shrink-0">
                                {q.displayNumber}
                              </span>
                              <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white pt-0.5 leading-relaxed">
                                {q.prompt}
                              </p>
                            </div>
                            {renderFlagBtn(q.id)}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            {q.options.map((opt) => {
                              const selected = chosenCanonical === opt.canonicalLetter;
                              return (
                                <button
                                  key={opt.displayLetter}
                                  type="button"
                                  onClick={() => {
                                    setActiveQId(q.id);
                                    onAnswerChange(q.id, opt.canonicalLetter);
                                  }}
                                  className={`tactile-btn rounded-xl px-3.5 py-2.5 text-left font-bold text-sm flex items-center gap-2.5 cursor-pointer ${
                                    selected
                                      ? 'bg-indigo-600 text-white border-indigo-800'
                                      : 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-emerald-50 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600'
                                  }`}
                                >
                                  <span className="w-7 h-7 rounded-lg bg-black/10 dark:bg-white/10 flex items-center justify-center font-black text-xs shrink-0">
                                    {opt.displayLetter}
                                  </span>
                                  <span>{opt.text}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </>
                )}

                {rwPart === 3 && (
                  <>
                    <div className="tactile-card p-4 border-violet-300 dark:border-violet-800">
                      <div className="text-xs font-black uppercase tracking-wider text-violet-700 dark:text-violet-300 mb-1">
                        Part 3A • Questions 11–15 • Hội thoại ngắn
                      </div>
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                        {examData.rw.part3Short.instructions}
                      </p>
                    </div>

                    {examData.rw.part3Short.questions.map((q) => {
                      const chosenCanonical = answers[q.id] || '';
                      return (
                        <div
                          key={q.id}
                          id={`exam-qcard-${q.id}`}
                          className="tactile-card p-4 border-slate-300 dark:border-slate-700 space-y-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <span className="w-8 h-8 rounded-xl bg-violet-600 text-white font-mono-num font-black text-sm flex items-center justify-center shrink-0">
                                {q.displayNumber}
                              </span>
                              <div className="rounded-2xl rounded-tl-sm bg-violet-50 border border-violet-200 px-3.5 py-2 text-sm font-extrabold text-violet-950 dark:bg-violet-950/40 dark:border-violet-800 dark:text-violet-100">
                                “{q.prompt}”
                              </div>
                            </div>
                            {renderFlagBtn(q.id)}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            {q.options.map((opt) => {
                              const selected = chosenCanonical === opt.canonicalLetter;
                              return (
                                <button
                                  key={opt.displayLetter}
                                  type="button"
                                  onClick={() => {
                                    setActiveQId(q.id);
                                    onAnswerChange(q.id, opt.canonicalLetter);
                                  }}
                                  className={`tactile-btn rounded-xl px-3.5 py-2.5 text-left font-bold text-sm flex items-center gap-2.5 cursor-pointer ${
                                    selected
                                      ? 'bg-indigo-600 text-white border-indigo-800'
                                      : 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-violet-50 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600'
                                  }`}
                                >
                                  <span className="w-7 h-7 rounded-lg bg-black/10 dark:bg-white/10 flex items-center justify-center font-black text-xs shrink-0">
                                    {opt.displayLetter}
                                  </span>
                                  <span>{opt.text}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}

                    {/* Part 3B Dialogue Matching with Drag & Drop (Shuffled A-H Bank) */}
                    <div className="tactile-card p-4 border-violet-400 dark:border-violet-700 space-y-3">
                      <div>
                        <div className="text-xs font-black uppercase tracking-wider text-violet-700 dark:text-violet-300">
                          Part 3B • Questions 16–20 • Kéo thả ghép hội thoại ({examData.rw.part3Dialogue.speakerA} &amp;{' '}
                          {examData.rw.part3Dialogue.speakerB})
                        </div>
                        <p className="text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 mt-0.5">
                          {examData.rw.part3Dialogue.instructions}
                        </p>
                      </div>

                      <DialogueDragDropBoard
                        speakerA={examData.rw.part3Dialogue.speakerA}
                        speakerB={examData.rw.part3Dialogue.speakerB}
                        lines={examData.rw.part3Dialogue.lines}
                        options={examData.rw.part3Dialogue.options}
                        questions={examData.rw.part3Dialogue.questions}
                        answers={answers}
                        onAnswerChange={onAnswerChange}
                        onFocusQuestion={setActiveQId}
                        cardIdPrefix="exam-qcard-"
                        renderSlotAction={(qId) => renderFlagBtn(qId)}
                        shuffled
                        stickyTopClass="lg:top-0 lg:max-h-[calc(100dvh-11rem)]"
                      />
                    </div>
                  </>
                )}
              </div>
            )}

            {/* ==================== R&W PART 4: READING COMPREHENSION (SHUFFLED QUESTIONS) ==================== */}
            {paper === 'rw' && rwPart === 4 && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                <div className="lg:col-span-6 lg:sticky lg:top-0 lg:max-h-[calc(100dvh-11rem)] flex flex-col overflow-hidden tactile-card border-rose-300 dark:border-rose-800">
                  <div className="px-4 py-3 border-b border-rose-200 dark:border-rose-800 bg-rose-50/50 dark:bg-slate-900 shrink-0">
                    <div className="text-xs font-black uppercase tracking-wider text-rose-700 dark:text-rose-300">
                      Part 4 • Questions 21–27 • Bài đọc hiểu
                    </div>
                  </div>
                  <div className="p-4 sm:p-5 overflow-y-auto space-y-3">
                    <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                      {examData.rw.part4.title}
                    </h3>
                    {examData.rw.part4.paragraphs.map((para, i) => (
                      <p key={i} className="text-sm sm:text-base leading-relaxed font-medium text-slate-800 dark:text-slate-200">
                        {para}
                      </p>
                    ))}
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-700 text-xs text-slate-500 font-semibold">
                      Example 0: {examData.rw.part4.example.statement} →{' '}
                      <strong className="text-emerald-700 dark:text-emerald-400">
                        {examData.rw.part4.example.answer} ({examData.rw.part4.example.answer === 'A' ? 'Right' : 'Wrong'})
                      </strong>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-6 space-y-3">
                  {examData.rw.part4.questions.map((q) => {
                    const chosen = answers[q.id] || '';
                    return (
                      <div
                        key={q.id}
                        id={`exam-qcard-${q.id}`}
                        className="tactile-card p-4 border-slate-300 dark:border-slate-700 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-xl bg-rose-600 text-white font-mono-num font-black text-sm flex items-center justify-center shrink-0">
                              {q.displayNumber}
                            </span>
                            <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white pt-0.5">
                              {q.statement}
                            </p>
                          </div>
                          {renderFlagBtn(q.id)}
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          {[
                            { letter: 'A', label: 'Right', vi: 'Đúng' },
                            { letter: 'B', label: 'Wrong', vi: 'Sai' },
                            { letter: 'C', label: "Doesn't say", vi: 'K. đề cập' },
                          ].map((opt) => {
                            const selected = chosen === opt.letter;
                            return (
                              <button
                                key={opt.letter}
                                type="button"
                                onClick={() => {
                                  setActiveQId(q.id);
                                  onAnswerChange(q.id, opt.letter);
                                }}
                                className={`tactile-btn rounded-xl px-2 py-2 text-center cursor-pointer ${
                                  selected
                                    ? 'bg-indigo-600 text-white border-indigo-800'
                                    : 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-rose-50 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600'
                                }`}
                              >
                                <div className="text-xs sm:text-sm font-extrabold">
                                  {opt.letter}. {opt.label}
                                </div>
                                <div className="text-[10.5px] opacity-80 font-semibold">{opt.vi}</div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ==================== R&W PART 5: CLOZE ARTICLE (SHUFFLED OPTIONS) ==================== */}
            {paper === 'rw' && rwPart === 5 && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                <div className="lg:col-span-6 lg:sticky lg:top-0 lg:max-h-[calc(100dvh-11rem)] flex flex-col overflow-hidden tactile-card border-teal-300 dark:border-teal-800">
                  <div className="px-4 py-3 border-b border-teal-200 dark:border-teal-800 bg-teal-50/50 dark:bg-slate-900 shrink-0">
                    <div className="text-xs font-black uppercase tracking-wider text-teal-700 dark:text-teal-300">
                      Part 5 • Questions 28–35 • Bài đọc điền từ
                    </div>
                  </div>
                  <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5">
                    <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                      {examData.rw.part5.title}
                    </h3>
                    <div className="space-y-3 text-sm sm:text-base leading-loose text-slate-800 dark:text-slate-200">
                      {examData.rw.part5.paragraphs.map((para, pi) => (
                        <p key={pi} className="font-medium">
                          {para.split(/(\{\d+\})/g).map((seg, si) => {
                            const m = seg.match(/^\{(\d+)\}$/);
                            if (!m) return <span key={si}>{seg}</span>;
                            const qn = Number(m[1]);
                            if (qn === 0) {
                              return (
                                <span
                                  key={si}
                                  className="inline-block mx-1 px-2 py-0.5 rounded-lg bg-slate-200 dark:bg-slate-700 font-extrabold text-sm"
                                >
                                  (0) {examData.rw.part5.example.answerWord}
                                </span>
                              );
                            }
                            const qObj = examData.rw.part5.questions.find((q) => q.canonicalNumber === qn)!;
                            const chosenCanonical = answers[qObj.id] || '';
                            const chosenWord = qObj.options.find((o) => o.canonicalLetter === chosenCanonical)?.text;
                            return (
                              <span
                                key={si}
                                className={`inline-block mx-1 px-2 py-0.5 rounded-lg border-2 font-extrabold text-sm ${
                                  chosenWord
                                    ? 'bg-indigo-100 border-indigo-400 text-indigo-900 dark:bg-indigo-900/60 dark:text-indigo-100'
                                    : 'bg-amber-50 border-dashed border-amber-400 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200'
                                }`}
                              >
                                ({qn}) {chosenWord || '______'}
                              </span>
                            );
                          })}
                        </p>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-6 space-y-3">
                  {examData.rw.part5.questions.map((q) => {
                    const chosenCanonical = answers[q.id] || '';
                    return (
                      <div
                        key={q.id}
                        id={`exam-qcard-${q.id}`}
                        className="tactile-card p-3.5 sm:p-4 border-slate-300 dark:border-slate-700 space-y-2.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="px-2.5 py-1 rounded-lg bg-teal-600 text-white font-mono-num font-black text-xs">
                            Câu {q.displayNumber}
                          </span>
                          {renderFlagBtn(q.id)}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          {q.options.map((opt) => {
                            const selected = chosenCanonical === opt.canonicalLetter;
                            return (
                              <button
                                key={opt.displayLetter}
                                type="button"
                                onClick={() => {
                                  setActiveQId(q.id);
                                  onAnswerChange(q.id, opt.canonicalLetter);
                                }}
                                className={`tactile-btn rounded-xl px-2.5 py-2 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer ${
                                  selected
                                    ? 'bg-indigo-600 text-white border-indigo-800'
                                    : 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-teal-50 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600'
                                }`}
                              >
                                <span className="font-extrabold opacity-75">{opt.displayLetter}.</span>
                                <span>{opt.text}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ==================== R&W PART 6: WORD SPELLING (SHUFFLED) ==================== */}
            {paper === 'rw' && rwPart === 6 && (
              <div className="space-y-3">
                <div className="tactile-card p-4 border-amber-300 dark:border-amber-800">
                  <div className="text-xs font-black uppercase tracking-wider text-amber-700 dark:text-amber-300 mb-1">
                    Part 6 • Questions 36–40 • {examData.rw.part6.topicVi}
                  </div>
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                    {examData.rw.part6.instructions}
                  </p>
                  <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    Example 0: {examData.rw.part6.example.clue} →{' '}
                    <span className="font-mono-num uppercase tracking-widest bg-slate-900 text-white px-2 py-0.5 rounded-md">
                      {examData.rw.part6.example.answer}
                    </span>
                  </div>
                </div>

                {examData.rw.part6.questions.map((q) => {
                  const val = answers[q.id] || '';
                  return (
                    <div
                      key={q.id}
                      id={`exam-qcard-${q.id}`}
                      className="tactile-card p-4 border-slate-300 dark:border-slate-700 flex flex-col md:flex-row md:items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3">
                        <span className="w-8 h-8 rounded-xl bg-amber-500 text-white font-mono-num font-black text-sm flex items-center justify-center shrink-0">
                          {q.displayNumber}
                        </span>
                        <div>
                          <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">{q.clue}</p>
                          <div className="flex flex-wrap items-center gap-1 mt-1.5">
                            {Array.from({ length: q.totalLength }).map((_, idx) => {
                              const ch =
                                idx === 0
                                  ? q.firstLetter
                                  : (val.toLowerCase().startsWith(q.firstLetter) ? val[idx] : val[idx - 1]) || '';
                              return (
                                <span
                                  key={idx}
                                  className={`w-6 h-7 sm:w-7 sm:h-8 rounded-lg border-2 font-mono-num font-extrabold text-xs sm:text-sm flex items-center justify-center uppercase ${
                                    idx === 0
                                      ? 'bg-amber-100 border-amber-500 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200'
                                      : 'bg-slate-50 border-slate-300 text-slate-800 dark:bg-slate-800 dark:border-slate-600 dark:text-white'
                                  }`}
                                >
                                  {ch}
                                </span>
                              );
                            })}
                            <span className="ml-1.5 text-xs font-bold text-slate-500">({q.totalLength} chữ)</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <input
                          type="text"
                          value={val}
                          onFocus={() => setActiveQId(q.id)}
                          onChange={(e) => onAnswerChange(q.id, e.target.value)}
                          placeholder={`Gõ cả từ (${q.firstLetter}...)`}
                          className="w-44 sm:w-48 rounded-xl border-2 border-slate-300 bg-white px-3 py-2 font-mono-num text-sm font-bold text-slate-900 focus:border-indigo-500 focus:outline-none dark:bg-slate-800 dark:border-slate-600 dark:text-white"
                        />
                        {renderFlagBtn(q.id)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* ==================== R&W PART 7: OPEN CLOZE ==================== */}
            {paper === 'rw' && rwPart === 7 && (
              <div className="tactile-card p-4 sm:p-6 border-indigo-300 dark:border-indigo-800 space-y-4">
                <div>
                  <div className="text-xs font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                    Part 7 • Questions 41–50 • Điền ĐÚNG 1 TỪ vào email / lá thư
                  </div>
                  <p className="text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 mt-0.5">
                    {examData.rw.part7.intro}
                  </p>
                </div>

                <div className="rounded-2xl border-2 border-slate-300 bg-amber-50/40 dark:bg-slate-800/70 dark:border-slate-600 p-4 sm:p-5 space-y-3.5">
                  {examData.rw.part7.headerLines && (
                    <div className="pb-2.5 border-b border-slate-200 dark:border-slate-700 space-y-0.5 text-xs sm:text-sm font-bold">
                      {examData.rw.part7.headerLines.map((h, i) => (
                        <div key={i}>{h}</div>
                      ))}
                    </div>
                  )}
                  {examData.rw.part7.salutation && (
                    <div className="text-sm sm:text-base font-extrabold">{examData.rw.part7.salutation}</div>
                  )}
                  <div className="space-y-3.5 text-sm sm:text-base leading-[2.3] text-slate-800 dark:text-slate-100">
                    {examData.rw.part7.paragraphs.map((para, pi) => (
                      <p key={pi} className="font-medium">
                        {para.split(/(\{\d+\})/g).map((seg, si) => {
                          const m = seg.match(/^\{(\d+)\}$/);
                          if (!m) return <span key={si}>{seg}</span>;
                          const qn = Number(m[1]);
                          if (qn === 0) {
                            return (
                              <span
                                key={si}
                                className="inline-block mx-1 px-2 py-0.5 rounded-lg bg-slate-200 dark:bg-slate-700 font-mono-num font-extrabold text-sm"
                              >
                                (0) {examData.rw.part7.example.answer}
                              </span>
                            );
                          }
                          const qObj = examData.rw.part7.questions.find((q) => q.number === qn)!;
                          const val = answers[qObj.id] || '';
                          return (
                            <span
                              key={si}
                              id={`exam-qcard-${qObj.id}`}
                              className="inline-flex items-center gap-1 mx-1 align-middle"
                            >
                              <span className="text-xs font-mono-num font-black text-indigo-700 dark:text-indigo-300">
                                ({qn})
                              </span>
                              <input
                                type="text"
                                value={val}
                                onFocus={() => setActiveQId(qObj.id)}
                                onChange={(e) => onAnswerChange(qObj.id, e.target.value)}
                                placeholder="..."
                                aria-label={`Question ${qn}`}
                                className="w-24 sm:w-28 rounded-xl border-2 border-indigo-300 bg-white dark:bg-slate-900 dark:border-indigo-700 px-2 py-0.5 text-center font-mono-num text-sm font-extrabold focus:border-indigo-600 focus:outline-none"
                              />
                            </span>
                          );
                        })}
                      </p>
                    ))}
                  </div>
                  {examData.rw.part7.signOff && (
                    <div className="pt-2 space-y-0.5 text-sm sm:text-base font-extrabold">
                      {examData.rw.part7.signOff.map((s, i) => (
                        <div key={i}>{s}</div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ==================== R&W PART 8: INFORMATION TRANSFER ==================== */}
            {paper === 'rw' && rwPart === 8 && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                <div className="lg:col-span-6 lg:sticky lg:top-0 lg:max-h-[calc(100dvh-11rem)] lg:overflow-y-auto space-y-3">
                  <div className="tactile-card p-4 border-sky-400 dark:border-sky-700">
                    <div className="text-xs font-black uppercase tracking-wider text-sky-700 dark:text-sky-300 mb-1">
                      Quảng cáo (Advertisement)
                    </div>
                    <h3 className="text-lg font-black text-slate-900 dark:text-white">{examData.rw.part8.adTitle}</h3>
                    {examData.rw.part8.adSubtitle && (
                      <div className="text-xs font-bold text-sky-800 dark:text-sky-300 mb-2">
                        {examData.rw.part8.adSubtitle}
                      </div>
                    )}
                    <ul className="space-y-1.5 text-sm font-bold text-slate-800 dark:text-slate-100">
                      {examData.rw.part8.adLines.map((line, i) => (
                        <li
                          key={i}
                          className="rounded-xl bg-sky-50/70 dark:bg-slate-800 border border-sky-200 dark:border-slate-700 px-3 py-1.5"
                        >
                          {line}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="tactile-card p-4 border-violet-400 dark:border-violet-700">
                    <div className="text-xs font-black uppercase tracking-wider text-violet-700 dark:text-violet-300 mb-1.5">
                      Email đính kèm
                    </div>
                    <div className="text-xs font-bold text-slate-600 dark:text-slate-300 mb-2 space-y-0.5">
                      <div>From: {examData.rw.part8.emailFrom}</div>
                      <div>To: {examData.rw.part8.emailTo}</div>
                    </div>
                    <p className="text-sm sm:text-base leading-relaxed font-medium text-slate-800 dark:text-slate-100">
                      {examData.rw.part8.emailBody}
                    </p>
                  </div>
                </div>

                <div className="lg:col-span-6 tactile-card p-4 sm:p-5 border-emerald-400 dark:border-emerald-700 space-y-3">
                  <div className="text-center pb-3 border-b border-slate-200 dark:border-slate-700">
                    <h3 className="text-lg font-black text-slate-900 dark:text-white">{examData.rw.part8.notesTitle}</h3>
                    <p className="text-xs sm:text-sm font-bold italic text-emerald-700 dark:text-emerald-300">
                      {examData.rw.part8.notesSubtitle}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 px-3.5 py-2 text-sm font-bold">
                    <span className="text-slate-600 dark:text-slate-300">{examData.rw.part8.givenField.label}</span>
                    <span className="font-extrabold italic">{examData.rw.part8.givenField.value}</span>
                  </div>

                  {examData.rw.part8.questions.map((q) => {
                    const val = answers[q.id] || '';
                    return (
                      <div
                        key={q.id}
                        id={`exam-qcard-${q.id}`}
                        className="rounded-2xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2">
                          <span className="w-7 h-7 rounded-lg bg-emerald-600 text-white font-mono-num font-black text-xs flex items-center justify-center shrink-0">
                            {q.number}
                          </span>
                          <span className="text-sm font-extrabold text-slate-800 dark:text-slate-100">{q.label}</span>
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {q.prefix && <span className="font-mono-num font-extrabold text-sm">{q.prefix}</span>}
                          <input
                            type="text"
                            value={val}
                            onFocus={() => setActiveQId(q.id)}
                            onChange={(e) => onAnswerChange(q.id, e.target.value)}
                            placeholder="Nhập đáp án..."
                            className="w-40 sm:w-48 rounded-xl border-2 border-slate-300 bg-white px-3 py-1.5 font-mono-num text-sm font-bold focus:border-emerald-500 focus:outline-none dark:bg-slate-900 dark:border-slate-600 dark:text-white"
                          />
                          {q.suffix && <span className="font-mono-num font-extrabold text-sm">{q.suffix}</span>}
                          {renderFlagBtn(q.id)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ==================== R&W PART 9: WRITING (CLEAN EXAM PAD ONLY) ==================== */}
            {paper === 'rw' && rwPart === 9 && (
              <div className="tactile-card p-4 sm:p-6 border-emerald-400 dark:border-emerald-700 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                    <PenTool className="w-4 h-4" />
                    Part 9 • Question 56 • Viết ngắn (25–35 từ)
                  </div>
                  <span
                    className={`font-mono-num text-xs font-black px-3 py-1 rounded-xl border-2 ${
                      wordCount >= 25 && wordCount <= 38
                        ? 'bg-emerald-100 border-emerald-500 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-100'
                        : wordCount > 0
                        ? 'bg-amber-100 border-amber-400 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100'
                        : 'bg-slate-100 border-slate-300 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {wordCount} từ (Mục tiêu: 25–35 từ)
                  </span>
                </div>

                <div className="rounded-2xl border-2 border-indigo-300 bg-indigo-50/70 dark:bg-indigo-950/40 dark:border-indigo-700 p-4 space-y-2">
                  <p className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                    {examData.rw.part9.promptHeader}
                  </p>
                  <ul className="space-y-1.5">
                    {examData.rw.part9.bulletPoints.map((b, i) => (
                      <li key={i} className="flex items-center gap-2 text-xs sm:text-sm font-bold text-indigo-900 dark:text-indigo-200">
                        <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-xs font-black flex items-center justify-center shrink-0">
                          {i + 1}
                        </span>
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <textarea
                  rows={7}
                  value={writingDraft}
                  onChange={(e) => onWritingChange(e.target.value)}
                  placeholder="Viết bài trả lời 25–35 từ của bạn vào đây..."
                  className="w-full rounded-2xl border-2 border-slate-300 bg-white p-4 text-sm sm:text-base font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:bg-slate-900 dark:border-slate-600 dark:text-white"
                />
                <p className="text-[11px] font-semibold text-slate-500">
                  * Trong chế độ Thi thử Full, phần bài mẫu &amp; gợi ý chấm AI sẽ ẩn để đảm bảo giống phòng thi thật.
                </p>
              </div>
            )}

            {/* ==================== LISTENING PART 1: PICTURE CARDS (OPTIONS SHUFFLED) ==================== */}
            {paper === 'listening' && lPart === 1 && (
              <div className="space-y-4">
                {examData.listening.part1.questions.map((q) => {
                  const chosenCanonical = answers[q.id] || '';
                  return (
                    <div
                      key={q.id}
                      id={`exam-qcard-${q.id}`}
                      className="tactile-card p-4 border-slate-300 dark:border-slate-700 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-xl bg-amber-500 text-white font-mono-num font-black text-sm flex items-center justify-center shrink-0">
                            {q.displayNumber}
                          </span>
                          <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                            {q.prompt}
                          </h3>
                        </div>
                        {renderFlagBtn(q.id)}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {q.options.map((opt) => {
                          const selected = chosenCanonical === opt.canonicalLetter;
                          return (
                            <button
                              key={opt.displayLetter}
                              type="button"
                              onClick={() => {
                                setActiveQId(q.id);
                                onAnswerChange(q.id, opt.canonicalLetter);
                              }}
                              className={`tactile-btn rounded-2xl p-2.5 flex flex-col items-center gap-2 cursor-pointer ${
                                selected
                                  ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 ring-2 ring-indigo-400/50'
                                  : 'border-slate-300 bg-white hover:border-amber-400 dark:bg-slate-800 dark:border-slate-600'
                              }`}
                            >
                              {opt.image && (
                                <div className="w-full rounded-xl overflow-hidden bg-white border border-slate-200 p-1">
                                  <img
                                    src={opt.image}
                                    alt={`Question ${q.displayNumber} ${opt.displayLetter}`}
                                    className="w-full h-32 sm:h-36 object-contain"
                                    loading="lazy"
                                  />
                                </div>
                              )}
                              <div className="flex items-center gap-2">
                                <span
                                  className={`w-7 h-7 rounded-lg font-extrabold text-xs flex items-center justify-center ${
                                    selected ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-white'
                                  }`}
                                >
                                  {opt.displayLetter}
                                </span>
                                <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100">
                                  {opt.text}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* ==================== LISTENING PART 2: MATCHING (RIGHT BANK SHUFFLED) ==================== */}
            {paper === 'listening' && lPart === 2 && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                <div className="lg:col-span-7 space-y-3">
                  <div className="tactile-card p-3.5 border-amber-300 dark:border-amber-800 text-xs sm:text-sm">
                    <p className="font-bold text-slate-800 dark:text-slate-100 mb-1">
                      {examData.listening.part2.instructions}
                    </p>
                    <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      Example 0: <strong>{examData.listening.part2.example.left}</strong> →{' '}
                      <span className="inline-block rounded-md bg-slate-900 text-white px-2 py-0.5">
                        {examData.listening.part2.example.displayRightLetter} ({examData.listening.part2.example.rightLabel})
                      </span>
                    </p>
                  </div>

                  {examData.listening.part2.questions.map((q) => {
                    const chosenCanonical = answers[q.id] || '';
                    return (
                      <div
                        key={q.id}
                        id={`exam-qcard-${q.id}`}
                        className="tactile-card p-3.5 border-slate-300 dark:border-slate-700 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span className="w-8 h-8 rounded-xl bg-amber-500 text-white font-mono-num font-black text-sm flex items-center justify-center shrink-0">
                              {q.number}
                            </span>
                            <span className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                              {q.leftItem}
                            </span>
                          </div>
                          {renderFlagBtn(q.id)}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {examData.listening.part2.rightOptions.map((opt) => {
                            const sel = chosenCanonical === opt.canonicalLetter;
                            return (
                              <button
                                key={opt.displayLetter}
                                type="button"
                                onClick={() => {
                                  setActiveQId(q.id);
                                  onAnswerChange(q.id, opt.canonicalLetter);
                                }}
                                className={`tactile-btn w-9 h-9 rounded-xl font-extrabold text-xs cursor-pointer ${
                                  sel
                                    ? 'bg-indigo-600 text-white border-indigo-800'
                                    : 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-amber-50 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600'
                                }`}
                                title={opt.text}
                              >
                                {opt.displayLetter}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="lg:col-span-5 lg:sticky lg:top-16 tactile-card border-amber-300 dark:border-amber-800 overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-slate-900 text-xs font-black uppercase tracking-wider text-amber-800 dark:text-amber-300">
                    {examData.listening.part2.rightHeader} (A–H · đã đảo)
                  </div>
                  <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {examData.listening.part2.rightOptions.map((opt) => (
                      <div
                        key={opt.displayLetter}
                        className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/50 px-2.5 py-2 dark:bg-slate-800 dark:border-slate-700"
                      >
                        <span className="w-6 h-6 rounded-lg bg-amber-500 text-white font-extrabold text-xs flex items-center justify-center shrink-0">
                          {opt.displayLetter}
                        </span>
                        <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">{opt.text}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ==================== LISTENING PART 3: MCQ (OPTIONS SHUFFLED) ==================== */}
            {paper === 'listening' && lPart === 3 && (
              <div className="space-y-3">
                <div className="tactile-card p-3.5 border-amber-300 dark:border-amber-800 text-xs sm:text-sm">
                  <p className="font-bold text-slate-800 dark:text-slate-100 mb-1">
                    {examData.listening.part3.instructions}
                  </p>
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Example 0: {examData.listening.part3.example.prompt} →{' '}
                    <strong className="text-emerald-700 dark:text-emerald-400">
                      {examData.listening.part3.example.answer}
                    </strong>
                  </p>
                </div>

                {examData.listening.part3.questions.map((q) => {
                  const chosenCanonical = answers[q.id] || '';
                  return (
                    <div
                      key={q.id}
                      id={`exam-qcard-${q.id}`}
                      className="tactile-card p-4 border-slate-300 dark:border-slate-700 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-xl bg-amber-500 text-white font-mono-num font-black text-sm flex items-center justify-center shrink-0">
                            {q.displayNumber}
                          </span>
                          <p className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">{q.prompt}</p>
                        </div>
                        {renderFlagBtn(q.id)}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {q.options.map((opt) => {
                          const selected = chosenCanonical === opt.canonicalLetter;
                          return (
                            <button
                              key={opt.displayLetter}
                              type="button"
                              onClick={() => {
                                setActiveQId(q.id);
                                onAnswerChange(q.id, opt.canonicalLetter);
                              }}
                              className={`tactile-btn rounded-xl px-3.5 py-2.5 text-left font-bold text-sm flex items-center gap-2.5 cursor-pointer ${
                                selected
                                  ? 'bg-indigo-600 text-white border-indigo-800'
                                  : 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-amber-50 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600'
                              }`}
                            >
                              <span className="w-7 h-7 rounded-lg bg-black/10 dark:bg-white/10 flex items-center justify-center font-black text-xs shrink-0">
                                {opt.displayLetter}
                              </span>
                              <span>{opt.text}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* ==================== LISTENING PART 4 & 5: FORM COMPLETION ==================== */}
            {paper === 'listening' && (lPart === 4 || lPart === 5) && (() => {
              const part = lPart === 4 ? examData.listening.part4 : examData.listening.part5;
              return (
                <div className="tactile-card p-4 sm:p-6 border-amber-400 dark:border-amber-700 space-y-4">
                  <p className="text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300">{part.instructions}</p>
                  <div className="max-w-2xl mx-auto rounded-2xl border-2 border-slate-300 bg-white dark:bg-slate-900 dark:border-slate-600 p-4 sm:p-5 space-y-3">
                    <div className="text-center pb-2.5 border-b border-slate-200 dark:border-slate-700">
                      <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">{part.formTitle}</h3>
                      {part.formHeaderLines && (
                        <div className="flex flex-wrap justify-center gap-4 mt-1.5 text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300">
                          {part.formHeaderLines.map((h, i) => (
                            <span key={i}>{h}</span>
                          ))}
                        </div>
                      )}
                    </div>
                    {part.givenFields.map((gf, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between rounded-xl bg-slate-100 dark:bg-slate-800 px-3.5 py-2 text-sm font-bold"
                      >
                        <span className="text-slate-600 dark:text-slate-300">{gf.label}</span>
                        <span className="font-extrabold italic">{gf.value}</span>
                      </div>
                    ))}
                    {part.questions.map((q) => {
                      const val = answers[q.id] || '';
                      return (
                        <div
                          key={q.id}
                          id={`exam-qcard-${q.id}`}
                          className="rounded-2xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2">
                            <span className="w-7 h-7 rounded-lg bg-amber-500 text-white font-mono-num font-black text-xs flex items-center justify-center shrink-0">
                              {q.number}
                            </span>
                            <span className="text-sm font-extrabold text-slate-800 dark:text-slate-100">{q.label}</span>
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {q.prefix && <span className="font-mono-num font-extrabold text-sm">{q.prefix}</span>}
                            <input
                              type="text"
                              value={val}
                              onFocus={() => setActiveQId(q.id)}
                              onChange={(e) => onAnswerChange(q.id, e.target.value)}
                              placeholder="Nghe & điền..."
                              className="w-40 sm:w-48 rounded-xl border-2 border-slate-300 bg-white px-3 py-1.5 font-mono-num text-sm font-bold focus:border-amber-500 focus:outline-none dark:bg-slate-900 dark:border-slate-600 dark:text-white"
                            />
                            {q.suffix && <span className="font-mono-num font-extrabold text-sm">{q.suffix}</span>}
                            {renderFlagBtn(q.id)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* Desktop Next / Prev Part Bar */}
            <div className="hidden lg:flex items-center justify-between pt-2 pb-4 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                disabled={isAtVeryStart}
                onClick={goPrevStep}
                className="px-4 py-2.5 rounded-2xl border-2 border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer hover:border-indigo-400"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Phần trước</span>
              </button>
              <button
                type="button"
                onClick={goNextStep}
                className={`tactile-btn px-5 py-2.5 rounded-2xl text-xs font-black inline-flex items-center gap-1.5 cursor-pointer ${
                  isAtVeryEnd
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-800'
                    : 'bg-indigo-600 hover:bg-indigo-500 text-white border-indigo-900'
                }`}
              >
                <span>{isAtVeryEnd ? 'Hoàn thành & Nộp bài' : 'Chuyển sang Phần tiếp theo'}</span>
                {isAtVeryEnd ? <Send className="w-3.5 h-3.5" /> : <ChevronRight className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>

        {/* Desktop Right Question Map Sidebar */}
        <aside className="hidden lg:flex w-68 xl:w-72 shrink-0 border-l-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex-col">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-white inline-flex items-center gap-1.5">
              <Grid2x2 className="w-4 h-4 text-indigo-600" />
              Bảng câu hỏi (80)
            </span>
            <span className="text-[11px] font-bold text-slate-500">{examLabel}</span>
          </div>
          <div className="flex-1 overflow-y-auto p-3.5">{renderNavigatorGrid()}</div>
          <div className="p-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setConfirmSubmitOpen(true)}
              className="tactile-btn w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-800 text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Nộp bài ({stats.totalDone}/80)</span>
            </button>
          </div>
        </aside>
      </div>

      {/* 4. STICKY MOBILE BOTTOM CBT BAR (< lg) */}
      <footer className="lg:hidden shrink-0 bg-white dark:bg-slate-900 border-t-2 border-slate-300 dark:border-slate-700 px-2 py-2">
        <div className="grid grid-cols-3 gap-1.5 max-w-lg mx-auto">
          <button
            type="button"
            disabled={isAtVeryStart}
            onClick={goPrevStep}
            className="h-10 px-2 rounded-xl border-2 border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-extrabold inline-flex items-center justify-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4 shrink-0" />
            <span>Phần trước</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileSheetOpen(true)}
            className="h-10 px-2 rounded-xl bg-indigo-600 text-white text-xs font-black inline-flex items-center justify-center gap-1 cursor-pointer shadow-xs"
          >
            <Grid2x2 className="w-3.5 h-3.5 shrink-0" />
            <span className="font-mono-num">{stats.totalDone}/80 câu</span>
          </button>

          <button
            type="button"
            onClick={goNextStep}
            className={`h-10 px-2 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1 cursor-pointer ${
              isAtVeryEnd
                ? 'bg-emerald-600 text-white'
                : 'border-2 border-indigo-300 bg-indigo-50 text-indigo-800 dark:bg-indigo-950/60 dark:border-indigo-700 dark:text-indigo-200'
            }`}
          >
            <span>{isAtVeryEnd ? 'Nộp bài' : 'Phần sau'}</span>
            {isAtVeryEnd ? <Send className="w-3.5 h-3.5 shrink-0" /> : <ChevronRight className="w-4 h-4 shrink-0" />}
          </button>
        </div>
      </footer>

      {/* Mobile Question Map Drawer */}
      {mobileSheetOpen && (
        <div
          className="lg:hidden fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-xs flex items-end"
          onClick={() => setMobileSheetOpen(false)}
        >
          <div
            className="w-full max-h-[82dvh] rounded-t-3xl bg-white dark:bg-slate-900 border-t-[3px] border-indigo-500 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-sm font-black text-slate-900 dark:text-white">
                Bản đồ 80 câu thi thử ({examLabel})
              </span>
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">{renderNavigatorGrid()}</div>
          </div>
        </div>
      )}

      {/* Submit Confirmation Modal */}
      {confirmSubmitOpen && (
        <div
          className="fixed inset-0 z-[75] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setConfirmSubmitOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border-[3px] border-emerald-600 p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                <Send className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Xác nhận nộp bài Thi thử {examLabel}?
                </h3>
                <p className="text-xs font-semibold text-slate-500">
                  Còn lại {formatClock(secondsLeft)} • Sau khi nộp sẽ chấm điểm chuẩn 1000đ &amp; mở lời giải chi tiết.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 p-2.5">
                <div className="font-mono-num text-lg font-black text-indigo-700 dark:text-indigo-300">
                  {stats.rwDone}/{stats.rwTotal}
                </div>
                <div className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300">Đọc &amp; Viết</div>
              </div>
              <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-2.5">
                <div className="font-mono-num text-lg font-black text-amber-700 dark:text-amber-300">
                  {stats.lDone}/{stats.lTotal}
                </div>
                <div className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300">Nghe</div>
              </div>
              <div className="rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-2.5">
                <div className="font-mono-num text-lg font-black text-slate-800 dark:text-white">
                  {flaggedIds.length}
                </div>
                <div className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300">Gắn cờ xem lại</div>
              </div>
            </div>

            {(stats.totalDone < stats.totalQuestions || wordCount === 0) && (
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 px-3 py-2 text-xs font-bold text-amber-900 dark:text-amber-200 space-y-1">
                {stats.totalDone < stats.totalQuestions && (
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                    <span>Bạn còn {stats.totalQuestions - stats.totalDone} câu trắc nghiệm / điền từ chưa làm.</span>
                  </div>
                )}
                {wordCount === 0 && (
                  <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                    <span>Bạn chưa làm Phần Viết (Part 9 · Câu 56 — 5 điểm)!</span>
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmSubmitOpen(false)}
                className="flex-1 py-2.5 px-3 rounded-2xl border-2 border-slate-300 dark:border-slate-600 text-xs font-extrabold cursor-pointer"
              >
                Kiểm tra lại
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmSubmitOpen(false);
                  onSubmitExam();
                }}
                className="tactile-btn flex-1 py-2.5 px-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-800 text-xs font-black cursor-pointer"
              >
                Nộp bài &amp; Chấm điểm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reshuffle / Switch Test Confirmation Modal */}
      {pendingResetAction && (
        <div
          className="fixed inset-0 z-[75] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPendingResetAction(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border-[3px] border-indigo-500 p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-black text-slate-900 dark:text-white">
              {pendingResetAction.type === 'reshuffle'
                ? 'Đảo All bộ đề (Trộn Đề 1 + Đề 2)?'
                : `Chuyển sang thi thử ${pendingResetAction.tid === 'mix' ? 'Trộn 2 đề' : `Đề ${pendingResetAction.tid}`}?`}
            </h3>
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Bạn đang làm được {stats.totalDone}/80 câu. Thao tác này sẽ tạo đề mới đã đảo câu &amp; đáp án và bắt đầu lại đồng hồ 85 phút.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPendingResetAction(null)}
                className="flex-1 py-2.5 px-3 rounded-2xl border-2 border-slate-300 dark:border-slate-600 text-xs font-extrabold cursor-pointer"
              >
                Giữ bài hiện tại
              </button>
              <button
                type="button"
                onClick={() => {
                  const act = pendingResetAction;
                  setPendingResetAction(null);
                  if (act.type === 'reshuffle') {
                    onReshuffle();
                  } else {
                    onChangeTestId(act.tid);
                  }
                  setPaper('rw');
                  setRwPart(1);
                  setLPart(1);
                  scrollBodyTop();
                }}
                className="tactile-btn flex-1 py-2.5 px-3 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white border-rose-900 text-xs font-black cursor-pointer"
              >
                {pendingResetAction.type === 'reshuffle'
                  ? 'Đảo All ngay'
                  : pendingResetAction.tid === 'mix'
                  ? 'Trộn 2 đề ngay'
                  : `Sang Đề ${pendingResetAction.tid}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Exit Confirmation Modal */}
      {confirmExitOpen && (
        <div
          className="fixed inset-0 z-[75] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setConfirmExitOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border-[3px] border-rose-500 p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-black text-slate-900 dark:text-white">Thoát phòng Thi thử?</h3>
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Bạn đã làm {stats.totalDone}/80 câu. Nếu thoát bây giờ bài thi thử hiện tại sẽ đóng (bài ôn tập thường ngày vẫn còn nguyên).
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmExitOpen(false)}
                className="flex-1 py-2.5 px-3 rounded-2xl border-2 border-slate-300 dark:border-slate-600 text-xs font-extrabold cursor-pointer"
              >
                Làm tiếp
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmExitOpen(false);
                  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
                  onExitExam();
                }}
                className="tactile-btn flex-1 py-2.5 px-3 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white border-rose-800 text-xs font-black cursor-pointer"
              >
                Thoát phòng thi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
