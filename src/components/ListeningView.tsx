import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  FileText,
  Headphones,
  RotateCcw,
  Shuffle,
  Sparkles,
} from 'lucide-react';
import { isTextAnswerCorrect } from '../data/examUtils';
import type { TestData } from '../types/exam';
import { buildShuffledExamData, type ShuffledExamData } from '../utils/examShuffler';
import { useBilingualTranslation } from '../hooks/useBilingualTranslation';
import { AudioPlayer } from './AudioPlayer';
import { BilingualSubLine, BilingualTranslateButton } from './BilingualTranslateControl';
import { ExplanationDrawer } from './ExplanationDrawer';
import { PartBottomBar } from './PartBottomBar';

interface ListeningViewProps {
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

const L_PARTS = [
  { num: 1, label: 'Part 1', desc: 'Nghe tranh' },
  { num: 2, label: 'Part 2', desc: 'Ghép A–H' },
  { num: 3, label: 'Part 3', desc: 'Trắc nghiệm' },
  { num: 4, label: 'Part 4', desc: 'Điền phiếu 1' },
  { num: 5, label: 'Part 5', desc: 'Điền phiếu 2' },
];

function getListeningPartQuestions(test: TestData, partNum: number): { id: string; correct: string; accepted: string[] }[] {
  switch (partNum) {
    case 1:
      return test.listening.part1.questions.map((q) => ({ id: q.id, correct: q.correctLetter, accepted: q.acceptedAnswers }));
    case 2:
      return test.listening.part2.questions.map((q) => ({ id: q.id, correct: q.correctLetter, accepted: q.acceptedAnswers }));
    case 3:
      return test.listening.part3.questions.map((q) => ({ id: q.id, correct: q.correctLetter, accepted: q.acceptedAnswers }));
    case 4:
      return test.listening.part4.questions.map((q) => ({ id: q.id, correct: q.acceptedAnswers[0], accepted: q.acceptedAnswers }));
    case 5:
      return test.listening.part5.questions.map((q) => ({ id: q.id, correct: q.acceptedAnswers[0], accepted: q.acceptedAnswers }));
    default:
      return [];
  }
}

export function ListeningView({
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
}: ListeningViewProps) {
  const [activePart, setActivePart] = useState<number>(initialPart ?? 1);
  const [checkedParts, setCheckedParts] = useState<Record<string, boolean>>({});
  const [showTranscript, setShowTranscript] = useState(false);
  const [showAllExplanations, setShowAllExplanations] = useState(false);
  const [shuffledExam, setShuffledExam] = useState<ShuffledExamData | null>(null);

  const isShuffled = Boolean(shuffledExam && shuffledExam.testId === test.id);
  const activeShuffle = isShuffled ? shuffledExam : null;

  const handleToggleShuffle = () => {
    if (isShuffled) setShuffledExam(null);
    else setShuffledExam(buildShuffledExamData(test, Date.now()));
  };

  const handleReshuffle = () => {
    setShuffledExam(buildShuffledExamData(test, Date.now()));
  };

  const partKey = `t${test.id}-l-p${activePart}`;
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
    for (const p of L_PARTS) {
      const qs = getListeningPartQuestions(test, p.num);
      let answered = 0;
      let correct = 0;
      qs.forEach((q) => {
        const val = (answers[q.id] || '').trim();
        if (val) {
          answered += 1;
          if (p.num >= 4 ? isTextAnswerCorrect(val, q.accepted) : val.toUpperCase() === q.correct.toUpperCase()) {
            correct += 1;
          }
        }
      });
      map[p.num] = { answered, correct, total: qs.length };
    }
    return map;
  }, [test, answers]);

  const currentQs = getListeningPartQuestions(test, activePart);
  const currentStat = partProgress[activePart];

  const currentAudioSrc =
    activePart === 1
      ? test.listening.part1.audioSrc
      : activePart === 2
      ? test.listening.part2.audioSrc
      : activePart === 3
      ? test.listening.part3.audioSrc
      : activePart === 4
      ? test.listening.part4.audioSrc
      : test.listening.part5.audioSrc;

  const trackNum = (test.id - 1) * 5 + activePart;

  const activeTranscriptLines = useMemo(() => {
    if (activePart === 1) {
      return test.listening.part1.transcript.flatMap((b) =>
        b.lines.map((l) => `${l.speaker}: ${l.text}`)
      );
    }
    const list =
      activePart === 2
        ? test.listening.part2.transcript
        : activePart === 3
        ? test.listening.part3.transcript
        : activePart === 4
        ? test.listening.part4.transcript
        : test.listening.part5.transcript;
    return list.map((l) => `${l.speaker}: ${l.text}`);
  }, [test, activePart]);

  const transcriptTrans = useBilingualTranslation(
    `t${test.id}-l-p${activePart}-transcript`,
    `Listening Test ${test.id} Part ${activePart} Transcript`,
    activeTranscriptLines
  );

  return (
    <div className="space-y-5">
      {/* Header & Part Tabs */}
      <div className="tactile-card p-3.5 sm:p-4 border-amber-400 dark:border-amber-700">
        <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 border-2 border-amber-800 text-white flex items-center justify-center shadow-xs">
              <Headphones className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                Luyện Nghe — Đề {test.id}
              </h2>
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Track {String(trackNum).padStart(2, '0')} • Bấm Nghe rồi chọn đáp án
              </p>
            </div>
          </div>

          {(!examMode || examSubmitted) && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleToggleShuffle}
                className={`tactile-btn px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition ${
                  isShuffled
                    ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-800 shadow-md shadow-rose-500/35 ring-2 ring-rose-400/50'
                    : 'bg-white hover:bg-rose-50 text-slate-700 hover:text-rose-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                }`}
                title={isShuffled ? 'Đang bật Đảo đáp án Nghe (bấm để tắt)' : 'Bật đảo vị trí tranh & đáp án A/B/C/A-H (vẫn khớp thứ tự MP3)'}
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>{isShuffled ? 'Đang đảo đáp án' : 'Đảo đáp án'}</span>
              </button>
              {isShuffled && (
                <button
                  type="button"
                  onClick={handleReshuffle}
                  className="tactile-btn px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-300 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-700"
                  title="Xáo trộn lại đáp án"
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
                onClick={() => {
                  onFillPart(currentQs.map((q) => [q.id, q.correct]));
                  setCheckedParts((p) => ({ ...p, [partKey]: true }));
                }}
                className="tactile-btn px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Điền mẫu
              </button>
              <button
                type="button"
                onClick={() => {
                  setCheckedParts((p) => ({ ...p, [partKey]: false }));
                  setShowAllExplanations(false);
                  setShowTranscript(false);
                  onResetPart(currentQs.map((q) => q.id));
                }}
                className="tactile-btn px-2.5 py-1.5 rounded-xl bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-700 border-slate-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Làm lại
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
          {L_PARTS.map((p) => {
            const st = partProgress[p.num];
            const isActive = activePart === p.num;
            const isComplete = st.answered === st.total;
            return (
              <button
                key={p.num}
                type="button"
                onClick={() => {
                  setActivePart(p.num);
                  setShowTranscript(false);
                }}
                className={`rounded-xl px-3 py-2 text-left transition cursor-pointer border ${
                  isActive
                    ? 'bg-amber-500 text-white border-amber-600 shadow-xs'
                    : isComplete
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-800'
                    : 'bg-slate-50 text-slate-700 border-slate-200/80 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold">{p.label}</span>
                  <span
                    className={`font-mono-num text-[10px] font-bold px-1.5 py-0.2 rounded-md ${
                      isActive
                        ? 'bg-white/25 text-white'
                        : isComplete
                        ? 'bg-emerald-200 text-emerald-900'
                        : 'bg-slate-200/80 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {st.answered}/{st.total}
                  </span>
                </div>
                <div className={`text-[10.5px] truncate mt-0.5 ${isActive ? 'text-amber-50' : 'text-slate-500 dark:text-slate-400'}`}>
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
                (activePart >= 4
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
                nodeCls = 'bg-amber-500 text-white border-amber-800';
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

        {isPartRevealed && (
          <div className="animate-pop mt-3 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 flex items-center justify-between gap-2 dark:bg-emerald-950/40 dark:border-emerald-800 text-xs font-extrabold text-emerald-900 dark:text-emerald-100">
            <span>
              Kết quả Part {activePart}:{' '}
              <span className="font-mono-num text-sm text-emerald-700 dark:text-emerald-300">
                {currentStat.correct}/{currentStat.total} câu đúng
              </span>
            </span>
          </div>
        )}
      </div>

      {/* Compact Audio Bar */}
      <AudioPlayer
        src={currentAudioSrc}
        title={`Đề ${test.id} · Part ${activePart} (Track ${String(trackNum).padStart(2, '0')})`}
      />

      {/* ==================== LISTENING PART 1: PICTURE CARDS ==================== */}
      {activePart === 1 && (
        <div className="space-y-4">
          {(activeShuffle
            ? activeShuffle.listening.part1.questions
            : test.listening.part1.questions.map((q) => ({
                id: q.id,
                canonicalNumber: q.number,
                displayNumber: q.number,
                prompt: q.prompt,
                correctLetter: q.correctLetter,
                explanation: q,
                options: q.options.map((o) => ({
                  displayLetter: o.letter,
                  canonicalLetter: o.letter,
                  text: o.text,
                  image: o.image,
                })),
              }))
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
                <div className="flex items-center gap-3 mb-4">
                  <span className="w-9 h-9 rounded-xl bg-amber-500 text-white font-mono-num font-extrabold text-sm flex items-center justify-center shrink-0 border-2 border-amber-700">
                    {q.displayNumber}
                  </span>
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">{q.prompt}</h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {q.options.map((opt) => {
                    const selected = chosen === opt.canonicalLetter;
                    let borderCls =
                      'border-slate-300 bg-white hover:border-amber-400 dark:bg-slate-800 dark:border-slate-600';
                    let badgeCls = 'bg-slate-800 text-white';
                    if (isPartRevealed) {
                      if (opt.canonicalLetter === q.correctLetter) {
                        borderCls = 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 ring-2 ring-emerald-400/50';
                        badgeCls = 'bg-emerald-600 text-white';
                      } else if (selected) {
                        borderCls = 'border-rose-500 bg-rose-50 dark:bg-rose-950/40';
                        badgeCls = 'bg-rose-600 text-white';
                      }
                    } else if (selected) {
                      borderCls = 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 ring-2 ring-indigo-400/40';
                      badgeCls = 'bg-indigo-600 text-white';
                    }
                    return (
                      <button
                        key={opt.displayLetter}
                        type="button"
                        onClick={() => onAnswerChange(q.id, opt.canonicalLetter)}
                        className={`tactile-btn rounded-2xl p-2.5 flex flex-col items-center gap-2 cursor-pointer ${borderCls}`}
                      >
                        {opt.image && (
                          <div className="w-full rounded-xl overflow-hidden bg-white border border-slate-200 p-1">
                            <img
                              src={opt.image}
                              alt={`Question ${q.displayNumber} option ${opt.displayLetter}: ${opt.text}`}
                              className="w-full h-36 object-contain"
                              loading="lazy"
                            />
                          </div>
                        )}
                        <div className="flex items-center gap-2">
                          <span className={`w-7 h-7 rounded-lg font-extrabold text-xs flex items-center justify-center ${badgeCls}`}>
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

                {(!examMode || examSubmitted) && (
                  <ExplanationDrawer
                    explanation={q.explanation}
                    questionLabel={`Test ${test.id} · Listening Part 1 · Q${q.canonicalNumber}`}
                    forceOpen={showAllExplanations}
                    onJumpToPaper={onJumpToPaper}
                    aiContext={{
                      stemEn: q.prompt,
                      optionsText: q.options.map((o) => `${o.displayLetter}. ${o.text}`).join(' | '),
                      passageSnippet: test.listening.part1.transcript
                        .find((b) => b.qNum === q.canonicalNumber)
                        ?.lines.map((l) => `${l.speaker}: ${l.text}`)
                        .join(' / '),
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ==================== LISTENING PART 2: MATCHING ==================== */}
      {activePart === 2 && (() => {
        const rightOpts = activeShuffle
          ? activeShuffle.listening.part2.rightOptions
          : test.listening.part2.rightOptions.map((o) => ({
              displayLetter: o.letter,
              canonicalLetter: o.letter,
              text: o.text,
            }));
        const exampleRightLetter = activeShuffle
          ? activeShuffle.listening.part2.example.displayRightLetter
          : test.listening.part2.example.rightLetter;
        return (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 space-y-3">
            <div className="tactile-card p-4 border-amber-300 dark:border-amber-800">
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100 mb-2">
                {test.listening.part2.instructions}
              </p>
              <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
                Example 0: <strong>{test.listening.part2.example.left}</strong> →{' '}
                <span className="inline-block rounded-lg bg-slate-900 text-white px-2 py-0.5">
                  {exampleRightLetter} ({test.listening.part2.example.rightLabel})
                </span>
              </div>
            </div>

            {test.listening.part2.questions.map((q) => {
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
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span className="w-9 h-9 rounded-xl bg-amber-500 text-white font-mono-num font-extrabold text-sm flex items-center justify-center border-2 border-amber-700">
                        {q.number}
                      </span>
                      <span className="text-base font-extrabold text-slate-900 dark:text-white">{q.leftItem}</span>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {rightOpts.map((opt) => {
                        const sel = chosen === opt.canonicalLetter;
                        let cls =
                          'bg-slate-50 text-slate-800 border-slate-300 hover:bg-amber-50 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600';
                        if (isPartRevealed) {
                          if (opt.canonicalLetter === q.correctLetter) cls = 'bg-emerald-600 text-white border-emerald-800';
                          else if (sel) cls = 'bg-rose-600 text-white border-rose-800';
                        } else if (sel) {
                          cls = 'bg-indigo-600 text-white border-indigo-800';
                        }
                        return (
                          <button
                            key={opt.displayLetter}
                            type="button"
                            onClick={() => onAnswerChange(q.id, opt.canonicalLetter)}
                            className={`tactile-btn w-9 h-9 rounded-xl font-extrabold text-xs cursor-pointer ${cls}`}
                            title={opt.text}
                          >
                            {opt.displayLetter}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  {(!examMode || examSubmitted) && (
                    <ExplanationDrawer
                      explanation={q}
                      questionLabel={`Test ${test.id} · Listening Part 2 · Q${q.number}`}
                      forceOpen={showAllExplanations}
                      onJumpToPaper={onJumpToPaper}
                      aiContext={{
                        stemEn: `Match "${q.leftItem}" (${test.listening.part2.leftHeader}) with ${test.listening.part2.rightHeader}`,
                        optionsText: rightOpts.map((o) => `${o.displayLetter}. ${o.text}`).join(' | '),
                        passageSnippet: test.listening.part2.transcript
                          .map((l) => `${l.speaker}: ${l.text}`)
                          .join(' / ')
                          .slice(0, 4500),
                      }}
                    />
                  )}
                </div>
              );
            })}
          </div>

          <div className="lg:col-span-5 lg:sticky lg:top-16 lg:max-h-[calc(100vh-5rem)] flex flex-col overflow-hidden tactile-card border-amber-300 dark:border-amber-800">
            <div className="px-5 py-3 border-b border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-slate-900/80 text-xs font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300 shrink-0">
              Danh sách lựa chọn: {test.listening.part2.rightHeader} (A–H{activeShuffle ? ' · đã đảo' : ''})
            </div>
            <div className="p-4 overflow-y-auto grid grid-cols-2 gap-2">
              {rightOpts.map((opt) => (
                <div
                  key={opt.displayLetter}
                  className="flex items-center gap-2.5 rounded-xl border-2 border-amber-200 bg-amber-50/50 px-3 py-2 dark:bg-slate-800 dark:border-slate-700"
                >
                  <span className="w-7 h-7 rounded-lg bg-amber-500 text-white font-extrabold text-xs flex items-center justify-center shrink-0">
                    {opt.displayLetter}
                  </span>
                  <span className="text-sm font-bold text-slate-900 dark:text-white">{opt.text}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
        );
      })()}

      {/* ==================== LISTENING PART 3: MCQ ==================== */}
      {activePart === 3 && (
        <div className="space-y-3">
          <div className="tactile-card p-4 border-amber-300 dark:border-amber-800">
            <p className="text-sm font-bold text-slate-800 dark:text-slate-100 mb-1">
              {test.listening.part3.instructions}
            </p>
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Example 0: {test.listening.part3.example.prompt} →{' '}
              <strong className="text-emerald-700 dark:text-emerald-400">{test.listening.part3.example.answer}</strong>
            </p>
          </div>

          {(activeShuffle
            ? activeShuffle.listening.part3.questions
            : test.listening.part3.questions.map((q) => ({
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
                className={`tactile-card p-4 sm:p-5 ${
                  isPartRevealed && chosen
                    ? isCorrect
                      ? 'border-emerald-400'
                      : 'border-rose-400'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-3 mb-3">
                  <span className="w-9 h-9 rounded-xl bg-amber-500 text-white font-mono-num font-extrabold text-sm flex items-center justify-center shrink-0 border-2 border-amber-700">
                    {q.displayNumber}
                  </span>
                  <p className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">{q.prompt}</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {q.options.map((opt) => {
                    const selected = chosen === opt.canonicalLetter;
                    let cls =
                      'bg-slate-50 text-slate-800 border-slate-300 hover:bg-amber-50 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600';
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

                {(!examMode || examSubmitted) && (
                  <ExplanationDrawer
                    explanation={q.explanation}
                    questionLabel={`Test ${test.id} · Listening Part 3 · Q${q.canonicalNumber}`}
                    forceOpen={showAllExplanations}
                    onJumpToPaper={onJumpToPaper}
                    aiContext={{
                      stemEn: q.prompt,
                      optionsText: q.options.map((o) => `${o.displayLetter}. ${o.text}`).join(' | '),
                      passageSnippet: test.listening.part3.transcript
                        .map((l) => `${l.speaker}: ${l.text}`)
                        .join(' / ')
                        .slice(0, 4500),
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ==================== LISTENING PART 4 & PART 5: FORMS ==================== */}
      {(activePart === 4 || activePart === 5) && (() => {
        const part = activePart === 4 ? test.listening.part4 : test.listening.part5;
        return (
          <div className="tactile-card p-5 sm:p-6 border-amber-400 dark:border-amber-700">
            <p className="text-sm font-semibold text-slate-600 dark:text-slate-300 mb-4">{part.instructions}</p>

            <div className="max-w-2xl mx-auto rounded-2xl border-2 border-slate-400 bg-white dark:bg-slate-900 dark:border-slate-600 p-5 sm:p-6 space-y-4 shadow-sm">
              <div className="text-center pb-3 border-b-2 border-slate-200 dark:border-slate-700">
                <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">{part.formTitle}</h3>
                {part.formHeaderLines && (
                  <div className="flex justify-center gap-6 mt-2 text-sm font-bold text-slate-600 dark:text-slate-300">
                    {part.formHeaderLines.map((h, i) => (
                      <span key={i}>{h}</span>
                    ))}
                  </div>
                )}
              </div>

              {part.givenFields.map((gf, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between rounded-xl bg-slate-100 dark:bg-slate-800 px-4 py-2.5 text-sm font-bold"
                >
                  <span className="text-slate-600 dark:text-slate-300">{gf.label}</span>
                  <span className="font-extrabold italic text-slate-950 dark:text-white">{gf.value}</span>
                </div>
              ))}

              {part.questions.map((q) => {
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
                        : 'border-slate-200 bg-slate-50/70 dark:bg-slate-800/40 dark:border-slate-700'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5">
                        <span className="w-8 h-8 rounded-lg bg-amber-500 text-white font-mono-num font-extrabold text-xs flex items-center justify-center shrink-0">
                          {q.number}
                        </span>
                        <span className="text-sm font-extrabold text-slate-800 dark:text-slate-100">{q.label}</span>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        {q.prefix && (
                          <span className="font-mono-num font-extrabold text-sm text-slate-700 dark:text-slate-200">
                            {q.prefix}
                          </span>
                        )}
                        <input
                          type="text"
                          value={val}
                          onChange={(e) => onAnswerChange(q.id, e.target.value)}
                          placeholder="Điền từ nghe được..."
                          className="w-44 sm:w-52 rounded-xl border-2 border-slate-300 bg-white px-3 py-1.5 font-mono-num text-sm font-bold text-slate-900 focus:border-amber-500 focus:outline-none dark:bg-slate-900 dark:border-slate-600 dark:text-white"
                        />
                        {q.suffix && (
                          <span className="font-mono-num font-extrabold text-sm text-slate-700 dark:text-slate-200">
                            {q.suffix}
                          </span>
                        )}
                      </div>
                    </div>

                    {(!examMode || examSubmitted) && (
                      <ExplanationDrawer
                        explanation={q}
                        questionLabel={`Test ${test.id} · Listening Part ${part.partNumber} · Q${q.number}`}
                        forceOpen={showAllExplanations}
                        onJumpToPaper={onJumpToPaper}
                        aiContext={{
                          stemEn: `Form "${part.formTitle}" — Field: ${q.label} (${[q.prefix, '___', q.suffix].filter(Boolean).join(' ')})`,
                          passageSnippet: part.transcript
                            .map((l) => `${l.speaker}: ${l.text}`)
                            .join(' / ')
                            .slice(0, 4500),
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

      {/* ==================== EXPANDABLE OFFICIAL TRANSCRIPT ==================== */}
      {showExplanationsOnQuestion && (
        <div className="tactile-card p-4 sm:p-5 border-slate-300 dark:border-slate-700">
          <button
            type="button"
            onClick={() => setShowTranscript((v) => !v)}
            className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-slate-900 dark:bg-slate-700 text-white flex items-center justify-center">
                <FileText className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  Transcript chính thức Cambridge — Test {test.id} Part {activePart}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                  Câu chứa đáp án được tô vàng nổi bật — bấm để mở/ẩn khi tự luyện nghe
                </div>
              </div>
            </div>
            <span className="tactile-btn px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-xs font-extrabold inline-flex items-center gap-1">
              {showTranscript ? 'Ẩn Transcript' : 'Mở Transcript'}
              {showTranscript ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </span>
          </button>

          {showTranscript && (
            <div className="animate-reveal mt-4 pt-4 border-t-2 border-slate-200 dark:border-slate-700 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-gradient-to-r from-amber-50/90 via-white to-indigo-50/90 dark:from-slate-800/80 dark:via-slate-900 dark:to-indigo-950/50 border border-amber-200/80 dark:border-slate-700 px-3.5 py-2.5">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Bấm để xem bản dịch tiếng Việt tự nhiên từng câu ngay dưới lời thoại
                </span>
                <BilingualTranslateButton
                  visible={transcriptTrans.visible}
                  loading={transcriptTrans.loading}
                  error={transcriptTrans.error}
                  onToggle={transcriptTrans.toggle}
                  accent="amber"
                  label="Dịch từng câu"
                />
              </div>

              {activePart === 1 ? (
                (() => {
                  let offset = 0;
                  return test.listening.part1.transcript.map((block) => {
                    const blockStart = offset;
                    offset += block.lines.length;
                    return (
                      <div key={block.qNum} className="rounded-xl border-2 border-slate-200 dark:border-slate-700 p-3.5 space-y-2">
                        <div className="text-xs font-extrabold uppercase text-amber-700 dark:text-amber-300">
                          {block.title}
                        </div>
                        {block.lines.map((l, i) => {
                          const vi = transcriptTrans.lines?.[blockStart + i];
                          return (
                            <div
                              key={i}
                              className={`text-sm leading-relaxed rounded-xl px-2.5 py-1.5 ${
                                l.highlight
                                  ? 'bg-amber-100/90 dark:bg-amber-900/50 font-bold text-slate-950 dark:text-amber-100 border border-amber-300/80 dark:border-amber-700'
                                  : 'text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              <p>
                                <strong className="mr-1.5">{l.speaker}:</strong>
                                {l.text}
                              </p>
                              <BilingualSubLine text={vi} accent={l.highlight ? 'amber' : 'indigo'} compact />
                            </div>
                          );
                        })}
                      </div>
                    );
                  });
                })()
              ) : (
                <div className="space-y-2">
                  {(activePart === 2
                    ? test.listening.part2.transcript
                    : activePart === 3
                    ? test.listening.part3.transcript
                    : activePart === 4
                    ? test.listening.part4.transcript
                    : test.listening.part5.transcript
                  ).map((l, i) => {
                    const vi = transcriptTrans.lines?.[i];
                    return (
                      <div
                        key={i}
                        className={`text-sm leading-relaxed rounded-xl px-3 py-2 ${
                          l.highlight
                            ? 'bg-amber-100/90 dark:bg-amber-900/50 font-bold text-slate-950 dark:text-amber-100 border border-amber-300 dark:border-amber-700'
                            : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <p>
                          <strong className="mr-1.5">{l.speaker}:</strong>
                          {l.text}
                        </p>
                        <BilingualSubLine text={vi} accent={l.highlight ? 'amber' : 'indigo'} compact />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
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
          nextPart={L_PARTS.find((p) => p.num === activePart + 1) ?? null}
          nextSectionLabel="Chuyển qua Nói với AI (Paper 3)"
          accent="amber"
          onCheckPart={() => setCheckedParts((p) => ({ ...p, [partKey]: true }))}
          onResetPart={() => {
            setCheckedParts((p) => ({ ...p, [partKey]: false }));
            setShowAllExplanations(false);
            setShowTranscript(false);
            onResetPart(currentQs.map((q) => q.id));
          }}
          onGoNextPart={() => {
            setActivePart((p) => Math.min(5, p + 1));
            setShowTranscript(false);
          }}
          onGoNextSection={onNextSection}
        />
      )}
    </div>
  );
}
