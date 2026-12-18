import { useState } from 'react';
import { FileSearch, Sparkles, Zap } from 'lucide-react';
import type { PaperId, TestId } from '../types/exam';
import { AnnotatedPaperView } from './AnnotatedPaperView';
import { TipsFlashcardsView, type CardTestFilter } from './TipsFlashcardsView';

export type StudySubMode = 'paper' | 'tips';
type InternalStudyTab = 'paper' | 'cards' | 'strategies';

export interface StudyQuestionTarget {
  testId: TestId;
  paper: Exclude<PaperId, 'speaking'>;
  partNumber: number;
  questionId?: string;
}

interface StudyResourcesViewProps {
  initialMode?: StudySubMode;
  initialPage?: number;
  selectedTest: TestId;
  onSelectTest?: (testId: TestId) => void;
  masteredIds: string[];
  onToggleMastered: (id: string) => void;
  onJumpToQuestion?: (target: StudyQuestionTarget) => void;
}

const TAB_META: Record<
  InternalStudyTab,
  { title: string; accentBg: string; borderCls: string; pillActive: string }
> = {
  paper: {
    title: 'Đề sách gốc giải sẵn',
    accentBg: 'from-rose-600 to-pink-600',
    borderCls: 'border-rose-300 dark:border-rose-700/80',
    pillActive: 'bg-rose-600 text-white shadow-xs',
  },
  cards: {
    title: 'Thẻ ghi nhớ & Đối chiếu đề',
    accentBg: 'from-emerald-600 to-teal-600',
    borderCls: 'border-emerald-300 dark:border-emerald-700/80',
    pillActive: 'bg-emerald-600 text-white shadow-xs',
  },
  strategies: {
    title: '6 Mẹo khoanh nhanh',
    accentBg: 'from-indigo-600 to-violet-600',
    borderCls: 'border-indigo-300 dark:border-indigo-700/80',
    pillActive: 'bg-indigo-600 text-white shadow-xs',
  },
};

export function StudyResourcesView({
  initialMode = 'paper',
  initialPage,
  selectedTest,
  onSelectTest,
  masteredIds,
  onToggleMastered,
  onJumpToQuestion,
}: StudyResourcesViewProps) {
  const [tab, setTab] = useState<InternalStudyTab>(initialMode === 'tips' ? 'cards' : 'paper');
  const [cardTestFilter, setCardTestFilter] = useState<CardTestFilter>(selectedTest);
  const [paperTargetPage, setPaperTargetPage] = useState<number | undefined>(initialPage);

  const meta = TAB_META[tab];

  const handleOpenBookPage = (testId: TestId, bookPage: number) => {
    onSelectTest?.(testId);
    setPaperTargetPage(bookPage);
    setTab('paper');
  };

  const locationBadge =
    tab === 'paper'
      ? `ĐỀ ${selectedTest}`
      : tab === 'cards'
      ? cardTestFilter === 'all'
        ? 'CẢ 2 ĐỀ'
        : `ĐỀ ${cardTestFilter}`
      : 'TỔNG HỢP';

  return (
    <div className="flex flex-col gap-2.5 lg:h-[calc(100dvh-5.5rem)] lg:min-h-[560px]">
      {/* Prominent Single-Row Location & Mode Bar */}
      <div
        className={`shrink-0 rounded-2xl bg-white/95 dark:bg-slate-900/95 border-2 ${meta.borderCls} px-3 py-2 shadow-xs flex flex-wrap items-center justify-between gap-2`}
      >
        {/* Left: Unmistakable Current Location Title */}
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`px-2.5 py-1 rounded-xl bg-gradient-to-r ${meta.accentBg} text-white text-[11px] font-black tracking-wide shrink-0 shadow-xs`}
          >
            {locationBadge}
          </span>
          <h1 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
            {meta.title}
          </h1>
        </div>

        {/* Center: Clean 3-Mode Switcher */}
        <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700 gap-0.5">
          <button
            type="button"
            onClick={() => setTab('paper')}
            className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition ${
              tab === 'paper'
                ? TAB_META.paper.pillActive
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
            }`}
          >
            <FileSearch className="w-3.5 h-3.5" />
            <span>Đề sách gốc</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('cards')}
            className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition ${
              tab === 'cards'
                ? TAB_META.cards.pillActive
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Thẻ nhớ</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('strategies')}
            className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition ${
              tab === 'strategies'
                ? TAB_META.strategies.pillActive
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Mẹo khoanh</span>
          </button>
        </div>

        {/* Right: Clean Test Filter (only shown for Thẻ nhớ, avoiding redundant controls) */}
        {tab === 'cards' ? (
          <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700 gap-0.5">
            {(
              [
                [1, 'Đề 1'],
                [2, 'Đề 2'],
                ['all', 'Tất cả'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={String(val)}
                type="button"
                onClick={() => {
                  setCardTestFilter(val);
                  if (val === 1 || val === 2) onSelectTest?.(val);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer transition ${
                  cardTestFilter === val
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        ) : (
          <div className="hidden lg:block w-1" />
        )}
      </div>

      {/* Main Single-Screen Workspace */}
      <div className="flex-1 min-h-0 flex flex-col">
        {tab === 'paper' ? (
          <AnnotatedPaperView
            key={`${selectedTest}-${paperTargetPage ?? 'top'}`}
            initialPage={paperTargetPage}
            selectedTest={selectedTest}
          />
        ) : (
          <TipsFlashcardsView
            section={tab}
            testFilter={cardTestFilter}
            masteredIds={masteredIds}
            onToggleMastered={onToggleMastered}
            onOpenBookPage={handleOpenBookPage}
            onJumpToQuestion={onJumpToQuestion}
          />
        )}
      </div>
    </div>
  );
}
