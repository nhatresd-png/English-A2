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
      const errMsg = check.error || 'Bạn có trong danh sách thi đâu mà vô chơi :))) Khai thật đê!';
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border-[3px] border-indigo-600 dark:border-indigo-500 shadow-2xl overflow-hidden">
        {/* Header banner */}
        <div className="bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 px-6 py-5 text-white">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/15 border-2 border-white/30 flex items-center justify-center shrink-0">
              <GraduationCap className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-black tracking-tight">
                {isRename ? 'Đổi tên phiên học' : 'Chào mừng đến ÔnTADR!'}
              </h2>
              <p className="text-xs font-semibold text-indigo-100">
                Nhập tên của bạn để hệ thống lưu lại tiến độ ôn tập nhé
              </p>
            </div>
          </div>
        </div>

        {/* Form body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="ket6-student-name"
              className="text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 flex items-center gap-1.5"
            >
              <UserRound className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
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
              placeholder="Ví dụ: Minh Thư, Minh Trí..."
              className="w-full px-4 py-3 rounded-2xl border-2 border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold text-sm focus:outline-none focus:border-indigo-600 dark:focus:border-indigo-400"
            />
            {error && <p className="text-xs font-bold text-rose-600 dark:text-rose-400">{error}</p>}
          </div>

          <div className="flex items-center gap-2 pt-1">
            {isRename && onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="px-4 py-3 rounded-2xl border-2 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 font-extrabold text-xs hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Hủy
              </button>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="tactile-btn flex-1 py-3 px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-900 font-black text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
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
