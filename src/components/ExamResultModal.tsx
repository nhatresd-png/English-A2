import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Crown,
  Eye,
  Loader2,
  MinusCircle,
  PenTool,
  RotateCcw,
  Sparkles,
  Wand2,
  X,
  XCircle,
} from 'lucide-react';
import { useAiEngine } from '../contexts/AiEngineContext';
import { ALL_QUESTIONS, isTextAnswerCorrect, type UnifiedQuestionMeta } from '../data/examUtils';
import { evaluatePart9Writing, type Part9WritingFeedback } from '../services/aiRouter';
import type { PaperId, Part9Data, TestId } from '../types/exam';

export interface ExamResultModalProps {
  open: boolean;
  testId: TestId | 'mix';
  questionIds?: string[];
  answers: Record<string, string>;
  writingDraft?: string;
  writingPart9?: Part9Data;
  durationSeconds: number;
  onClose: () => void;
  onStartReview: (target?: { testId?: TestId; paper: PaperId; partNumber: number; questionId?: string }) => void;
  onRetryExam: () => void;
}

type QuestionEvalStatus = 'correct' | 'wrong' | 'blank';
type FilterMode = 'all' | 'wrong' | 'correct' | 'blank';

interface EvaluatedQuestion {
  meta: UnifiedQuestionMeta;
  userAnswer: string;
  status: QuestionEvalStatus;
}

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function evaluateQuestionAnswer(q: UnifiedQuestionMeta, rawVal: string | undefined): QuestionEvalStatus {
  const val = (rawVal || '').trim();
  if (!val) return 'blank';
  const isText = (q.paper === 'rw' && q.partNumber >= 6) || (q.paper === 'listening' && q.partNumber >= 4);
  const ok = isText
    ? isTextAnswerCorrect(val, q.explanation.acceptedAnswers)
    : val.toUpperCase() === q.explanation.acceptedAnswers[0].toUpperCase();
  return ok ? 'correct' : 'wrong';
}

function playResultChime(passed: boolean) {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    if (passed) {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.09);
        gain.gain.setValueAtTime(0.18, now + idx * 0.09);
        gain.gain.linearRampToValueAtTime(0.005, now + idx * 0.09 + 0.24);
        osc.start(now + idx * 0.09);
        osc.stop(now + idx * 0.09 + 0.24);
      });
    } else {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.linearRampToValueAtTime(220, now + 0.25);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.linearRampToValueAtTime(0.005, now + 0.25);
      osc.start(now);
      osc.stop(now + 0.25);
    }
  } catch {
    // ignore audio autoplay restrictions
  }
}

export function ExamResultModal({
  open,
  testId,
  questionIds,
  answers,
  writingDraft = '',
  writingPart9,
  durationSeconds,
  onClose,
  onStartReview,
  onRetryExam,
}: ExamResultModalProps) {
  const { config: aiConfig } = useAiEngine();
  const [filter, setFilter] = useState<FilterMode>('all');
  const [selectedQId, setSelectedQId] = useState<string | null>(null);
  const [writingEval, setWritingEval] = useState<Part9WritingFeedback | null>(null);
  const [writingGrading, setWritingGrading] = useState(false);
  const [writingGradeErr, setWritingGradeErr] = useState<string | null>(null);
  const confettiRef = useRef<HTMLCanvasElement | null>(null);

  const cleanWriting = writingDraft.trim();
  const writingWordCount = cleanWriting ? cleanWriting.split(/\s+/).length : 0;
  const writingDone = writingWordCount > 0;

  useEffect(() => {
    setWritingEval(null);
    setWritingGradeErr(null);
  }, [writingDraft, testId, open]);

  const handleGradeWritingInReport = async () => {
    if (!writingPart9 || !cleanWriting) return;
    setWritingGrading(true);
    setWritingGradeErr(null);
    try {
      const res = await evaluatePart9Writing(aiConfig, {
        mode: 'grade',
        testId: testId === 'mix' ? 1 : testId,
        promptHeader: writingPart9.promptHeader,
        bulletPoints: writingPart9.bulletPoints,
        draftText: cleanWriting,
        wordCount: writingWordCount,
      });
      setWritingEval(res.data);
    } catch (err) {
      setWritingGradeErr(err instanceof Error ? err.message : 'Chấm viết tạm thời gặp lỗi, thử lại nhé!');
    } finally {
      setWritingGrading(false);
    }
  };

  const evaluated = useMemo<EvaluatedQuestion[]>(() => {
    const sourceList =
      questionIds && questionIds.length > 0
        ? (() => {
            const byId = new Map(ALL_QUESTIONS.map((q) => [q.id, q]));
            return questionIds.map((id) => byId.get(id)).filter((q): q is UnifiedQuestionMeta => Boolean(q));
          })()
        : ALL_QUESTIONS.filter((q) => q.testId === (testId === 'mix' ? 1 : testId));
    return sourceList.map((meta) => ({
      meta,
      userAnswer: (answers[meta.id] || '').trim(),
      status: evaluateQuestionAnswer(meta, answers[meta.id]),
    }));
  }, [testId, questionIds, answers]);

  const stats = useMemo(() => {
    const total = evaluated.length; // 80
    let correct = 0;
    let wrong = 0;
    let blank = 0;
    let rwCorrect = 0;
    let rwTotal = 0;
    let lCorrect = 0;
    let lTotal = 0;

    evaluated.forEach((item) => {
      if (item.status === 'correct') correct += 1;
      else if (item.status === 'wrong') wrong += 1;
      else blank += 1;

      if (item.meta.paper === 'rw') {
        rwTotal += 1;
        if (item.status === 'correct') rwCorrect += 1;
      } else {
        lTotal += 1;
        if (item.status === 'correct') lCorrect += 1;
      }
    });

    const writingPoints = writingDone ? (writingEval ? writingEval.score5 : 0) : 0;
    const totalPointsMax = total + 5; // 80 objective + 5 Part 9 Writing = 85 Cambridge points
    const totalPointsEarned = correct + writingPoints;
    const score1000 = Math.round((totalPointsEarned / Math.max(1, totalPointsMax)) * 1000);
    const pct = Math.round((totalPointsEarned / Math.max(1, totalPointsMax)) * 100);
    const passed = score1000 >= 700;
    const merit = score1000 >= 850;
    const totalBlankWithWriting = blank + (writingDone ? 0 : 1);

    return {
      total,
      correct,
      wrong,
      blank,
      totalBlankWithWriting,
      rwCorrect,
      rwTotal,
      lCorrect,
      lTotal,
      writingPoints,
      totalPointsEarned,
      totalPointsMax,
      score1000,
      pct,
      passed,
      merit,
    };
  }, [evaluated, writingDone, writingEval]);

  // Select the first wrong question (or first question) for instant preview
  const activePreview = useMemo(() => {
    if (selectedQId) {
      const found = evaluated.find((e) => e.meta.id === selectedQId);
      if (found) return found;
    }
    return evaluated.find((e) => e.status === 'wrong') || evaluated[0] || null;
  }, [evaluated, selectedQId]);

  useEffect(() => {
    if (!open) return;
    playResultChime(stats.passed);

    if (!stats.passed) return;
    const canvas = confettiRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const colors = ['#00f2fe', '#ffe135', '#22c55e', '#f43f5e', '#a855f7'];
    const pieces = Array.from({ length: 95 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height - canvas.height,
      size: Math.random() * 8 + 4,
      color: colors[Math.floor(Math.random() * colors.length)],
      speed: Math.random() * 4 + 2.2,
      angle: Math.random() * Math.PI * 2,
      rot: (Math.random() - 0.5) * 0.2,
    }));

    let frame = 0;
    let rafId = 0;
    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      pieces.forEach((p) => {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        ctx.restore();
        p.y += p.speed;
        p.angle += p.rot;
      });
      if (++frame < 165) {
        rafId = requestAnimationFrame(draw);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    };
    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [open, stats.passed]);

  if (!open) return null;

  const rwItems = evaluated.filter((e) => e.meta.paper === 'rw');
  const lItems = evaluated.filter((e) => e.meta.paper === 'listening');

  const matchesFilter = (st: QuestionEvalStatus) => {
    if (filter === 'all') return true;
    return st === filter;
  };

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-sm p-2.5 sm:p-5 flex items-center justify-center overflow-y-auto">
      <canvas ref={confettiRef} className="fixed inset-0 pointer-events-none z-[75]" />

      <div className="relative z-10 w-full max-w-4xl max-h-[93vh] flex flex-col rounded-[26px] border-[3.5px] border-b-[7px] border-indigo-950 dark:border-cyan-400 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden animate-pop">
        {/* 1. MOS-INSPIRED ROYAL SCORE HERO BANNER */}
        <div
          className={`relative px-5 py-5 sm:px-7 sm:py-6 text-white border-b-[3px] ${
            stats.passed
              ? 'bg-gradient-to-br from-indigo-700 via-blue-800 to-slate-900 border-indigo-950 dark:border-cyan-500/50'
              : 'bg-gradient-to-br from-slate-800 via-indigo-950 to-slate-900 border-slate-950 dark:border-slate-700'
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng bảng điểm"
            className="absolute top-3.5 right-3.5 w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 border-2 border-white/30 text-white flex items-center justify-center cursor-pointer transition"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pr-8">
            <div className="flex items-center gap-4">
              <div
                className={`w-16 h-16 rounded-2xl border-[3px] flex items-center justify-center shrink-0 shadow-lg ${
                  stats.passed
                    ? 'bg-emerald-500/25 border-emerald-300 text-amber-300'
                    : 'bg-amber-500/20 border-amber-300 text-amber-300'
                }`}
              >
                {stats.passed ? <Crown className="w-8 h-8" /> : <Award className="w-8 h-8" />}
              </div>
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 border border-white/25 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider">
                  <Sparkles className="w-3 h-3 text-amber-300" />
                  Báo cáo kết quả Thi thử • {testId === 'mix' ? 'Trộn 2 Đề (Đề 1 + Đề 2)' : `Đề ${testId}`}
                </div>
                <h2 className="text-xl sm:text-2xl font-black tracking-tight mt-1">
                  {stats.merit
                    ? 'Xuất Sắc! Đạt Chuẩn Pass with Merit'
                    : stats.passed
                    ? 'Chúc Mừng! Đạt Chuẩn Đầu Ra A2'
                    : 'Chưa Đạt Chuẩn 700đ — Ôn Lại Câu Sai Nhé!'}
                </h2>
                <p className="text-xs sm:text-sm text-indigo-100 font-semibold mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-cyan-300" />
                    Thời gian: <strong className="font-mono-num text-white">{formatDuration(durationSeconds)}</strong>
                  </span>
                  <span>•</span>
                  <span>
                    Đọc &amp; Viết: <strong className="font-mono-num text-white">{stats.rwCorrect}/{stats.rwTotal}</strong>
                  </span>
                  <span>•</span>
                  <span>
                    Nghe: <strong className="font-mono-num text-white">{stats.lCorrect}/{stats.lTotal}</strong>
                  </span>
                  <span>•</span>
                  <span>
                    Viết P9:{' '}
                    <strong className={`font-mono-num ${writingDone ? 'text-cyan-300' : 'text-amber-300'}`}>
                      {!writingDone ? 'Chưa làm (0/5)' : writingEval ? `${writingEval.score5}/5đ` : 'Chờ AI chấm'}
                    </strong>
                  </span>
                </p>
              </div>
            </div>

            {/* MOS 1000-Point Score Capsule */}
            <div className="rounded-2xl bg-slate-950/55 border-2 border-cyan-400/60 px-5 py-3 text-center shrink-0 shadow-inner">
              <div className="flex items-baseline justify-center gap-1.5">
                <span className="font-mono-num text-3xl sm:text-4xl font-black text-cyan-300 drop-shadow">
                  {stats.score1000}
                </span>
                <span className="text-xs sm:text-sm font-extrabold text-slate-300">/ 1000đ</span>
              </div>
              <div className="text-[11px] font-extrabold text-emerald-300 mt-0.5">
                {stats.totalPointsEarned}/{stats.totalPointsMax}đ ({stats.pct}%) • Chuẩn ≥ 700đ
              </div>
            </div>
          </div>
        </div>

        {/* SCROLLABLE BODY */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-slate-100/70 dark:bg-slate-950/60">
          {/* 2. 3 MOS-STYLE 3D COLORED STAT PODS (CLICK TO FILTER INSTANTLY) */}
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5">
            {/* Pod 1: Correct (Emerald) */}
            <button
              type="button"
              onClick={() => setFilter((f) => (f === 'correct' ? 'all' : 'correct'))}
              className={`rounded-2xl p-3 sm:p-4 text-left border-[3px] border-b-[6px] transition cursor-pointer bg-gradient-to-br from-emerald-50 to-emerald-100/90 border-emerald-500 dark:from-emerald-950/60 dark:to-emerald-900/40 dark:border-emerald-500 ${
                filter === 'correct' ? 'ring-3 ring-slate-900 dark:ring-white -translate-y-0.5' : 'hover:-translate-y-0.5'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] sm:text-xs font-black uppercase text-emerald-800 dark:text-emerald-300">
                  CÂU ĐÚNG
                </span>
                <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              </div>
              <div className="font-mono-num text-2xl sm:text-3xl font-black text-emerald-900 dark:text-emerald-100 mt-1">
                {stats.correct}
              </div>
              <div className="text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300 hidden sm:block">
                Chính xác tuyệt đối
              </div>
            </button>

            {/* Pod 2: Wrong (Rose Red) */}
            <button
              type="button"
              onClick={() => setFilter((f) => (f === 'wrong' ? 'all' : 'wrong'))}
              className={`rounded-2xl p-3 sm:p-4 text-left border-[3px] border-b-[6px] transition cursor-pointer bg-gradient-to-br from-rose-50 to-rose-100/90 border-rose-500 dark:from-rose-950/60 dark:to-rose-900/40 dark:border-rose-500 ${
                filter === 'wrong' ? 'ring-3 ring-slate-900 dark:ring-white -translate-y-0.5' : 'hover:-translate-y-0.5'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] sm:text-xs font-black uppercase text-rose-800 dark:text-rose-300">
                  LÀM SAI
                </span>
                <XCircle className="w-4 h-4 sm:w-5 sm:h-5 text-rose-600 dark:text-rose-400 shrink-0" />
              </div>
              <div className="font-mono-num text-2xl sm:text-3xl font-black text-rose-900 dark:text-rose-100 mt-1">
                {stats.wrong}
              </div>
              <div className="text-[10.5px] font-bold text-rose-700 dark:text-rose-300 hidden sm:block">
                Cần xem kỹ lời giải
              </div>
            </button>

            {/* Pod 3: Blank (Amber Gold) */}
            <button
              type="button"
              onClick={() => setFilter((f) => (f === 'blank' ? 'all' : 'blank'))}
              className={`rounded-2xl p-3 sm:p-4 text-left border-[3px] border-b-[6px] transition cursor-pointer bg-gradient-to-br from-amber-50 to-amber-100/90 border-amber-500 dark:from-amber-950/60 dark:to-amber-900/40 dark:border-amber-500 ${
                filter === 'blank' ? 'ring-3 ring-slate-900 dark:ring-white -translate-y-0.5' : 'hover:-translate-y-0.5'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] sm:text-xs font-black uppercase text-amber-900 dark:text-amber-300">
                  CHƯA LÀM
                </span>
                <MinusCircle className="w-4 h-4 sm:w-5 sm:h-5 text-amber-600 dark:text-amber-400 shrink-0" />
              </div>
              <div className="font-mono-num text-2xl sm:text-3xl font-black text-amber-950 dark:text-amber-100 mt-1">
                {stats.totalBlankWithWriting}
              </div>
              <div className="text-[10.5px] font-bold text-amber-800 dark:text-amber-300 hidden sm:block">
                {!writingDone ? 'Gồm Câu 56 Viết (0/5đ)' : 'Câu đang bỏ trống'}
              </div>
            </button>
          </div>

          {/* 2B. PART 9 WRITING (QUESTION 56 · 5 POINTS) STATUS & AI GRADER */}
          <div
            className={`rounded-2xl border-2 p-4 space-y-2.5 ${
              !writingDone
                ? 'bg-amber-50/90 border-amber-400 dark:bg-amber-950/40 dark:border-amber-600'
                : writingEval
                ? 'bg-emerald-50/70 border-emerald-400 dark:bg-emerald-950/30 dark:border-emerald-600'
                : 'bg-indigo-50/70 border-indigo-300 dark:bg-indigo-950/30 dark:border-indigo-700'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {!writingDone ? (
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                ) : (
                  <PenTool className="w-4 h-4 text-indigo-600 shrink-0" />
                )}
                <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                  Phần Viết (Part 9 · Câu 56 — 5 điểm):{' '}
                  {!writingDone ? (
                    <span className="text-rose-600 dark:text-rose-400">Chưa làm (0/5 điểm)</span>
                  ) : writingEval ? (
                    <span className="text-emerald-700 dark:text-emerald-300">
                      AI chấm {writingEval.score5}/5 điểm — {writingEval.verdictVi}
                    </span>
                  ) : (
                    <span className="text-indigo-700 dark:text-indigo-300">
                      Đã viết {writingWordCount} từ (chưa cộng vào tổng điểm — bấm chấm AI)
                    </span>
                  )}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {!writingDone ? (
                  <button
                    type="button"
                    onClick={() =>
                      onStartReview({
                        testId: testId === 'mix' ? 1 : testId,
                        paper: 'rw',
                        partNumber: 9,
                      })
                    }
                    className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-black inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Mở Part 9 viết ngay</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  writingPart9 && (
                    <button
                      type="button"
                      disabled={writingGrading}
                      onClick={() => void handleGradeWritingInReport()}
                      className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {writingGrading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Wand2 className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {writingGrading ? 'Đang chấm 5/5...' : writingEval ? 'Chấm lại bằng AI' : 'Chấm điểm 5/5 bằng AI'}
                      </span>
                    </button>
                  )
                )}
              </div>
            </div>

            {writingDone && (
              <div className="rounded-xl bg-white/85 dark:bg-slate-900/75 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-pre-wrap">
                {cleanWriting}
              </div>
            )}

            {writingGradeErr && (
              <div className="text-xs font-bold text-rose-600 dark:text-rose-400">{writingGradeErr}</div>
            )}

            {writingEval && (
              <div className="space-y-2 text-xs">
                <p className="font-semibold text-slate-700 dark:text-slate-200">{writingEval.summaryVi}</p>
                <div className="flex flex-wrap gap-1.5">
                  {writingEval.bulletChecks.map((b, idx) => (
                    <span
                      key={idx}
                      className={`px-2 py-0.5 rounded-lg font-bold border ${
                        b.covered
                          ? 'bg-emerald-100 border-emerald-300 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                          : 'bg-rose-100 border-rose-300 text-rose-700 dark:bg-rose-950/60 dark:text-rose-200'
                      }`}
                    >
                      {b.covered ? '✓' : '✗'} Ý {idx + 1}: {b.bullet}
                    </span>
                  ))}
                </div>
                {writingEval.improvedEssayEn && (
                  <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 px-3 py-2">
                    <div className="text-[11px] font-black text-emerald-800 dark:text-emerald-300 mb-0.5">
                      ✨ Bản sửa đạt 5/5:
                    </div>
                    <div className="font-bold text-slate-900 dark:text-white whitespace-pre-wrap">
                      {writingEval.improvedEssayEn}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 3. INSTANT COLOR-CODED CHECKPOINT MATRIX (80 QUESTIONS) */}
          <div className="tactile-card p-4 sm:p-5 border-slate-300 dark:border-slate-700 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                  Bản Đồ Đúng / Sai Từng Câu (Bấm số câu để xem nhanh)
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-extrabold">
                {filter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setFilter('all')}
                    className="px-2.5 py-0.5 rounded-lg bg-slate-900 text-white dark:bg-indigo-600 cursor-pointer"
                  >
                    Hiện tất cả 80 câu
                  </button>
                )}
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                  <span className="w-3 h-3 rounded-sm bg-emerald-500 inline-block" /> Đúng
                </span>
                <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-300">
                  <span className="w-3 h-3 rounded-sm bg-rose-500 inline-block" /> Sai
                </span>
                <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                  <span className="w-3 h-3 rounded-sm bg-amber-400 inline-block" /> Chưa làm
                </span>
              </div>
            </div>

            {/* R&W 55 Questions */}
            <div className="space-y-2">
              <div className="text-xs font-extrabold text-indigo-700 dark:text-indigo-300">
                1. Đọc &amp; Viết (Câu 1–55) — Đúng {stats.rwCorrect}/{stats.rwTotal}
              </div>
              <div className="grid grid-cols-10 sm:grid-cols-11 md:grid-cols-15 gap-1.5">
                {rwItems.map((item) => {
                  const visible = matchesFilter(item.status);
                  const isSel = activePreview?.meta.id === item.meta.id;
                  const colorCls =
                    item.status === 'correct'
                      ? 'bg-emerald-500 text-white border-emerald-700'
                      : item.status === 'wrong'
                      ? 'bg-rose-500 text-white border-rose-800'
                      : 'bg-amber-100 text-amber-900 border-amber-400 dark:bg-slate-800 dark:text-amber-300 dark:border-amber-700';
                  return (
                    <button
                      key={item.meta.id}
                      type="button"
                      onClick={() => setSelectedQId(item.meta.id)}
                      className={`h-8 rounded-lg font-mono-num text-xs font-black border-2 border-b-[3.5px] transition cursor-pointer ${colorCls} ${
                        isSel ? 'ring-2 ring-indigo-600 dark:ring-cyan-300 scale-110 z-10' : ''
                      } ${visible ? 'opacity-100' : 'opacity-20'}`}
                      title={`Đọc & Viết Câu ${item.meta.number}`}
                    >
                      {item.meta.number}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Listening 25 Questions */}
            <div className="space-y-2 pt-2 border-t-2 border-slate-200 dark:border-slate-800">
              <div className="text-xs font-extrabold text-amber-700 dark:text-amber-300">
                2. Luyện Nghe (Câu 1–25) — Đúng {stats.lCorrect}/{stats.lTotal}
              </div>
              <div className="grid grid-cols-10 sm:grid-cols-13 gap-1.5">
                {lItems.map((item) => {
                  const visible = matchesFilter(item.status);
                  const isSel = activePreview?.meta.id === item.meta.id;
                  const colorCls =
                    item.status === 'correct'
                      ? 'bg-emerald-500 text-white border-emerald-700'
                      : item.status === 'wrong'
                      ? 'bg-rose-500 text-white border-rose-800'
                      : 'bg-amber-100 text-amber-900 border-amber-400 dark:bg-slate-800 dark:text-amber-300 dark:border-amber-700';
                  return (
                    <button
                      key={item.meta.id}
                      type="button"
                      onClick={() => setSelectedQId(item.meta.id)}
                      className={`h-8 rounded-lg font-mono-num text-xs font-black border-2 border-b-[3.5px] transition cursor-pointer ${colorCls} ${
                        isSel ? 'ring-2 ring-indigo-600 dark:ring-cyan-300 scale-110 z-10' : ''
                      } ${visible ? 'opacity-100' : 'opacity-20'}`}
                      title={`Nghe Câu ${item.meta.number}`}
                    >
                      {item.meta.number}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 4. FOCUSED SINGLE-QUESTION NOTE CARD (CLEAN, CONCISE, ZERO CLUTTER!) */}
          {activePreview && (
            <div
              className={`tactile-card p-4 sm:p-5 space-y-3 ${
                activePreview.status === 'correct'
                  ? 'border-emerald-500 dark:border-emerald-500'
                  : activePreview.status === 'wrong'
                  ? 'border-rose-500 dark:border-rose-500'
                  : 'border-amber-400 dark:border-amber-500'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-lg bg-slate-900 text-white dark:bg-indigo-600 px-2.5 py-1 text-xs font-black">
                    {activePreview.meta.paper === 'rw' ? 'Đọc & Viết' : 'Nghe'} • Part {activePreview.meta.partNumber} • Câu{' '}
                    {activePreview.meta.number}
                  </span>
                  {activePreview.status === 'correct' ? (
                    <span className="rounded-lg bg-emerald-100 text-emerald-800 border border-emerald-400 dark:bg-emerald-950 dark:text-emerald-200 px-2.5 py-0.5 text-xs font-black">
                      ✓ Trả lời ĐÚNG
                    </span>
                  ) : activePreview.status === 'wrong' ? (
                    <span className="rounded-lg bg-rose-100 text-rose-800 border border-rose-400 dark:bg-rose-950 dark:text-rose-200 px-2.5 py-0.5 text-xs font-black">
                      ✕ Trả lời SAI
                    </span>
                  ) : (
                    <span className="rounded-lg bg-amber-100 text-amber-900 border border-amber-400 dark:bg-amber-950 dark:text-amber-200 px-2.5 py-0.5 text-xs font-black">
                      ○ Chưa trả lời
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onStartReview({
                      testId: activePreview.meta.testId,
                      paper: activePreview.meta.paper,
                      partNumber: activePreview.meta.partNumber,
                      questionId: activePreview.meta.id,
                    })
                  }
                  className="tactile-btn px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-900 text-xs font-black inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Tới câu này</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <p className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                {activePreview.meta.promptPreview}
              </p>

              {/* Clear Side-by-Side Comparison: Your Pick vs Official Key */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div
                  className={`rounded-xl border-2 px-3.5 py-2.5 ${
                    activePreview.status === 'correct'
                      ? 'bg-emerald-50 border-emerald-400 text-emerald-950 dark:bg-emerald-950/40 dark:border-emerald-600 dark:text-emerald-100'
                      : activePreview.status === 'wrong'
                      ? 'bg-rose-50 border-rose-400 text-rose-950 dark:bg-rose-950/40 dark:border-rose-600 dark:text-rose-100'
                      : 'bg-amber-50 border-amber-300 text-amber-950 dark:bg-amber-950/40 dark:border-amber-700 dark:text-amber-100'
                  }`}
                >
                  <div className="text-[11px] font-black uppercase opacity-75">Bài làm của bạn</div>
                  <div className="font-mono-num text-sm sm:text-base font-black mt-0.5">
                    {activePreview.userAnswer || '(Bỏ trống)'}
                  </div>
                </div>

                <div className="rounded-xl border-2 border-emerald-500 bg-emerald-50 px-3.5 py-2.5 text-emerald-950 dark:bg-emerald-950/50 dark:text-emerald-100">
                  <div className="text-[11px] font-black uppercase text-emerald-700 dark:text-emerald-300">
                    ✓ Đáp án chuẩn
                  </div>
                  <div className="font-mono-num text-sm sm:text-base font-black mt-0.5">
                    {activePreview.meta.explanation.correctDisplay}
                  </div>
                </div>
              </div>

              {/* Concise Explanation & Memory Tip */}
              <div className="rounded-xl border-2 border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-slate-800/80 p-3 text-xs sm:text-sm space-y-1">
                <p className="font-semibold text-slate-800 dark:text-slate-100 leading-relaxed">
                  <strong>Giải thích:</strong> {activePreview.meta.explanation.explanationVi}
                </p>
                <p className="font-extrabold text-amber-800 dark:text-amber-300">
                  💡 Mẹo nhớ: {activePreview.meta.explanation.memoryTipVi}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* 5. MOS-INSPIRED ACTION FOOTER */}
        <div className="px-4 py-3.5 sm:px-6 bg-white dark:bg-slate-900 border-t-[3px] border-slate-300 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={onRetryExam}
            className="tactile-btn px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-800 hover:text-rose-700 border-slate-400 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600 text-xs sm:text-sm font-black inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Thi lại từ đầu</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const firstTarget = evaluated.find((e) => e.status === 'wrong') || evaluated[0];
              onStartReview(
                firstTarget
                  ? {
                      testId: firstTarget.meta.testId,
                      paper: firstTarget.meta.paper,
                      partNumber: firstTarget.meta.partNumber,
                      questionId: firstTarget.meta.id,
                    }
                  : undefined
              );
            }}
            className="tactile-btn px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white border-indigo-950 text-xs sm:text-sm font-black inline-flex items-center gap-2 cursor-pointer shadow-sm"
          >
            <Eye className="w-4 h-4" />
            <span>Xem lại chi tiết Đúng / Sai trên đề</span>
          </button>
        </div>
      </div>
    </div>
  );
}
