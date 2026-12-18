import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AudioLines,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  History,
  Languages,
  Laptop,
  Lightbulb,
  Loader2,
  Mic,
  MicOff,
  MoreHorizontal,
  PhoneCall,
  PhoneOff,
  RotateCcw,
  Send,
  Settings2,
  Shuffle,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  SPEAKING_PART1_TOPICS,
  SPEAKING_PART2_ALL_PAIRS,
  type SpeakingPart1Topic,
  type SpeakingPart2Pair,
} from '../data/speakingBank';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import {
  evaluateSpeakingTurn,
  generateSessionSummary,
  type A2SessionSummary,
  type A2TurnEvaluation,
  type ChatTurn,
  type RouterCallMeta,
} from '../services/aiRouter';
import { type SpeakingEngineConfig } from '../services/config';
import {
  speakExaminerText,
  stopAllVoice,
  unlockAudioForMobile,
  type VoicePlaybackResult,
} from '../services/voiceEngine';
import { AiVoiceWave } from './AiVoiceWave';

const AiExaminer3D = lazy(() =>
  import('./AiExaminer3D').then((m) => ({ default: m.AiExaminer3D }))
);

type ArenaMode = 'part1' | 'part2_ask' | 'part2_answer';

interface QueueStep {
  promptEn: string;
  hintVi: string;
  templateEn: string;
  sampleEn: string;
  sampleVi?: string;
  refQuestionEn?: string;
  refAnswerEn?: string;
  refTipVi?: string;
}

interface ArenaMessage {
  id: string;
  role: 'examiner' | 'student';
  textEn: string;
  textVi?: string;
  evaluation?: A2TurnEvaluation;
  modelMeta?: RouterCallMeta;
  voiceMeta?: VoicePlaybackResult;
  promptRef?: string;
}

interface SpeakingLiveArenaProps {
  config: SpeakingEngineConfig;
  onUpdateConfig: (next: SpeakingEngineConfig) => void;
  onOpenSettings: () => void;
}

function buildRandomPart1Queue(): QueueStep[] {
  return SPEAKING_PART1_TOPICS.map((t) => {
    const pick = t.questions[Math.floor(Math.random() * t.questions.length)];
    return {
      promptEn: pick.questionEn,
      hintVi: pick.questionVi,
      templateEn: pick.templateEn,
      sampleEn: pick.sampleAnswerEn,
      sampleVi: pick.sampleVi,
      refQuestionEn: pick.questionEn,
      refAnswerEn: pick.sampleAnswerEn,
      refTipVi: pick.tipVi,
    };
  });
}

export function SpeakingLiveArena({
  config,
  onUpdateConfig,
  onOpenSettings,
}: SpeakingLiveArenaProps) {
  const [mode, setMode] = useState<ArenaMode>('part1');
  const [selectedTopicId, setSelectedTopicId] = useState<string>('topic-1');
  const [selectedPairId, setSelectedPairId] = useState<string>(SPEAKING_PART2_ALL_PAIRS[0].id);

  // Clean lobby & call drawer toggles (smart defaults: keep face unobstructed!)
  const [showLobbyPreview, setShowLobbyPreview] = useState(false);
  const [showSubtitlesVi, setShowSubtitlesVi] = useState(true);
  const [showPart2Drawer, setShowPart2Drawer] = useState(false);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [feedbackExpanded, setFeedbackExpanded] = useState(false);

  // Full-screen video call state
  const [sessionActive, setSessionActive] = useState(false);
  const [liveVoice, setLiveVoice] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [queue, setQueue] = useState<QueueStep[]>([]);
  const [messages, setMessages] = useState<ArenaMessage[]>([]);
  const [manualInput, setManualInput] = useState('');

  const [isEvaluating, setIsEvaluating] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [ready3D, setReady3D] = useState(false);
  const [failed3D, setFailed3D] = useState(false);

  const [summary, setSummary] = useState<A2SessionSummary | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);

  const handle3DReady = useCallback(() => setReady3D(true), []);
  const handle3DError = useCallback(() => setFailed3D(true), []);

  const currentPair: SpeakingPart2Pair = useMemo(
    () => SPEAKING_PART2_ALL_PAIRS.find((p) => p.id === selectedPairId) || SPEAKING_PART2_ALL_PAIRS[0],
    [selectedPairId]
  );

  const activePart1Topic: SpeakingPart1Topic | null = useMemo(
    () => SPEAKING_PART1_TOPICS.find((t) => t.id === selectedTopicId) || null,
    [selectedTopicId]
  );

  // Refs keep live hands-free callbacks fresh without stale closures
  const liveVoiceRef = useRef(false);
  const sessionActiveRef = useRef(false);
  const isEvaluatingRef = useRef(false);
  const modeRef = useRef(mode);
  const stepIndexRef = useRef(stepIndex);
  const queueRef = useRef(queue);
  const messagesRef = useRef(messages);
  const currentPairRef = useRef(currentPair);
  const configRef = useRef(config);
  const submitAnswerRef = useRef<(rawText: string) => Promise<void>>(async () => undefined);

  useEffect(() => {
    modeRef.current = mode;
    stepIndexRef.current = stepIndex;
    queueRef.current = queue;
    messagesRef.current = messages;
    currentPairRef.current = currentPair;
    configRef.current = config;
    sessionActiveRef.current = sessionActive;
    isEvaluatingRef.current = isEvaluating;
  }, [mode, stepIndex, queue, messages, currentPair, config, sessionActive, isEvaluating]);

  // Lock body scroll when full-screen video call is open
  useEffect(() => {
    if (!sessionActive) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [sessionActive]);

  const speech = useSpeechRecognition({
    lang: 'en-US',
    continuous: true,
    silenceSubmitMs: 1450,
    autoRestartOnNoSpeech: true,
    onFinalEnd: (capturedEn) => {
      const clean = capturedEn.trim();
      if (!clean) return;
      if (liveVoiceRef.current && sessionActiveRef.current && !isEvaluatingRef.current) {
        void submitAnswerRef.current(clean);
      } else {
        setManualInput(clean);
      }
    },
  });

  const { start: startMic, cancel: cancelMic, clear: clearMic, commitNow: commitMicNow } = speech;
  const micDelayTimerRef = useRef<number | null>(null);

  const scheduleStartMic = useCallback(
    (delayMs = 220) => {
      if (micDelayTimerRef.current !== null) {
        window.clearTimeout(micDelayTimerRef.current);
      }
      micDelayTimerRef.current = window.setTimeout(() => {
        micDelayTimerRef.current = null;
        if (liveVoiceRef.current && sessionActiveRef.current && !isEvaluatingRef.current) {
          startMic();
        }
      }, delayMs);
    },
    [startMic]
  );

  useEffect(
    () => () => {
      liveVoiceRef.current = false;
      if (micDelayTimerRef.current !== null) {
        window.clearTimeout(micDelayTimerRef.current);
      }
      stopAllVoice();
    },
    []
  );

  const displayedInput = speech.listening && speech.combinedText ? speech.combinedText : manualInput;

  const speakText = useCallback(async (textEn: string, attachToMessageId?: string) => {
    const cfg = configRef.current;
    setIsSpeaking(true);
    try {
      const meta = await speakExaminerText(textEn, cfg, (liveMeta) => {
        if (attachToMessageId) {
          setMessages((prev) =>
            prev.map((m) => (m.id === attachToMessageId ? { ...m, voiceMeta: liveMeta } : m))
          );
        }
      });
      if (attachToMessageId) {
        setMessages((prev) =>
          prev.map((m) => (m.id === attachToMessageId ? { ...m, voiceMeta: meta } : m))
        );
      }
    } catch {
      // ignore playback interruption
    } finally {
      setIsSpeaking(false);
    }
  }, []);

  const runSummaryFromMessages = useCallback(async (msgs: ArenaMessage[]) => {
    const scoredTurns = msgs
      .filter((m) => m.role === 'examiner' && m.evaluation)
      .map((m, idx) => {
        const stu = msgs.filter((x) => x.role === 'student')[idx];
        return {
          prompt: m.promptRef || `Question ${idx + 1}`,
          answer: stu?.textEn || '',
          score: m.evaluation!.score,
        };
      });

    if (scoredTurns.length === 0) return;
    setLoadingSummary(true);
    setErrorBanner(null);
    try {
      const res = await generateSessionSummary(configRef.current, scoredTurns);
      setSummary(res.data);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Lỗi tạo phiếu điểm.');
    } finally {
      setLoadingSummary(false);
    }
  }, []);

  const stopLiveConversation = useCallback(() => {
    liveVoiceRef.current = false;
    setLiveVoice(false);
    if (micDelayTimerRef.current !== null) {
      window.clearTimeout(micDelayTimerRef.current);
      micDelayTimerRef.current = null;
    }
    cancelMic();
    stopAllVoice();
    setIsSpeaking(false);
  }, [cancelMic]);

  const endCallSession = useCallback(() => {
    stopLiveConversation();
    setSessionActive(false);
    setShowHistoryDrawer(false);
    setShowHint(false);
    setErrorBanner(null);
  }, [stopLiveConversation]);

  const submitAnswer = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || isEvaluatingRef.current || !sessionActiveRef.current) return;

      cancelMic();
      stopAllVoice();
      setIsSpeaking(false);
      setErrorBanner(null);
      setFeedbackExpanded(false);

      const curStep = stepIndexRef.current;
      const curQueue = queueRef.current;
      const curMsgs = messagesRef.current;
      const curMode = modeRef.current;
      const curPair = currentPairRef.current;
      const cfg = configRef.current;

      const currentItem = curQueue[curStep];
      const nextItem = curQueue[curStep + 1] || null;
      const studentMsgId = `st-${curStep}-${Date.now()}`;

      const historyForApi: ChatTurn[] = curMsgs.map((m) => ({
        role: m.role === 'examiner' ? 'assistant' : 'user',
        content: m.textEn,
      }));

      const nextStudentMsg: ArenaMessage = {
        id: studentMsgId,
        role: 'student',
        textEn: text,
        promptRef: currentItem?.promptEn,
      };
      const msgsWithStudent = [...curMsgs, nextStudentMsg];
      messagesRef.current = msgsWithStudent;
      setMessages(msgsWithStudent);
      setManualInput('');
      clearMic();
      setShowHint(false);
      isEvaluatingRef.current = true;
      setIsEvaluating(true);

      try {
        const res = await evaluateSpeakingTurn(cfg, {
          mode: curMode,
          currentPromptEn: currentItem?.promptEn || '',
          nextPromptEn: curMode === 'part2_ask' ? null : nextItem?.promptEn || null,
          cardPair: curMode === 'part1' ? undefined : curPair,
          userSpeech: text,
          history: historyForApi,
          reference: currentItem
            ? {
                questionEn: currentItem.refQuestionEn,
                answerEn: currentItem.refAnswerEn,
                tipVi: currentItem.refTipVi,
              }
            : undefined,
        });

        const replyId = `ex-${curStep + 1}-${Date.now()}`;
        const nextStep = curStep + 1;
        const followUpCue =
          curMode === 'part2_ask' && nextItem
            ? ` (Tiếp: hỏi ♦ ${nextItem.promptEn})`
            : '';

        const replyMsg: ArenaMessage = {
          id: replyId,
          role: 'examiner',
          textEn: res.data.examinerReplyEn,
          textVi: `${res.data.examinerReplyVi}${followUpCue}`,
          evaluation: res.data,
          modelMeta: res.meta,
          promptRef: currentItem?.promptEn,
        };

        const updatedMsgs = [...messagesRef.current, replyMsg];
        messagesRef.current = updatedMsgs;
        stepIndexRef.current = nextStep;
        setMessages(updatedMsgs);
        setStepIndex(nextStep);
        isEvaluatingRef.current = false;
        setIsEvaluating(false);

        if (cfg.autoSpeak) {
          await speakText(res.data.examinerReplyEn, replyId);
        }

        const finishedAll = nextStep >= curQueue.length;
        if (finishedAll) {
          liveVoiceRef.current = false;
          setLiveVoice(false);
          void runSummaryFromMessages(updatedMsgs);
        } else if (liveVoiceRef.current && sessionActiveRef.current) {
          scheduleStartMic(220);
        }
      } catch (err) {
        isEvaluatingRef.current = false;
        setIsEvaluating(false);
        setErrorBanner(
          err instanceof Error ? err.message : 'Không kết nối được AI — thử lại nhé.'
        );
      }
    },
    [cancelMic, clearMic, speakText, scheduleStartMic, runSummaryFromMessages]
  );

  useEffect(() => {
    submitAnswerRef.current = submitAnswer;
  }, [submitAnswer]);

  const startSession = async (enableHandsFree = true) => {
    stopAllVoice();
    // CRITICAL: Unlock iOS Safari / Android Chrome audio AFTER stopAllVoice() synchronously on tap!
    unlockAudioForMobile();
    cancelMic();
    clearMic();
    setManualInput('');
    setErrorBanner(null);
    setSummary(null);
    setShowHint(false);
    setShowHistoryDrawer(false);
    setShowMoreMenu(false);
    setFeedbackExpanded(false);
    setShowPart2Drawer(false);
    setStepIndex(0);
    stepIndexRef.current = 0;

    let builtQueue: QueueStep[] = [];
    let openingEn = '';
    let openingVi = '';

    if (mode === 'part1') {
      if (selectedTopicId === 'random-5') {
        builtQueue = buildRandomPart1Queue();
      } else {
        const topic = SPEAKING_PART1_TOPICS.find((t) => t.id === selectedTopicId) || SPEAKING_PART1_TOPICS[0];
        builtQueue = topic.questions.map((q) => ({
          promptEn: q.questionEn,
          hintVi: q.questionVi,
          templateEn: q.templateEn,
          sampleEn: q.sampleAnswerEn,
          sampleVi: q.sampleVi,
          refQuestionEn: q.questionEn,
          refAnswerEn: q.sampleAnswerEn,
          refTipVi: q.tipVi,
        }));
      }
      openingEn = `Hello! I'm Emma. ${builtQueue[0].promptEn}`;
      openingVi = `Chào bạn! ${builtQueue[0].hintVi}`;
    } else if (mode === 'part2_ask') {
      builtQueue = currentPair.qaList.map((qa) => ({
        promptEn: qa.promptBullet,
        hintVi: `${qa.promptVi} — ${qa.questionVi}`,
        templateEn: qa.questionEn,
        sampleEn: qa.questionEn,
        sampleVi: qa.questionVi,
        refQuestionEn: qa.questionEn,
        refAnswerEn: qa.answerEn,
        refTipVi: qa.tipVi,
      }));
      openingEn = `I have card ${currentPair.infoCardCode}. Please ask me your first question!`;
      openingVi = `Mình cầm thẻ ${currentPair.infoCardCode}. Bạn hỏi ý #1 (${builtQueue[0].promptEn}) nhé!`;
    } else {
      builtQueue = currentPair.qaList.map((qa) => ({
        promptEn: qa.questionEn,
        hintVi: qa.questionVi,
        templateEn: qa.answerEn,
        sampleEn: qa.answerEn,
        sampleVi: qa.answerVi,
        refQuestionEn: qa.questionEn,
        refAnswerEn: qa.answerEn,
        refTipVi: qa.tipVi,
      }));
      openingEn = `Look at card ${currentPair.infoCardCode}. ${builtQueue[0].promptEn}`;
      openingVi = `Nhìn thẻ ${currentPair.infoCardCode} và trả lời: ${builtQueue[0].hintVi}`;
    }

    const firstMsg: ArenaMessage = {
      id: `ex-0-${Date.now()}`,
      role: 'examiner',
      textEn: openingEn,
      textVi: openingVi,
      promptRef: builtQueue[0].promptEn,
    };

    queueRef.current = builtQueue;
    messagesRef.current = [firstMsg];
    sessionActiveRef.current = true;
    const handsFree = enableHandsFree && speech.supported;
    liveVoiceRef.current = handsFree;

    setQueue(builtQueue);
    setMessages([firstMsg]);
    setSessionActive(true);
    setLiveVoice(handsFree);

    if (config.autoSpeak) {
      await speakText(openingEn, firstMsg.id);
    }

    if (liveVoiceRef.current && sessionActiveRef.current) {
      scheduleStartMic(220);
    }
  };

  const scoredCount = messages.filter((m) => m.evaluation).length;
  const avgScore =
    scoredCount > 0
      ? (messages.reduce((sum, m) => sum + (m.evaluation?.score || 0), 0) / scoredCount).toFixed(1)
      : null;
  const currentStepItem = queue[stepIndex];
  const isQueueDone = sessionActive && stepIndex >= queue.length && queue.length > 0;
  const latestExaminerMsg = [...messages].reverse().find((m) => m.role === 'examiner') || null;
  const waveMode = speech.listening
    ? 'listening'
    : isSpeaking
    ? 'speaking'
    : isEvaluating
    ? 'thinking'
    : 'idle';

  return (
    <div className="space-y-4">
      {/* ==================== 1. CLEAN, MINIMAL LOBBY ==================== */}
      <div className="tactile-card p-4 sm:p-5 border-violet-400 dark:border-violet-700 space-y-4">
        {/* 3 Simple Mode Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {(
            [
              { id: 'part1', title: 'Part 1 · Giới thiệu bản thân', sub: '5 chủ đề quen thuộc' },
              { id: 'part2_ask', title: 'Part 2 · Tập đặt câu hỏi', sub: 'Cầm thẻ B/D hỏi AI' },
              { id: 'part2_answer', title: 'Part 2 · Tập trả lời thẻ', sub: 'Cầm thẻ A/C trả lời AI' },
            ] as const
          ).map((m) => {
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setMode(m.id);
                  setShowLobbyPreview(false);
                }}
                className={`rounded-2xl p-3 text-left border-2 border-b-4 transition cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white border-indigo-950 shadow-xs'
                    : 'bg-slate-50 text-slate-800 border-slate-300 hover:border-violet-400 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600'
                }`}
              >
                <div className="text-xs sm:text-sm font-black">{m.title}</div>
                <div className={`text-[11px] font-semibold mt-0.5 ${active ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'}`}>
                  {m.sub}
                </div>
              </button>
            );
          })}
        </div>

        {/* Topic / Card Pills */}
        <div className="flex flex-wrap gap-1.5 pt-2 border-t-2 border-slate-200 dark:border-slate-700">
          {mode === 'part1' ? (
            <>
              <button
                type="button"
                onClick={() => setSelectedTopicId('random-5')}
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 border-2 cursor-pointer transition ${
                  selectedTopicId === 'random-5'
                    ? 'bg-slate-900 text-white border-slate-950 dark:bg-indigo-600 dark:border-indigo-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:border-indigo-400 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600'
                }`}
              >
                <Shuffle className="w-3.5 h-3.5" />
                Ngẫu nhiên 5 câu
              </button>
              {SPEAKING_PART1_TOPICS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedTopicId(t.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border-2 cursor-pointer transition ${
                    selectedTopicId === t.id
                      ? 'bg-indigo-600 text-white border-indigo-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:border-indigo-400 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600'
                  }`}
                >
                  {t.shortLabelVi}
                </button>
              ))}
            </>
          ) : (
            SPEAKING_PART2_ALL_PAIRS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedPairId(p.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border-2 cursor-pointer transition ${
                  selectedPairId === p.id
                    ? 'bg-violet-600 text-white border-violet-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:border-violet-400 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600'
                }`}
              >
                {p.shortLabelVi}
              </button>
            ))
          )}
        </div>

        {/* Clean Single Launch Hero Row */}
        <div className="led-border-shell !rounded-2xl !p-[2.5px]">
          <div className="rounded-[13.5px] bg-gradient-to-r from-slate-950 via-indigo-950 to-violet-950 text-white p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-5">
            <div className="space-y-1.5 text-center sm:text-left">
              <div className="text-xs font-extrabold text-cyan-300 uppercase tracking-wider">
                Video Call Toàn Màn Hình • Giám khảo 3D Ms. Emma
              </div>
              <h3 className="text-lg sm:text-xl font-black">
                {mode === 'part1'
                  ? activePart1Topic
                    ? activePart1Topic.titleVi
                    : 'Thi thử ngẫu nhiên 5 câu Part 1'
                  : currentPair.topicVi}
              </h3>
              <p className="text-xs text-indigo-200 font-medium">
                Bấm 1 chạm để mở toàn màn hình, nói chuyện trực tiếp như thi thật.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowLobbyPreview((v) => !v)}
                className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Languages className="w-4 h-4 text-cyan-300" />
                <span>{showLobbyPreview ? 'Ẩn xem trước' : 'Xem câu & dịch'}</span>
              </button>

              <button
                type="button"
                onClick={() => void startSession(true)}
                className="tactile-btn px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-800 text-xs sm:text-sm font-black inline-flex items-center gap-2 cursor-pointer shadow-lg"
              >
                <PhoneCall className="w-4 h-4" />
                <span>Gọi Giám khảo ngay</span>
              </button>
            </div>
          </div>
        </div>

        {/* Optional Collapsible Bilingual Preview */}
        {showLobbyPreview && (
          <div className="animate-reveal rounded-2xl border-2 border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-slate-900/70 p-3.5 space-y-2">
            {mode === 'part1' && activePart1Topic ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {activePart1Topic.questions.map((q) => (
                  <div key={q.id} className="rounded-xl border border-indigo-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2.5 text-xs space-y-0.5">
                    <div className="font-extrabold text-slate-900 dark:text-white">
                      {q.number}. {q.questionEn}
                    </div>
                    <div className="text-indigo-700 dark:text-indigo-300 font-semibold">🇻🇳 {q.questionVi}</div>
                  </div>
                ))}
              </div>
            ) : mode === 'part1' ? (
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Hệ thống sẽ chọn ngẫu nhiên 5 câu từ 5 chủ đề và hiển thị dịch song ngữ trong lúc gọi.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                <img
                  src={mode === 'part2_ask' ? currentPair.promptCardImage : currentPair.infoCardImage}
                  alt="Thẻ Part 2"
                  className="w-full max-h-56 object-contain rounded-xl bg-white border border-slate-200 p-1.5"
                />
                <div className="space-y-1.5 text-xs">
                  <div className="font-black text-indigo-900 dark:text-indigo-200">
                    🇻🇳 Dịch nhanh thẻ {mode === 'part2_ask' ? currentPair.promptCardCode : currentPair.infoCardCode}:
                  </div>
                  {mode === 'part2_ask'
                    ? currentPair.qaList.map((qa, i) => (
                        <div key={i} className="font-semibold text-slate-700 dark:text-slate-200">
                          • <strong>{qa.promptBullet}</strong> → {qa.promptVi}
                        </div>
                      ))
                    : currentPair.infoLinesVi.map((lv, i) => (
                        <div key={i} className="font-semibold text-slate-700 dark:text-slate-200">
                          • {lv}
                        </div>
                      ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ==================== 2. IMMERSIVE FULL-SCREEN 3D VIDEO CALL ==================== */}
      {sessionActive && (
        <div className="fixed inset-0 z-[80] bg-slate-950 text-white flex flex-col overflow-hidden select-none">
          {/* Dynamic Ambient Studio Glow */}
          <div
            className={`absolute inset-0 pointer-events-none transition-opacity duration-500 ${
              speech.listening
                ? 'bg-[radial-gradient(circle_at_50%_38%,rgba(244,63,94,0.28),rgba(15,23,42,0.96)_68%)]'
                : isSpeaking
                ? 'bg-[radial-gradient(circle_at_50%_38%,rgba(16,185,129,0.28),rgba(15,23,42,0.96)_68%)]'
                : isEvaluating
                ? 'bg-[radial-gradient(circle_at_50%_38%,rgba(168,85,247,0.3),rgba(15,23,42,0.96)_68%)]'
                : 'bg-[radial-gradient(circle_at_50%_38%,rgba(99,102,241,0.3),rgba(15,23,42,0.96)_68%)]'
            }`}
          />

          {/* FULL-SCREEN 3D TALKINGHEAD CANVAS */}
          <div className="absolute inset-0">
            {!failed3D && (
              <div className={`w-full h-full transition-opacity duration-300 ${ready3D ? 'opacity-100' : 'opacity-0'}`}>
                <Suspense fallback={null}>
                  <AiExaminer3D
                    isSpeaking={isSpeaking}
                    isListening={speech.listening}
                    isEvaluating={isEvaluating}
                    framing="videocall"
                    onReady={handle3DReady}
                    onError={handle3DError}
                  />
                </Suspense>
              </div>
            )}

            {/* Instant clean fallback while 3D GLB loads or if WebGL unavailable */}
            {(!ready3D || failed3D) && (
              <div className="w-full h-full flex items-center justify-center pb-28">
                {failed3D ? (
                  <div className="flex flex-col items-center gap-3">
                    <div
                      className={`w-28 h-28 rounded-full bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 border-4 flex items-center justify-center text-4xl font-black shadow-2xl transition ${
                        isSpeaking
                          ? 'border-emerald-400 scale-105 shadow-emerald-500/40'
                          : speech.listening
                          ? 'border-rose-400 scale-105 shadow-rose-500/40'
                          : 'border-white/30'
                      }`}
                    >
                      👩‍🏫
                    </div>
                    <span className="text-sm font-black text-white">Ms. Emma • Giám khảo A2</span>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-3">
                    <Loader2 className="w-8 h-8 animate-spin text-cyan-400" />
                    <span className="text-xs font-bold text-indigo-200">Đang kết nối Giám khảo 3D...</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* MINIMAL FLOATING TOP BAR */}
          <header className="relative z-20 px-3 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-b from-slate-950/85 via-slate-950/40 to-transparent">
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-xs font-black inline-flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${
                    speech.listening
                      ? 'bg-rose-400 animate-ping'
                      : isSpeaking
                      ? 'bg-emerald-400 animate-ping'
                      : 'bg-cyan-400'
                  }`}
                />
                <span>
                  Ms. Emma • Câu {Math.min(stepIndex + 1, queue.length)}/{queue.length}
                </span>
              </span>

              {avgScore && (
                <span className="px-2.5 py-1 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-300 font-mono-num text-xs font-black">
                  TB {avgScore}/10
                </span>
              )}

              {/* 1-tap Voice Speed Toggle (available for all users!) */}
              <button
                type="button"
                onClick={() =>
                  onUpdateConfig({
                    ...config,
                    voiceMode: config.voiceMode === 'local' ? 'auto' : 'local',
                  })
                }
                className={`px-2.5 py-1 rounded-full border text-[11px] font-black inline-flex items-center gap-1 cursor-pointer transition ${
                  config.voiceMode === 'local'
                    ? 'bg-cyan-400/20 border-cyan-300/50 text-cyan-200 hover:bg-cyan-400/30'
                    : 'bg-violet-500/25 border-violet-300/50 text-violet-200 hover:bg-violet-500/35'
                }`}
                title={
                  config.voiceMode === 'local'
                    ? 'Đang dùng giọng đọc nhanh. Bấm để chuyển sang giọng tự nhiên'
                    : 'Đang dùng giọng đọc tự nhiên. Bấm để chuyển sang giọng nhanh'
                }
              >
                {config.voiceMode === 'local' ? <Laptop className="w-3 h-3" /> : <AudioLines className="w-3 h-3" />}
                <span>{config.voiceMode === 'local' ? 'Giọng nhanh' : 'Giọng tự nhiên'}</span>
              </button>
            </div>

            <div className="relative flex items-center gap-1.5">
              {mode !== 'part1' && (
                <button
                  type="button"
                  onClick={() => {
                    setShowPart2Drawer((v) => !v);
                    setShowMoreMenu(false);
                  }}
                  className={`h-9 px-3 rounded-full text-xs font-extrabold border backdrop-blur-md inline-flex items-center gap-1.5 cursor-pointer transition ${
                    showPart2Drawer
                      ? 'bg-amber-400 text-slate-950 border-amber-300'
                      : 'bg-white/10 text-white border-white/15 hover:bg-white/20'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>Thẻ {mode === 'part2_ask' ? currentPair.promptCardCode : currentPair.infoCardCode}</span>
                </button>
              )}

              {/* Compact Smart Menu ("•••") — hides secondary controls until needed */}
              <button
                type="button"
                onClick={() => setShowMoreMenu((v) => !v)}
                className={`h-9 w-9 rounded-full border backdrop-blur-md flex items-center justify-center cursor-pointer transition ${
                  showMoreMenu
                    ? 'bg-indigo-500 text-white border-indigo-300'
                    : 'bg-white/10 text-white border-white/15 hover:bg-white/20'
                }`}
                aria-label="Tùy chọn thêm"
                title="Tùy chọn thêm"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>

              {showMoreMenu && (
                <div className="absolute right-0 top-11 z-40 w-52 rounded-2xl bg-slate-950/92 backdrop-blur-xl border border-white/20 p-1.5 shadow-2xl space-y-1 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => {
                      setShowSubtitlesVi((v) => !v);
                      setShowMoreMenu(false);
                    }}
                    className="w-full px-3 py-2 rounded-xl hover:bg-white/10 flex items-center justify-between text-left cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Languages className="w-3.5 h-3.5 text-cyan-300" />
                      Dịch tiếng Việt
                    </span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-black ${showSubtitlesVi ? 'bg-indigo-500 text-white' : 'bg-white/10 text-slate-400'}`}>
                      {showSubtitlesVi ? 'BẬT' : 'TẮT'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowHint((v) => !v);
                      setShowMoreMenu(false);
                    }}
                    className="w-full px-3 py-2 rounded-xl hover:bg-white/10 flex items-center justify-between text-left cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Lightbulb className="w-3.5 h-3.5 text-amber-300" />
                      Gợi ý mẫu câu
                    </span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-black ${showHint ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-slate-400'}`}>
                      {showHint ? 'HIỆN' : 'ẨN'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowHistoryDrawer((v) => !v);
                      setShowMoreMenu(false);
                    }}
                    className="w-full px-3 py-2 rounded-xl hover:bg-white/10 flex items-center justify-between text-left cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <History className="w-3.5 h-3.5 text-violet-300" />
                      Lịch sử hội thoại
                    </span>
                    <span className="text-[10px] text-slate-400">{messages.length}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onUpdateConfig({ ...config, autoSpeak: !config.autoSpeak });
                      setShowMoreMenu(false);
                    }}
                    className="w-full px-3 py-2 rounded-xl hover:bg-white/10 flex items-center justify-between text-left cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      {config.autoSpeak ? (
                        <Volume2 className="w-3.5 h-3.5 text-emerald-300" />
                      ) : (
                        <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                      )}
                      Âm thanh AI
                    </span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-black ${config.autoSpeak ? 'bg-emerald-500/30 text-emerald-300' : 'bg-white/10 text-slate-400'}`}>
                      {config.autoSpeak ? 'BẬT' : 'TẮT'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      onOpenSettings();
                    }}
                    className="w-full px-3 py-2 rounded-xl hover:bg-white/10 flex items-center gap-2 text-left cursor-pointer border-t border-white/10 pt-2"
                  >
                    <Settings2 className="w-3.5 h-3.5 text-slate-300" />
                    Cài đặt giọng đọc
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={endCallSession}
                className="h-9 w-9 rounded-full bg-white/15 hover:bg-rose-600 border border-white/20 flex items-center justify-center cursor-pointer transition"
                aria-label="Thoát toàn màn hình"
                title="Thoát phòng thi nói"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </header>

          {/* FLOATING SIDE CARD DRAWER FOR PART 2 (Compact, Never Blocks Face on Desktop) */}
          {mode !== 'part1' && showPart2Drawer && (
            <aside className="relative sm:absolute sm:top-16 sm:left-4 z-20 mx-3 sm:mx-0 w-auto sm:w-72 md:w-80 max-h-[34vh] sm:max-h-[62vh] overflow-y-auto rounded-2xl bg-slate-950/82 backdrop-blur-xl border border-white/20 p-3 space-y-2.5 shadow-2xl">
              <div className="flex items-center justify-between text-xs font-black text-amber-300">
                <span>
                  Thẻ {mode === 'part2_ask' ? currentPair.promptCardCode : currentPair.infoCardCode} • {currentPair.shortLabelVi}
                </span>
                <button
                  type="button"
                  onClick={() => setShowPart2Drawer(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <img
                src={mode === 'part2_ask' ? currentPair.promptCardImage : currentPair.infoCardImage}
                alt="Thẻ thi Part 2"
                className="w-full h-auto rounded-xl bg-white p-1"
              />
              {mode === 'part2_ask' ? (
                <div className="space-y-1">
                  {currentPair.qaList.map((qa, i) => {
                    const done = i < stepIndex;
                    const active = i === stepIndex;
                    return (
                      <div
                        key={i}
                        className={`rounded-lg px-2.5 py-1.5 text-[11px] border ${
                          done
                            ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                            : active
                            ? 'bg-indigo-600 border-indigo-400 text-white font-bold'
                            : 'bg-white/5 border-white/10 text-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span>♦ {qa.promptBullet}</span>
                          {done && <CheckCircle2 className="w-3 h-3 text-emerald-300 shrink-0" />}
                        </div>
                        {showSubtitlesVi && <div className="text-[10.5px] opacity-80">{qa.promptVi}</div>}
                      </div>
                    );
                  })}
                </div>
              ) : (
                showSubtitlesVi && (
                  <ul className="space-y-1 text-[11px] text-indigo-100">
                    {currentPair.infoLinesVi.map((lv, i) => (
                      <li key={i}>• {lv}</li>
                    ))}
                  </ul>
                )
              )}
            </aside>
          )}

          {/* OPTIONAL FLOATING HISTORY DRAWER (Right side, hidden by default for ultra-clean screen!) */}
          {showHistoryDrawer && (
            <aside className="absolute top-16 right-4 z-30 w-80 max-w-[90vw] max-h-[60vh] overflow-y-auto rounded-2xl bg-slate-950/90 backdrop-blur-xl border border-white/20 p-3.5 space-y-2.5 shadow-2xl">
              <div className="flex items-center justify-between text-xs font-black text-indigo-200 pb-1.5 border-b border-white/10">
                <span>Lịch sử hội thoại ({messages.length})</span>
                <button type="button" onClick={() => setShowHistoryDrawer(false)} className="cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-xl p-2.5 text-xs ${
                    m.role === 'examiner'
                      ? 'bg-white/10 text-white'
                      : 'bg-indigo-600/80 text-white ml-6'
                  }`}
                >
                  <div className="font-bold">{m.textEn}</div>
                  {m.evaluation && (
                    <div className="text-[11px] text-emerald-300 mt-1">
                      ★ {m.evaluation.score}/10 — {m.evaluation.fixVi}
                    </div>
                  )}
                </div>
              ))}
            </aside>
          )}

          {/* FLEX SPACER SO 3D EXAMINER FACE IS COMPLETELY UNOBSTRUCTED IN CENTER */}
          <div className="flex-1 pointer-events-none" />

          {/* BOTTOM FLOATING SUBTITLE + SCORE PILL + CALL CONTROLS */}
          <div className="relative z-20 w-full max-w-2xl mx-auto px-3 sm:px-5 pb-4 pt-2 space-y-2.5 bg-gradient-to-t from-slate-950 via-slate-950/85 to-transparent">
            {/* Final A2 Summary Card when finished */}
            {summary && (
              <div className="animate-pop rounded-2xl bg-slate-900/92 backdrop-blur-xl border-2 border-emerald-400 p-4 space-y-2.5 shadow-2xl">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Award className="w-5 h-5 text-amber-300" />
                    <span className="text-sm sm:text-base font-black text-white">{summary.cambridgeBand}</span>
                  </div>
                  <span className="font-mono-num text-2xl font-black text-emerald-400">
                    {summary.totalScore}/10
                  </span>
                </div>
                <p className="text-xs text-indigo-100">🎯 {summary.quickAdviceVi}</p>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void startSession(true)}
                    className="tactile-btn px-3.5 py-1.5 rounded-xl bg-emerald-500 text-slate-950 border-emerald-800 text-xs font-black inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Gọi lượt mới
                  </button>
                  <button
                    type="button"
                    onClick={endCallSession}
                    className="px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer"
                  >
                    Đóng
                  </button>
                </div>
              </div>
            )}

            {/* Optional Hint Popover */}
            {showHint && currentStepItem && !isQueueDone && (
              <div className="animate-reveal rounded-2xl bg-amber-950/90 backdrop-blur-xl border border-amber-400/60 px-3.5 py-2.5 text-xs space-y-1 shadow-xl">
                <div className="font-bold text-amber-200">💡 Mẫu câu: {currentStepItem.templateEn}</div>
                <div className="flex items-center justify-between gap-2 text-amber-100/90">
                  <span>“{currentStepItem.sampleEn}”</span>
                  <button
                    type="button"
                    onClick={() => {
                      cancelMic();
                      void speakText(currentStepItem.sampleEn);
                    }}
                    className="px-2 py-0.5 rounded-lg bg-amber-400 text-slate-950 font-black shrink-0 cursor-pointer"
                  >
                    Nghe
                  </button>
                </div>
              </div>
            )}

            {/* Compact Score Feedback Pill from Previous Turn (Tap to Expand) */}
            {latestExaminerMsg?.evaluation && !summary && (
              <div className="rounded-2xl bg-emerald-950/80 backdrop-blur-xl border border-emerald-400/50 overflow-hidden shadow-lg">
                <button
                  type="button"
                  onClick={() => setFeedbackExpanded((v) => !v)}
                  className="w-full px-3.5 py-2 flex items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono-num text-xs font-black px-2 py-0.5 rounded-lg bg-emerald-400 text-slate-950 shrink-0">
                      {latestExaminerMsg.evaluation.score}/10
                    </span>
                    <span className="text-xs font-bold text-emerald-100 truncate">
                      {latestExaminerMsg.evaluation.praiseVi}
                    </span>
                  </div>
                  {feedbackExpanded ? (
                    <ChevronDown className="w-4 h-4 text-emerald-300 shrink-0" />
                  ) : (
                    <ChevronUp className="w-4 h-4 text-emerald-300 shrink-0" />
                  )}
                </button>
                {feedbackExpanded && (
                  <div className="px-3.5 pb-3 pt-1 text-xs space-y-1.5 border-t border-emerald-400/20 text-emerald-50">
                    <p>
                      <strong className="text-amber-300">Góp ý:</strong> {latestExaminerMsg.evaluation.fixVi}
                    </p>
                    <p>
                      <strong className="text-cyan-300">Nói mượt hơn:</strong> “{latestExaminerMsg.evaluation.betterA2En}”
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Smart 1-Line Part 2 Cue Pill (when full card drawer is hidden so face stays 100% clear) */}
            {mode !== 'part1' && !showPart2Drawer && currentStepItem && !isQueueDone && !summary && (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-amber-400/15 backdrop-blur-md border border-amber-300/35 px-3 py-1.5 text-xs">
                <span className="truncate font-bold text-amber-200">
                  ♦ {currentStepItem.promptEn}
                  {showSubtitlesVi && currentStepItem.hintVi ? (
                    <span className="font-medium text-amber-100/80"> · {currentStepItem.hintVi}</span>
                  ) : null}
                </span>
                <button
                  type="button"
                  onClick={() => setShowPart2Drawer(true)}
                  className="px-2 py-0.5 rounded-lg bg-amber-400 text-slate-950 text-[11px] font-black shrink-0 cursor-pointer"
                >
                  Xem thẻ
                </button>
              </div>
            )}

            {/* SINGLE CLEAN SUBTITLE BAR (Latest Spoken Question/Reply ONLY — Zero Duplication!) */}
            {latestExaminerMsg && !summary && (
              <div className="rounded-2xl bg-slate-900/80 backdrop-blur-xl border border-white/15 px-4 py-3 shadow-xl">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="space-y-1 min-w-0">
                    <p className="text-sm sm:text-base font-black leading-snug text-white">
                      {latestExaminerMsg.textEn}
                    </p>
                    {showSubtitlesVi && latestExaminerMsg.textVi && (
                      <p className="text-xs font-medium text-indigo-200/90">
                        {latestExaminerMsg.textVi}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      unlockAudioForMobile();
                      cancelMic();
                      void speakText(latestExaminerMsg.textEn, latestExaminerMsg.id);
                    }}
                    className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-cyan-300 flex items-center justify-center shrink-0 cursor-pointer"
                    title="Nghe lại"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {(errorBanner || speech.errorVi) && (
              <div className="rounded-full bg-rose-950/75 border border-rose-400/35 px-3 py-1 text-[11px] font-semibold text-rose-200 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 truncate">
                  <AlertCircle className="w-3 h-3 shrink-0" />
                  <span className="truncate">{errorBanner || speech.errorVi}</span>
                </span>
                <button type="button" onClick={() => setErrorBanner(null)} className="cursor-pointer shrink-0">
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            {/* LIVE AUDIO WAVE + MINIMAL CALL CONTROLS */}
            <div className="flex flex-col items-center gap-2">
              {/* Real-time Progressive English Speech-to-Text Caption Card */}
              {speech.listening && !isQueueDone && !summary && (
                <div className="w-full rounded-2xl bg-slate-950/80 border border-cyan-400/45 backdrop-blur-xl px-4 py-2.5 shadow-[0_0_24px_rgba(34,211,238,0.18)] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[11px] font-extrabold text-cyan-300">
                      <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping shrink-0" />
                      <span>Nhận diện giọng nói tiếng Anh</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {speech.combinedText && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              clearMic();
                              startMic();
                            }}
                            className="px-2 py-0.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            title="Xóa chữ vừa nói để nói lại"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Nói lại</span>
                          </button>
                          <button
                            type="button"
                            onClick={commitMicNow}
                            className="px-2.5 py-0.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-[11px] font-black inline-flex items-center gap-1 cursor-pointer shadow-xs"
                          >
                            <Send className="w-3 h-3" />
                            <span>Gửi ngay</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="min-h-[24px] text-sm sm:text-base font-bold leading-snug">
                    {speech.combinedText ? (
                      <p className="break-words">
                        {speech.transcript && (
                          <span className="text-white">{speech.transcript}</span>
                        )}
                        {speech.transcript && speech.interim && <span> </span>}
                        {speech.interim && (
                          <span className="text-cyan-300 italic">{speech.interim}</span>
                        )}
                        <span className="inline-block w-0.5 h-4 bg-cyan-300 ml-1 align-middle animate-pulse" />
                      </p>
                    ) : (
                      <p className="text-xs sm:text-sm font-medium text-slate-400 italic">
                        Cứ nói tiếng Anh tự nhiên — từng chữ sẽ hiện dần tại đây...
                      </p>
                    )}
                  </div>

                  {speech.combinedText && (
                    <div className="text-[10px] font-semibold text-emerald-300/85">
                      Dứt câu ~1.5s tự động gửi cho Giám khảo · hoặc bấm &ldquo;Gửi ngay&rdquo;
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center gap-2.5 text-xs font-bold text-indigo-200">
                <AiVoiceWave mode={waveMode} compact />
                <span>
                  {speech.listening
                    ? 'Đang nghe bạn nói...'
                    : isEvaluating
                    ? 'Đang chấm điểm...'
                    : isSpeaking
                    ? 'Giám khảo đang nói...'
                    : loadingSummary
                    ? 'Đang tổng kết...'
                    : 'Sẵn sàng'}
                </span>
                {isSpeaking && (
                  <button
                    type="button"
                    onClick={() => {
                      stopAllVoice();
                      setIsSpeaking(false);
                      if (liveVoiceRef.current) startMic();
                    }}
                    className="px-2 py-0.5 rounded-lg bg-rose-500/90 text-white text-[11px] font-black inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Square className="w-2.5 h-2.5 fill-current" />
                    Nói luôn
                  </button>
                )}
              </div>

              {!isQueueDone && (
                <div className="w-full flex items-center gap-2">
                  {/* Mic Toggle — if AI is speaking, tapping Mic immediately interrupts AI & opens Mic! */}
                  <button
                    type="button"
                    onClick={() => {
                      if (isSpeaking) {
                        stopAllVoice();
                        setIsSpeaking(false);
                        liveVoiceRef.current = true;
                        setLiveVoice(true);
                        startMic();
                      } else if (speech.listening || liveVoice) {
                        stopLiveConversation();
                      } else {
                        stopAllVoice();
                        setIsSpeaking(false);
                        liveVoiceRef.current = true;
                        setLiveVoice(true);
                        startMic();
                      }
                    }}
                    disabled={isEvaluating}
                    className={`relative h-11 w-11 rounded-full border-2 flex items-center justify-center shrink-0 cursor-pointer transition ${
                      speech.listening
                        ? 'bg-rose-600 border-rose-300 text-white shadow-[0_0_20px_rgba(244,63,94,0.7)]'
                        : liveVoice
                        ? 'bg-emerald-500 border-emerald-200 text-slate-950'
                        : 'bg-white/15 border-white/25 text-white hover:bg-white/25'
                    }`}
                    title={
                      isSpeaking
                        ? 'Ngắt lời Giám khảo & Nói ngay'
                        : speech.listening || liveVoice
                        ? 'Tạm dừng Mic'
                        : 'Bật Mic rảnh tay'
                    }
                  >
                    {speech.listening && (
                      <span className="voice-ripple-ring absolute inset-0 rounded-full border-2 border-rose-400 pointer-events-none" />
                    )}
                    {speech.listening || liveVoice ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
                  </button>

                  {/* Compact Input Fallback */}
                  <input
                    type="text"
                    value={displayedInput}
                    onChange={(e) => {
                      if (speech.listening) cancelMic();
                      setManualInput(e.target.value);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void submitAnswer(displayedInput);
                      }
                    }}
                    placeholder={
                      speech.listening
                        ? 'Cứ nói tự nhiên, dứt câu tự gửi...'
                        : 'Hoặc gõ tiếng Anh tại đây...'
                    }
                    className="flex-1 min-w-0 h-11 rounded-full bg-white/12 backdrop-blur-md border border-white/20 px-4 text-xs sm:text-sm font-medium text-white placeholder:text-slate-400 focus:border-cyan-400 focus:outline-none"
                  />

                  <button
                    type="button"
                    aria-label="Gửi câu trả lời"
                    onClick={() => {
                      unlockAudioForMobile();
                      if (speech.listening && speech.combinedText) {
                        commitMicNow();
                      } else {
                        void submitAnswer(displayedInput);
                      }
                    }}
                    disabled={!displayedInput.trim() || isEvaluating}
                    className={`h-11 px-4 rounded-full font-black text-xs inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-40 transition ${
                      speech.listening && speech.combinedText
                        ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-lg'
                        : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                    }`}
                  >
                    {isEvaluating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    <span className="hidden sm:inline">
                      {speech.listening && speech.combinedText ? 'Gửi ngay' : 'Gửi'}
                    </span>
                  </button>

                  {/* End Call Button */}
                  <button
                    type="button"
                    onClick={endCallSession}
                    aria-label="Kết thúc cuộc gọi"
                    title="Kết thúc cuộc gọi"
                    className="h-11 w-11 rounded-full bg-rose-600 hover:bg-rose-500 border-2 border-rose-300/60 text-white flex items-center justify-center shrink-0 cursor-pointer shadow-lg"
                  >
                    <PhoneOff className="w-5 h-5" />
                  </button>
                </div>
              )}
              <div className="text-center text-[10.5px] font-bold text-indigo-200/80 pt-1">
                ✨ AI giọng nói chỉ gợi ý &amp; chấm thử — quyết định là của ný !!
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
