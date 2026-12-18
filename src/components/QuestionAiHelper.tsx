import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Loader2,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { useAiEngine } from '../contexts/AiEngineContext';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import {
  askQuestionTutorVi,
  type ChatTurn,
  type QuestionTutorContext,
  type QuestionTutorReply,
  type RouterCallMeta,
} from '../services/aiRouter';
import {
  speakExaminerText,
  stopAllVoice,
  type VoicePlaybackResult,
} from '../services/voiceEngine';
import { AiVoiceWave } from './AiVoiceWave';

interface TutorTurnItem {
  id: string;
  questionVi: string;
  reply: QuestionTutorReply;
  modelMeta: RouterCallMeta;
  voiceMeta?: VoicePlaybackResult;
}

interface QuestionAiHelperProps {
  context: QuestionTutorContext;
  open: boolean;
  onClose: () => void;
  quickChips?: string[];
}

const DEFAULT_QUICK_CHIPS = [
  'Sao chọn đáp án này?',
  'Mẹo nhớ nhanh',
  'Dịch câu này',
];

function QuestionAiHelperBody({ context, onClose, quickChips }: Omit<QuestionAiHelperProps, 'open'>) {
  const { config, openSettings } = useAiEngine();

  const [input, setInput] = useState('');
  const [turns, setTurns] = useState<TutorTurnItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [liveVoice, setLiveVoice] = useState(true);
  const [speakingTurnId, setSpeakingTurnId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const liveVoiceRef = useRef(true);
  const loadingRef = useRef(false);
  const turnsRef = useRef<TutorTurnItem[]>([]);
  const configRef = useRef(config);
  const contextRef = useRef(context);
  const askRef = useRef<(rawQuestion: string, fromVoice?: boolean) => Promise<void>>(async () => undefined);

  useEffect(() => {
    turnsRef.current = turns;
    configRef.current = config;
    contextRef.current = context;
    loadingRef.current = loading;
  }, [turns, config, context, loading]);

  const speech = useSpeechRecognition({
    lang: 'vi-VN',
    continuous: true,
    silenceSubmitMs: 1350,
    onFinalEnd: (capturedVi) => {
      const clean = capturedVi.trim();
      if (!clean) return;
      if (!loadingRef.current) {
        void askRef.current(clean, true);
      }
    },
  });

  const { start: startMic, cancel: cancelMic, supported: speechSupported } = speech;

  const playVietnameseVoice = useCallback(async (textVi: string, turnId: string) => {
    setSpeakingTurnId(turnId);
    try {
      const meta = await speakExaminerText(
        textVi,
        configRef.current,
        (liveMeta) => {
          setTurns((prev) =>
            prev.map((t) => (t.id === turnId ? { ...t, voiceMeta: liveMeta } : t))
          );
        },
        { lang: 'vi' }
      );
      setTurns((prev) =>
        prev.map((t) => (t.id === turnId ? { ...t, voiceMeta: meta } : t))
      );
    } catch {
      // ignore playback interruption
    } finally {
      setSpeakingTurnId((cur) => (cur === turnId ? null : cur));
    }
  }, []);

  const handleAsk = useCallback(
    async (rawQuestion: string, fromVoice = false) => {
      const qText = rawQuestion.trim();
      if (!qText || loadingRef.current) return;

      cancelMic();
      stopAllVoice();
      setSpeakingTurnId(null);
      setErrorMsg(null);
      setInput('');
      loadingRef.current = true;
      setLoading(true);

      const history: ChatTurn[] = turnsRef.current.flatMap((t) => [
        { role: 'user' as const, content: t.questionVi },
        { role: 'assistant' as const, content: t.reply.answerVi },
      ]);

      try {
        const res = await askQuestionTutorVi(configRef.current, {
          context: contextRef.current,
          userQuestionVi: qText,
          history,
        });

        const turnId = `qa-${Date.now()}`;
        const newTurn: TutorTurnItem = {
          id: turnId,
          questionVi: qText,
          reply: res.data,
          modelMeta: res.meta,
        };
        setTurns((prev) => [...prev, newTurn]);
        loadingRef.current = false;
        setLoading(false);

        if (configRef.current.autoSpeak) {
          await playVietnameseVoice(res.data.spokenSummaryVi, turnId);
        }

        // Hands-free loop: after AI speaks the answer, auto-reopen mic if user was conversing by voice!
        if ((fromVoice || liveVoiceRef.current) && liveVoiceRef.current && speechSupported) {
          startMic();
        }
      } catch (err) {
        loadingRef.current = false;
        setLoading(false);
        setErrorMsg(
          err instanceof Error ? err.message : 'Không kết nối được AI — hãy kiểm tra cài đặt.'
        );
      }
    },
    [cancelMic, playVietnameseVoice, speechSupported, startMic]
  );

  useEffect(() => {
    askRef.current = handleAsk;
  }, [handleAsk]);

  // 1-Click UX: as soon as user clicks "Hỏi AI", auto-open Vietnamese microphone immediately!
  useEffect(() => {
    if (speechSupported) {
      liveVoiceRef.current = true;
      startMic();
    }
    return () => {
      liveVoiceRef.current = false;
      cancelMic();
      stopAllVoice();
    };
  }, [speechSupported, startMic, cancelMic]);

  const displayedInput = speech.listening && speech.combinedText ? speech.combinedText : input;
  const isAnySpeaking = Boolean(speakingTurnId);
  const ledCls = speech.listening
    ? 'led-listening'
    : loading
    ? 'led-thinking'
    : isAnySpeaking
    ? 'led-speaking'
    : '';
  const waveMode = speech.listening
    ? 'listening'
    : loading
    ? 'thinking'
    : isAnySpeaking
    ? 'speaking'
    : 'idle';

  return (
    <div className={`animate-reveal mt-3 led-border-shell ${ledCls} !rounded-[20px] !p-[2.5px]`}>
      <div className="rounded-[17.5px] bg-gradient-to-br from-white via-indigo-50/35 to-teal-50/45 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/45 p-3.5 space-y-2.5">
        {/* Top Row: Live AI LED Status + Quick Question Chips + Close */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-black border ${
                speech.listening
                  ? 'bg-rose-600 text-white border-rose-800'
                  : loading
                  ? 'bg-violet-600 text-white border-violet-800'
                  : isAnySpeaking
                  ? 'bg-emerald-600 text-white border-emerald-800'
                  : 'bg-slate-900 text-white border-slate-950 dark:bg-indigo-600 dark:border-indigo-800'
              }`}
            >
              <Sparkles className="w-3 h-3 text-amber-300" />
              <span>
                {speech.listening
                  ? 'Đang nghe bạn'
                  : loading
                  ? 'AI đang suy nghĩ'
                  : isAnySpeaking
                  ? 'AI đang giảng'
                  : 'Gia sư AI'}
              </span>
            </span>

            {(speech.listening || loading || isAnySpeaking) && (
              <div className="px-2 py-0.5 rounded-lg bg-slate-950/85 border border-white/10">
                <AiVoiceWave mode={waveMode} compact />
              </div>
            )}

            {(quickChips && quickChips.length > 0 ? quickChips : DEFAULT_QUICK_CHIPS).map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={loading}
                onClick={() => {
                  liveVoiceRef.current = false;
                  setLiveVoice(false);
                  void handleAsk(chip, false);
                }}
                className="px-2.5 py-1 rounded-lg border-2 border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-800 hover:bg-indigo-50 hover:border-indigo-400 dark:hover:bg-indigo-950/60 text-[11px] font-extrabold text-indigo-900 dark:text-indigo-200 cursor-pointer disabled:opacity-50 transition"
              >
                {chip}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              liveVoiceRef.current = false;
              cancelMic();
              stopAllVoice();
              onClose();
            }}
            aria-label="Đóng Hỏi AI"
            className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white dark:hover:bg-slate-800 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 1-Click Hands-Free Voice + Text Input Row */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              if (speech.listening || liveVoice) {
                liveVoiceRef.current = false;
                setLiveVoice(false);
                cancelMic();
              } else {
                stopAllVoice();
                setSpeakingTurnId(null);
                liveVoiceRef.current = true;
                setLiveVoice(true);
                startMic();
              }
            }}
            className={`relative tactile-btn h-9 px-3 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50 ${
              speech.listening
                ? 'bg-rose-600 text-white border-rose-900 shadow-[0_0_14px_rgba(244,63,94,0.55)]'
                : liveVoice
                ? 'bg-emerald-600 text-white border-emerald-900'
                : 'bg-teal-600 hover:bg-teal-700 text-white border-teal-900'
            }`}
            title={speech.listening ? 'Đang trò chuyện rảnh tay — bấm để tắt Mic' : 'Bật trò chuyện giọng nói rảnh tay'}
          >
            {speech.listening && (
              <span className="voice-ripple-ring absolute inset-0 rounded-xl border-2 border-rose-400 pointer-events-none" />
            )}
            {speech.listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            <span>{speech.listening ? 'Đang nghe...' : 'Nói'}</span>
          </button>

          <input
            type="text"
            value={displayedInput}
            onChange={(e) => {
              if (speech.listening) {
                liveVoiceRef.current = false;
                setLiveVoice(false);
                cancelMic();
              }
              setInput(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleAsk(displayedInput, false);
              }
            }}
            placeholder={
              speech.listening
                ? 'Nói câu hỏi tiếng Việt luôn — dứt câu AI tự trả lời!'
                : 'Hoặc gõ câu hỏi tiếng Việt...'
            }
            className="flex-1 min-w-0 h-9 rounded-xl border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs sm:text-sm font-medium text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
          />

          <button
            type="button"
            aria-label="Gửi câu hỏi cho AI"
            disabled={!displayedInput.trim() || loading}
            onClick={() => void handleAsk(displayedInput, false)}
            className="tactile-btn h-9 px-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white border-indigo-900 text-xs font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-45"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">Hỏi</span>
          </button>
        </div>

        {(errorMsg || speech.errorVi) && (
          <div className="rounded-xl border-2 border-rose-300 bg-rose-50 dark:bg-rose-950/50 dark:border-rose-800 px-3 py-1.5 text-xs font-semibold text-rose-800 dark:text-rose-200 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              {errorMsg || speech.errorVi}
            </span>
            <button type="button" onClick={openSettings} className="underline font-bold shrink-0 cursor-pointer">
              Cài đặt
            </button>
          </div>
        )}

        {loading && (
          <div className="rounded-xl border-2 border-violet-300 dark:border-violet-700 bg-gradient-to-r from-indigo-950 via-violet-950 to-slate-900 text-white px-3.5 py-2.5 flex items-center justify-between gap-3 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-extrabold">
              <Loader2 className="w-4 h-4 animate-spin text-amber-300" />
              <span>Gia sư AI đang phân tích câu hỏi &amp; chuẩn bị giọng đọc...</span>
            </div>
            <AiVoiceWave mode="thinking" compact />
          </div>
        )}

        {turns.length > 0 && (
          <div className="space-y-2.5 max-h-72 overflow-y-auto overflow-x-hidden">
            {turns.map((turn) => {
              const isThisSpeaking = speakingTurnId === turn.id;
              return (
                <div
                  key={turn.id}
                  className={`animate-pop ai-answer-glow rounded-xl border-2 p-3.5 space-y-2 min-w-0 transition ${
                    isThisSpeaking
                      ? 'border-emerald-400 bg-gradient-to-br from-emerald-50/90 via-white to-cyan-50/70 dark:from-emerald-950/45 dark:via-slate-900 dark:to-cyan-950/40 shadow-[0_0_18px_rgba(16,185,129,0.28)]'
                      : 'border-indigo-200 dark:border-indigo-800/80 bg-white dark:bg-slate-800/95'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="text-[11px] font-extrabold text-indigo-700 dark:text-indigo-300">
                        Bạn hỏi: “{turn.questionVi}”
                      </div>
                      <p className="break-words text-xs sm:text-sm font-semibold leading-relaxed text-slate-900 dark:text-slate-100">
                        {turn.reply.answerVi}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (isThisSpeaking) {
                          stopAllVoice();
                          setSpeakingTurnId(null);
                          if (liveVoiceRef.current && speechSupported) startMic();
                        } else {
                          cancelMic();
                          void playVietnameseVoice(turn.reply.spokenSummaryVi, turn.id);
                        }
                      }}
                      className={`tactile-btn px-2.5 py-1 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer ${
                        isThisSpeaking
                          ? 'bg-rose-600 text-white border-rose-900'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-900'
                      }`}
                    >
                      {isThisSpeaking ? (
                        <>
                          <Square className="w-2.5 h-2.5 fill-current" />
                          <span>Dừng</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>Nghe</span>
                        </>
                      )}
                    </button>
                  </div>

                  {turn.reply.quickRuleVi && (
                    <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/45 px-3 py-1.5 text-xs font-extrabold text-amber-950 dark:text-amber-200">
                      💡 {turn.reply.quickRuleVi}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <div className="pt-0.5 text-[11px] font-bold text-indigo-700/85 dark:text-indigo-300/85 text-center">
          ✨ AI &amp; giọng đọc chỉ gợi ý tham khảo — quyết định là của ný !!
        </div>
      </div>
    </div>
  );
}

export function QuestionAiHelper({ context, open, onClose, quickChips }: QuestionAiHelperProps) {
  if (!open) return null;
  return <QuestionAiHelperBody context={context} onClose={onClose} quickChips={quickChips} />;
}
