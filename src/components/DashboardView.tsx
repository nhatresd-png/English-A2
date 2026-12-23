import { useMemo } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Clock,
  FileText,
  Headphones,
  Layers,
  Mic,
  Play,
  Sparkles,
  Target,
  Zap,
} from 'lucide-react';
import { ALL_QUESTIONS, isTextAnswerCorrect } from '../data/examUtils';
import type { AppTab, TestId } from '../types/exam';
import type { StudySubMode } from './StudyResourcesView';

interface DashboardViewProps {
  userName?: string;
  selectedTest: TestId;
  onSelectTest: (t: TestId) => void;
  answers: Record<string, string>;
  masteredFlashcards: number;
  onNavigate: (tab: AppTab, options?: { page?: number; studySubMode?: StudySubMode }) => void;
  onStartMockExam: () => void;
}

interface ScoreStats {
  answered: number;
  correct: number;
  wrong: number;
  total: number;
  pctDone: number;
  pctAccuracy: number;
}

function getGreetingPrefix(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Chào buổi sáng';
  if (hour < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

function getTodayLabel(): string {
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
    }).format(new Date());
  } catch {
    return 'Hôm nay';
  }
}

function ProgressRing({ value, size = 108, stroke = 10 }: { value: number; size?: number; stroke?: number }) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          className="stroke-sky-100 dark:stroke-sky-950"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="stroke-sky-600 dark:stroke-sky-400 transition-all duration-500 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="font-mono-num text-2xl font-black text-slate-900 dark:text-white">{clamped}%</span>
        <span className="text-[10px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400 mt-1">
          hoàn thành
        </span>
      </div>
    </div>
  );
}

export function DashboardView({
  userName,
  selectedTest,
  onSelectTest,
  answers,
  masteredFlashcards,
  onNavigate,
  onStartMockExam,
}: DashboardViewProps) {
  const stats = useMemo(() => {
    const compute = (testId: TestId, paper?: 'rw' | 'listening'): ScoreStats => {
      const qs = ALL_QUESTIONS.filter((q) => q.testId === testId && (!paper || q.paper === paper));
      let answered = 0;
      let correct = 0;
      qs.forEach((q) => {
        const val = (answers[q.id] || '').trim();
        if (!val) return;
        answered += 1;
        const isText = (q.paper === 'rw' && q.partNumber >= 6) || (q.paper === 'listening' && q.partNumber >= 4);
        const ok = isText
          ? isTextAnswerCorrect(val, q.explanation.acceptedAnswers)
          : val.toUpperCase() === q.explanation.acceptedAnswers[0].toUpperCase();
        if (ok) correct += 1;
      });
      const total = qs.length;
      return {
        answered,
        correct,
        wrong: answered - correct,
        total,
        pctDone: Math.round((answered / Math.max(1, total)) * 100),
        pctAccuracy: answered > 0 ? Math.round((correct / answered) * 100) : 0,
      };
    };

    const t1 = compute(1);
    const t2 = compute(2);
    const rw = compute(selectedTest, 'rw');
    const listening = compute(selectedTest, 'listening');
    const current = selectedTest === 1 ? t1 : t2;
    const totalAllAnswered = t1.answered + t2.answered;
    const totalAllQuestions = t1.total + t2.total;

    return { t1, t2, rw, listening, current, totalAllAnswered, totalAllQuestions };
  }, [answers, selectedTest]);

  const cardPct = Math.round((masteredFlashcards / 32) * 100);
  const greeting = getGreetingPrefix();
  const todayLabel = getTodayLabel();
  const isPassing = stats.current.answered > 0 && Math.round((stats.current.correct / stats.current.total) * 100) >= 70;
  const remaining = Math.max(0, stats.current.total - stats.current.answered);

  // Smart next-step recommendation driven by real user progress
  const nextAction = useMemo(() => {
    if (stats.rw.answered === 0) {
      return {
        badge: 'BƯỚC ĐẦU TIÊN',
        title: `Bắt đầu Đọc & Viết Đề ${selectedTest}`,
        desc: `${stats.rw.total} câu hỏi chia theo 9 phần có giải thích & hỏi AI ngay trên từng câu.`,
        cta: 'Vào Đọc & Viết',
        onClick: () => onNavigate('rw'),
      };
    }
    if (stats.rw.answered < stats.rw.total) {
      return {
        badge: 'ĐANG HỌC DỞ',
        title: `Tiếp tục Đọc & Viết Đề ${selectedTest}`,
        desc: `Bạn đã làm ${stats.rw.answered}/${stats.rw.total} câu (${stats.rw.pctAccuracy}% chính xác). Còn ${stats.rw.total - stats.rw.answered} câu nữa!`,
        cta: 'Làm tiếp ngay',
        onClick: () => onNavigate('rw'),
      };
    }
    if (stats.listening.answered < stats.listening.total) {
      return {
        badge: 'TIẾP THEO',
        title: `Luyện Nghe Đề ${selectedTest}`,
        desc: `Bạn đã xong phần Đọc & Viết! Hoàn thành ${stats.listening.total - stats.listening.answered} câu nghe còn lại nhé.`,
        cta: 'Vào Luyện Nghe',
        onClick: () => onNavigate('listening'),
      };
    }
    if (masteredFlashcards < 32) {
      return {
        badge: 'CỦNG CỐ',
        title: 'Ôn thẻ từ vựng & mẹo nhanh',
        desc: `Đã thuộc ${masteredFlashcards}/32 thẻ. Ôn nốt để tự tin bước vào thi thử Full 85 phút!`,
        cta: 'Mở thẻ ghi nhớ',
        onClick: () => onNavigate('study', { studySubMode: 'tips' }),
      };
    }
    return {
      badge: 'SẴN SÀNG',
      title: `Thi thử Full Đề ${selectedTest} (85 phút)`,
      desc: 'Bạn đã hoàn thành toàn bộ câu hỏi và thẻ nhớ. Thử bấm giờ như thi thật ngay nào!',
      cta: 'Bắt đầu Thi thử',
      onClick: onStartMockExam,
    };
  }, [stats, selectedTest, masteredFlashcards, onNavigate, onStartMockExam]);

  return (
    <div className="space-y-5 py-1">
      {/* 1. CLEAN EDITORIAL GREETING & ACTION BAR */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 px-1">
        <div className="space-y-1.5 min-w-0">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-sky-700 dark:text-sky-300">
            <span className="w-2 h-2 rounded-full bg-sky-500 animate-pulse" />
            <span className="capitalize">{todayLabel}</span>
            <span className="text-sky-300 dark:text-sky-700">•</span>
            <span>EnglishA2 Studio</span>
          </div>
          <h1 className="text-2xl sm:text-[32px] font-black tracking-tight text-slate-900 dark:text-white leading-tight">
            {userName ? (
              <>
                {greeting}, <span className="text-sky-600 dark:text-sky-400">{userName}</span>!
              </>
            ) : (
              'Không gian ôn luyện A2 của bạn'
            )}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-sky-100/70 font-medium">
            {stats.totalAllAnswered === 0
              ? 'Mọi bài làm và thẻ nhớ đều được lưu riêng theo tên của bạn. Chọn một phần bên dưới để bắt đầu!'
              : `Bạn đã hoàn thành ${stats.totalAllAnswered}/${stats.totalAllQuestions} câu trên cả 2 đề • Đã thuộc ${masteredFlashcards}/32 thẻ.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex rounded-xl bg-white dark:bg-[#0e1e33] border border-sky-200 dark:border-sky-800 p-1 shadow-xs">
            {([1, 2] as const).map((tid) => (
              <button
                key={tid}
                type="button"
                onClick={() => onSelectTest(tid)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                  selectedTest === tid
                    ? 'bg-sky-600 dark:bg-sky-500 text-white dark:text-slate-950 shadow-xs'
                    : 'text-slate-600 dark:text-sky-200/80 hover:text-sky-700 dark:hover:text-white'
                }`}
              >
                Đề {tid}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onStartMockExam}
            className="tactile-btn px-4 py-2 rounded-xl bg-white dark:bg-[#0e1e33] border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-900/40 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Clock className="w-4 h-4" />
            <span>Thi thử 85p</span>
          </button>
        </div>
      </section>

      {/* 2. BENTO OVERVIEW ROW: PROGRESS HUB + RECOMMENDED NEXT STEP */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Progress Hub (2 cols) */}
        <div className="lg:col-span-2 tactile-card p-5 sm:p-6 flex flex-col sm:flex-row items-center gap-5 sm:gap-7">
          <ProgressRing value={stats.current.pctDone} />

          <div className="flex-1 w-full space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                  Tổng quan Đề {selectedTest}
                </h2>
                <p className="text-xs text-slate-500 dark:text-sky-100/65 font-medium mt-0.5">
                  {remaining === 0
                    ? 'Bạn đã trả lời hết tất cả câu hỏi của đề này!'
                    : `Còn ${remaining} câu chưa làm trong Đề ${selectedTest}.`}
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                  isPassing
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                    : 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 border border-sky-200 dark:border-sky-800'
                }`}
              >
                {isPassing ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Target className="w-3.5 h-3.5" />}
                {isPassing ? 'Đạt chuẩn A2' : 'Mục tiêu ≥ 70%'}
              </span>
            </div>

            {/* 3 Clean Mini Metrics */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl bg-sky-50/70 dark:bg-sky-950/40 border border-sky-100 dark:border-sky-900/70 px-3 py-2.5">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-sky-200/70">Đã làm</div>
                <div className="font-mono-num text-lg sm:text-xl font-black text-slate-900 dark:text-white mt-0.5">
                  {stats.current.answered}
                  <span className="text-xs font-semibold text-slate-400">/{stats.current.total}</span>
                </div>
              </div>
              <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/60 px-3 py-2.5">
                <div className="text-[11px] font-semibold text-emerald-700/80 dark:text-emerald-300/80">Chính xác</div>
                <div className="font-mono-num text-lg sm:text-xl font-black text-emerald-700 dark:text-emerald-300 mt-0.5">
                  {stats.current.correct}
                  <span className="text-xs font-semibold text-emerald-600/70"> câu</span>
                </div>
              </div>
              <div className="rounded-xl bg-sky-50/70 dark:bg-sky-950/40 border border-sky-100 dark:border-sky-900/70 px-3 py-2.5">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-sky-200/70">Tỉ lệ đúng</div>
                <div className="font-mono-num text-lg sm:text-xl font-black text-sky-700 dark:text-sky-300 mt-0.5">
                  {stats.current.pctAccuracy}%
                </div>
              </div>
            </div>

            {/* Test 1 vs Test 2 Quick Comparison Bars */}
            <div className="grid grid-cols-2 gap-3 pt-0.5">
              {([
                { id: 1 as const, s: stats.t1 },
                { id: 2 as const, s: stats.t2 },
              ]).map(({ id, s }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectTest(id)}
                  className={`text-left rounded-xl px-2.5 py-2 border transition cursor-pointer ${
                    selectedTest === id
                      ? 'border-sky-300 dark:border-sky-600 bg-sky-50/70 dark:bg-sky-900/30'
                      : 'border-transparent hover:bg-sky-50/40 dark:hover:bg-sky-950/40'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] font-bold mb-1">
                    <span className={selectedTest === id ? 'text-sky-700 dark:text-sky-300' : 'text-slate-600 dark:text-slate-300'}>
                      Đề {id}
                    </span>
                    <span className="font-mono-num text-slate-500 dark:text-sky-200/70">{s.pctDone}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-sky-100 dark:bg-sky-950 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        selectedTest === id ? 'bg-sky-600 dark:bg-sky-400' : 'bg-sky-300 dark:bg-sky-700'
                      }`}
                      style={{ width: `${s.pctDone}%` }}
                    />
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Smart Recommended Next Step Card (1 col) */}
        <div className="rounded-2xl bg-gradient-to-br from-sky-600 via-blue-700 to-cyan-700 text-white p-5 sm:p-6 shadow-md shadow-sky-900/15 flex flex-col justify-between gap-5 relative overflow-hidden">
          <div className="absolute -right-10 -top-10 w-36 h-36 rounded-full bg-sky-300/20 blur-2xl pointer-events-none" />
          <div className="absolute -left-8 -bottom-12 w-32 h-32 rounded-full bg-cyan-200/15 blur-2xl pointer-events-none" />

          <div className="relative z-10 space-y-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 border border-white/25 px-2.5 py-0.5 text-[10.5px] font-bold tracking-wider uppercase text-sky-50">
              <Sparkles className="w-3 h-3 text-sky-200" />
              {nextAction.badge}
            </span>
            <h2 className="text-lg sm:text-xl font-black tracking-tight leading-snug">
              {nextAction.title}
            </h2>
            <p className="text-xs sm:text-[13px] text-sky-100 font-medium leading-relaxed">
              {nextAction.desc}
            </p>
          </div>

          <button
            type="button"
            onClick={nextAction.onClick}
            className="relative z-10 w-full py-2.5 px-4 rounded-xl bg-white hover:bg-sky-50 text-sky-900 font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow-sm transition cursor-pointer active:scale-[0.985]"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>{nextAction.cta}</span>
            <ArrowRight className="w-4 h-4 ml-auto" />
          </button>
        </div>
      </section>

      {/* 3. SKILL MODULES (CLEAN 3-COLUMN + SPLIT RESOURCES) */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Reading & Writing */}
        <button
          type="button"
          onClick={() => onNavigate('rw')}
          className="tactile-card tactile-card-interactive p-5 text-left flex flex-col justify-between gap-4 cursor-pointer group"
        >
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="w-11 h-11 rounded-xl bg-sky-100 dark:bg-sky-900/60 text-sky-700 dark:text-sky-300 flex items-center justify-center">
                <BookOpen className="w-5 h-5" />
              </div>
              <ArrowUpRight className="w-4 h-4 text-slate-300 dark:text-sky-700 group-hover:text-sky-600 dark:group-hover:text-sky-400 transition" />
            </div>
            <div>
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                Phần 1 • Parts 1–9
              </div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                Đọc &amp; Viết
              </h3>
              <p className="text-xs text-slate-500 dark:text-sky-100/65 mt-1 leading-relaxed">
                {stats.rw.total} câu có giải thích chi tiết &amp; trợ lý AI từng câu.
              </p>
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="font-mono-num text-slate-700 dark:text-sky-100">
                {stats.rw.answered}/{stats.rw.total} câu
              </span>
              <span className="text-sky-600 dark:text-sky-400 font-mono-num">{stats.rw.pctDone}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-sky-100 dark:bg-sky-950 overflow-hidden">
              <div className="h-full bg-sky-600 dark:bg-sky-400 rounded-full transition-all" style={{ width: `${stats.rw.pctDone}%` }} />
            </div>
          </div>
        </button>

        {/* Listening */}
        <button
          type="button"
          onClick={() => onNavigate('listening')}
          className="tactile-card tactile-card-interactive p-5 text-left flex flex-col justify-between gap-4 cursor-pointer group"
        >
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="w-11 h-11 rounded-xl bg-cyan-100 dark:bg-cyan-900/60 text-cyan-700 dark:text-cyan-300 flex items-center justify-center">
                <Headphones className="w-5 h-5" />
              </div>
              <ArrowUpRight className="w-4 h-4 text-slate-300 dark:text-sky-700 group-hover:text-cyan-600 dark:group-hover:text-cyan-400 transition" />
            </div>
            <div>
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-cyan-600 dark:text-cyan-400">
                Phần 2 • Parts 1–5
              </div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                Luyện Nghe
              </h3>
              <p className="text-xs text-slate-500 dark:text-sky-100/65 mt-1 leading-relaxed">
                {stats.listening.total} câu kèm file MP3 gốc và lời thoại song ngữ.
              </p>
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="font-mono-num text-slate-700 dark:text-sky-100">
                {stats.listening.answered}/{stats.listening.total} câu
              </span>
              <span className="text-cyan-600 dark:text-cyan-400 font-mono-num">{stats.listening.pctDone}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-cyan-100 dark:bg-cyan-950 overflow-hidden">
              <div
                className="h-full bg-cyan-600 dark:bg-cyan-400 rounded-full transition-all"
                style={{ width: `${stats.listening.pctDone}%` }}
              />
            </div>
          </div>
        </button>

        {/* Speaking with AI */}
        <button
          type="button"
          onClick={() => onNavigate('speaking')}
          className="tactile-card tactile-card-interactive p-5 text-left flex flex-col justify-between gap-4 cursor-pointer group"
        >
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="w-11 h-11 rounded-xl bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 flex items-center justify-center">
                <Mic className="w-5 h-5" />
              </div>
              <ArrowUpRight className="w-4 h-4 text-slate-300 dark:text-sky-700 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition" />
            </div>
            <div>
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                Phần 3 • AI Voice
              </div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                Luyện Nói Với AI
              </h3>
              <p className="text-xs text-slate-500 dark:text-sky-100/65 mt-1 leading-relaxed">
                Hội thoại 1 chạm rảnh tay, chấm điểm A2 &amp; đủ 8 cặp thẻ hỏi đáp.
              </p>
            </div>
          </div>

          <div className="pt-1 flex items-center justify-between">
            <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200/70 dark:border-blue-800 px-2.5 py-0.5 text-[11px] font-bold text-blue-700 dark:text-blue-300">
              Part 1 &amp; Part 2
            </span>
            <span className="text-xs font-bold text-blue-600 dark:text-blue-400 inline-flex items-center gap-1">
              Luyện ngay
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </button>

        {/* Flashcards & PDF Resources */}
        <button
          type="button"
          onClick={() => onNavigate('study', { studySubMode: 'tips' })}
          className="tactile-card tactile-card-interactive p-5 text-left flex flex-col justify-between gap-4 cursor-pointer group"
        >
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="w-11 h-11 rounded-xl bg-teal-100 dark:bg-teal-900/60 text-teal-700 dark:text-teal-300 flex items-center justify-center">
                <Layers className="w-5 h-5" />
              </div>
              <ArrowUpRight className="w-4 h-4 text-slate-300 dark:text-sky-700 group-hover:text-teal-600 dark:group-hover:text-teal-400 transition" />
            </div>
            <div>
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-teal-600 dark:text-teal-400">
                Tài liệu &amp; Mẹo
              </div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                Thẻ nhớ &amp; PDF gốc
              </h3>
              <p className="text-xs text-slate-500 dark:text-sky-100/65 mt-1 leading-relaxed">
                32 thẻ từ vựng, mẹo khoanh nhanh &amp; bản sách gốc viết tay.
              </p>
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="font-mono-num text-slate-700 dark:text-sky-100">
                {masteredFlashcards}/32 thẻ
              </span>
              <span className="text-teal-600 dark:text-teal-400 font-mono-num">{cardPct}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-teal-100 dark:bg-teal-950 overflow-hidden">
              <div className="h-full bg-teal-600 dark:bg-teal-400 rounded-full transition-all" style={{ width: `${cardPct}%` }} />
            </div>
          </div>
        </button>
      </section>

      {/* 4. QUICK ACCESS STRIP */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('study', { studySubMode: 'paper', page: selectedTest === 1 ? 16 : 36 })}
          className="flex items-center gap-3 px-4 py-3.5 rounded-2xl bg-white/80 dark:bg-[#0e1e33]/80 border border-sky-100 dark:border-sky-900/70 hover:border-sky-300 dark:hover:border-sky-600 transition cursor-pointer text-left"
        >
          <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/70 text-sky-600 dark:text-sky-300 flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
              Xem sách gốc Đề {selectedTest}
            </div>
            <div className="text-[11px] font-medium text-slate-500 dark:text-sky-200/65">
              Trang {selectedTest === 1 ? '16–35' : '36–55'} có ghi chú giải
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('study', { studySubMode: 'tips' })}
          className="flex items-center gap-3 px-4 py-3.5 rounded-2xl bg-white/80 dark:bg-[#0e1e33]/80 border border-sky-100 dark:border-sky-900/70 hover:border-sky-300 dark:hover:border-sky-600 transition cursor-pointer text-left"
        >
          <div className="w-9 h-9 rounded-xl bg-cyan-50 dark:bg-cyan-950/70 text-cyan-600 dark:text-cyan-300 flex items-center justify-center shrink-0">
            <Zap className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
              Mẹo làm bài &amp; 32 thẻ nhớ
            </div>
            <div className="text-[11px] font-medium text-slate-500 dark:text-sky-200/65">
              Ôn nhanh trước giờ kiểm tra
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={onStartMockExam}
          className="flex items-center gap-3 px-4 py-3.5 rounded-2xl bg-white/80 dark:bg-[#0e1e33]/80 border border-sky-100 dark:border-sky-900/70 hover:border-sky-300 dark:hover:border-sky-600 transition cursor-pointer text-left"
        >
          <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-300 flex items-center justify-center shrink-0">
            <Clock className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
              Thi thử toàn màn hình
            </div>
            <div className="text-[11px] font-medium text-slate-500 dark:text-sky-200/65">
              85 phút • Tự đảo đề &amp; báo điểm
            </div>
          </div>
        </button>
      </section>
    </div>
  );
}
