import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileSearch,
  Lightbulb,
  Maximize2,
  RotateCw,
  Sparkles,
} from 'lucide-react';
import { QUESTION_BY_ID } from '../data/examUtils';
import { EXAM_STRATEGIES, FLASHCARD_SOURCES, FLASHCARDS } from '../data/tipsAndFlashcards';
import type { FlashcardItem, TestId } from '../types/exam';
import { ReferenceQuestionModal } from './ReferenceQuestionModal';
import type { StudyQuestionTarget } from './StudyResourcesView';

export type CardTestFilter = TestId | 'all';

interface TipsFlashcardsViewProps {
  section?: 'cards' | 'strategies';
  testFilter?: CardTestFilter;
  masteredIds: string[];
  onToggleMastered: (id: string) => void;
  onOpenBookPage?: (testId: TestId, bookPage: number) => void;
  onJumpToQuestion?: (target: StudyQuestionTarget) => void;
}

const CATEGORIES: { id: 'all' | FlashcardItem['category']; label: string }[] = [
  { id: 'all', label: 'Tất cả chủ đề' },
  { id: 'trap', label: '6 bẫy dễ sai' },
  { id: 'paraphrase', label: 'Từ đồng nghĩa' },
  { id: 'collocation', label: 'Cụm từ cứng' },
  { id: 'grammar', label: 'Ngữ pháp' },
  { id: 'spelling', label: 'Chính tả' },
  { id: 'listening', label: 'Mẹo Nghe' },
];

const STRATEGY_BADGE: Record<string, string> = {
  indigo: 'bg-indigo-600 text-white',
  emerald: 'bg-emerald-600 text-white',
  violet: 'bg-violet-600 text-white',
  rose: 'bg-rose-600 text-white',
  sky: 'bg-sky-600 text-white',
  amber: 'bg-amber-500 text-white',
};

export function TipsFlashcardsView({
  section = 'cards',
  testFilter = 'all',
  masteredIds,
  onToggleMastered,
  onJumpToQuestion,
}: TipsFlashcardsViewProps) {
  const [cat, setCat] = useState<'all' | FlashcardItem['category']>('all');
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [popupTab, setPopupTab] = useState<'question' | 'page' | null>(null);

  const testDeck = useMemo(() => {
    if (testFilter === 'all') return FLASHCARDS;
    return FLASHCARDS.filter((c) => {
      if (c.testId === 'both' || c.testId === testFilter) return true;
      const src = FLASHCARD_SOURCES[c.id];
      return src?.testId === testFilter;
    });
  }, [testFilter]);

  const deck = useMemo(
    () => (cat === 'all' ? testDeck : testDeck.filter((c) => c.category === cat)),
    [testDeck, cat]
  );

  const safeIdx = Math.min(cardIdx, Math.max(0, deck.length - 1));
  const currentCard = deck[safeIdx];
  const isMastered = currentCard ? masteredIds.includes(currentCard.id) : false;
  const sourceRef = currentCard ? FLASHCARD_SOURCES[currentCard.id] : undefined;
  const refQuestion = sourceRef?.questionId ? QUESTION_BY_ID[sourceRef.questionId] : undefined;

  const goCard = useCallback(
    (next: number) => {
      if (deck.length === 0) return;
      setFlipped(false);
      setCardIdx((next + deck.length) % deck.length);
    },
    [deck.length]
  );

  // Keyboard shortcuts: Space = flip, Left/Right = prev/next, M = mastered (paused while popup is open)
  useEffect(() => {
    if (section !== 'cards' || !currentCard || popupTab !== null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        setFlipped((v) => !v);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goCard(safeIdx + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goCard(safeIdx - 1);
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        onToggleMastered(currentCard.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [section, currentCard, safeIdx, goCard, onToggleMastered, popupTab]);

  if (section === 'strategies') {
    return (
      <div className="flex-1 min-h-0 lg:overflow-y-auto pr-0.5">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 lg:h-full">
          {EXAM_STRATEGIES.map((card) => (
            <div
              key={card.id}
              className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 p-3.5 shadow-xs flex flex-col justify-between gap-2"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`rounded-lg px-2 py-0.5 text-[10.5px] font-extrabold ${
                      STRATEGY_BADGE[card.color] || 'bg-indigo-600 text-white'
                    }`}
                  >
                    {card.partRange}
                  </span>
                  <span className="text-[10.5px] font-bold text-slate-400">{card.paper}</span>
                </div>

                <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white leading-snug">
                  {card.titleVi}
                </h3>

                <div className="rounded-xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200/80 dark:border-indigo-800 px-2.5 py-1.5 text-[11.5px] font-bold text-indigo-950 dark:text-indigo-200 flex items-start gap-1.5 leading-snug">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
                  <span>{card.goldenRuleVi}</span>
                </div>

                <ul className="space-y-1 text-[11.5px] font-medium text-slate-700 dark:text-slate-200 leading-snug">
                  {card.bulletsVi.map((b, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <span className="text-emerald-600 font-black">•</span>
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl bg-rose-50/80 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-2.5 py-1.5 text-[11px] font-semibold text-rose-900 dark:text-rose-200 leading-snug">
                ⚠️ <strong>Tránh bẫy:</strong> {card.trapVi}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const masteredInDeck = deck.filter((c) => masteredIds.includes(c.id)).length;

  return (
    <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5">
      {/* Left/Center: Active Flashcard + Real Exam Reference ("Câu đối chiếu") */}
      <div className="lg:col-span-7 min-h-0 rounded-2xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 p-3.5 sm:p-4 shadow-xs flex flex-col gap-3">
        {currentCard ? (
          <>
            {/* True 3D Flip Interactive Flashcard */}
            <div
              className="flashcard-scene flex-1 min-h-[215px] w-full cursor-pointer select-none"
              onClick={() => setFlipped((v) => !v)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  setFlipped((v) => !v);
                }
              }}
              aria-label="Lật thẻ ghi nhớ 3D"
            >
              <div className={`flashcard-3d relative w-full h-full min-h-[215px] ${flipped ? 'is-flipped' : ''}`}>
                {/* FRONT FACE */}
                <div className="flashcard-face absolute inset-0 rounded-2xl border-[3px] border-b-[6px] border-indigo-400 dark:border-indigo-600 bg-gradient-to-br from-white via-slate-50/70 to-indigo-50/60 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/45 shadow-md overflow-hidden flex flex-col justify-between">
                  <div className="h-1.5 w-full bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-500 shrink-0" />
                  <div className="px-4 pt-3 flex items-center justify-between gap-2 text-[11px] font-bold">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono-num px-2 py-0.5 rounded-lg bg-slate-900 text-white dark:bg-slate-700">
                        {safeIdx + 1}/{deck.length}
                      </span>
                      {sourceRef && (
                        <span className="px-2 py-0.5 rounded-lg bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200 font-extrabold">
                          Đề {sourceRef.testId} · {sourceRef.paper === 'listening' ? 'Nghe' : 'Đọc & Viết'} Part{' '}
                          {sourceRef.partNumber} · {sourceRef.questionLabel}
                        </span>
                      )}
                      {isMastered && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-extrabold">
                          <CheckCircle2 className="w-3 h-3" /> Đã thuộc
                        </span>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-300 shrink-0 font-extrabold">
                      <RotateCw className="w-3.5 h-3.5" />
                      Bấm để lật 3D
                    </span>
                  </div>

                  <div className="px-5 py-3 space-y-2 text-center my-auto">
                    <div className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white leading-snug tracking-tight">
                      {currentCard.frontEn}
                    </div>
                    <p className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 italic max-w-lg mx-auto">
                      “{currentCard.contextEn}”
                    </p>
                  </div>

                  <div className="px-4 py-2 border-t border-indigo-100/80 dark:border-slate-800 bg-white/60 dark:bg-slate-950/30 text-center text-[10.5px] font-semibold text-slate-400">
                    Nhẩm nghĩa rồi bấm thẻ (hoặc Space) để lật
                  </div>
                </div>

                {/* BACK FACE */}
                <div className="flashcard-face flashcard-face-back absolute inset-0 rounded-2xl border-[3px] border-b-[6px] border-emerald-500 dark:border-emerald-600 bg-gradient-to-br from-emerald-50/90 via-white to-teal-50/70 dark:from-emerald-950/55 dark:via-slate-900 dark:to-teal-950/45 shadow-md overflow-hidden flex flex-col justify-between">
                  <div className="h-1.5 w-full bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 shrink-0" />
                  <div className="px-4 pt-3 flex items-center justify-between gap-2 text-[11px] font-bold">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono-num px-2 py-0.5 rounded-lg bg-emerald-700 text-white">
                        {safeIdx + 1}/{deck.length}
                      </span>
                      {sourceRef && (
                        <span className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200 font-extrabold">
                          Đề {sourceRef.testId} · {sourceRef.paper === 'listening' ? 'Nghe' : 'Đọc & Viết'} Part{' '}
                          {sourceRef.partNumber} · {sourceRef.questionLabel}
                        </span>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 shrink-0 font-extrabold">
                      <RotateCw className="w-3.5 h-3.5" />
                      Mặt sau
                    </span>
                  </div>

                  <div className="px-5 py-2 space-y-2.5 my-auto overflow-y-auto">
                    <div className="text-center">
                      <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">
                        {currentCard.frontEn}
                      </div>
                      <div className="text-base sm:text-xl font-black text-emerald-900 dark:text-emerald-200">
                        {currentCard.backVi}
                      </div>
                    </div>
                    <div className="rounded-xl border border-amber-300 bg-amber-50/95 px-3 py-2 text-xs font-bold text-amber-950 dark:bg-amber-950/50 dark:border-amber-800 dark:text-amber-100 flex items-start gap-2">
                      <Lightbulb className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>{currentCard.trickVi}</span>
                    </div>
                  </div>

                  <div className="px-4 py-2 border-t border-emerald-200/70 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-slate-950/30 text-center text-[10.5px] font-semibold text-emerald-700/80 dark:text-emerald-300/80">
                    Bấm thẻ hoặc Space để lật lại mặt trước
                  </div>
                </div>
              </div>
            </div>

            {/* Real Exam Reference ("Câu đối chiếu thực tế") — click to open full interactive popup without leaving this page */}
            {sourceRef && refQuestion && (
              <div
                role="button"
                tabIndex={0}
                onClick={() => setPopupTab('question')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') setPopupTab('question');
                }}
                className="shrink-0 rounded-2xl border-2 border-indigo-200/90 dark:border-indigo-800/80 hover:border-indigo-500 dark:hover:border-indigo-500 bg-gradient-to-br from-slate-50 to-indigo-50/40 dark:from-slate-800/80 dark:to-indigo-950/30 p-3 space-y-1.5 cursor-pointer transition group shadow-2xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-black text-slate-800 dark:text-slate-100">
                    <BookOpen className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span>
                      Câu đối chiếu · Đề {sourceRef.testId} · {refQuestion.partLabel} · Câu {refQuestion.number}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {refQuestion.explanation.bookPage > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPopupTab('page');
                        }}
                        className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 hover:border-rose-400 text-[10.5px] font-extrabold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer transition"
                        title="Xem trang sách gốc trong popup"
                      >
                        <FileSearch className="w-3 h-3 text-rose-500" />
                        <span>Trang {refQuestion.explanation.bookPage}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPopupTab('question');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-indigo-600 group-hover:bg-indigo-700 text-white text-[10.5px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition shadow-2xs"
                    >
                      <Maximize2 className="w-3 h-3" />
                      <span>Xem đủ đề &amp; Làm thử</span>
                    </button>
                  </div>
                </div>

                <p className="text-xs font-bold text-slate-800 dark:text-slate-100 leading-snug line-clamp-2">
                  {refQuestion.promptPreview}
                </p>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 font-black">
                    Đáp án: {refQuestion.explanation.correctDisplay}
                  </span>
                  {refQuestion.explanation.evidenceEn && (
                    <span
                      className="text-slate-600 dark:text-slate-300 italic truncate max-w-full"
                      title={refQuestion.explanation.evidenceEn}
                    >
                      “{refQuestion.explanation.evidenceEn}”
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Clean 3-Button Action Bar */}
            <div className="shrink-0 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => goCard(safeIdx - 1)}
                className="tactile-btn px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-white text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Trước</span>
              </button>

              <button
                type="button"
                onClick={() => onToggleMastered(currentCard.id)}
                className={`tactile-btn px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
                  isMastered
                    ? 'bg-emerald-600 text-white border-emerald-800'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{isMastered ? 'Đã thuộc ✓' : 'Đánh dấu thuộc'}</span>
              </button>

              <button
                type="button"
                onClick={() => goCard(safeIdx + 1)}
                className="tactile-btn px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-800 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Tiếp</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </>
        ) : (
          <div className="m-auto text-center text-xs font-bold text-slate-500">
            Không có thẻ nào khớp bộ lọc hiện tại.
          </div>
        )}
      </div>

      {/* Right: Clean Category Filter + Scrollable Quick-Jump Deck */}
      <div className="lg:col-span-5 min-h-0 rounded-2xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 p-2.5 shadow-xs flex flex-col overflow-hidden max-h-[340px] lg:max-h-none">
        <div className="shrink-0 flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
          <select
            aria-label="Lọc theo chủ đề"
            value={cat}
            onChange={(e) => {
              setCat(e.target.value as 'all' | FlashcardItem['category']);
              setCardIdx(0);
              setFlipped(false);
            }}
            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-xs font-extrabold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500 cursor-pointer"
          >
            {CATEGORIES.map((c) => {
              const count =
                c.id === 'all'
                  ? testDeck.length
                  : testDeck.filter((f) => f.category === c.id).length;
              return (
                <option key={c.id} value={c.id}>
                  {c.label} ({count})
                </option>
              );
            })}
          </select>

          <span className="shrink-0 px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[11px] font-black font-mono-num text-emerald-700 dark:text-emerald-300">
            {masteredInDeck}/{deck.length} thuộc
          </span>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto pt-1.5 space-y-1 pr-0.5">
          {deck.map((item, idx) => {
            const active = idx === safeIdx;
            const done = masteredIds.includes(item.id);
            const src = FLASHCARD_SOURCES[item.id];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setCardIdx(idx);
                  setFlipped(false);
                }}
                className={`w-full text-left px-2.5 py-2 rounded-xl border transition flex items-center justify-between gap-2 cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white border-indigo-800 shadow-xs'
                    : 'bg-slate-50/80 dark:bg-slate-800/70 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-indigo-50 hover:border-indigo-300'
                }`}
              >
                <div className="min-w-0 flex items-center gap-2">
                  <span
                    className={`font-mono-num text-[10px] font-black shrink-0 w-5 text-center ${
                      active ? 'text-indigo-200' : 'text-slate-400'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {src && (
                        <span
                          className={`shrink-0 px-1.5 py-0.2 rounded text-[9.5px] font-black ${
                            active
                              ? 'bg-white/20 text-white'
                              : src.testId === 1
                              ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                          }`}
                        >
                          Đ{src.testId}·{src.questionLabel}
                        </span>
                      )}
                      <span className="text-xs font-extrabold truncate">{item.frontEn}</span>
                    </div>
                    <div
                      className={`text-[10.5px] truncate mt-0.5 ${
                        active ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {item.backVi}
                    </div>
                  </div>
                </div>
                {done && (
                  <CheckCircle2
                    className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-emerald-300' : 'text-emerald-500'}`}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Smart In-Place Reference Question Popup (keeps user on the exact same flashcard after closing) */}
      {sourceRef && popupTab !== null && (
        <ReferenceQuestionModal
          key={`${currentCard?.id}-${popupTab}`}
          open
          initialTab={popupTab}
          sourceRef={sourceRef}
          flashcardTitle={currentCard?.frontEn}
          onClose={() => setPopupTab(null)}
          onJumpToQuestion={onJumpToQuestion}
        />
      )}
    </div>
  );
}
