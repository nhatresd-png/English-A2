import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Highlighter,
  Loader2,
  PenTool,
  RotateCcw,
  StickyNote,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ANNOTATED_PAGES } from '../data/annotatedPages';
import { QUESTION_BY_ID } from '../data/examUtils';
import type { PaperAnnotationItem, TestId } from '../types/exam';
import { AudioPlayer } from './AudioPlayer';
import { ExplanationDrawer } from './ExplanationDrawer';

interface AnnotatedPaperViewProps {
  initialPage?: number;
  selectedTest: TestId;
}

const INK_STYLES: Record<string, { text: string; ring: string; bg: string }> = {
  blue: { text: 'text-blue-700', ring: 'border-blue-600', bg: 'bg-blue-600' },
  red: { text: 'text-rose-600', ring: 'border-rose-600', bg: 'bg-rose-600' },
  emerald: { text: 'text-emerald-700', ring: 'border-emerald-600', bg: 'bg-emerald-600' },
  purple: { text: 'text-purple-700', ring: 'border-purple-600', bg: 'bg-purple-600' },
};

export function AnnotatedPaperView({ initialPage, selectedTest }: AnnotatedPaperViewProps) {
  const testPages = ANNOTATED_PAGES.filter((p) => p.testId === selectedTest);
  const defaultBookPage =
    initialPage && testPages.some((p) => p.bookPage === initialPage)
      ? initialPage
      : testPages[0].bookPage;

  const [currentBookPage, setCurrentBookPage] = useState<number>(defaultBookPage);
  const [zoom, setZoom] = useState<number>(100);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  const [showAnswers, setShowAnswers] = useState(true);
  const [showHighlights, setShowHighlights] = useState(true);
  const [showNotes, setShowNotes] = useState(true);

  const [selectedAnnotation, setSelectedAnnotation] = useState<PaperAnnotationItem | null>(null);

  const pageIndex = Math.max(
    0,
    testPages.findIndex((p) => p.bookPage === currentBookPage)
  );
  const pageData = testPages[pageIndex] || testPages[0];

  // Preload adjacent pages in background so flipping pages is instantaneous
  useEffect(() => {
    const neighbors = [testPages[pageIndex - 1], testPages[pageIndex + 1]].filter(Boolean);
    for (const n of neighbors) {
      const img = new Image();
      img.src = n.imageSrc;
    }
  }, [pageIndex, testPages]);

  const goToPage = (bp: number) => {
    if (bp === currentBookPage) return;
    setImgLoaded(false);
    setCurrentBookPage(bp);
    setPan({ x: 0, y: 0 });
    setSelectedAnnotation(null);
  };

  const handlePrev = () => {
    if (pageIndex > 0) goToPage(testPages[pageIndex - 1].bookPage);
  };

  const handleNext = () => {
    if (pageIndex < testPages.length - 1) goToPage(testPages[pageIndex + 1].bookPage);
  };

  const handleZoomChange = (nextZoom: number) => {
    const clamped = Math.max(60, Math.min(240, nextZoom));
    setZoom(clamped);
    if (clamped <= 100) setPan({ x: 0, y: 0 });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    setIsDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan({ x: dragStartRef.current.panX + dx, y: dragStartRef.current.panY + dy });
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      handleZoomChange(zoom + (e.deltaY < 0 ? 15 : -15));
    }
  };

  const selectedMeta = selectedAnnotation?.questionId ? QUESTION_BY_ID[selectedAnnotation.questionId] : null;
  const uniqueQuestionsOnPage = Array.from(
    new Map(
      pageData.annotations
        .filter((a) => a.questionId && QUESTION_BY_ID[a.questionId])
        .map((a) => [a.questionId!, a])
    ).values()
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2">
      {/* Ultra-compact Single-Strip Paper Toolbar */}
      <div className="shrink-0 rounded-2xl bg-white/95 dark:bg-slate-900/95 border-2 border-rose-300 dark:border-rose-700/80 px-2.5 py-1.5 shadow-xs flex flex-wrap items-center justify-between gap-2">
        {/* Left: Prev/Next + Page Label + Inline Page Strip */}
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <div className="inline-flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handlePrev}
              disabled={pageIndex === 0}
              aria-label="Trang trước"
              className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 hover:bg-rose-50 flex items-center justify-center disabled:opacity-35 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-black font-mono-num whitespace-nowrap">
              Tr.{pageData.bookPage}
            </span>
            <button
              type="button"
              onClick={handleNext}
              disabled={pageIndex === testPages.length - 1}
              aria-label="Trang sau"
              className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 hover:bg-rose-50 flex items-center justify-center disabled:opacity-35 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <span className="hidden md:inline text-[11px] font-bold text-slate-600 dark:text-slate-300 truncate max-w-[160px]" title={`${pageData.partLabel} • ${pageData.titleVi}`}>
            {pageData.partLabel}
          </span>

          {/* Scrollable Page Number Pills */}
          <div className="flex gap-1 overflow-x-auto py-0.5 min-w-0 flex-1">
            {testPages.map((p) => {
              const active = p.bookPage === pageData.bookPage;
              return (
                <button
                  key={p.bookPage}
                  type="button"
                  onClick={() => goToPage(p.bookPage)}
                  className={`shrink-0 px-2 py-0.5 rounded-md text-[11px] font-mono-num font-extrabold border transition cursor-pointer ${
                    active
                      ? 'bg-rose-600 text-white border-rose-800 shadow-xs'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-rose-50 hover:border-rose-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                  }`}
                  title={`Trang ${p.bookPage} • ${p.partLabel}`}
                >
                  {p.bookPage}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Layer Toggles + Zoom */}
        <div className="flex flex-wrap items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowAnswers((v) => !v)}
            className={`px-2 py-1 rounded-lg text-[11px] font-extrabold border inline-flex items-center gap-1 cursor-pointer transition ${
              showAnswers
                ? 'bg-blue-600 text-white border-blue-800'
                : 'bg-slate-50 text-slate-600 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-600'
            }`}
          >
            <PenTool className="w-3 h-3" />
            <span>Đáp án</span>
          </button>

          <button
            type="button"
            onClick={() => setShowHighlights((v) => !v)}
            className={`px-2 py-1 rounded-lg text-[11px] font-extrabold border inline-flex items-center gap-1 cursor-pointer transition ${
              showHighlights
                ? 'bg-amber-500 text-white border-amber-700'
                : 'bg-slate-50 text-slate-600 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-600'
            }`}
          >
            <Highlighter className="w-3 h-3" />
            <span>Tô màu</span>
          </button>

          <button
            type="button"
            onClick={() => setShowNotes((v) => !v)}
            className={`px-2 py-1 rounded-lg text-[11px] font-extrabold border inline-flex items-center gap-1 cursor-pointer transition ${
              showNotes
                ? 'bg-emerald-600 text-white border-emerald-800'
                : 'bg-slate-50 text-slate-600 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-600'
            }`}
          >
            <StickyNote className="w-3 h-3" />
            <span>Ghi chú</span>
          </button>

          <div className="inline-flex items-center gap-0.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 p-0.5">
            <button
              type="button"
              onClick={() => handleZoomChange(zoom - 20)}
              aria-label="Thu nhỏ"
              className="w-6 h-6 rounded hover:bg-white dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <span className="font-mono-num text-[11px] font-extrabold px-1">{zoom}%</span>
            <button
              type="button"
              onClick={() => handleZoomChange(zoom + 20)}
              aria-label="Phóng to"
              className="w-6 h-6 rounded hover:bg-white dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
            {zoom !== 100 && (
              <button
                type="button"
                onClick={() => {
                  setZoom(100);
                  setPan({ x: 0, y: 0 });
                }}
                aria-label="Về 100%"
                className="w-6 h-6 rounded hover:bg-white dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main 1-Screen Split: Exam Sheet (Left) + Inspector & Answers (Right) */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5">
        <div className="lg:col-span-8 min-h-[420px] lg:min-h-0 flex flex-col rounded-2xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 p-2 overflow-hidden shadow-xs">
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            className={`relative flex-1 min-h-0 w-full overflow-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950 p-2.5 sm:p-4 flex justify-center items-start select-none ${
              isDragging ? 'cursor-grabbing' : 'cursor-grab'
            }`}
          >
            {!imgLoaded && (
              <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-100/80 dark:bg-slate-950/80 backdrop-blur-xs">
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xs text-xs font-bold text-slate-600 dark:text-slate-300">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-600" />
                  <span>Đang mở trang {pageData.bookPage}...</span>
                </div>
              </div>
            )}

            <div
              className="flex items-start gap-2 origin-top transition-transform duration-75"
              style={{
                width: `${zoom}%`,
                maxWidth: zoom <= 100 ? (showNotes ? '860px' : '680px') : 'none',
                minWidth: zoom <= 100 ? 'min(100%, 300px)' : `${Math.round((showNotes ? 8.6 : 6.8) * zoom)}px`,
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0)`,
              }}
            >
              <div className="relative flex-1 shadow-lg rounded-lg overflow-visible bg-white">
                <img
                  key={pageData.imageSrc}
                  src={pageData.imageSrc}
                  alt={`Cambridge KET 6 Test ${pageData.testId} Page ${pageData.bookPage}`}
                  draggable={false}
                  decoding="async"
                  onLoad={() => setImgLoaded(true)}
                  onError={() => setImgLoaded(true)}
                  className="w-full h-auto block rounded-lg pointer-events-none"
                />

                {showHighlights &&
                  pageData.annotations
                    .filter((a) => a.type === 'highlight')
                    .map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => setSelectedAnnotation(a)}
                        style={{
                          left: `${a.x}%`,
                          top: `${a.y}%`,
                          width: `${a.w ?? 20}%`,
                          height: `${a.h ?? 2.5}%`,
                        }}
                        className={`absolute cursor-pointer transition hover:brightness-95 ${
                          a.highlightColor === 'mint'
                            ? 'pen-highlight-mint'
                            : a.highlightColor === 'pink'
                            ? 'pen-highlight-pink'
                            : 'pen-highlight-yellow'
                        } ${
                          selectedAnnotation?.questionId && selectedAnnotation.questionId === a.questionId
                            ? 'ring-2 ring-indigo-600'
                            : ''
                        }`}
                        title={a.shortNoteVi || a.qLabel}
                      />
                    ))}

                {showAnswers &&
                  pageData.annotations
                    .filter((a) => a.type !== 'highlight')
                    .map((a) => {
                      const ink = INK_STYLES[a.inkColor === 'red' ? 'blue' : a.inkColor || 'blue'];
                      const isSelected =
                        selectedAnnotation?.id === a.id ||
                        (selectedAnnotation?.questionId && selectedAnnotation.questionId === a.questionId);

                      if (a.type === 'note_block') {
                        return (
                          <div
                            key={a.id}
                            style={{
                              left: `${a.x}%`,
                              top: `${a.y}%`,
                              width: `${a.w ?? 82}%`,
                            }}
                            className="absolute rounded-xl border-2 border-dashed border-indigo-400 bg-amber-50/95 p-3 shadow-md"
                          >
                            <div className="text-[10px] sm:text-xs font-extrabold text-indigo-700 mb-1">
                              Bài mẫu chuẩn 5/5 điểm:
                            </div>
                            <pre className={`whitespace-pre-wrap font-hand text-[11px] sm:text-sm font-bold leading-relaxed ${ink.text}`}>
                              {a.text}
                            </pre>
                          </div>
                        );
                      }

                      if (a.type === 'circle') {
                        return (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => setSelectedAnnotation(a)}
                            style={{ left: `${a.x}%`, top: `${a.y}%` }}
                            className={`absolute -translate-x-1/2 -translate-y-1/2 w-[5.2%] aspect-square rounded-full border-[3px] cursor-pointer transition hover:scale-115 flex items-center justify-center bg-transparent ${
                              ink.ring
                            } ${isSelected ? 'ring-4 ring-amber-400/80 scale-115' : ''}`}
                            title={`${a.qLabel}: ${a.shortNoteVi || 'Xem giải thích'}`}
                          >
                            <span className="sr-only">{a.qLabel}</span>
                          </button>
                        );
                      }

                      if (a.type === 'tick') {
                        return (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => setSelectedAnnotation(a)}
                            style={{ left: `${a.x}%`, top: `${a.y}%` }}
                            className={`absolute -translate-x-1/2 -translate-y-1/2 font-hand font-black text-lg sm:text-2xl leading-none cursor-pointer transition hover:scale-125 ${
                              ink.text
                            } ${isSelected ? 'ring-2 ring-amber-400 rounded-md bg-amber-100/70 px-1' : ''}`}
                            title={`${a.qLabel}: ${a.shortNoteVi || 'Xem giải thích'}`}
                          >
                            ✓
                          </button>
                        );
                      }

                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => setSelectedAnnotation(a)}
                          style={{ left: `${a.x}%`, top: `${a.y}%` }}
                          className={`absolute -translate-x-1/2 -translate-y-1/2 font-hand font-bold text-[11px] sm:text-[15px] leading-none whitespace-nowrap px-1.5 py-0.5 rounded-md cursor-pointer transition hover:scale-110 ${
                            ink.text
                          } ${
                            isSelected
                              ? 'bg-amber-200/95 ring-2 ring-indigo-600 shadow-xs'
                              : 'bg-white/90 hover:bg-amber-100/95'
                          }`}
                          title={`${a.qLabel}: ${a.shortNoteVi || 'Xem giải thích'}`}
                        >
                          {a.text}
                        </button>
                      );
                    })}
              </div>

              {showNotes && pageData.annotations.some((a) => a.shortNoteVi) && (
                <div className="hidden sm:block relative w-40 md:w-44 shrink-0 self-stretch rounded-xl border-2 border-dashed border-amber-400 dark:border-amber-700/80 bg-amber-50/85 dark:bg-slate-900/90">
                  <div className="px-2 py-1 text-[10px] font-extrabold text-amber-900 dark:text-amber-300 border-b border-amber-300/80 dark:border-slate-700 text-center">
                    Ghi chú tr.{pageData.bookPage}
                  </div>
                  {pageData.annotations
                    .filter((a) => a.shortNoteVi)
                    .map((a) => {
                      const isSelected = selectedAnnotation?.questionId && selectedAnnotation.questionId === a.questionId;
                      return (
                        <button
                          key={`${a.id}-note`}
                          type="button"
                          onClick={() => setSelectedAnnotation(a)}
                          style={{ top: `${Math.min(93, Math.max(8, a.y))}%` }}
                          className={`absolute inset-x-1.5 -translate-y-1/2 text-left px-1.5 py-1 rounded-lg border text-[10px] leading-snug font-hand font-bold cursor-pointer transition hover:scale-[1.02] z-10 bg-yellow-100 text-slate-900 border-amber-400 ${
                            isSelected ? 'ring-2 ring-indigo-600' : ''
                          }`}
                        >
                          <span className="font-mono-num font-black mr-1">{a.qLabel}:</span>
                          <span>{a.shortNoteVi}</span>
                        </button>
                      );
                    })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Panel: Audio (if any) + Active Explanation + Answer List (Independently Scrollable) */}
        <div className="lg:col-span-4 min-h-0 lg:overflow-y-auto space-y-2.5 pr-0.5">
          {pageData.audioSrc && (
            <AudioPlayer
              src={pageData.audioSrc}
              title={`Audio tr.${pageData.bookPage} — ${pageData.partLabel}`}
              compact
            />
          )}

          {selectedMeta && (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-indigo-300 dark:border-indigo-700 p-3 shadow-xs animate-pop">
              <div className="flex items-start justify-between gap-2 mb-1">
                <div>
                  <span className="inline-block rounded-md bg-indigo-600 text-white px-2 py-0.5 text-[10px] font-extrabold mb-1">
                    {selectedMeta.partLabel} • Câu {selectedMeta.number}
                  </span>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                    {selectedMeta.promptPreview}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedAnnotation(null)}
                  aria-label="Đóng"
                  className="w-6 h-6 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <ExplanationDrawer
                explanation={selectedMeta.explanation}
                questionLabel={`Câu ${selectedMeta.number}`}
                forceOpen
              />
            </div>
          )}

          {uniqueQuestionsOnPage.length > 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 p-3 space-y-1.5 shadow-xs">
              <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-600 dark:text-slate-300 px-0.5 mb-1">
                <span>Đáp án chuẩn tr.{pageData.bookPage}</span>
                <span className="text-[10px] font-bold text-slate-400">Bấm câu để xem giải thích</span>
              </div>
              {uniqueQuestionsOnPage.map((ann) => {
                const meta = QUESTION_BY_ID[ann.questionId!];
                if (!meta) return null;
                const active = selectedAnnotation?.questionId === ann.questionId;
                return (
                  <button
                    key={ann.questionId}
                    type="button"
                    onClick={() => setSelectedAnnotation(ann)}
                    className={`w-full rounded-xl px-2.5 py-2 text-left border transition flex items-center justify-between gap-2 cursor-pointer ${
                      active
                        ? 'bg-indigo-600 text-white border-indigo-800 shadow-xs'
                        : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-indigo-50 hover:border-indigo-300 dark:bg-slate-800/80 dark:text-slate-100 dark:border-slate-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold">
                        <span className="font-mono-num">Câu {meta.number}</span> → {meta.explanation.correctDisplay}
                      </div>
                      <div className={`text-[10.5px] truncate ${active ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'}`}>
                        {meta.explanation.memoryTipVi}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 p-4 text-center text-xs font-semibold text-slate-500 dark:text-slate-400">
              Trang đề đọc / hướng dẫn — bấm <strong>→</strong> hoặc số trang phía trên để xem câu hỏi.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
