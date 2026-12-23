import { useState, type FormEvent } from 'react';
import { ArrowRight, GraduationCap, Loader2, UserRound } from 'lucide-react';
import { trackFailedNameAttempt } from '../services/sessionTracker';
import { validateVietnameseName } from '../utils/validateVietnameseName';

interface NameEntryModalProps {
  open: boolean;
  initialName?: string;
  isRename?: boolean;
  onSubmitName: (name: string) => Promise<void>;
  onCancel?: () => void;
}

export function NameEntryModal({
  open,
  initialName = '',
  isRename = false,
  onSubmitName,
  onCancel,
}: NameEntryModalProps) {
  const [name, setName] = useState(initialName);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const check = validateVietnameseName(name);
    if (!check.valid) {
      const errMsg = check.error || 'Vui lòng nhập tên của bạn nhé!';
      setError(errMsg);
      trackFailedNameAttempt(name.trim() || '(trống)', errMsg);
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onSubmitName(check.normalized);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể bắt đầu phiên học, thử lại nhé!');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0e1e33] border border-sky-200 dark:border-sky-800 shadow-2xl overflow-hidden">
        {/* Header banner */}
        <div className="bg-gradient-to-br from-sky-600 via-blue-700 to-cyan-700 px-6 py-5 text-white border-b border-sky-500/30">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold tracking-tight">
                {isRename ? 'Đổi tên phiên học' : 'Chào mừng đến EnglishA2 Studio'}
              </h2>
              <p className="text-xs font-medium text-sky-100">
                Nhập tên để mở không gian ôn tập riêng của bạn
              </p>
            </div>
          </div>
        </div>

        {/* Form body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="ket6-student-name"
              className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-sky-200/80 flex items-center gap-1.5"
            >
              <UserRound className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span>Tên của bạn</span>
            </label>
            <input
              id="ket6-student-name"
              type="text"
              autoFocus
              maxLength={50}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Nhập tên của bạn..."
              className="w-full px-4 py-3 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/40 dark:bg-sky-950/50 text-slate-900 dark:text-white font-semibold text-sm focus:outline-none focus:border-sky-600 dark:focus:border-sky-400 focus:ring-2 focus:ring-sky-500/20 transition"
            />
            {error && <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{error}</p>}
          </div>

          <div className="flex items-center gap-2 pt-1">
            {isRename && onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="px-4 py-3 rounded-xl border border-sky-200 dark:border-sky-800 text-slate-700 dark:text-sky-100 font-semibold text-xs hover:bg-sky-50 dark:hover:bg-sky-900/40 cursor-pointer"
              >
                Hủy
              </button>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="tactile-btn flex-1 py-3 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 border-sky-600 dark:border-sky-400 font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Đang vào học...</span>
                </>
              ) : (
                <>
                  <span>{isRename ? 'Lưu tên mới' : 'Bắt đầu ôn tập ngay'}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
