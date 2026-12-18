import {
  ArrowRight,
  BookOpen,
  Clock,
  Headphones,
  Layers,
  Mic,
  Sparkles,
} from 'lucide-react';
import { ALL_QUESTIONS, isTextAnswerCorrect } from '../data/examUtils';
import type { AppTab, TestId } from '../types/exam';
import type { StudySubMode } from './StudyResourcesView';

interface DashboardViewProps {
  selectedTest: TestId;
  onSelectTest: (t: TestId) => void;
  answers: Record<string, string>;
  masteredFlashcards: number;
  onNavigate: (tab: AppTab, options?: { page?: number; studySubMode?: StudySubMode }) => void;
  onStartMockExam: () => void;
}

export function DashboardView({
  selectedTest,
  onSelectTest,
  answers,
  masteredFlashcards,
  onNavigate,
  onStartMockExam,
}: DashboardViewProps) {
  const computeScore = (testId: TestId, paper?: 'rw' | 'listening') => {
    const qs = ALL_QUESTIONS.filter((q) => q.testId === testId && (!paper || q.paper === paper));
    let answered = 0;
    let correct = 0;
    qs.forEach((q) => {
      const val = (answers[q.id] || '').trim();
      if (val) {
        answered += 1;
        const isText = (q.paper === 'rw' && q.partNumber >= 6) || (q.paper === 'listening' && q.partNumber >= 4);
        const ok = isText
          ? isTextAnswerCorrect(val, q.explanation.acceptedAnswers)
          : val.toUpperCase() === q.explanation.acceptedAnswers[0].toUpperCase();
        if (ok) correct += 1;
      }
    });
    return { answered, correct, total: qs.length };
  };

  const curRw = computeScore(selectedTest, 'rw');
  const curL = computeScore(selectedTest, 'listening');
  const curAll = computeScore(selectedTest);

  const cards = [
    {
      id: 'rw',
      step: 'PHẦN 1',
      title: 'Đọc & Viết (Reading & Writing)',
      desc: '56 câu (Parts 1–9) • Có giải thích & hỏi AI bằng giọng nói từng câu',
      stat: `${curRw.answered}/${curRw.total} câu`,
      pct: Math.round((curRw.answered / Math.max(1, curRw.total)) * 100),
      icon: BookOpen,
      borderCls: 'border-indigo-400 dark:border-indigo-500 hover:border-indigo-600',
      badgeCls: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/80 dark:text-indigo-200',
      iconCls: 'bg-gradient-to-br from-indigo-500 to-indigo-700 text-white border-2 border-indigo-900',
      barCls: 'bg-indigo-600',
      ctaCls: 'text-indigo-700 dark:text-indigo-300',
      onClick: () => onNavigate('rw'),
    },
    {
      id: 'listening',
      step: 'PHẦN 2',
      title: 'Luyện Nghe (Listening)',
      desc: '25 câu (Parts 1–5) • Tích hợp file nghe MP3 gốc & lời thoại chi tiết',
      stat: `${curL.answered}/${curL.total} câu`,
      pct: Math.round((curL.answered / Math.max(1, curL.total)) * 100),
      icon: Headphones,
      borderCls: 'border-amber-400 dark:border-amber-500 hover:border-amber-600',
      badgeCls: 'bg-amber-100 text-amber-900 dark:bg-amber-950/80 dark:text-amber-200',
      iconCls: 'bg-gradient-to-br from-amber-400 to-orange-500 text-white border-2 border-amber-800',
      barCls: 'bg-amber-500',
      ctaCls: 'text-amber-700 dark:text-amber-300',
      onClick: () => onNavigate('listening'),
    },
    {
      id: 'speaking',
      step: 'PHẦN 3',
      title: 'Luyện Nói Với AI (Speaking)',
      desc: '1 chạm trò chuyện rảnh tay • Chấm điểm A2 & đủ 8 cặp thẻ hỏi đáp',
      stat: 'Part 1 & 2',
      icon: Mic,
      borderCls: 'border-violet-400 dark:border-violet-500 hover:border-violet-600',
      badgeCls: 'bg-violet-100 text-violet-800 dark:bg-violet-950/80 dark:text-violet-200',
      iconCls: 'bg-gradient-to-br from-violet-500 to-purple-700 text-white border-2 border-violet-900',
      barCls: 'bg-violet-600',
      ctaCls: 'text-violet-700 dark:text-violet-300',
      onClick: () => onNavigate('speaking'),
    },
    {
      id: 'study',
      step: 'TÀI LIỆU ÔN',
      title: 'Đề Sách Gốc PDF & Thẻ Mẹo Nhớ',
      desc: 'Xem trang sách gốc giải sẵn viết tay, 32 thẻ từ vựng & mẹo khoanh nhanh',
      stat: `${masteredFlashcards}/32 thẻ`,
      pct: Math.round((masteredFlashcards / 32) * 100),
      icon: Layers,
      borderCls: 'border-emerald-400 dark:border-emerald-500 hover:border-emerald-600',
      badgeCls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-200',
      iconCls: 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white border-2 border-emerald-900',
      barCls: 'bg-emerald-600',
      ctaCls: 'text-emerald-700 dark:text-emerald-300',
      onClick: () => onNavigate('study', { studySubMode: 'paper', page: selectedTest === 1 ? 16 : 36 }),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Luxury Jewel-Tone Hero Card with Thick Tactile Border */}
      <div className="rounded-[24px] border-[3px] border-b-[6px] border-indigo-950 dark:border-indigo-400 bg-gradient-to-br from-indigo-600 via-violet-700 to-purple-800 text-white p-6 sm:p-8 shadow-lg relative overflow-hidden">
        <div className="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-white/10 blur-2xl pointer-events-none" />
        <div className="absolute -left-10 -bottom-14 w-48 h-48 rounded-full bg-teal-400/20 blur-2xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-3.5 min-w-0">
            <div className="inline-flex items-center gap-2 rounded-xl bg-white/15 border border-white/25 px-3 py-1 text-xs font-extrabold max-w-full">
              <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span className="leading-snug">ÔnTADR • Ôn Tiếng Anh Đầu Ra A2 • by Trí Kun</span>
            </div>

            <div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
                Bộ Ôn Chuẩn Đề 1 &amp; Đề 2
              </h1>
              <p className="text-xs sm:text-sm text-indigo-100 font-semibold mt-1">
                Chọn <strong>Đề 1</strong> hoặc <strong>Đề 2</strong>, sau đó luyện lần lượt 3 kỹ năng: <strong>Đọc &amp; Viết → Nghe → Nói</strong>.
              </p>
            </div>

            {/* Big Tactile Test 1 / Test 2 Picker + Start CTA */}
            <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 pt-1">
              <div className="inline-flex rounded-2xl bg-slate-950/35 border-2 border-white/20 p-1 gap-1 max-w-full">
                {([1, 2] as const).map((tid) => (
                  <button
                    key={tid}
                    type="button"
                    onClick={() => onSelectTest(tid)}
                    className={`px-3 sm:px-4 py-1.5 rounded-xl text-xs sm:text-sm font-black whitespace-nowrap transition cursor-pointer ${
                      selectedTest === tid
                        ? 'bg-amber-400 text-slate-950 shadow-sm'
                        : 'text-white/85 hover:text-white'
                    }`}
                  >
                    Đề {tid} (Test {tid})
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => onNavigate('rw')}
                className="tactile-btn px-4 sm:px-5 py-2.5 rounded-2xl bg-white text-indigo-950 border-indigo-200 hover:bg-indigo-50 text-xs sm:text-sm font-black inline-flex items-center gap-2 cursor-pointer shadow-sm"
              >
                <span>Vào làm Đề {selectedTest}</span>
                <ArrowRight className="w-4 h-4 text-indigo-600" />
              </button>

              <button
                type="button"
                onClick={onStartMockExam}
                className="tactile-btn px-3.5 sm:px-4 py-2.5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 border-amber-700 text-xs sm:text-sm font-black inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <Clock className="w-4 h-4" />
                <span>Thi thử Full (85p)</span>
              </button>
            </div>
          </div>

          {/* Clean Current Test Progress Card */}
          <div className="rounded-2xl bg-slate-950/30 backdrop-blur-xs border-2 border-white/20 p-4 sm:min-w-[225px] space-y-2.5">
            <div className="flex items-center justify-between text-xs font-extrabold text-indigo-100">
              <span>Tiến độ Đề {selectedTest}</span>
              <span className="rounded-md bg-emerald-400/20 text-emerald-300 px-2 py-0.5">Chuẩn A2 ≥ 70%</span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="font-mono-num text-3xl font-black text-white">{curAll.answered}</span>
              <span className="text-xs font-bold text-indigo-200">/ {curAll.total} câu</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-black/30 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-amber-300 to-emerald-400 rounded-full transition-all"
                style={{ width: `${Math.round((curAll.answered / Math.max(1, curAll.total)) * 100)}%` }}
              />
            </div>
            <div className="text-xs font-bold text-emerald-300">
              Làm đúng: {curAll.correct} câu
            </div>
          </div>
        </div>
      </div>

      {/* 4 Spacious, Thick-Bordered, Color-Coded Study Cards (2x2 Grid) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <button
              key={c.id}
              type="button"
              onClick={c.onClick}
              className={`tactile-card tactile-card-interactive p-5 sm:p-6 text-left cursor-pointer flex flex-col justify-between gap-4 ${c.borderCls}`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shadow-xs ${c.iconCls}`}>
                      <Icon className="w-6 h-6" />
                    </div>
                    <span className={`text-[11px] font-black uppercase tracking-wider px-2.5 py-1 rounded-lg ${c.badgeCls}`}>
                      {c.step}
                    </span>
                  </div>

                  <span className="font-mono-num text-xs font-black px-3 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100">
                    {c.stat}
                  </span>
                </div>

                <div>
                  <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                    {c.title}
                  </h2>
                  <p className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                    {c.desc}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                {typeof c.pct === 'number' && (
                  <div className="w-full h-2.5 rounded-full bg-slate-200/90 dark:bg-slate-800 overflow-hidden">
                    <div className={`h-full rounded-full transition-all ${c.barCls}`} style={{ width: `${c.pct}%` }} />
                  </div>
                )}
                <div className={`text-xs sm:text-sm font-black inline-flex items-center gap-1.5 ${c.ctaCls}`}>
                  <span>Vào học ngay</span>
                  <ArrowRight className="w-4 h-4" />
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
