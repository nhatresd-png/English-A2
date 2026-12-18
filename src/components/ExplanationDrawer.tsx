import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSearch,
  Lightbulb,
  Mic,
} from 'lucide-react';
import type { QuestionExplanation } from '../types/exam';
import { trackStudentEvent } from '../services/sessionTracker';
import { QuestionAiHelper } from './QuestionAiHelper';

export interface DrawerAiContext {
  stemEn: string;
  optionsText?: string;
  passageSnippet?: string;
}

interface ExplanationDrawerProps {
  explanation: QuestionExplanation;
  questionLabel?: string;
  forceOpen?: boolean;
  onJumpToPaper?: (bookPage: number) => void;
  aiContext?: DrawerAiContext;
}

export function ExplanationDrawer({
  explanation,
  questionLabel,
  forceOpen = false,
  onJumpToPaper,
  aiContext,
}: ExplanationDrawerProps) {
  const [open, setOpen] = useState(forceOpen);
  const [aiOpen, setAiOpen] = useState(false);

  useEffect(() => {
    setOpen(forceOpen);
  }, [forceOpen]);

  const isExpanded = open;

  return (
    <div className="mt-3">
      {/* Clean 2-Button Action Row */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            if (!isExpanded) {
              trackStudentEvent('study_tip', 'Xem Lời giải & Mẹo', questionLabel || '', '');
            }
            setOpen((v) => !v);
          }}
          className={`tactile-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-extrabold cursor-pointer ${
            isExpanded
              ? 'bg-indigo-600 text-white border-indigo-900'
              : 'bg-indigo-50 text-indigo-800 border-indigo-300 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-700'
          }`}
        >
          <span>{isExpanded ? 'Ẩn lời giải' : 'Lời giải & Mẹo'}</span>
          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>

        {aiContext && (
          <button
            type="button"
            onClick={() => setAiOpen((v) => !v)}
            className={`tactile-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-extrabold cursor-pointer ${
              aiOpen
                ? 'bg-teal-600 text-white border-teal-900'
                : 'bg-teal-50 text-teal-800 border-teal-300 hover:bg-teal-100 dark:bg-teal-950/60 dark:text-teal-200 dark:border-teal-700'
            }`}
            title="Bấm 1 lần để hỏi AI bằng giọng nói tiếng Việt"
          >
            <Bot className="w-3.5 h-3.5 shrink-0" />
            <span>Hỏi AI</span>
            <Mic className="w-3 h-3 shrink-0 opacity-85" />
          </button>
        )}
      </div>

      {aiContext && (
        <QuestionAiHelper
          open={aiOpen}
          onClose={() => setAiOpen(false)}
          context={{
            questionLabel: questionLabel || `Tr. ${explanation.bookPage}`,
            stemEn: aiContext.stemEn,
            optionsText: aiContext.optionsText,
            passageSnippet: aiContext.passageSnippet,
            correctAnswer: explanation.correctDisplay,
            evidenceEn: explanation.evidenceEn,
            explanationVi: explanation.explanationVi,
            memoryTipVi: explanation.memoryTipVi,
          }}
        />
      )}

      {/* Bold-Bordered, Clean Official Explanation Card */}
      {isExpanded && (
        <div className="animate-reveal mt-3 rounded-2xl border-2 border-indigo-300 dark:border-indigo-700 bg-gradient-to-br from-indigo-50/70 via-white to-slate-50 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/40 p-4 space-y-2.5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 border-2 border-emerald-800 px-3 py-1 text-xs font-black text-white">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Đáp án chuẩn: {explanation.correctDisplay}
            </span>
            {onJumpToPaper && (
              <button
                type="button"
                onClick={() => onJumpToPaper(explanation.bookPage)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-700 hover:border-rose-400 hover:text-rose-600 dark:text-slate-200 cursor-pointer"
              >
                <FileSearch className="w-3.5 h-3.5" />
                Đề gốc tr.{explanation.bookPage}
              </button>
            )}
          </div>

          <div className="text-xs sm:text-sm leading-relaxed text-slate-800 dark:text-slate-100 space-y-1">
            <p className="font-medium">{explanation.explanationVi}</p>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              <span className="font-bold italic text-indigo-900 dark:text-indigo-200">“{explanation.evidenceEn}”</span>{' '}
              → {explanation.evidenceVi}
            </p>
          </div>

          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border-2 border-amber-300 dark:border-amber-700 px-3 py-2 flex items-start gap-2 text-xs font-extrabold text-amber-950 dark:text-amber-100">
            <Lightbulb className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <span>{explanation.memoryTipVi}</span>
          </div>

          {explanation.trapWarningVi && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border-2 border-rose-300 dark:border-rose-700 px-3 py-2 text-xs font-bold text-rose-900 dark:text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{explanation.trapWarningVi}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
