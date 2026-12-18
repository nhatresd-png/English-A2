import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Eye,
  FileSearch,
  Lightbulb,
  X,
  XCircle,
} from 'lucide-react';
import { ANNOTATED_PAGES } from '../data/annotatedPages';
import { isTextAnswerCorrect, QUESTION_BY_ID, TESTS } from '../data/examUtils';
import type { FlashcardSourceRef } from '../data/tipsAndFlashcards';
import type { ChoiceOption, TestId } from '../types/exam';
import { AudioPlayer } from './AudioPlayer';
import type { StudyQuestionTarget } from './StudyResourcesView';

interface ReferenceQuestionModalProps {
  open: boolean;
  initialTab?: 'question' | 'page';
  sourceRef: FlashcardSourceRef;
  flashcardTitle?: string;
  onClose: () => void;
  onJumpToQuestion?: (target: StudyQuestionTarget) => void;
}

export function ReferenceQuestionModal({
  open,
  initialTab = 'question',
  sourceRef,
  flashcardTitle,
  onClose,
  onJumpToQuestion,
}: ReferenceQuestionModalProps) {
  const [modalTab, setModalTab] = useState<'question' | 'page'>(initialTab);
  const [picked, setPicked] = useState<string>('');
  const [textInput, setTextInput] = useState<string>('');
  const [showSolution, setShowSolution] = useState<boolean>(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const testData = TESTS[sourceRef.testId as TestId];
  const meta = sourceRef.questionId ? QUESTION_BY_ID[sourceRef.questionId] : undefined;
  const bookPage = meta?.explanation.bookPage ?? 0;
  const scannedPage = bookPage
    ? ANNOTATED_PAGES.find((p) => p.testId === sourceRef.testId && p.bookPage === bookPage)
    : undefined;

  const isListening = sourceRef.paper === 'listening';
  const partNum = sourceRef.partNumber;
  const qId = sourceRef.questionId;

  // Resolve full question structure from testData
  let promptHeading = meta?.promptPreview || '';
  let contextBlocks: string[] = [];
  let choices: ChoiceOption[] = [];
  let correctLetter = '';
  let audioSrc: string | undefined;
  let extraNotices: { letter: string; title?: string; lines: string[] }[] = [];
  let isSpellingInput = false;
  let spellingClue = '';
  let spellingMeta = '';
  let matchingList: { label: string; answer: string }[] = [];

  if (sourceRef.paper === 'rw') {
    if (partNum === 1) {
      const q = testData.rw.part1.questions.find((x) => x.id === qId) || testData.rw.part1.questions[0];
      if (q) {
        promptHeading = `Câu ${q.number}: ${q.statement}`;
        correctLetter = q.correctLetter;
        extraNotices = testData.rw.part1.notices;
      }
    } else if (partNum === 2) {
      const q = testData.rw.part2.questions.find((x) => x.id === qId) || testData.rw.part2.questions[0];
      if (q) {
        promptHeading = `Câu ${q.number}: ${q.prompt}`;
        choices = q.options;
        correctLetter = q.correctLetter;
      }
    } else if (partNum === 3) {
      const shortQ = testData.rw.part3Short.questions.find((x) => x.id === qId);
      if (shortQ) {
        promptHeading = `Câu ${shortQ.number}: ${shortQ.prompt}`;
        choices = shortQ.options;
        correctLetter = shortQ.correctLetter;
      } else {
        const dialQ = testData.rw.part3Dialogue.questions.find((x) => x.id === qId);
        if (dialQ) {
          promptHeading = `Hội thoại — Điền vào ô (${dialQ.number})`;
          correctLetter = dialQ.correctLetter;
          choices = testData.rw.part3Dialogue.options;
          contextBlocks = testData.rw.part3Dialogue.lines.map((ln) =>
            ln.questionNumber
              ? `${ln.speaker}: [${ln.questionNumber === dialQ.number ? `>>> Ô (${ln.questionNumber}) CẦN ĐIỀN <<<` : `Ô (${ln.questionNumber})`}]`
              : `${ln.speaker}: ${ln.text || ''}`
          );
        }
      }
    } else if (partNum === 4) {
      const q = testData.rw.part4.questions.find((x) => x.id === qId) || testData.rw.part4.questions[0];
      if (q) {
        promptHeading = `Câu ${q.number}: ${q.statement}`;
        correctLetter = q.correctLetter;
        choices = [
          { letter: 'A', text: 'Right (Đúng theo bài)' },
          { letter: 'B', text: 'Wrong (Trái ngược bài)' },
          { letter: 'C', text: "Doesn't say (Bài không nhắc tới)" },
        ];
        contextBlocks = [`${testData.rw.part4.title}`, ...testData.rw.part4.paragraphs];
      }
    } else if (partNum === 5) {
      const q = testData.rw.part5.questions.find((x) => x.id === qId) || testData.rw.part5.questions[0];
      if (q) {
        promptHeading = `Câu ${q.number}: ${q.prompt}`;
        choices = q.options;
        correctLetter = q.correctLetter;
        contextBlocks = [
          testData.rw.part5.title,
          ...testData.rw.part5.paragraphs.filter((p) => p.includes(`{${q.number}}`)),
        ];
      }
    } else if (partNum === 6) {
      const q = testData.rw.part6.questions.find((x) => x.id === qId) || testData.rw.part6.questions[0];
      if (q) {
        isSpellingInput = true;
        promptHeading = `Part 6 (Chính tả) — Câu ${q.number}`;
        spellingClue = q.clue;
        spellingMeta = `${q.firstLetter.toUpperCase()} ${'_ '.repeat(Math.max(1, q.totalLength - 1)).trim()} (${q.totalLength} chữ cái)`;
        matchingList = testData.rw.part6.questions.map((item) => ({
          label: `Q${item.number}: ${item.clue} (${item.firstLetter.toUpperCase()}... ${item.totalLength} chữ)`,
          answer: item.correctDisplay,
        }));
      }
    } else if (partNum === 7) {
      promptHeading = `Part 7 — Điền 1 từ (${sourceRef.questionLabel})`;
      contextBlocks = [
        ...(testData.rw.part7.salutation ? [testData.rw.part7.salutation] : []),
        ...testData.rw.part7.paragraphs,
      ];
      matchingList = testData.rw.part7.questions.map((item) => ({
        label: `Ô (${item.number})`,
        answer: item.correctDisplay,
      }));
    }
  } else if (isListening) {
    if (partNum === 1) {
      audioSrc = testData.listening.part1.audioSrc;
      const q = testData.listening.part1.questions.find((x) => x.id === qId) || testData.listening.part1.questions[0];
      if (q) {
        promptHeading = `Câu ${q.number}: ${q.prompt}`;
        choices = q.options;
        correctLetter = q.correctLetter;
      }
    } else if (partNum === 2) {
      audioSrc = testData.listening.part2.audioSrc;
      promptHeading = `${testData.listening.part2.instructions} (${sourceRef.questionLabel})`;
      matchingList = testData.listening.part2.questions.map((q) => ({
        label: `Q${q.number} · ${q.leftItem}`,
        answer: q.correctDisplay,
      }));
    } else if (partNum === 3) {
      audioSrc = testData.listening.part3.audioSrc;
      const q = testData.listening.part3.questions.find((x) => x.id === qId) || testData.listening.part3.questions[0];
      if (q) {
        promptHeading = `Câu ${q.number}: ${q.prompt}`;
        choices = q.options;
        correctLetter = q.correctLetter;
      }
    } else if (partNum === 4) {
      audioSrc = testData.listening.part4.audioSrc;
      promptHeading = `${testData.listening.part4.formTitle} (${sourceRef.questionLabel})`;
      matchingList = testData.listening.part4.questions.map((q) => ({
        label: `Q${q.number} · ${q.label}`,
        answer: q.correctDisplay,
      }));
    } else if (partNum === 5) {
      audioSrc = testData.listening.part5.audioSrc;
      promptHeading = `${testData.listening.part5.formTitle} (${sourceRef.questionLabel})`;
      matchingList = testData.listening.part5.questions.map((q) => ({
        label: `Q${q.number} · ${q.label}`,
        answer: q.correctDisplay,
      }));
    }
  }

  const isPickCorrect = picked && correctLetter && picked.toUpperCase() === correctLetter.toUpperCase();
  const isTextCorrect =
    isSpellingInput && textInput.trim() && meta
      ? isTextAnswerCorrect(textInput, meta.explanation.acceptedAnswers)
      : false;
  const solutionVisible = showSolution || Boolean(picked) || isTextCorrect;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/65 backdrop-blur-xs animate-pop"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[90dvh] rounded-3xl bg-white dark:bg-slate-900 border-2 border-indigo-400 dark:border-indigo-700 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="shrink-0 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="px-2.5 py-1 rounded-xl bg-indigo-500 text-white text-[11px] font-black shrink-0">
              ĐỀ {sourceRef.testId} · {sourceRef.questionLabel}
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-black truncate">
                {meta?.partLabel || `Part ${sourceRef.partNumber}`}
              </h2>
              {flashcardTitle && (
                <p className="text-[11px] text-indigo-200 font-semibold truncate">
                  Từ thẻ: {flashcardTitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {scannedPage && (
              <div className="inline-flex rounded-xl bg-white/10 p-0.5 border border-white/20 text-[11px] font-extrabold">
                <button
                  type="button"
                  onClick={() => setModalTab('question')}
                  className={`px-2.5 py-1 rounded-lg inline-flex items-center gap-1 cursor-pointer transition ${
                    modalTab === 'question' ? 'bg-white text-slate-900' : 'text-slate-200 hover:text-white'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Đề &amp; Làm thử</span>
                </button>
                <button
                  type="button"
                  onClick={() => setModalTab('page')}
                  className={`px-2.5 py-1 rounded-lg inline-flex items-center gap-1 cursor-pointer transition ${
                    modalTab === 'page' ? 'bg-rose-500 text-white' : 'text-slate-200 hover:text-white'
                  }`}
                >
                  <FileSearch className="w-3.5 h-3.5" />
                  <span>Trang {bookPage}</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng popup"
              className="w-8 h-8 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer transition"
              title="Đóng (Esc) — giữ nguyên thẻ đang học"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        {modalTab === 'page' && scannedPage ? (
          <div className="flex-1 min-h-0 overflow-auto bg-slate-100 dark:bg-slate-950 p-3 sm:p-5 flex justify-center">
            <img
              src={scannedPage.imageSrc}
              alt={`Trang ${scannedPage.bookPage}`}
              className="max-w-full w-auto max-h-none rounded-xl shadow-lg bg-white"
            />
          </div>
        ) : (
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
            {/* Left: Full Original Question & Interactive Try-It */}
            <div className="lg:col-span-7 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3.5 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800">
              {audioSrc && (
                <AudioPlayer
                  src={audioSrc}
                  title={`Audio Đề ${sourceRef.testId} · Listening Part ${partNum}`}
                  compact
                />
              )}

              {/* Question Prompt */}
              <div className="rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/35 border border-indigo-200 dark:border-indigo-800 p-3.5">
                <div className="text-[10.5px] font-black uppercase tracking-wide text-indigo-600 dark:text-indigo-400 mb-1">
                  Đề bài gốc Cambridge KET 6
                </div>
                <div className="text-sm sm:text-base font-black text-slate-900 dark:text-white leading-snug">
                  {promptHeading}
                </div>
              </div>

              {/* Reading / Dialogue / Email Context */}
              {contextBlocks.length > 0 && (
                <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3.5 space-y-2 text-xs sm:text-[13px] leading-relaxed text-slate-800 dark:text-slate-200 max-h-[220px] overflow-y-auto">
                  {contextBlocks.map((para, idx) => (
                    <p
                      key={idx}
                      className={
                        idx === 0 && para.length < 70
                          ? 'font-black text-slate-900 dark:text-white'
                          : para.includes('CẦN ĐIỀN')
                          ? 'font-black text-indigo-700 dark:text-indigo-300 bg-indigo-100/70 dark:bg-indigo-950/60 px-2 py-1 rounded-lg'
                          : 'font-medium'
                      }
                    >
                      {para}
                    </p>
                  ))}
                </div>
              )}

              {/* Part 1 Notices (A-H) Interactive Grid */}
              {extraNotices.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400">
                    Bấm chọn biển báo đúng (A–H) để thử sức ngay:
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {extraNotices.map((n) => {
                      const isPicked = picked === n.letter;
                      const isRight = n.letter === correctLetter;
                      let cls =
                        'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-indigo-400';
                      if (solutionVisible && isRight) {
                        cls = 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 ring-2 ring-emerald-400/40';
                      } else if (isPicked && !isRight) {
                        cls = 'bg-rose-50 dark:bg-rose-950/60 border-rose-500';
                      }
                      return (
                        <button
                          key={n.letter}
                          type="button"
                          onClick={() => setPicked(n.letter)}
                          className={`text-left p-2.5 rounded-xl border-2 transition cursor-pointer flex items-start gap-2 ${cls}`}
                        >
                          <span
                            className={`w-6 h-6 rounded-lg font-black text-xs flex items-center justify-center shrink-0 ${
                              solutionVisible && isRight
                                ? 'bg-emerald-600 text-white'
                                : isPicked
                                ? 'bg-rose-600 text-white'
                                : 'bg-slate-900 text-white dark:bg-slate-700'
                            }`}
                          >
                            {n.letter}
                          </span>
                          <div className="min-w-0 text-[11.5px] leading-snug">
                            {n.title && <div className="font-black text-slate-900 dark:text-white">{n.title}</div>}
                            {n.lines.map((l, i) => (
                              <div key={i} className="text-slate-600 dark:text-slate-300 font-medium">
                                {l}
                              </div>
                            ))}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Standard MCQ Choices (A/B/C or A-H) */}
              {choices.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400">
                    Bấm chọn đáp án để kiểm tra ngay:
                  </div>
                  <div className="space-y-1.5">
                    {choices.map((opt) => {
                      const isPicked = picked === opt.letter;
                      const isRight = opt.letter.toUpperCase() === correctLetter.toUpperCase();
                      let cls =
                        'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-indigo-400 text-slate-800 dark:text-slate-100';
                      if (solutionVisible && isRight) {
                        cls =
                          'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-950 dark:text-emerald-100 ring-2 ring-emerald-400/40';
                      } else if (isPicked && !isRight) {
                        cls = 'bg-rose-50 dark:bg-rose-950/60 border-rose-500 text-rose-950 dark:text-rose-100';
                      }
                      return (
                        <button
                          key={opt.letter}
                          type="button"
                          onClick={() => setPicked(opt.letter)}
                          className={`w-full text-left px-3 py-2.5 rounded-xl border-2 transition cursor-pointer flex items-center justify-between gap-2.5 ${cls}`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-6 h-6 rounded-lg font-black text-xs flex items-center justify-center shrink-0 ${
                                solutionVisible && isRight
                                  ? 'bg-emerald-600 text-white'
                                  : isPicked
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-slate-100 dark:bg-slate-700 text-slate-800 dark:text-slate-100'
                              }`}
                            >
                              {opt.letter}
                            </span>
                            <span className="text-xs sm:text-sm font-bold">{opt.text}</span>
                          </div>
                          {solutionVisible && isRight && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                          {isPicked && !isRight && <XCircle className="w-4 h-4 text-rose-600 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Part 6 Spelling Interactive Input */}
              {isSpellingInput && (
                <div className="rounded-2xl border-2 border-slate-200 dark:border-slate-700 p-3.5 space-y-2">
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200">{spellingClue}</div>
                  <div className="font-mono text-sm font-black tracking-wider text-indigo-600 dark:text-indigo-400">
                    {spellingMeta}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={textInput}
                      onChange={(e) => setTextInput(e.target.value)}
                      placeholder="Gõ từ để kiểm tra chính tả..."
                      className="flex-1 px-3 py-2 rounded-xl border-2 border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSolution(true)}
                      className="px-3 py-2 rounded-xl bg-indigo-600 text-white text-xs font-extrabold cursor-pointer"
                    >
                      Kiểm tra
                    </button>
                  </div>
                  {textInput.trim() && (
                    <div
                      className={`text-xs font-black ${
                        isTextCorrect ? 'text-emerald-600' : 'text-amber-600'
                      }`}
                    >
                      {isTextCorrect ? '✓ Chính xác 100% chính tả!' : 'Chưa khớp — gõ tiếp hoặc bấm Kiểm tra.'}
                    </div>
                  )}
                </div>
              )}

              {/* Grouped Items (Part 6 / Part 7 / Listening 2, 4, 5) */}
              {matchingList.length > 0 && (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 p-3 space-y-1.5">
                  <div className="text-[11px] font-black text-slate-600 dark:text-slate-300">
                    Toàn bộ các câu trong phần này ({matchingList.length} câu):
                  </div>
                  <div className="space-y-1">
                    {matchingList.map((item, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between gap-2 text-xs px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                      >
                        <span className="font-semibold text-slate-700 dark:text-slate-200">{item.label}</span>
                        {solutionVisible ? (
                          <span className="font-black text-emerald-700 dark:text-emerald-300 shrink-0">
                            {item.answer}
                          </span>
                        ) : (
                          <span className="text-[10.5px] font-bold text-slate-400">••••</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right: Smart Explanation & Answer Panel */}
            <div className="lg:col-span-5 min-h-0 overflow-y-auto p-4 sm:p-5 bg-slate-50/70 dark:bg-slate-950/40 flex flex-col justify-between gap-4">
              {!solutionVisible ? (
                <div className="my-auto text-center space-y-3 py-6">
                  <div className="w-12 h-12 rounded-2xl bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-300 flex items-center justify-center mx-auto">
                    <Eye className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <div className="text-sm font-black text-slate-900 dark:text-white">
                      Thử chọn đáp án bên trái trước nhé!
                    </div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Hoặc bấm nút dưới để xem ngay đáp án chuẩn, bằng chứng &amp; giải thích chi tiết.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSolution(true)}
                    className="tactile-btn px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-900 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Hiện đáp án &amp; Giải thích</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3 animate-pop">
                  {picked && correctLetter && (
                    <div
                      className={`rounded-2xl px-3.5 py-2.5 text-xs font-black flex items-center gap-2 ${
                        isPickCorrect
                          ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700'
                          : 'bg-rose-100 text-rose-900 dark:bg-rose-950/70 dark:text-rose-200 border border-rose-300 dark:border-rose-700'
                      }`}
                    >
                      {isPickCorrect ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>Chuẩn xác! Bạn chọn đúng đáp án {correctLetter}.</span>
                        </>
                      ) : (
                        <>
                          <XCircle className="w-4 h-4 shrink-0" />
                          <span>
                            Bạn chọn {picked} — đáp án đúng là {meta?.explanation.correctDisplay || correctLetter}.
                          </span>
                        </>
                      )}
                    </div>
                  )}

                  {meta && (
                    <>
                      <div className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-emerald-400 dark:border-emerald-700 p-3.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-extrabold text-slate-500 uppercase">Đáp án chuẩn</span>
                          <span className="px-2.5 py-0.5 rounded-lg bg-emerald-600 text-white text-xs font-black">
                            {meta.explanation.correctDisplay}
                          </span>
                        </div>

                        {meta.explanation.evidenceEn && (
                          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/80 p-2.5 text-xs space-y-1">
                            <div className="font-bold text-slate-900 dark:text-white italic">
                              “{meta.explanation.evidenceEn}”
                            </div>
                            {meta.explanation.evidenceVi && (
                              <div className="text-slate-600 dark:text-slate-300 font-medium">
                                → {meta.explanation.evidenceVi}
                              </div>
                            )}
                          </div>
                        )}

                        {meta.explanation.explanationVi && (
                          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 leading-relaxed">
                            {meta.explanation.explanationVi}
                          </p>
                        )}
                      </div>

                      {meta.explanation.memoryTipVi && (
                        <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 p-3 text-xs font-bold text-amber-950 dark:text-amber-100 flex items-start gap-2">
                          <Lightbulb className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <span>{meta.explanation.memoryTipVi}</span>
                        </div>
                      )}

                      {meta.explanation.trapWarningVi && (
                        <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-3 text-xs font-semibold text-rose-900 dark:text-rose-200 flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                          <span>{meta.explanation.trapWarningVi}</span>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Bottom Footer inside Popup */}
              <div className="shrink-0 pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                {onJumpToQuestion && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onJumpToQuestion({
                        testId: sourceRef.testId,
                        paper: sourceRef.paper,
                        partNumber: sourceRef.partNumber,
                        questionId: sourceRef.questionId,
                      });
                    }}
                    className="text-[11px] font-extrabold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Mở toàn bộ bài thi ở tab {isListening ? 'Luyện Nghe' : 'Đọc & Viết'}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 text-white text-xs font-black cursor-pointer ml-auto"
                >
                  Đóng &amp; Học tiếp thẻ
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
