import { ArrowRight, ArrowUp, CheckCircle2, RotateCcw } from 'lucide-react';

interface NextPartInfo {
  num: number;
  label: string;
  desc: string;
}

interface PartBottomBarProps {
  partNumber: number;
  answered: number;
  correct: number;
  total: number;
  isRevealed: boolean;
  firstUnansweredId?: string;
  nextPart?: NextPartInfo | null;
  nextSectionLabel?: string;
  accent?: 'indigo' | 'amber';
  onCheckPart: () => void;
  onResetPart: () => void;
  onGoNextPart: () => void;
  onGoNextSection?: () => void;
}

/**
 * Bottom action bar shown below each exercise part:
 * prompts completion, reveals the grade CTA once all questions are answered,
 * and offers one-click navigation to the next part/section after grading.
 */
export function PartBottomBar({
  partNumber,
  answered,
  correct,
  total,
  isRevealed,
  firstUnansweredId,
  nextPart,
  nextSectionLabel,
  accent = 'indigo',
  onCheckPart,
  onResetPart,
  onGoNextPart,
  onGoNextSection,
}: PartBottomBarProps) {
  const nextBtnCls =
    accent === 'amber'
      ? 'bg-amber-500 hover:bg-amber-600 text-white border-amber-800'
      : 'bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-900';

  const scrollToTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });

  const handleNext = () => {
    if (nextPart) {
      onGoNextPart();
      scrollToTop();
    } else if (onGoNextSection) {
      onGoNextSection();
      scrollToTop();
    }
  };

  // Writing Part 9 (no auto-graded question list)
  if (total === 0) {
    if (!onGoNextSection || !nextSectionLabel) return null;
    return (
      <div className="tactile-card p-4 border-indigo-300 dark:border-indigo-700 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200">
          Đã hoàn thành phần Đọc &amp; Viết (Part {partNumber})?
        </div>
        <button
          type="button"
          onClick={handleNext}
          className={`tactile-btn px-4 py-2.5 rounded-xl text-xs sm:text-sm font-black inline-flex items-center gap-2 cursor-pointer ${nextBtnCls}`}
        >
          <span>{nextSectionLabel}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  if (isRevealed) {
    const pct = Math.round((correct / Math.max(1, total)) * 100);
    return (
      <div className="animate-pop tactile-card p-4 sm:p-5 border-emerald-400 dark:border-emerald-700 bg-emerald-50/80 dark:bg-emerald-950/35 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
            Đã chấm điểm Part {partNumber}
          </div>
          <div className="text-sm sm:text-base font-black text-emerald-950 dark:text-emerald-100">
            Kết quả:{' '}
            <span className="font-mono-num text-emerald-700 dark:text-emerald-300">
              {correct}/{total} câu đúng
            </span>{' '}
            <span className="text-xs font-extrabold text-emerald-700/80 dark:text-emerald-300/80">({pct}%)</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onResetPart();
              scrollToTop();
            }}
            className="tactile-btn px-3.5 py-2 rounded-xl bg-white hover:bg-rose-50 text-slate-700 hover:text-rose-700 border-slate-300 text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Làm lại Part {partNumber}</span>
          </button>

          {(nextPart || (onGoNextSection && nextSectionLabel)) && (
            <button
              type="button"
              onClick={handleNext}
              className={`tactile-btn px-4 py-2 rounded-xl text-xs sm:text-sm font-black inline-flex items-center gap-2 cursor-pointer shadow-sm ${nextBtnCls}`}
            >
              <span>
                {nextPart ? `Chuyển qua ${nextPart.label}: ${nextPart.desc}` : nextSectionLabel}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    );
  }

  const isAllAnswered = answered >= total;

  if (isAllAnswered) {
    return (
      <div className="animate-pop tactile-card p-4 sm:p-5 border-emerald-400 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/30 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="text-sm sm:text-base font-black text-emerald-950 dark:text-emerald-100">
            Bạn đã hoàn thành tất cả {total}/{total} câu của Part {partNumber}!
          </div>
          <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
            Bấm nút bên cạnh để chấm điểm và xem giải thích chi tiết.
          </p>
        </div>

        <button
          type="button"
          onClick={onCheckPart}
          className="tactile-btn px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-900 text-sm font-black inline-flex items-center gap-2 cursor-pointer shadow-sm"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>Chấm điểm Part {partNumber}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="tactile-card p-3.5 sm:p-4 border-slate-300 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
      <div className="text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300">
        Đã làm <span className="font-mono-num font-black text-slate-900 dark:text-white">{answered}/{total}</span> câu
        {' • '}Hoàn thành tất cả {total} câu để mở nút <strong>Chấm điểm</strong> ở đây.
      </div>

      {firstUnansweredId && (
        <button
          type="button"
          onClick={() => {
            const el = document.getElementById(`qcard-${firstUnansweredId}`);
            el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }}
          className="tactile-btn px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border-slate-300 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600"
        >
          <ArrowUp className="w-3.5 h-3.5" />
          <span>Tới câu chưa làm</span>
        </button>
      )}
    </div>
  );
}
