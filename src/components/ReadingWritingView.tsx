import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Bot,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Lightbulb,
  Loader2,
  Mic,
  PenTool,
  RotateCcw,
  Shuffle,
  Sparkles,
  Wand2,
  XCircle,
} from 'lucide-react';
import { useAiEngine } from '../contexts/AiEngineContext';
import { isTextAnswerCorrect } from '../data/examUtils';
import { useBilingualTranslation } from '../hooks/useBilingualTranslation';
import {
  evaluatePart9Writing,
  type Part9WritingFeedback,
  type RouterCallMeta,
} from '../services/aiRouter';
import type { TestData } from '../types/exam';
import { buildShuffledExamData, type ShuffledExamData } from '../utils/examShuffler';
import { BilingualSubLine, BilingualTranslateButton } from './BilingualTranslateControl';
import { DialogueDragDropBoard } from './DialogueDragDropBoard';
import { ExplanationDrawer } from './ExplanationDrawer';
import { PartBottomBar } from './PartBottomBar';
import { QuestionAiHelper } from './QuestionAiHelper';

interface ReadingWritingViewProps {
  test: TestData;
  answers: Record<string, string>;
  onAnswerChange: (questionId: string, value: string) => void;
  onResetPart: (questionIds: string[]) => void;
  onFillPart: (pairs: [string, string][]) => void;
  examMode: boolean;
  examSubmitted: boolean;
  initialPart?: number;
  focusQuestionId?: string;
  onJumpToPaper: (bookPage: number) => void;
  onNextSection?: () => void;
}

const RW_PARTS = [
  { num: 1, label: 'Part 1', desc: 'Biển báo' },
  { num: 2, label: 'Part 2', desc: 'Từ vựng' },
  { num: 3, label: 'Part 3', desc: 'Hội thoại' },
  { num: 4, label: 'Part 4', desc: 'Đọc hiểu' },
  { num: 5, label: 'Part 5', desc: 'Ngữ pháp' },
  { num: 6, label: 'Part 6', desc: 'Đánh vần' },
  { num: 7, label: 'Part 7', desc: 'Điền 1 từ' },
  { num: 8, label: 'Part 8', desc: 'Điền phiếu' },
  { num: 9, label: 'Part 9', desc: 'Viết thư' },
];

function getRwPartQuestions(test: TestData, partNum: number): { id: string; correct: string; accepted: string[] }[] {
  switch (partNum) {
    case 1:
      return test.rw.part1.questions.map((q) => ({ id: q.id, correct: q.correctLetter, accepted: q.acceptedAnswers }));
    case 2:
      return test.rw.part2.questions.map((q) => ({ id: q.id, correct: q.correctLetter, accepted: q.acceptedAnswers }));
    case 3:
      return [
        ...test.rw.part3Short.questions.map((q) => ({ id: q.id, correct: q.correctLetter, accepted: q.acceptedAnswers })),
        ...test.rw.part3Dialogue.questions.map((q) => ({ id: q.id, correct: q.correctLetter, accepted: q.acceptedAnswers })),
      ];
    case 4:
      return test.rw.part4.questions.map((q) => ({ id: q.id, correct: q.correctLetter, accepted: q.acceptedAnswers }));
    case 5:
      return test.rw.part5.questions.map((q) => ({ id: q.id, correct: q.correctLetter, accepted: q.acceptedAnswers }));
    case 6:
      return test.rw.part6.questions.map((q) => ({ id: q.id, correct: q.acceptedAnswers[0], accepted: q.acceptedAnswers }));
    case 7:
      return test.rw.part7.questions.map((q) => ({ id: q.id, correct: q.acceptedAnswers[0], accepted: q.acceptedAnswers }));
    case 8:
      return test.rw.part8.questions.map((q) => ({ id: q.id, correct: q.acceptedAnswers[0], accepted: q.acceptedAnswers }));
    default:
      return [];
  }
}

export function ReadingWritingView({
  test,
  answers,
  onAnswerChange,
  onResetPart,
  onFillPart,
  examMode,
  examSubmitted,
  initialPart,
  focusQuestionId,
  onJumpToPaper,
  onNextSection,
}: ReadingWritingViewProps) {
  const [activePart, setActivePart] = useState<number>(initialPart ?? 1);
  const [checkedParts, setCheckedParts] = useState<Record<string, boolean>>({});
  const [writingDraft, setWritingDraft] = useState<Record<number, string>>({});
  const { config: aiConfig } = useAiEngine();
  const [showAllExplanations, setShowAllExplanations] = useState(false);
  const [writingAiOpen, setWritingAiOpen] = useState(false);
  const [writingEvalLoading, setWritingEvalLoading] = useState<'grade' | 'suggest' | null>(null);
  const [writingEvalError, setWritingEvalError] = useState<string | null>(null);
  const [writingEvalByTest, setWritingEvalByTest] = useState<
    Record<number, { data: Part9WritingFeedback; meta: RouterCallMeta }>
  >({});
  const [shuffledExam, setShuffledExam] = useState<ShuffledExamData | null>(null);

  const isShuffled = Boolean(shuffledExam && shuffledExam.testId === test.id);
  const activeShuffle = isShuffled ? shuffledExam : null;

  const handleToggleShuffle = () => {
    if (isShuffled) {
      setShuffledExam(null);
    } else {
      setShuffledExam(buildShuffledExamData(test, Date.now()));
    }
  };

  const handleReshuffle = () => {
    setShuffledExam(buildShuffledExamData(test, Date.now()));
  };

  const partKey = `t${test.id}-p${activePart}`;
  const isPartRevealed = examMode ? examSubmitted : Boolean(checkedParts[partKey]);
  const showExplanationsOnQuestion = !examMode || examSubmitted;

  useEffect(() => {
    if (!focusQuestionId) return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(`qcard-${focusQuestionId}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [focusQuestionId]);

  const partProgress = useMemo(() => {
    const map: Record<number, { answered: number; correct: number; total: number }> = {};
    for (const p of RW_PARTS) {
      const qs = getRwPartQuestions(test, p.num);
      let answered = 0;
      let correct = 0;
      qs.forEach((q) => {
        const val = (answers[q.id] || '').trim();
        if (val) {
          answered += 1;
          if (p.num >= 6 ? isTextAnswerCorrect(val, q.accepted) : val.toUpperCase() === q.correct.toUpperCase()) {
            correct += 1;
          }
        }
      });
      map[p.num] = { answered, correct, total: qs.length };
    }
    return map;
  }, [test, answers]);

  const currentQs = getRwPartQuestions(test, activePart);
  const currentStat = partProgress[activePart];

  const handleCheckPart = () => {
    setCheckedParts((prev) => ({ ...prev, [partKey]: true }));
  };

  const handleReset = () => {
    setCheckedParts((prev) => ({ ...prev, [partKey]: false }));
    setShowAllExplanations(false);
    onResetPart(currentQs.map((q) => q.id));
  };

  const handleAutoFill = () => {
    onFillPart(currentQs.map((q) => [q.id, q.correct]));
    setCheckedParts((prev) => ({ ...prev, [partKey]: true }));
  };

  const draftText = writingDraft[test.id] ?? '';
  const wordCount = draftText.trim() ? draftText.trim().split(/\s+/).length : 0;
  const writingEval = writingEvalByTest[test.id] ?? null;

  const handleEvaluatePart9 = async (mode: 'grade' | 'suggest') => {
    if (mode === 'grade' && wordCount < 5) {
      setWritingEvalError('Bạn hãy viết thử ít nhất vài từ (hoặc bấm "Gợi ý viết từng ý") trước khi chấm bài nha!');
      return;
    }
    setWritingEvalLoading(mode);
    setWritingEvalError(null);
    try {
      const res = await evaluatePart9Writing(aiConfig, {
        mode,
        testId: test.id,
        promptHeader: test.rw.part9.promptHeader,
        bulletPoints: test.rw.part9.bulletPoints,
        draftText,
        wordCount,
      });
      setWritingEvalByTest((prev) => ({ ...prev, [test.id]: res }));
    } catch (err) {
      setWritingEvalError(err instanceof Error ? err.message : 'Chấm bài tạm thời gặp lỗi, thử bấm lại nhé!');
    } finally {
      setWritingEvalLoading(null);
    }
  };

  // Contextual bilingual translation source lines for the active Reading & Writing part
  const rwBilingualMeta = useMemo(() => {
    if (activePart === 1) {
      return {
        title: `Test ${test.id} R&W Part 1 (Notices A-H)`,
        lines: test.rw.part1.notices.map((n) =>
          [n.title ? `${n.title}:` : '', ...n.lines].filter(Boolean).join(' ')
        ),
      };
    }
    if (activePart === 3) {
      const dialogueLines = test.rw.part3Dialogue.lines
        .filter((l) => !l.questionNumber && l.text)
        .map((l) => `${l.speaker}: ${l.text}`);
      const optionLines = test.rw.part3Dialogue.options.map((o) => `[${o.letter}] ${o.text}`);
      return {
        title: `Test ${test.id} R&W Part 3B (Dialogue & Options A-H)`,
        lines: [...dialogueLines, ...optionLines],
      };
    }
    if (activePart === 4) {
      return {
        title: `Test ${test.id} R&W Part 4 (${test.rw.part4.title})`,
        lines: test.rw.part4.paragraphs,
      };
    }
    if (activePart === 5) {
      return {
        title: `Test ${test.id} R&W Part 5 (${test.rw.part5.title})`,
        lines: test.rw.part5.paragraphs,
      };
    }
    if (activePart === 7) {
      return {
        title: `Test ${test.id} R&W Part 7 (Email / Letter)`,
        lines: test.rw.part7.paragraphs,
      };
    }
    if (activePart === 8) {
      return {
        title: `Test ${test.id} R&W Part 8 (${test.rw.part8.adTitle})`,
        lines: [...test.rw.part8.adLines, test.rw.part8.emailBody],
      };
    }
    return { title: '', lines: [] as string[] };
  }, [test, activePart]);

  const rwTrans = useBilingualTranslation(
    `t${test.id}-rw-p${activePart}`,
    rwBilingualMeta.title,
    rwBilingualMeta.lines
  );

  return (
    <div className="space-y-5">
      {/* Part Navigation Strip */}
      <div className="tactile-card p-3.5 sm:p-4 border-indigo-400 dark:border-indigo-700">
        <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600 to-blue-600 border-2 border-indigo-900 text-white flex items-center justify-center shadow-xs">
              <BookOpen className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                Đọc &amp; Viết — Đề {test.id}
              </h2>
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Chọn Part bên dưới để làm bài
              </p>
            </div>
          </div>

          {activePart <= 8 && (!examMode || examSubmitted) && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleToggleShuffle}
                className={`tactile-btn px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition ${
                  isShuffled
                    ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-800 shadow-md shadow-rose-500/35 ring-2 ring-rose-400/50'
                    : 'bg-white hover:bg-rose-50 text-slate-700 hover:text-rose-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                }`}
                title={isShuffled ? 'Đang bật Đảo câu & đáp án (bấm để tắt)' : 'Bật đảo thứ tự câu & đáp án toàn bộ đề'}
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>{isShuffled ? 'Đang đảo câu' : 'Đảo câu'}</span>
              </button>
              {isShuffled && (
                <button
                  type="button"
                  onClick={handleReshuffle}
                  className="tactile-btn px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-300 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-700"
                  title="Xáo trộn lại lượt mới"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Xáo lại</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowAllExplanations((v) => !v)}
                className="tactile-btn px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700"
              >
                {showAllExplanations ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                {showAllExplanations ? 'Ẩn lời giải' : 'Mở lời giải'}
              </button>
              <button
                type="button"
                onClick={handleAutoFill}
                className="tactile-btn px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border-indigo-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-800"
                title="Điền sẵn đáp án chuẩn để đọc ôn nhanh"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Điền mẫu
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="tactile-btn px-2.5 py-1.5 rounded-xl bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-700 border-slate-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Làm lại
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-1.5">
          {RW_PARTS.map((p) => {
            const st = partProgress[p.num];
            const isActive = activePart === p.num;
            const isComplete = st.total > 0 && st.answered === st.total;
            return (
              <button
                key={p.num}
                type="button"
                onClick={() => setActivePart(p.num)}
                className={`rounded-xl px-2.5 py-2 text-left transition cursor-pointer border ${
                  isActive
                    ? 'bg-indigo-600 text-white border-indigo-700 shadow-xs'
                    : isComplete
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-800'
                    : 'bg-slate-50 text-slate-700 border-slate-200/80 hover:bg-slate-100 dark:bg-slate-800/80 dark:text-slate-200 dark:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold">{p.label}</span>
                  {st.total > 0 && (
                    <span
                      className={`font-mono-num text-[10px] font-bold px-1.5 py-0.2 rounded-md ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : isComplete
                          ? 'bg-emerald-200/80 text-emerald-900 dark:bg-emerald-800 dark:text-emerald-100'
                          : 'bg-slate-200/80 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {st.answered}/{st.total}
                    </span>
                  )}
                </div>
                <div className={`text-[10.5px] truncate mt-0.5 ${isActive ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'}`}>
                  {p.desc}
                </div>
              </button>
            );
          })}
        </div>

          {/* Checkpoint Question Strip (Green / Red / Amber in Review Mode!) */}
          {currentQs.length > 0 && (
            <div className="mt-3 pt-3 border-t-2 border-slate-200 dark:border-slate-700 flex flex-wrap items-center gap-1.5">
              {currentQs.map((qItem, idx) => {
                const rawVal = (answers[qItem.id] || '').trim();
                const qNumLabel = qItem.id.split('-').pop() || String(idx + 1);
                const isOk =
                  rawVal.length > 0 &&
                  (activePart >= 6
                    ? isTextAnswerCorrect(rawVal, qItem.accepted)
                    : rawVal.toUpperCase() === qItem.correct.toUpperCase());
                let nodeCls =
                  'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-600';
                if (isPartRevealed) {
                  nodeCls = !rawVal
                    ? 'bg-amber-100 text-amber-900 border-amber-400 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-600'
                    : isOk
                    ? 'bg-emerald-500 text-white border-emerald-800'
                    : 'bg-rose-500 text-white border-rose-800';
                } else if (rawVal) {
                  nodeCls = 'bg-indigo-600 text-white border-indigo-900';
                }
                return (
                  <button
                    key={qItem.id}
                    type="button"
                    onClick={() => {
                      const el = document.getElementById(`qcard-${qItem.id}`);
                      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }}
                    className={`h-7 min-w-8 px-2 rounded-lg font-mono-num text-xs font-black border-2 border-b-[3px] transition hover:-translate-y-0.5 cursor-pointer ${nodeCls}`}
                    title={`Tới Câu ${qNumLabel}`}
                  >
                    {qNumLabel}
                  </button>
                );
              })}
            </div>
          )}

          {/* Score Banner if Checked */}
        {isPartRevealed && activePart <= 8 && (
          <div className="animate-pop mt-3 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 flex items-center justify-between gap-2 dark:bg-emerald-950/40 dark:border-emerald-800 text-xs font-extrabold text-emerald-900 dark:text-emerald-100">
            <span>
              Kết quả Part {activePart}:{' '}
              <span className="font-mono-num text-sm text-emerald-700 dark:text-emerald-300">
                {currentStat.correct}/{currentStat.total} câu đúng
              </span>{' '}
              ({Math.round((currentStat.correct / Math.max(1, currentStat.total)) * 100)}%)
            </span>
          </div>
        )}
      </div>

      {/* ==================== PART 1: NOTICES ==================== */}
      {activePart === 1 && (() => {
        const notices = activeShuffle
          ? activeShuffle.rw.part1.notices
          : test.rw.part1.notices.map((n) => ({ ...n, displayLetter: n.letter, canonicalLetter: n.letter }));
        const questions = activeShuffle
          ? activeShuffle.rw.part1.questions
          : test.rw.part1.questions.map((q) => ({ ...q, displayNumber: q.number }));
        const exampleAnswer = activeShuffle
          ? activeShuffle.rw.part1.example.displayAnswer
          : test.rw.part1.example.answer;
        return (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left: Fixed Notices Grid A-H (header pinned, body scrolls only if needed) */}
          <div className="lg:col-span-7 lg:sticky lg:top-16 lg:max-h-[calc(100vh-5rem)] flex flex-col overflow-hidden tactile-card border-sky-300 dark:border-sky-800">
            <div className="px-4 py-3 border-b border-sky-200/80 dark:border-sky-800/80 bg-sky-50/50 dark:bg-slate-900/80 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div>
                <div className="text-xs font-extrabold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                  Part 1 • Questions 1–5 • Trang {test.rw.part1.questions[0].bookPage}
                  {activeShuffle ? ' • Đã đảo' : ''}
                </div>
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mt-0.5">
                  {test.rw.part1.instructions}
                </p>
              </div>
              {showExplanationsOnQuestion && (
                <BilingualTranslateButton
                  visible={rwTrans.visible}
                  loading={rwTrans.loading}
                  error={rwTrans.error}
                  onToggle={rwTrans.toggle}
                  accent="sky"
                  label="Dịch biển báo"
                />
              )}
            </div>

            <div className="p-3.5 sm:p-4 overflow-y-auto space-y-2.5">
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/70 dark:border-slate-700">
                <span className="font-extrabold text-indigo-700 dark:text-indigo-300">Example 0: </span>
                {test.rw.part1.example.statement}{' '}
                <span className="inline-block ml-1 rounded-md bg-slate-900 text-white px-1.5 py-0.5 font-mono-num text-[11px] font-bold">
                  Answer: {exampleAnswer}
                </span>
              </div>

              {/* Notices Grid A-H — compact so all 8 fit cleanly without scrollbar on desktop */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {notices.map((n) => {
                  const origIdx = test.rw.part1.notices.findIndex((x) => x.letter === n.canonicalLetter);
                  return (
                  <div
                    key={n.displayLetter}
                    className="rounded-xl border-2 border-slate-200 border-b-[3px] bg-gradient-to-b from-white to-slate-50 p-2.5 dark:from-slate-800 dark:to-slate-900 dark:border-slate-600"
                  >
                    <div className="flex items-start gap-2">
                      <span className="w-7 h-7 rounded-lg bg-sky-600 text-white font-extrabold text-xs flex items-center justify-center shrink-0 border border-sky-800">
                        {n.displayLetter}
                      </span>
                      <div className="text-xs sm:text-[13px] leading-snug text-slate-800 dark:text-slate-100 flex-1 min-w-0">
                        {n.title && <div className="font-extrabold text-slate-950 dark:text-white">{n.title}</div>}
                        {n.lines.map((line, i) => (
                          <div key={i}>{line}</div>
                        ))}
                        <BilingualSubLine text={origIdx >= 0 ? rwTrans.lines?.[origIdx] : undefined} accent="sky" compact />
                      </div>
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-3">
            {questions.map((q) => {
              const chosen = answers[q.id] || '';
              const isCorrect = chosen === q.correctLetter;
              return (
                <div
                  key={q.id}
                  id={`qcard-${q.id}`}
                  className={`tactile-card p-4 ${
                    isPartRevealed && chosen
                      ? isCorrect
                        ? 'border-emerald-400 dark:border-emerald-600'
                        : 'border-rose-400 dark:border-rose-600'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                >
                  <div className="flex flex-col gap-3">
                    <div className="flex items-start gap-2.5">
                      <span className="w-8 h-8 rounded-xl bg-indigo-600 text-white font-mono-num font-extrabold text-sm flex items-center justify-center shrink-0 border-2 border-indigo-800">
                        {q.displayNumber}
                      </span>
                      <p className="text-sm sm:text-[15px] font-bold leading-snug text-slate-900 dark:text-white pt-0.5">
                        {q.statement}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-1.5 shrink-0">
                      {notices.map((n) => {
                        const selected = chosen === n.canonicalLetter;
                        let style =
                          'bg-slate-50 text-slate-800 border-slate-300 hover:bg-indigo-50 hover:border-indigo-400 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600';
                        if (isPartRevealed) {
                          if (n.canonicalLetter === q.correctLetter) {
                            style = 'bg-emerald-600 text-white border-emerald-800';
                          } else if (selected && !isCorrect) {
                            style = 'bg-rose-600 text-white border-rose-800';
                          }
                        } else if (selected) {
                          style = 'bg-indigo-600 text-white border-indigo-800';
                        }
                        return (
                          <button
                            key={n.displayLetter}
                            type="button"
                            onClick={() => onAnswerChange(q.id, n.canonicalLetter)}
                            className={`tactile-btn w-9 h-9 rounded-xl font-extrabold text-sm cursor-pointer ${style}`}
                          >
                            {n.displayLetter}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {showExplanationsOnQuestion && (
                    <ExplanationDrawer
                      explanation={q}
                      questionLabel={`Test ${test.id} · R&W Part 1 · Q${q.number}`}
                      forceOpen={showAllExplanations}
                      onJumpToPaper={onJumpToPaper}
                      aiContext={{
                        stemEn: q.statement,
                        optionsText: test.rw.part1.notices
                          .map((n) => `${n.letter}: ${[n.title, ...n.lines].filter(Boolean).join(' ')}`)
                          .join(' | '),
                      }}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
        );
      })()}

      {/* ==================== PART 2: VOCABULARY ==================== */}
      {activePart === 2 && (() => {
        const questions = activeShuffle
          ? activeShuffle.rw.part2.questions
          : test.rw.part2.questions.map((q) => ({
              id: q.id,
              canonicalNumber: q.number,
              displayNumber: q.number,
              prompt: q.prompt,
              correctLetter: q.correctLetter,
              explanation: q,
              options: q.options.map((o) => ({ displayLetter: o.letter, canonicalLetter: o.letter, text: o.text })),
            }));
        return (
        <div className="space-y-3">
          <div className="tactile-card p-4 sm:p-5 border-emerald-300 dark:border-emerald-800">
            <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mb-1">
              Part 2 • Questions 6–10 • {test.rw.part2.topicVi}
              {activeShuffle ? ' • Đã đảo câu & đáp án' : ''}
            </div>
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-3">
              {test.rw.part2.instructions}
            </p>
            <div className="rounded-xl border-2 border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs sm:text-sm dark:bg-slate-800/70 dark:border-slate-700">
              <span className="font-extrabold text-emerald-700 dark:text-emerald-300">Example 0: </span>
              {test.rw.part2.example.prompt}{' '}
              <span className="inline-block ml-1 rounded-lg bg-slate-900 text-white px-2 py-0.5 font-bold text-xs">
                Answer: {test.rw.part2.example.answer} (
                {test.rw.part2.example.options.find((o) => o.letter === test.rw.part2.example.answer)?.text})
              </span>
            </div>
          </div>

          {questions.map((q) => {
            const chosen = answers[q.id] || '';
            const isCorrect = chosen === q.correctLetter;
            return (
              <div
                key={q.id}
                id={`qcard-${q.id}`}
                className={`tactile-card p-4 sm:p-5 ${
                  isPartRevealed && chosen
                    ? isCorrect
                      ? 'border-emerald-400 dark:border-emerald-600'
                      : 'border-rose-400 dark:border-rose-600'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              >
                <div className="flex items-start gap-3 mb-3">
                  <span className="w-9 h-9 rounded-xl bg-emerald-600 text-white font-mono-num font-extrabold text-sm flex items-center justify-center shrink-0 border-2 border-emerald-800">
                    {q.displayNumber}
                  </span>
                  <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white pt-1 leading-relaxed">
                    {q.prompt}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {q.options.map((opt) => {
                    const selected = chosen === opt.canonicalLetter;
                    let cls =
                      'bg-slate-50 text-slate-800 border-slate-300 hover:bg-emerald-50 hover:border-emerald-400 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600';
                    if (isPartRevealed) {
                      if (opt.canonicalLetter === q.correctLetter) cls = 'bg-emerald-600 text-white border-emerald-800';
                      else if (selected) cls = 'bg-rose-600 text-white border-rose-800';
                    } else if (selected) {
                      cls = 'bg-indigo-600 text-white border-indigo-800';
                    }
                    return (
                      <button
                        key={opt.displayLetter}
                        type="button"
                        onClick={() => onAnswerChange(q.id, opt.canonicalLetter)}
                        className={`tactile-btn rounded-xl px-3.5 py-2.5 text-left font-bold text-sm flex items-center gap-2.5 cursor-pointer ${cls}`}
                      >
                        <span className="w-7 h-7 rounded-lg bg-black/10 dark:bg-white/10 flex items-center justify-center font-extrabold text-xs shrink-0">
                          {opt.displayLetter}
                        </span>
                        <span>{opt.text}</span>
                      </button>
                    );
                  })}
                </div>

                {showExplanationsOnQuestion && (
                  <ExplanationDrawer
                    explanation={q.explanation}
                    questionLabel={`Test ${test.id} · R&W Part 2 · Q${q.canonicalNumber}`}
                    forceOpen={showAllExplanations}
                    onJumpToPaper={onJumpToPaper}
                    aiContext={{
                      stemEn: q.prompt,
                      optionsText: q.options.map((o) => `${o.displayLetter}. ${o.text}`).join(' | '),
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
        );
      })()}

      {/* ==================== PART 3: CONVERSATIONS + DIALOGUE DRAG & DROP ==================== */}
      {activePart === 3 && (() => {
        const shortQs = activeShuffle
          ? activeShuffle.rw.part3Short.questions
          : test.rw.part3Short.questions.map((q) => ({
              id: q.id,
              canonicalNumber: q.number,
              displayNumber: q.number,
              prompt: q.prompt,
              correctLetter: q.correctLetter,
              explanation: q,
              options: q.options.map((o) => ({ displayLetter: o.letter, canonicalLetter: o.letter, text: o.text })),
            }));

        const dialogueTextCount = test.rw.part3Dialogue.lines.filter((l) => !l.questionNumber && l.text).length;
        const dlgLines = (activeShuffle ? activeShuffle.rw.part3Dialogue.lines : test.rw.part3Dialogue.lines).map(
          (line, idx) => {
            const textLineIdx = test.rw.part3Dialogue.lines
              .slice(0, idx)
              .filter((l) => !l.questionNumber && l.text).length;
            return {
              speaker: line.speaker,
              text: line.text,
              viText: !line.questionNumber && line.text ? rwTrans.lines?.[textLineIdx] : undefined,
              questionNumber: line.questionNumber,
              exampleDisplayLetter:
                'exampleDisplayLetter' in line
                  ? line.exampleDisplayLetter
                  : 'exampleLetter' in line
                  ? line.exampleLetter
                  : undefined,
            };
          }
        );

        const dlgOptions = (
          activeShuffle
            ? activeShuffle.rw.part3Dialogue.options
            : test.rw.part3Dialogue.options.map((o) => ({
                displayLetter: o.letter,
                canonicalLetter: o.letter,
                text: o.text,
              }))
        ).map((opt) => {
          const origIdx = test.rw.part3Dialogue.options.findIndex((x) => x.letter === opt.canonicalLetter);
          return {
            ...opt,
            viText: origIdx >= 0 ? rwTrans.lines?.[dialogueTextCount + origIdx] : undefined,
          };
        });

        return (
        <div className="space-y-5">
          {/* Q11-15 Short conversations */}
          <div className="tactile-card p-4 sm:p-5 border-violet-300 dark:border-violet-800">
            <div className="text-xs font-extrabold uppercase tracking-wider text-violet-700 dark:text-violet-300 mb-1">
              Part 3A • Questions 11–15 • 5 Hội thoại ngắn
              {activeShuffle ? ' • Đã đảo câu & đáp án' : ''}
            </div>
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              {test.rw.part3Short.instructions}
            </p>
          </div>

          {shortQs.map((q) => {
            const chosen = answers[q.id] || '';
            const isCorrect = chosen === q.correctLetter;
            return (
              <div
                key={q.id}
                id={`qcard-${q.id}`}
                className={`tactile-card p-4 sm:p-5 ${
                  isPartRevealed && chosen
                    ? isCorrect
                      ? 'border-emerald-400'
                      : 'border-rose-400'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              >
                <div className="flex items-start gap-3 mb-3">
                  <span className="w-9 h-9 rounded-xl bg-violet-600 text-white font-mono-num font-extrabold text-sm flex items-center justify-center shrink-0 border-2 border-violet-800">
                    {q.displayNumber}
                  </span>
                  <div className="rounded-2xl rounded-tl-sm bg-violet-50 border-2 border-violet-200 px-4 py-2 text-sm sm:text-base font-extrabold text-violet-950 dark:bg-violet-950/50 dark:border-violet-800 dark:text-violet-100">
                    “{q.prompt}”
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {q.options.map((opt) => {
                    const selected = chosen === opt.canonicalLetter;
                    let cls =
                      'bg-slate-50 text-slate-800 border-slate-300 hover:bg-violet-50 hover:border-violet-400 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600';
                    if (isPartRevealed) {
                      if (opt.canonicalLetter === q.correctLetter) cls = 'bg-emerald-600 text-white border-emerald-800';
                      else if (selected) cls = 'bg-rose-600 text-white border-rose-800';
                    } else if (selected) {
                      cls = 'bg-indigo-600 text-white border-indigo-800';
                    }
                    return (
                      <button
                        key={opt.displayLetter}
                        type="button"
                        onClick={() => onAnswerChange(q.id, opt.canonicalLetter)}
                        className={`tactile-btn rounded-xl px-3.5 py-2.5 text-left font-bold text-sm flex items-center gap-2.5 cursor-pointer ${cls}`}
                      >
                        <span className="w-7 h-7 rounded-lg bg-black/10 dark:bg-white/10 flex items-center justify-center font-extrabold text-xs shrink-0">
                          {opt.displayLetter}
                        </span>
                        <span>{opt.text}</span>
                      </button>
                    );
                  })}
                </div>

                {showExplanationsOnQuestion && (
                  <ExplanationDrawer
                    explanation={q.explanation}
                    questionLabel={`Test ${test.id} · R&W Part 3A · Q${q.canonicalNumber}`}
                    forceOpen={showAllExplanations}
                    onJumpToPaper={onJumpToPaper}
                    aiContext={{
                      stemEn: q.prompt,
                      optionsText: q.options.map((o) => `${o.displayLetter}. ${o.text}`).join(' | '),
                    }}
                  />
                )}
              </div>
            );
          })}

          {/* Q16-20 Dialogue Matching with Drag & Drop */}
          <div className="tactile-card p-4 sm:p-5 border-violet-400 dark:border-violet-700">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <div className="text-xs font-extrabold uppercase tracking-wider text-violet-700 dark:text-violet-300">
                Part 3B • Questions 16–20 • Kéo thả ghép hội thoại ({test.rw.part3Dialogue.speakerA} &amp;{' '}
                {test.rw.part3Dialogue.speakerB})
              </div>
              {showExplanationsOnQuestion && (
                <BilingualTranslateButton
                  visible={rwTrans.visible}
                  loading={rwTrans.loading}
                  error={rwTrans.error}
                  onToggle={rwTrans.toggle}
                  accent="violet"
                  label="Dịch hội thoại"
                />
              )}
            </div>
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-3">
              {test.rw.part3Dialogue.instructions}
            </p>

            <DialogueDragDropBoard
              speakerA={test.rw.part3Dialogue.speakerA}
              speakerB={test.rw.part3Dialogue.speakerB}
              lines={dlgLines}
              options={dlgOptions}
              questions={test.rw.part3Dialogue.questions}
              answers={answers}
              onAnswerChange={onAnswerChange}
              revealed={isPartRevealed}
              shuffled={Boolean(activeShuffle)}
              cardIdPrefix="qcard-"
              renderSlotFooter={
                showExplanationsOnQuestion
                  ? (qId) => {
                      const qObj = test.rw.part3Dialogue.questions.find((x) => x.id === qId);
                      if (!qObj) return null;
                      return (
                        <ExplanationDrawer
                          explanation={qObj}
                          questionLabel={`Test ${test.id} · R&W Part 3B · Q${qObj.number}`}
                          forceOpen={showAllExplanations}
                          onJumpToPaper={onJumpToPaper}
                          aiContext={{
                            stemEn: `Complete dialogue slot Q${qObj.number} spoken by ${test.rw.part3Dialogue.speakerB}`,
                            optionsText: test.rw.part3Dialogue.options
                              .map((o) => `${o.letter}. ${o.text}`)
                              .join(' | '),
                            passageSnippet: test.rw.part3Dialogue.lines
                              .map((l) =>
                                l.questionNumber
                                  ? `${l.speaker}: [Q${l.questionNumber}]`
                                  : `${l.speaker}: ${l.text || ''}`
                              )
                              .join(' / '),
                          }}
                        />
                      );
                    }
                  : undefined
              }
            />
          </div>
        </div>
        );
      })()}

      {/* ==================== PART 4: READING COMPREHENSION ==================== */}
      {activePart === 4 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Reading Passage — header pinned, body scrolls cleanly inside viewport */}
          <div className="lg:col-span-6 lg:sticky lg:top-16 lg:max-h-[calc(100vh-5rem)] flex flex-col overflow-hidden tactile-card border-rose-300 dark:border-rose-800">
            <div className="px-5 py-3.5 border-b border-rose-200/80 dark:border-rose-800/80 bg-rose-50/40 dark:bg-slate-900/80 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-rose-700 dark:text-rose-300">
                <FileText className="w-4 h-4" />
                Part 4 • Bài đọc chính
              </div>
              {showExplanationsOnQuestion && (
                <BilingualTranslateButton
                  visible={rwTrans.visible}
                  loading={rwTrans.loading}
                  error={rwTrans.error}
                  onToggle={rwTrans.toggle}
                  accent="rose"
                  label="Dịch từng đoạn"
                />
              )}
            </div>
            <div className="p-5 overflow-y-auto">
              <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white mb-3.5">
                {test.rw.part4.title}
              </h3>
              <div className="space-y-3.5 text-sm sm:text-base leading-relaxed text-slate-800 dark:text-slate-200">
                {test.rw.part4.paragraphs.map((para, i) => (
                  <div key={i}>
                    <p className="font-medium">{para}</p>
                    <BilingualSubLine text={rwTrans.lines?.[i]} accent="rose" />
                  </div>
                ))}
              </div>
              <div className="mt-4 pt-3 border-t-2 border-slate-200 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400 font-semibold">
                Example 0: {test.rw.part4.example.statement} →{' '}
                <span className="text-emerald-700 dark:text-emerald-400 font-extrabold">
                  {test.rw.part4.example.answer} (
                  {test.rw.part4.example.answer === 'A' ? 'Right' : 'Wrong'})
                </span>
              </div>
            </div>
          </div>

          {/* Questions 21-27 */}
          <div className="lg:col-span-6 space-y-3">
            {(activeShuffle
              ? activeShuffle.rw.part4.questions
              : test.rw.part4.questions.map((q) => ({ ...q, canonicalNumber: q.number, displayNumber: q.number }))
            ).map((q) => {
              const chosen = answers[q.id] || '';
              const isCorrect = chosen === q.correctLetter;
              return (
                <div
                  key={q.id}
                  id={`qcard-${q.id}`}
                  className={`tactile-card p-4 sm:p-5 ${
                    isPartRevealed && chosen
                      ? isCorrect
                        ? 'border-emerald-400'
                        : 'border-rose-400'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                >
                  <div className="flex items-start gap-3 mb-3">
                    <span className="w-9 h-9 rounded-xl bg-rose-600 text-white font-mono-num font-extrabold text-sm flex items-center justify-center shrink-0 border-2 border-rose-800">
                      {q.displayNumber}
                    </span>
                    <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white pt-1">
                      {q.statement}
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { letter: 'A', label: 'Right', vi: 'Đúng' },
                      { letter: 'B', label: 'Wrong', vi: 'Sai' },
                      { letter: 'C', label: "Doesn't say", vi: 'K. đề cập' },
                    ].map((opt) => {
                      const selected = chosen === opt.letter;
                      let cls =
                        'bg-slate-50 text-slate-800 border-slate-300 hover:bg-rose-50 hover:border-rose-400 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600';
                      if (isPartRevealed) {
                        if (opt.letter === q.correctLetter) cls = 'bg-emerald-600 text-white border-emerald-800';
                        else if (selected) cls = 'bg-rose-600 text-white border-rose-800';
                      } else if (selected) {
                        cls = 'bg-indigo-600 text-white border-indigo-800';
                      }
                      return (
                        <button
                          key={opt.letter}
                          type="button"
                          onClick={() => onAnswerChange(q.id, opt.letter)}
                          className={`tactile-btn rounded-xl px-2.5 py-2 text-center cursor-pointer ${cls}`}
                        >
                          <div className="text-xs sm:text-sm font-extrabold">
                            {opt.letter}. {opt.label}
                          </div>
                          <div className="text-[11px] opacity-80 font-semibold">{opt.vi}</div>
                        </button>
                      );
                    })}
                  </div>

                  {showExplanationsOnQuestion && (
                    <ExplanationDrawer
                      explanation={q}
                      questionLabel={`Test ${test.id} · R&W Part 4 · Q${q.canonicalNumber}`}
                      forceOpen={showAllExplanations}
                      onJumpToPaper={onJumpToPaper}
                      aiContext={{
                        stemEn: q.statement,
                        optionsText: "A. Right (Đúng) | B. Wrong (Sai) | C. Doesn't say (Không đề cập)",
                        passageSnippet: `${test.rw.part4.title}: ${test.rw.part4.paragraphs.join(' ').slice(0, 4500)}`,
                      }}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== PART 5: CLOZE ARTICLE ==================== */}
      {activePart === 5 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Interactive Passage with Live Filled Pills — header pinned, body scrolls cleanly */}
          <div className="lg:col-span-6 lg:sticky lg:top-16 lg:max-h-[calc(100vh-5rem)] flex flex-col overflow-hidden tactile-card border-teal-300 dark:border-teal-800">
            <div className="px-5 py-3.5 border-b border-teal-200/80 dark:border-teal-800/80 bg-teal-50/40 dark:bg-slate-900/80 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="text-xs font-extrabold uppercase tracking-wider text-teal-700 dark:text-teal-300">
                Part 5 • Questions 28–35 • Bài đọc điền từ trực tiếp
              </div>
              {showExplanationsOnQuestion && (
                <BilingualTranslateButton
                  visible={rwTrans.visible}
                  loading={rwTrans.loading}
                  error={rwTrans.error}
                  onToggle={rwTrans.toggle}
                  accent="teal"
                  label="Dịch từng đoạn"
                />
              )}
            </div>
            <div className="p-5 overflow-y-auto">
              <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white mb-3.5">
                {test.rw.part5.title}
              </h3>
              <div className="space-y-4 text-sm sm:text-base leading-loose text-slate-800 dark:text-slate-200">
                {test.rw.part5.paragraphs.map((para, pi) => (
                  <div key={pi}>
                    <p className="font-medium">
                      {para.split(/(\{\d+\})/g).map((seg, si) => {
                        const m = seg.match(/^\{(\d+)\}$/);
                        if (!m) return <span key={si}>{seg}</span>;
                        const qn = Number(m[1]);
                        if (qn === 0) {
                          const exWord = test.rw.part5.example.options.find(
                            (o) => o.letter === test.rw.part5.example.answer
                          )?.text;
                          return (
                            <span
                              key={si}
                              className="inline-block mx-1 px-2.5 py-0.5 rounded-lg bg-slate-200 dark:bg-slate-700 font-extrabold text-slate-900 dark:text-white text-sm"
                            >
                              (0) {exWord}
                            </span>
                          );
                        }
                        const qObj = test.rw.part5.questions.find((q) => q.number === qn)!;
                        const chosen = answers[qObj.id] || '';
                        const chosenWord = qObj.options.find((o) => o.letter === chosen)?.text;
                        const ok = chosen === qObj.correctLetter;
                        return (
                          <span
                            key={si}
                            className={`inline-block mx-1 px-2.5 py-0.5 rounded-lg border-2 font-extrabold text-sm ${
                              isPartRevealed && chosen
                                ? ok
                                  ? 'bg-emerald-100 border-emerald-500 text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-100'
                                  : 'bg-rose-100 border-rose-500 text-rose-900 dark:bg-rose-900/60 dark:text-rose-100'
                                : chosen
                                ? 'bg-indigo-100 border-indigo-400 text-indigo-900 dark:bg-indigo-900/60 dark:text-indigo-100'
                                : 'bg-amber-50 border-dashed border-amber-400 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200'
                            }`}
                          >
                            ({qn}) {chosenWord || '______'}
                          </span>
                        );
                      })}
                    </p>
                    <BilingualSubLine text={rwTrans.lines?.[pi]} accent="teal" />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Options 28-35 */}
          <div className="lg:col-span-6 space-y-3">
            {(activeShuffle
              ? activeShuffle.rw.part5.questions
              : test.rw.part5.questions.map((q) => ({
                  id: q.id,
                  canonicalNumber: q.number,
                  displayNumber: q.number,
                  prompt: q.prompt,
                  correctLetter: q.correctLetter,
                  explanation: q,
                  options: q.options.map((o) => ({ displayLetter: o.letter, canonicalLetter: o.letter, text: o.text })),
                }))
            ).map((q) => {
              const chosen = answers[q.id] || '';
              const isCorrect = chosen === q.correctLetter;
              return (
                <div
                  key={q.id}
                  id={`qcard-${q.id}`}
                  className={`tactile-card p-4 ${
                    isPartRevealed && chosen
                      ? isCorrect
                        ? 'border-emerald-400'
                        : 'border-rose-400'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2.5 mb-2.5">
                    <span className="w-8 h-8 rounded-xl bg-teal-600 text-white font-mono-num font-extrabold text-xs flex items-center justify-center shrink-0 border-2 border-teal-800">
                      {q.displayNumber}
                    </span>
                    <div className="grid grid-cols-3 gap-2 flex-1">
                      {q.options.map((opt) => {
                        const selected = chosen === opt.canonicalLetter;
                        let cls =
                          'bg-slate-50 text-slate-800 border-slate-300 hover:bg-teal-50 hover:border-teal-400 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600';
                        if (isPartRevealed) {
                          if (opt.canonicalLetter === q.correctLetter) cls = 'bg-emerald-600 text-white border-emerald-800';
                          else if (selected) cls = 'bg-rose-600 text-white border-rose-800';
                        } else if (selected) {
                          cls = 'bg-indigo-600 text-white border-indigo-800';
                        }
                        return (
                          <button
                            key={opt.displayLetter}
                            type="button"
                            onClick={() => onAnswerChange(q.id, opt.canonicalLetter)}
                            className={`tactile-btn rounded-xl px-2.5 py-2 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer ${cls}`}
                          >
                            <span className="font-extrabold opacity-75">{opt.displayLetter}.</span>
                            <span>{opt.text}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  {showExplanationsOnQuestion && (
                    <ExplanationDrawer
                      explanation={q.explanation}
                      questionLabel={`Test ${test.id} · R&W Part 5 · Q${q.canonicalNumber}`}
                      forceOpen={showAllExplanations}
                      onJumpToPaper={onJumpToPaper}
                      aiContext={{
                        stemEn: `Fill blank (${q.canonicalNumber}) in article "${test.rw.part5.title}"`,
                        optionsText: q.options.map((o) => `${o.displayLetter}. ${o.text}`).join(' | '),
                        passageSnippet: test.rw.part5.paragraphs.join(' ').slice(0, 4500),
                      }}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== PART 6: WORD SPELLING ==================== */}
      {activePart === 6 && (
        <div className="space-y-3">
          <div className="tactile-card p-4 sm:p-5 border-amber-300 dark:border-amber-800">
            <div className="text-xs font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300 mb-1">
              Part 6 • Questions 36–40 • {test.rw.part6.topicVi}
            </div>
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">
              {test.rw.part6.instructions}
            </p>
            <div className="text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300">
              Example 0: {test.rw.part6.example.clue} →{' '}
              <span className="font-mono-num uppercase tracking-widest bg-slate-900 text-white px-2.5 py-0.5 rounded-lg">
                {test.rw.part6.example.answer}
              </span>
            </div>
          </div>

          {(activeShuffle
            ? activeShuffle.rw.part6.questions
            : test.rw.part6.questions.map((q) => ({ ...q, displayNumber: q.number }))
          ).map((q) => {
            const val = answers[q.id] || '';
            const ok = isTextAnswerCorrect(val, q.acceptedAnswers);
            return (
              <div
                key={q.id}
                id={`qcard-${q.id}`}
                className={`tactile-card p-4 sm:p-5 ${
                  isPartRevealed && val.trim()
                    ? ok
                      ? 'border-emerald-400'
                      : 'border-rose-400'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="w-9 h-9 rounded-xl bg-amber-500 text-white font-mono-num font-extrabold text-sm flex items-center justify-center shrink-0 border-2 border-amber-700">
                      {q.displayNumber}
                    </span>
                    <div>
                      <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">{q.clue}</p>
                      <div className="flex items-center gap-1 mt-1.5">
                        {Array.from({ length: q.totalLength }).map((_, idx) => {
                          const ch = idx === 0 ? q.firstLetter : (val.toLowerCase().startsWith(q.firstLetter) ? val[idx] : val[idx - 1]) || '';
                          return (
                            <span
                              key={idx}
                              className={`w-7 h-8 rounded-lg border-2 font-mono-num font-extrabold text-sm flex items-center justify-center uppercase ${
                                idx === 0
                                  ? 'bg-amber-100 border-amber-500 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200'
                                  : 'bg-slate-50 border-slate-300 text-slate-800 dark:bg-slate-800 dark:border-slate-600 dark:text-white'
                              }`}
                            >
                              {ch}
                            </span>
                          );
                        })}
                        <span className="ml-2 text-xs font-bold text-slate-500">({q.totalLength} chữ)</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      type="text"
                      value={val}
                      onChange={(e) => onAnswerChange(q.id, e.target.value)}
                      placeholder={`Gõ cả từ (${q.firstLetter}...)`}
                      className="w-48 rounded-xl border-2 border-slate-300 bg-white px-3.5 py-2 font-mono-num text-sm font-bold text-slate-900 focus:border-indigo-500 focus:outline-none dark:bg-slate-800 dark:border-slate-600 dark:text-white"
                    />
                    {isPartRevealed && (
                      ok ? (
                        <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                      ) : (
                        <XCircle className="w-6 h-6 text-rose-600 shrink-0" />
                      )
                    )}
                  </div>
                </div>

                {showExplanationsOnQuestion && (
                  <ExplanationDrawer
                    explanation={q}
                    questionLabel={`Test ${test.id} · R&W Part 6 · Q${q.number}`}
                    forceOpen={showAllExplanations}
                    onJumpToPaper={onJumpToPaper}
                    aiContext={{
                      stemEn: `${q.clue} (starts with "${q.firstLetter}", ${q.totalLength} letters)`,
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ==================== PART 7: OPEN CLOZE (1 WORD) ==================== */}
      {activePart === 7 && (
        <div className="space-y-4">
          <div className="tactile-card p-5 sm:p-6 border-indigo-300 dark:border-indigo-800">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <div className="text-xs font-extrabold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                Part 7 • Questions 41–50 • Điền ĐÚNG 1 TỪ vào bức thư / email
              </div>
              {showExplanationsOnQuestion && (
                <BilingualTranslateButton
                  visible={rwTrans.visible}
                  loading={rwTrans.loading}
                  error={rwTrans.error}
                  onToggle={rwTrans.toggle}
                  accent="indigo"
                  label="Dịch bài đọc"
                />
              )}
            </div>
            <p className="text-sm font-semibold text-slate-600 dark:text-slate-300 mb-4">
              {test.rw.part7.intro}
            </p>

            <div className="rounded-2xl border-2 border-slate-300 bg-gradient-to-b from-amber-50/40 to-white p-5 sm:p-6 space-y-4 dark:from-slate-800/80 dark:to-slate-900 dark:border-slate-600">
              {test.rw.part7.headerLines && (
                <div className="pb-3 border-b-2 border-slate-200 dark:border-slate-700 space-y-1 text-sm font-bold text-slate-700 dark:text-slate-200">
                  {test.rw.part7.headerLines.map((h, i) => (
                    <div key={i}>{h}</div>
                  ))}
                </div>
              )}
              {test.rw.part7.salutation && (
                <div className="text-base font-extrabold text-slate-900 dark:text-white">
                  {test.rw.part7.salutation}
                </div>
              )}

              <div className="space-y-4 text-sm sm:text-base leading-[2.35] text-slate-800 dark:text-slate-200">
                {test.rw.part7.paragraphs.map((para, pi) => (
                  <div key={pi}>
                    <p className="font-medium">
                      {para.split(/(\{\d+\})/g).map((seg, si) => {
                        const m = seg.match(/^\{(\d+)\}$/);
                        if (!m) return <span key={si}>{seg}</span>;
                        const qn = Number(m[1]);
                        if (qn === 0) {
                          return (
                            <span
                              key={si}
                              className="inline-block mx-1 px-2.5 py-0.5 rounded-lg bg-slate-200 dark:bg-slate-700 font-mono-num font-extrabold text-sm text-slate-900 dark:text-white"
                            >
                              (0) {test.rw.part7.example.answer}
                            </span>
                          );
                        }
                        const qObj = test.rw.part7.questions.find((q) => q.number === qn)!;
                        const val = answers[qObj.id] || '';
                        const ok = isTextAnswerCorrect(val, qObj.acceptedAnswers);
                        return (
                          <span key={si} className="inline-flex items-center gap-1 mx-1 align-middle">
                            <span className="text-xs font-mono-num font-extrabold text-indigo-700 dark:text-indigo-300">
                              ({qn})
                            </span>
                            <input
                              type="text"
                              value={val}
                              onChange={(e) => onAnswerChange(qObj.id, e.target.value)}
                              placeholder="..."
                              aria-label={`Question ${qn}`}
                              className={`w-24 sm:w-28 rounded-xl border-2 px-2.5 py-0.5 text-center font-mono-num text-sm font-extrabold focus:outline-none ${
                                isPartRevealed && val.trim()
                                  ? ok
                                    ? 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200'
                                    : 'border-rose-500 bg-rose-50 text-rose-900 dark:bg-rose-950/60 dark:text-rose-200'
                                  : 'border-indigo-300 bg-white text-slate-900 focus:border-indigo-600 dark:bg-slate-800 dark:border-indigo-700 dark:text-white'
                              }`}
                            />
                          </span>
                        );
                      })}
                    </p>
                    <BilingualSubLine text={rwTrans.lines?.[pi]} accent="indigo" />
                  </div>
                ))}
              </div>

              {test.rw.part7.signOff && (
                <div className="pt-2 space-y-0.5 text-base font-extrabold text-slate-900 dark:text-white">
                  {test.rw.part7.signOff.map((s, i) => (
                    <div key={i}>{s}</div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {showExplanationsOnQuestion && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {test.rw.part7.questions.map((q) => (
                <div key={q.id} id={`qcard-${q.id}`} className="tactile-card p-3.5 border-slate-300 dark:border-slate-700">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-num font-extrabold text-sm text-indigo-700 dark:text-indigo-300">
                      Câu {q.number}
                    </span>
                    <span className="text-xs font-bold text-slate-500">
                      Bạn điền: <strong className="text-slate-900 dark:text-white">{answers[q.id] || '(chưa điền)'}</strong>
                    </span>
                  </div>
                  <ExplanationDrawer
                    explanation={q}
                    questionLabel={`Test ${test.id} · R&W Part 7 · Q${q.number}`}
                    forceOpen={showAllExplanations}
                    onJumpToPaper={onJumpToPaper}
                    aiContext={{
                      stemEn: `Fill ONE word into gap (${q.number}) in the email/letter`,
                      passageSnippet: test.rw.part7.paragraphs.join(' ').slice(0, 4500),
                    }}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== PART 8: INFORMATION TRANSFER ==================== */}
      {activePart === 8 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-6 lg:sticky lg:top-16 lg:max-h-[calc(100vh-5rem)] lg:overflow-y-auto space-y-4 pr-0.5">
            {/* Advertisement card */}
            <div className="tactile-card p-5 border-sky-400 bg-gradient-to-br from-sky-50 via-white to-sky-50/50 dark:from-sky-950/40 dark:via-slate-900 dark:to-slate-900 dark:border-sky-700">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <div className="text-xs font-extrabold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                  Quảng cáo (Advertisement)
                </div>
                {showExplanationsOnQuestion && (
                  <BilingualTranslateButton
                    visible={rwTrans.visible}
                    loading={rwTrans.loading}
                    error={rwTrans.error}
                    onToggle={rwTrans.toggle}
                    accent="sky"
                    label="Dịch bài & Email"
                  />
                )}
              </div>
              <h3 className="text-xl font-black text-slate-900 dark:text-white">{test.rw.part8.adTitle}</h3>
              {test.rw.part8.adSubtitle && (
                <div className="text-xs font-bold text-sky-800 dark:text-sky-300 mb-3">{test.rw.part8.adSubtitle}</div>
              )}
              <ul className="space-y-2 text-sm font-bold text-slate-800 dark:text-slate-100">
                {test.rw.part8.adLines.map((line, i) => (
                  <li key={i} className="rounded-xl bg-white/90 dark:bg-slate-800/80 border border-sky-200 dark:border-sky-800 px-3 py-2">
                    <div>{line}</div>
                    <BilingualSubLine text={rwTrans.lines?.[i]} accent="sky" compact />
                  </li>
                ))}
              </ul>
            </div>

            {/* Email card */}
            <div className="tactile-card p-5 border-violet-400 bg-gradient-to-br from-violet-50 via-white to-violet-50/50 dark:from-violet-950/40 dark:via-slate-900 dark:to-slate-900 dark:border-violet-700">
              <div className="text-xs font-extrabold uppercase tracking-wider text-violet-700 dark:text-violet-300 mb-2">
                Email đính kèm
              </div>
              <div className="rounded-xl border border-violet-200 dark:border-violet-800 bg-white/90 dark:bg-slate-800/80 px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 mb-3 space-y-0.5">
                <div>From: {test.rw.part8.emailFrom}</div>
                <div>To: {test.rw.part8.emailTo}</div>
              </div>
              <p className="text-sm sm:text-base leading-relaxed font-medium text-slate-800 dark:text-slate-100">
                {test.rw.part8.emailBody}
              </p>
              <BilingualSubLine text={rwTrans.lines?.[test.rw.part8.adLines.length]} accent="violet" />
            </div>
          </div>

          {/* Notes form */}
          <div className="lg:col-span-6 tactile-card p-5 sm:p-6 border-emerald-400 dark:border-emerald-700">
            <div className="text-center pb-4 mb-4 border-b-2 border-slate-200 dark:border-slate-700">
              <h3 className="text-xl font-black text-slate-900 dark:text-white">{test.rw.part8.notesTitle}</h3>
              <p className="text-sm font-bold italic text-emerald-700 dark:text-emerald-300">
                {test.rw.part8.notesSubtitle}
              </p>
            </div>

            <div className="max-w-2xl mx-auto space-y-4">
              <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-100 dark:bg-slate-800 px-4 py-2.5 text-sm font-bold">
                <span className="text-slate-600 dark:text-slate-300">{test.rw.part8.givenField.label}</span>
                <span className="font-extrabold text-slate-950 dark:text-white italic">
                  {test.rw.part8.givenField.value}
                </span>
              </div>

              {test.rw.part8.questions.map((q) => {
                const val = answers[q.id] || '';
                const ok = isTextAnswerCorrect(val, q.acceptedAnswers);
                return (
                  <div
                    key={q.id}
                    id={`qcard-${q.id}`}
                    className={`rounded-2xl border-2 p-3.5 ${
                      isPartRevealed && val.trim()
                        ? ok
                          ? 'border-emerald-400 bg-emerald-50/40 dark:bg-emerald-950/25'
                          : 'border-rose-400 bg-rose-50/40 dark:bg-rose-950/25'
                        : 'border-slate-200 bg-slate-50/60 dark:bg-slate-800/40 dark:border-slate-700'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5">
                        <span className="w-8 h-8 rounded-lg bg-emerald-600 text-white font-mono-num font-extrabold text-xs flex items-center justify-center shrink-0">
                          {q.number}
                        </span>
                        <span className="text-sm font-extrabold text-slate-800 dark:text-slate-100">{q.label}</span>
                      </div>

                      <div className="flex items-center gap-2">
                        {q.prefix && (
                          <span className="font-mono-num font-extrabold text-base text-slate-700 dark:text-slate-200">
                            {q.prefix}
                          </span>
                        )}
                        <input
                          type="text"
                          value={val}
                          onChange={(e) => onAnswerChange(q.id, e.target.value)}
                          placeholder="Nhập đáp án..."
                          className="w-44 sm:w-56 rounded-xl border-2 border-slate-300 bg-white px-3 py-1.5 font-mono-num text-sm font-bold text-slate-900 focus:border-emerald-500 focus:outline-none dark:bg-slate-900 dark:border-slate-600 dark:text-white"
                        />
                        {q.suffix && (
                          <span className="font-mono-num font-extrabold text-sm text-slate-700 dark:text-slate-200">
                            {q.suffix}
                          </span>
                        )}
                      </div>
                    </div>

                    {showExplanationsOnQuestion && (
                      <ExplanationDrawer
                        explanation={q}
                        questionLabel={`Test ${test.id} · R&W Part 8 · Q${q.number}`}
                        forceOpen={showAllExplanations}
                        onJumpToPaper={onJumpToPaper}
                        aiContext={{
                          stemEn: `Complete form field "${q.label}" (${[q.prefix, '___', q.suffix].filter(Boolean).join(' ')})`,
                          passageSnippet: `Ad (${test.rw.part8.adTitle}): ${test.rw.part8.adLines.join(' | ')} || Email: ${test.rw.part8.emailBody}`,
                        }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================== PART 9: WRITING STUDIO (Q56) ==================== */}
      {activePart === 9 && (
        <div className="space-y-4">
          <div className="tactile-card p-5 sm:p-6 border-emerald-400 dark:border-emerald-700">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                <PenTool className="w-4 h-4" />
                Part 9 • Question 56 • Viết ngắn (25–35 từ) • Trang {test.rw.part9.bookPage}
              </div>
              <button
                type="button"
                onClick={() => onJumpToPaper(test.rw.part9.bookPage)}
                className="text-xs font-bold text-rose-700 dark:text-rose-300 underline cursor-pointer"
              >
                Xem bài mẫu viết tay trên đề gốc (Tr. {test.rw.part9.bookPage}) →
              </button>
            </div>

            <div className="rounded-2xl border-2 border-indigo-300 bg-indigo-50/70 p-4 mb-4 dark:bg-indigo-950/40 dark:border-indigo-700">
              <p className="text-base font-extrabold text-slate-900 dark:text-white mb-2">
                {test.rw.part9.promptHeader}
              </p>
              <ul className="space-y-1.5">
                {test.rw.part9.bulletPoints.map((b, i) => (
                  <li key={i} className="flex items-center gap-2 text-sm font-bold text-indigo-900 dark:text-indigo-200">
                    <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                      {i + 1}
                    </span>
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Interactive Draft Box with Live Word Counter */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                  Khung luyện viết nhanh (tự động đếm từ):
                </label>
                <span
                  className={`font-mono-num text-xs font-extrabold px-3 py-1 rounded-xl border-2 ${
                    wordCount >= 25 && wordCount <= 38
                      ? 'bg-emerald-100 border-emerald-500 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-100'
                      : wordCount > 0
                      ? 'bg-amber-100 border-amber-400 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100'
                      : 'bg-slate-100 border-slate-300 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {wordCount} từ (Mục tiêu chuẩn: 25–35 từ)
                </span>
              </div>
              <textarea
                rows={5}
                value={draftText}
                onChange={(e) => setWritingDraft((prev) => ({ ...prev, [test.id]: e.target.value }))}
                placeholder="Gõ bài viết của bạn tại đây để luyện tay trước khi xem bài mẫu..."
                className="w-full rounded-2xl border-2 border-slate-300 bg-white p-4 text-sm sm:text-base font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:bg-slate-900 dark:border-slate-600 dark:text-white"
              />
              {showExplanationsOnQuestion && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={writingEvalLoading !== null}
                      onClick={() => void handleEvaluatePart9('grade')}
                      className="tactile-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-black bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white border-indigo-950 shadow-sm cursor-pointer disabled:opacity-60"
                    >
                      {writingEvalLoading === 'grade' ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      ) : (
                        <Wand2 className="w-4 h-4 shrink-0" />
                      )}
                      <span>
                        {writingEvalLoading === 'grade'
                          ? 'AI đang chấm 5/5 & sửa lỗi...'
                          : 'Chấm điểm 5/5 & Sửa lỗi AI'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={writingEvalLoading !== null}
                      onClick={() => void handleEvaluatePart9('suggest')}
                      className="tactile-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-extrabold bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700 cursor-pointer disabled:opacity-60"
                    >
                      {writingEvalLoading === 'suggest' ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      ) : (
                        <Lightbulb className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-300" />
                      )}
                      <span>{writingEvalLoading === 'suggest' ? 'Đang tạo gợi ý...' : 'Gợi ý viết từng ý (A2)'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setWritingAiOpen((v) => !v)}
                      className={`tactile-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-extrabold cursor-pointer ${
                        writingAiOpen
                          ? 'bg-teal-600 text-white border-teal-800 shadow-sm'
                          : 'bg-teal-50 text-teal-800 border-teal-300 hover:bg-teal-100 dark:bg-teal-950/60 dark:text-teal-200 dark:border-teal-700'
                      }`}
                    >
                      <Bot className="w-4 h-4 shrink-0" />
                      <span>Hỏi AI bằng giọng nói</span>
                      <Mic className="w-3.5 h-3.5 shrink-0 opacity-85" />
                    </button>
                  </div>

                  {writingEvalError && (
                    <div className="rounded-xl border-2 border-rose-300 bg-rose-50 dark:bg-rose-950/50 dark:border-rose-700 px-3.5 py-2.5 text-xs font-bold text-rose-700 dark:text-rose-200">
                      {writingEvalError}
                    </div>
                  )}

                  {writingEval && (
                    <div className="animate-reveal rounded-2xl border-2 border-indigo-400 dark:border-indigo-600 bg-gradient-to-br from-indigo-50/80 via-white to-emerald-50/50 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/40 p-4 sm:p-5 space-y-3.5 shadow-sm">
                      {/* Header: Score Badge + Verdict */}
                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex items-center gap-3">
                          <div
                            className={`px-3.5 py-1.5 rounded-2xl border-2 font-mono-num text-base sm:text-lg font-black shrink-0 ${
                              writingEval.data.mode === 'suggest'
                                ? 'bg-amber-500 text-white border-amber-700'
                                : writingEval.data.score5 >= 4
                                ? 'bg-emerald-600 text-white border-emerald-800'
                                : writingEval.data.score5 >= 3
                                ? 'bg-amber-500 text-white border-amber-700'
                                : 'bg-rose-600 text-white border-rose-800'
                            }`}
                          >
                            {writingEval.data.mode === 'suggest'
                              ? '💡 Gợi ý A2'
                              : `${writingEval.data.score5}/5 điểm`}
                          </div>
                          <div>
                            <div className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                              {writingEval.data.verdictVi}
                            </div>
                            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                              {writingEval.data.wordCountNoteVi} • {writingEval.meta.modelUsed} ·{' '}
                              {(writingEval.meta.latencyMs / 1000).toFixed(1)}s
                            </div>
                          </div>
                        </div>
                      </div>

                      {writingEval.data.summaryVi && (
                        <p className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 leading-relaxed">
                          {writingEval.data.summaryVi}
                        </p>
                      )}

                      {/* 3-Bullet Coverage Checklist */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                        {writingEval.data.bulletChecks.map((bc, idx) => (
                          <div
                            key={idx}
                            className={`rounded-xl border-2 p-2.5 text-xs space-y-1 ${
                              bc.covered
                                ? 'bg-emerald-50/80 border-emerald-300 dark:bg-emerald-950/35 dark:border-emerald-700'
                                : 'bg-rose-50/80 border-rose-300 dark:bg-rose-950/35 dark:border-rose-700'
                            }`}
                          >
                            <div className="flex items-center gap-1.5 font-black text-slate-900 dark:text-white">
                              {bc.covered ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              ) : (
                                <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                              )}
                              <span>
                                Ý {idx + 1}: {bc.bullet}
                              </span>
                            </div>
                            <p className="font-semibold text-slate-700 dark:text-slate-200 leading-snug">
                              {bc.noteVi}
                            </p>
                          </div>
                        ))}
                      </div>

                      {/* Exact Grammar & Spelling Corrections */}
                      {writingEval.data.errors.length > 0 && (
                        <div className="rounded-xl border-2 border-rose-200 dark:border-rose-800 bg-white/90 dark:bg-slate-900/80 p-3 space-y-2">
                          <div className="text-xs font-black uppercase tracking-wider text-rose-700 dark:text-rose-300">
                            Lỗi chính tả &amp; ngữ pháp cần sửa ({writingEval.data.errors.length})
                          </div>
                          <div className="space-y-1.5">
                            {writingEval.data.errors.map((err, i) => (
                              <div
                                key={i}
                                className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs sm:text-sm"
                              >
                                <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 font-mono font-bold line-through">
                                  {err.wrong}
                                </span>
                                <span className="font-black text-slate-400">→</span>
                                <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 font-mono font-black">
                                  {err.fixed}
                                </span>
                                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                                  ({err.reasonVi})
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Upgraded 5/5 Version based on Student's Own Ideas */}
                      {writingEval.data.improvedEssayEn && (
                        <div className="rounded-xl border-2 border-emerald-300 dark:border-emerald-700 bg-emerald-50/60 dark:bg-emerald-950/30 p-3.5 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-black uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                              {writingEval.data.mode === 'suggest'
                                ? '✨ Đoạn gợi ý chuẩn A2 (25–35 từ)'
                                : '✨ Bản sửa đạt 5/5 (giữ đúng ý của bạn)'}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setWritingDraft((prev) => ({
                                  ...prev,
                                  [test.id]: writingEval.data.improvedEssayEn,
                                }))
                              }
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black cursor-pointer"
                            >
                              Chép vào khung viết
                            </button>
                          </div>
                          <pre className="whitespace-pre-wrap font-sans text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-relaxed">
                            {writingEval.data.improvedEssayEn}
                          </pre>
                        </div>
                      )}

                      {writingEval.data.nextStepTipVi && (
                        <div className="text-xs font-extrabold text-amber-800 dark:text-amber-300">
                          💡 Mẹo ăn chắc 5/5: {writingEval.data.nextStepTipVi}
                        </div>
                      )}

                      <div className="text-[11px] font-bold text-indigo-700/80 dark:text-indigo-300/80 text-center pt-0.5">
                        ✨ AI chỉ gợi ý tham khảo — quyết định là của ný !!
                      </div>
                    </div>
                  )}

                  <QuestionAiHelper
                    open={writingAiOpen}
                    onClose={() => setWritingAiOpen(false)}
                    quickChips={[
                      'Chấm điểm bài nháp của mình',
                      'Sửa lỗi ngữ pháp & chính tả',
                      'Gợi ý viết ý còn thiếu',
                    ]}
                    context={{
                      questionLabel: `Test ${test.id} · R&W Part 9 · Q56 (Writing)`,
                      stemEn: `${test.rw.part9.promptHeader} Bullets: ${test.rw.part9.bulletPoints.join(' ; ')}`,
                      passageSnippet: draftText.trim()
                        ? `Bài nháp sinh viên đang viết (${wordCount} từ): "${draftText.trim()}"`
                        : 'Sinh viên chưa viết nháp.',
                      correctAnswer: test.rw.part9.modelAnswer.text,
                      evidenceEn: test.rw.part9.bulletPoints.join(' | '),
                      explanationVi: test.rw.part9.checklistVi.join(' '),
                      memoryTipVi: test.rw.part9.tipsVi.join(' '),
                    }}
                  />
                </div>
              )}
            </div>

            {/* 5-point Checklist */}
            <div className="mt-4 rounded-2xl border-2 border-amber-300 bg-amber-50/70 p-4 dark:bg-amber-950/40 dark:border-amber-700">
              <div className="text-xs font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300 mb-2">
                Checklist chắc kèo 5/5 điểm Cambridge
              </div>
              <ul className="space-y-1.5 text-xs sm:text-sm font-semibold text-amber-950 dark:text-amber-100">
                {test.rw.part9.checklistVi.map((item, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Model Answer & Official Cambridge Samples */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="tactile-card p-5 border-emerald-400 dark:border-emerald-700 space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 text-white px-3 py-1 text-xs font-extrabold">
                  <Sparkles className="w-3.5 h-3.5" />
                  Bài mẫu dễ thuộc đạt 5/5
                </span>
                <span className="font-mono-num text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  {test.rw.part9.modelAnswer.wordCount} words
                </span>
              </div>
              <pre className="whitespace-pre-wrap font-hand text-base sm:text-lg font-semibold leading-relaxed text-indigo-950 bg-indigo-50/60 dark:bg-slate-800 dark:text-indigo-100 p-4 rounded-2xl border-2 border-indigo-200 dark:border-indigo-800">
                {test.rw.part9.modelAnswer.text}
              </pre>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium">
                <strong>Dịch nghĩa:</strong> {test.rw.part9.modelAnswer.translationVi}
              </p>
              <ul className="space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                {test.rw.part9.modelAnswer.breakdownVi.map((b, i) => (
                  <li key={i}>• {b}</li>
                ))}
              </ul>
            </div>

            <div className="space-y-3">
              {test.rw.part9.cambridgeSamples.map((s, i) => (
                <div
                  key={i}
                  className={`tactile-card p-4 space-y-2 ${
                    s.mark === 5
                      ? 'border-emerald-400 dark:border-emerald-700'
                      : 'border-amber-400 dark:border-amber-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">{s.label}</span>
                    <span
                      className={`font-mono-num text-xs font-extrabold px-2.5 py-0.5 rounded-lg ${
                        s.mark === 5
                          ? 'bg-emerald-600 text-white'
                          : 'bg-amber-500 text-white'
                      }`}
                    >
                      {s.mark}/{s.maxMark} điểm
                    </span>
                  </div>
                  <pre className="whitespace-pre-wrap font-sans text-xs sm:text-sm bg-slate-50 dark:bg-slate-800/80 p-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 italic">
                    {s.text}
                  </pre>
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    📝 {s.examinerNoteVi}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {(!examMode || examSubmitted) && (
        <PartBottomBar
          partNumber={activePart}
          answered={currentStat.answered}
          correct={currentStat.correct}
          total={currentStat.total}
          isRevealed={isPartRevealed}
          firstUnansweredId={currentQs.find((q) => !(answers[q.id] || '').trim())?.id}
          nextPart={RW_PARTS.find((p) => p.num === activePart + 1) ?? null}
          nextSectionLabel="Chuyển qua Luyện Nghe (Paper 2)"
          accent="indigo"
          onCheckPart={handleCheckPart}
          onResetPart={handleReset}
          onGoNextPart={() => setActivePart((p) => Math.min(9, p + 1))}
          onGoNextSection={onNextSection}
        />
      )}
    </div>
  );
}
