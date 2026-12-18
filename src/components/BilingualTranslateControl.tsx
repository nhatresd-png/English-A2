import { Languages, Loader2, Sparkles } from 'lucide-react';
import { trackStudentEvent } from '../services/sessionTracker';

export type BilingualAccent = 'indigo' | 'amber' | 'rose' | 'teal' | 'sky' | 'violet';

const BUTTON_THEMES: Record<BilingualAccent, { active: string; idle: string }> = {
  indigo: {
    active: 'bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-600 text-white border-indigo-900 shadow-md shadow-indigo-500/25',
    idle: 'bg-gradient-to-r from-indigo-50 to-violet-50 hover:from-indigo-100 hover:to-violet-100 text-indigo-800 border-indigo-300 dark:from-indigo-950/60 dark:to-violet-950/60 dark:text-indigo-200 dark:border-indigo-700',
  },
  amber: {
    active: 'bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 text-white border-amber-900 shadow-md shadow-amber-500/25',
    idle: 'bg-gradient-to-r from-amber-50 to-orange-50 hover:from-amber-100 hover:to-orange-100 text-amber-900 border-amber-300 dark:from-amber-950/60 dark:to-orange-950/60 dark:text-amber-200 dark:border-amber-700',
  },
  rose: {
    active: 'bg-gradient-to-r from-rose-600 via-pink-600 to-violet-600 text-white border-rose-900 shadow-md shadow-rose-500/25',
    idle: 'bg-gradient-to-r from-rose-50 to-pink-50 hover:from-rose-100 hover:to-pink-100 text-rose-800 border-rose-300 dark:from-rose-950/60 dark:to-pink-950/60 dark:text-rose-200 dark:border-rose-700',
  },
  teal: {
    active: 'bg-gradient-to-r from-teal-600 via-emerald-600 to-cyan-600 text-white border-teal-900 shadow-md shadow-teal-500/25',
    idle: 'bg-gradient-to-r from-teal-50 to-emerald-50 hover:from-teal-100 hover:to-emerald-100 text-teal-800 border-teal-300 dark:from-teal-950/60 dark:to-emerald-950/60 dark:text-teal-200 dark:border-teal-700',
  },
  sky: {
    active: 'bg-gradient-to-r from-sky-600 via-blue-600 to-indigo-600 text-white border-sky-900 shadow-md shadow-sky-500/25',
    idle: 'bg-gradient-to-r from-sky-50 to-indigo-50 hover:from-sky-100 hover:to-indigo-100 text-sky-800 border-sky-300 dark:from-sky-950/60 dark:to-indigo-950/60 dark:text-sky-200 dark:border-sky-700',
  },
  violet: {
    active: 'bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 text-white border-violet-900 shadow-md shadow-violet-500/25',
    idle: 'bg-gradient-to-r from-violet-50 to-fuchsia-50 hover:from-violet-100 hover:to-fuchsia-100 text-violet-800 border-violet-300 dark:from-violet-950/60 dark:to-fuchsia-950/60 dark:text-violet-200 dark:border-violet-700',
  },
};

export function BilingualTranslateButton({
  visible,
  loading,
  error,
  onToggle,
  accent = 'indigo',
  label = 'Dịch song ngữ',
}: {
  visible: boolean;
  loading: boolean;
  error?: string | null;
  onToggle: () => void;
  accent?: BilingualAccent;
  label?: string;
}) {
  const theme = BUTTON_THEMES[accent];
  return (
    <div className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={() => {
          if (!visible) trackStudentEvent('translate', `Bấm ${label}`, '', '');
          onToggle();
        }}
        disabled={loading}
        className={`tactile-btn px-3 py-1.5 rounded-xl text-xs font-black inline-flex items-center gap-1.5 cursor-pointer transition-all duration-200 disabled:opacity-75 ${
          visible ? theme.active : theme.idle
        }`}
      >
        {loading ? (
          <>
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Đang dịch chuẩn ngữ cảnh...</span>
          </>
        ) : visible ? (
          <>
            <Sparkles className="w-3.5 h-3.5" />
            <span>Đang hiện dịch Việt</span>
          </>
        ) : (
          <>
            <Languages className="w-3.5 h-3.5" />
            <span>{label}</span>
          </>
        )}
      </button>
      {visible && !loading && !error && (
        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
          ✨ AI chỉ gợi ý, quyết định là của ný !!
        </span>
      )}
      {error && <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400">{error}</span>}
    </div>
  );
}

const LINE_THEMES: Record<BilingualAccent, string> = {
  indigo: 'border-indigo-400 bg-indigo-50/75 text-indigo-950 dark:border-indigo-500 dark:bg-indigo-950/45 dark:text-indigo-200',
  amber: 'border-amber-400 bg-amber-50/80 text-amber-950 dark:border-amber-500 dark:bg-amber-950/40 dark:text-amber-200',
  rose: 'border-rose-400 bg-rose-50/75 text-rose-950 dark:border-rose-500 dark:bg-rose-950/40 dark:text-rose-200',
  teal: 'border-teal-400 bg-teal-50/75 text-teal-950 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-200',
  sky: 'border-sky-400 bg-sky-50/75 text-sky-950 dark:border-sky-500 dark:bg-sky-950/40 dark:text-sky-200',
  violet: 'border-violet-400 bg-violet-50/75 text-violet-950 dark:border-violet-500 dark:bg-violet-950/40 dark:text-violet-200',
};

export function BilingualSubLine({
  text,
  accent = 'indigo',
  compact = false,
}: {
  text?: string;
  accent?: BilingualAccent;
  compact?: boolean;
}) {
  if (!text) return null;
  return (
    <div
      className={`animate-reveal border-l-[3px] rounded-r-xl font-medium leading-relaxed ${LINE_THEMES[accent]} ${
        compact ? 'mt-1 px-2.5 py-1 text-xs' : 'mt-1.5 px-3 py-1.5 text-xs sm:text-sm'
      }`}
    >
      {text}
    </div>
  );
}
