import { useState, type ReactNode } from 'react';
import { Check, GripVertical, Hand, Sparkles, X } from 'lucide-react';

export interface DialogueOptionItem {
  displayLetter: string;
  canonicalLetter: string;
  text: string;
  viText?: string;
}

export interface DialogueLineItem {
  speaker: string;
  text?: string;
  viText?: string;
  questionNumber?: number;
  exampleDisplayLetter?: string;
}

export interface DialogueQuestionSlot {
  id: string;
  number: number;
  correctLetter: string;
}

export interface DialogueDragDropBoardProps {
  speakerA: string;
  speakerB: string;
  lines: DialogueLineItem[];
  options: DialogueOptionItem[];
  questions: DialogueQuestionSlot[];
  answers: Record<string, string>;
  onAnswerChange: (questionId: string, canonicalLetter: string) => void;
  /** Study mode reveals right/wrong colors */
  revealed?: boolean;
  /** Optional prefix for DOM id (e.g., 'qcard-' or 'exam-qcard-') */
  cardIdPrefix?: string;
  /** Optional right-side header slot inside each question box (e.g., Flag button) */
  renderSlotAction?: (questionId: string) => ReactNode;
  /** Optional footer slot inside each question box (e.g., ExplanationDrawer) */
  renderSlotFooter?: (questionId: string) => ReactNode;
  /** Optional callback when a slot is focused/interacted */
  onFocusQuestion?: (questionId: string) => void;
  /** Whether option bank is shuffled */
  shuffled?: boolean;
  /** Sticky offset class for right option bank */
  stickyTopClass?: string;
}

export function DialogueDragDropBoard({
  speakerA,
  lines,
  options,
  questions,
  answers,
  onAnswerChange,
  revealed = false,
  cardIdPrefix = 'qcard-',
  renderSlotAction,
  renderSlotFooter,
  onFocusQuestion,
  shuffled = false,
  stickyTopClass = 'lg:top-16 lg:max-h-[calc(100vh-5rem)]',
}: DialogueDragDropBoardProps) {
  const [draggingCanonical, setDraggingCanonical] = useState<string | null>(null);
  const [dragSourceQId, setDragSourceQId] = useState<string | null>(null);
  const [dragOverQId, setDragOverQId] = useState<string | null>(null);
  const [pickedCanonical, setPickedCanonical] = useState<string | null>(null);
  const [justDroppedQId, setJustDroppedQId] = useState<string | null>(null);

  const optionByCanonical = new Map(options.map((o) => [o.canonicalLetter, o]));

  const findQuestionUsing = (canonicalLetter: string): string | null => {
    const found = questions.find((q) => answers[q.id] === canonicalLetter);
    return found ? found.id : null;
  };

  const assignOptionToSlot = (targetQId: string, canonicalLetter: string, sourceQId?: string | null) => {
    const prevTargetVal = answers[targetQId] || '';
    const existingHolder = sourceQId ?? findQuestionUsing(canonicalLetter);

    // If the dragged card was already placed in another slot, swap cleanly!
    if (existingHolder && existingHolder !== targetQId) {
      onAnswerChange(existingHolder, prevTargetVal);
    }
    onAnswerChange(targetQId, canonicalLetter);
    onFocusQuestion?.(targetQId);
    setPickedCanonical(null);
    setJustDroppedQId(targetQId);
    window.setTimeout(() => {
      setJustDroppedQId((cur) => (cur === targetQId ? null : cur));
    }, 420);
  };

  const clearSlot = (qId: string) => {
    onAnswerChange(qId, '');
    onFocusQuestion?.(qId);
  };

  const activeHoldingCanonical = draggingCanonical || pickedCanonical;

  return (
    <div className="space-y-3">
      {/* Subtle interactive instruction pill */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-gradient-to-r from-violet-50 via-indigo-50 to-fuchsia-50 dark:from-violet-950/50 dark:via-indigo-950/40 dark:to-fuchsia-950/40 border border-violet-200 dark:border-violet-800 px-3.5 py-2 text-xs font-bold text-violet-900 dark:text-violet-200">
        <span className="inline-flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-fuchsia-600 dark:text-fuchsia-400 shrink-0" />
          <span>
            <strong>Kéo &amp; thả</strong> thẻ câu (A–H) vào ô trống hội thoại — hoặc{' '}
            <strong>chạm chọn thẻ rồi chạm ô trống</strong> trên điện thoại!
          </span>
        </span>
        {pickedCanonical && (
          <button
            type="button"
            onClick={() => setPickedCanonical(null)}
            className="px-2 py-0.5 rounded-lg bg-violet-600 text-white text-[11px] font-black inline-flex items-center gap-1 cursor-pointer animate-pulse"
          >
            <Hand className="w-3 h-3" />
            <span>
              Đang cầm [{optionByCanonical.get(pickedCanonical)?.displayLetter}] — bấm vào ô trống để thả (Hủy ×)
            </span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT: Conversation Timeline with Drop Zones */}
        <div className="lg:col-span-7 space-y-2.5">
          {lines.map((line, idx) => {
            const isA = line.speaker === speakerA;

            if (line.questionNumber) {
              const qObj = questions.find((x) => x.number === line.questionNumber);
              if (!qObj) return null;
              const chosenCanonical = answers[qObj.id] || '';
              const chosenOpt = chosenCanonical ? optionByCanonical.get(chosenCanonical) : undefined;
              const isCorrect = chosenCanonical === qObj.correctLetter;
              const isOver = dragOverQId === qObj.id;
              const isSnapping = justDroppedQId === qObj.id;
              const isReadyForTap = Boolean(activeHoldingCanonical) && !isOver;

              let boxStyle =
                'border-indigo-300 bg-indigo-50/50 dark:bg-indigo-950/30 dark:border-indigo-700';
              if (isOver) {
                boxStyle =
                  'border-fuchsia-500 bg-fuchsia-50/90 dark:bg-fuchsia-950/50 ring-4 ring-fuchsia-400/35 scale-[1.015] shadow-lg';
              } else if (revealed && chosenCanonical) {
                boxStyle = isCorrect
                  ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/35'
                  : 'border-rose-500 bg-rose-50/70 dark:bg-rose-950/35';
              } else if (isReadyForTap) {
                boxStyle =
                  'border-violet-500 border-dashed bg-violet-50/70 dark:bg-violet-950/40 drop-zone-ready cursor-pointer';
              }

              return (
                <div
                  key={idx}
                  id={`${cardIdPrefix}${qObj.id}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverQId !== qObj.id) setDragOverQId(qObj.id);
                  }}
                  onDragEnter={(e) => {
                    e.preventDefault();
                    setDragOverQId(qObj.id);
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      setDragOverQId((cur) => (cur === qObj.id ? null : cur));
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const canonical = e.dataTransfer.getData('text/plain') || draggingCanonical;
                    setDragOverQId(null);
                    setDraggingCanonical(null);
                    const srcQ = dragSourceQId;
                    setDragSourceQId(null);
                    if (canonical && optionByCanonical.has(canonical)) {
                      assignOptionToSlot(qObj.id, canonical, srcQ);
                    }
                  }}
                  onClick={() => {
                    if (pickedCanonical) {
                      assignOptionToSlot(qObj.id, pickedCanonical);
                    }
                  }}
                  className={`rounded-2xl border-2 p-3 sm:p-3.5 transition-all duration-200 ${boxStyle} ${
                    isSnapping ? 'animate-drop-snap' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-black text-indigo-800 dark:text-indigo-200">
                      <span className="px-2 py-0.5 rounded-lg bg-indigo-600 text-white font-mono-num text-[11px]">
                        Câu {line.questionNumber}
                      </span>
                      <span>{line.speaker}:</span>
                    </span>
                    <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                      {renderSlotAction?.(qObj.id)}
                    </div>
                  </div>

                  {/* Dropped Card OR Empty Drop Zone */}
                  {chosenOpt ? (
                    <div
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/plain', chosenOpt.canonicalLetter);
                        e.dataTransfer.effectAllowed = 'move';
                        setDraggingCanonical(chosenOpt.canonicalLetter);
                        setDragSourceQId(qObj.id);
                      }}
                      onDragEnd={() => {
                        setDraggingCanonical(null);
                        setDragSourceQId(null);
                        setDragOverQId(null);
                      }}
                      onClick={(e) => e.stopPropagation()}
                      className={`group flex items-start justify-between gap-2.5 rounded-xl border-2 px-3 py-2.5 shadow-xs cursor-grab active:cursor-grabbing transition ${
                        revealed
                          ? isCorrect
                            ? 'bg-emerald-600 text-white border-emerald-800'
                            : 'bg-rose-600 text-white border-rose-800'
                          : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white border-indigo-400 dark:border-indigo-500 hover:border-fuchsia-400'
                      }`}
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <GripVertical className="w-4 h-4 shrink-0 mt-0.5 opacity-55 group-hover:opacity-100" />
                        <span
                          className={`w-6 h-6 rounded-lg font-black text-xs flex items-center justify-center shrink-0 ${
                            revealed
                              ? 'bg-white/20 text-white'
                              : 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white'
                          }`}
                        >
                          {chosenOpt.displayLetter}
                        </span>
                        <span className="text-xs sm:text-sm font-bold leading-snug">{chosenOpt.text}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => clearSlot(qObj.id)}
                        title="Gỡ câu này khỏi ô trống"
                        className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 cursor-pointer transition ${
                          revealed
                            ? 'bg-white/15 hover:bg-white/30 text-white'
                            : 'bg-slate-100 hover:bg-rose-100 text-slate-500 hover:text-rose-600 dark:bg-slate-800 dark:hover:bg-rose-950/60'
                        }`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div
                      className={`rounded-xl border-2 border-dashed px-3.5 py-3 text-center text-xs font-extrabold transition ${
                        isOver
                          ? 'border-fuchsia-500 bg-fuchsia-100/70 text-fuchsia-800 dark:bg-fuchsia-950/60 dark:text-fuchsia-200'
                          : activeHoldingCanonical
                          ? 'border-violet-500 bg-white/90 dark:bg-slate-900/90 text-violet-700 dark:text-violet-300'
                          : 'border-indigo-300/80 bg-white/70 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {isOver
                        ? '✨ Thả thẻ vào đây!'
                        : activeHoldingCanonical
                        ? `👇 Bấm vào đây để thả thẻ [${optionByCanonical.get(activeHoldingCanonical)?.displayLetter}]`
                        : 'Kéo thẻ câu (A–H) thả vào đây hoặc bấm chữ cái bên dưới'}
                    </div>
                  )}

                  {/* Quick A-H fallback buttons (compact) */}
                  <div
                    className="flex flex-wrap items-center gap-1 mt-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {options.map((opt) => {
                      const sel = chosenCanonical === opt.canonicalLetter;
                      let st =
                        'bg-white/90 text-slate-700 border-slate-300 hover:border-violet-400 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600';
                      if (revealed) {
                        if (opt.canonicalLetter === qObj.correctLetter) {
                          st = 'bg-emerald-600 text-white border-emerald-800';
                        } else if (sel) {
                          st = 'bg-rose-600 text-white border-rose-800';
                        }
                      } else if (sel) {
                        st = 'bg-indigo-600 text-white border-indigo-800 shadow-xs';
                      }
                      return (
                        <button
                          key={opt.displayLetter}
                          type="button"
                          onClick={() => assignOptionToSlot(qObj.id, opt.canonicalLetter)}
                          className={`w-7 h-7 rounded-lg border font-extrabold text-[11px] cursor-pointer transition ${st}`}
                          title={`Chọn ${opt.displayLetter}: ${opt.text}`}
                        >
                          {opt.displayLetter}
                        </button>
                      );
                    })}
                  </div>

                  {renderSlotFooter && (
                    <div onClick={(e) => e.stopPropagation()}>{renderSlotFooter(qObj.id)}</div>
                  )}
                </div>
              );
            }

            return (
              <div
                key={idx}
                className={`rounded-2xl border-2 px-3.5 py-2.5 text-sm ${
                  isA
                    ? 'bg-white border-slate-200 text-slate-900 dark:bg-slate-800 dark:border-slate-600 dark:text-white'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-950 dark:bg-emerald-950/35 dark:border-emerald-800 dark:text-emerald-100'
                }`}
              >
                <div>
                  <span className="font-extrabold mr-1.5">{line.speaker}:</span>
                  {line.exampleDisplayLetter && (
                    <span className="inline-block mr-1.5 rounded-md bg-emerald-600 text-white px-1.5 py-0.5 text-xs font-extrabold">
                      Example 0 = {line.exampleDisplayLetter}
                    </span>
                  )}
                  <span className="font-medium">{line.text}</span>
                </div>
                {line.viText && (
                  <div className="mt-1 text-xs font-semibold text-violet-700 dark:text-violet-300 leading-snug">
                    🇻🇳 {line.viText}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* RIGHT: Draggable Option Bank (A–H) */}
        <div
          className={`lg:col-span-5 lg:sticky ${stickyTopClass} flex flex-col overflow-hidden rounded-2xl border-2 border-violet-300 bg-gradient-to-b from-violet-50/90 to-white dark:from-slate-900 dark:to-slate-900 dark:border-violet-800 shadow-sm`}
        >
          <div className="px-4 py-2.5 border-b border-violet-200 dark:border-violet-800 flex items-center justify-between gap-2 shrink-0">
            <span className="text-xs font-black uppercase tracking-wider text-violet-800 dark:text-violet-300">
              Kho thẻ câu (A – H{shuffled ? ' · đã đảo' : ''})
            </span>
            <span className="text-[10.5px] font-bold text-violet-600 dark:text-violet-400">
              Kéo hoặc chạm chọn
            </span>
          </div>
          <div className="p-3 space-y-2 overflow-y-auto">
            {options.map((opt) => {
              const usedByQId = findQuestionUsing(opt.canonicalLetter);
              const isUsed = Boolean(usedByQId);
              const usedQNum = usedByQId
                ? questions.find((q) => q.id === usedByQId)?.number
                : undefined;
              const isDragging = draggingCanonical === opt.canonicalLetter;
              const isPicked = pickedCanonical === opt.canonicalLetter;

              return (
                <div
                  key={opt.displayLetter}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', opt.canonicalLetter);
                    e.dataTransfer.effectAllowed = 'move';
                    setDraggingCanonical(opt.canonicalLetter);
                    setDragSourceQId(usedByQId);
                    setPickedCanonical(null);
                  }}
                  onDragEnd={() => {
                    setDraggingCanonical(null);
                    setDragSourceQId(null);
                    setDragOverQId(null);
                  }}
                  onClick={() => {
                    setPickedCanonical((cur) => (cur === opt.canonicalLetter ? null : opt.canonicalLetter));
                  }}
                  className={`group flex items-start gap-2.5 rounded-xl border-2 p-2.5 text-xs sm:text-sm transition-all duration-150 select-none cursor-grab active:cursor-grabbing ${
                    isDragging
                      ? 'opacity-45 scale-95 border-fuchsia-400 bg-fuchsia-50 dark:bg-fuchsia-950/40'
                      : isPicked
                      ? 'border-fuchsia-500 bg-gradient-to-r from-violet-100 to-fuchsia-50 dark:from-violet-950/80 dark:to-fuchsia-950/60 ring-2 ring-fuchsia-400/50 shadow-md -translate-y-0.5'
                      : isUsed
                      ? 'bg-slate-100/80 border-slate-200 text-slate-400 dark:bg-slate-800/40 dark:border-slate-700'
                      : 'bg-white border-violet-200 text-slate-800 hover:border-violet-500 hover:shadow-md hover:-translate-y-0.5 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100'
                  }`}
                >
                  <GripVertical
                    className={`w-4 h-4 shrink-0 mt-0.5 transition ${
                      isPicked
                        ? 'text-fuchsia-600'
                        : isUsed
                        ? 'text-slate-300 dark:text-slate-600'
                        : 'text-violet-400 group-hover:text-violet-600'
                    }`}
                  />
                  <span
                    className={`w-6 h-6 rounded-lg font-black text-xs flex items-center justify-center shrink-0 transition ${
                      isPicked
                        ? 'bg-fuchsia-600 text-white'
                        : isUsed
                        ? 'bg-emerald-500 text-white'
                        : 'bg-violet-600 text-white'
                    }`}
                  >
                    {isUsed ? <Check className="w-3.5 h-3.5" /> : opt.displayLetter}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-1.5">
                      <span
                        className={`font-semibold leading-snug ${
                          isUsed ? 'line-through opacity-75' : ''
                        }`}
                      >
                        {opt.text}
                      </span>
                      {isUsed && usedQNum && (
                        <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 text-[10px] font-black">
                          → Câu {usedQNum}
                        </span>
                      )}
                    </div>
                    {opt.viText && (
                      <div className="mt-0.5 text-[11px] font-semibold text-violet-600/90 dark:text-violet-300/90 leading-snug">
                        🇻🇳 {opt.viText}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
