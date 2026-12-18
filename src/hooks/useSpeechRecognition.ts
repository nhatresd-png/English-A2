import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionErrorEventLike {
  error: string;
}
interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives?: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getSpeechCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export interface SpeechRecognitionOptions {
  lang?: string;
  continuous?: boolean;
  /** Auto-stop and submit after this many ms of silence following detected speech */
  silenceSubmitMs?: number;
  /** Keep mic alive automatically if Chrome times out on `no-speech` while student is thinking */
  autoRestartOnNoSpeech?: boolean;
  onFinalEnd?: (finalText: string) => void;
}

export function useSpeechRecognition(options?: SpeechRecognitionOptions) {
  const lang = options?.lang ?? 'en-US';
  const continuous = options?.continuous ?? true;
  const silenceSubmitMs = options?.silenceSubmitMs ?? 1500;
  const autoRestartOnNoSpeech = options?.autoRestartOnNoSpeech ?? true;

  const [supported] = useState<boolean>(() => Boolean(getSpeechCtor()));
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [interim, setInterim] = useState('');
  const [errorVi, setErrorVi] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const finalBufferRef = useRef('');
  const latestInterimRef = useRef('');
  const cancelledRef = useRef(false);
  const submittedRef = useRef(false);
  const silenceTimerRef = useRef<number | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const emptyRestartsRef = useRef(0);
  const onFinalEndRef = useRef(options?.onFinalEnd);
  const startInternalRef = useRef<(isAutoRestart?: boolean) => void>(() => undefined);

  useEffect(() => {
    onFinalEndRef.current = options?.onFinalEnd;
  }, [options?.onFinalEnd]);

  const clearTimers = useCallback(() => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  /** Stop gracefully and trigger onFinalEnd if speech was captured */
  const stop = useCallback(() => {
    clearTimers();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
    setListening(false);
  }, [clearTimers]);

  /** Immediately submit whatever speech has been captured so far (zero silence wait!) */
  const commitNow = useCallback(() => {
    clearTimers();
    const captured = `${finalBufferRef.current} ${latestInterimRef.current}`.trim();
    cancelledRef.current = true;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    finalBufferRef.current = '';
    latestInterimRef.current = '';
    setTranscript('');
    setInterim('');
    setListening(false);
    if (captured && !submittedRef.current && onFinalEndRef.current) {
      submittedRef.current = true;
      onFinalEndRef.current(captured);
    }
  }, [clearTimers]);

  /** Abort immediately WITHOUT triggering onFinalEnd */
  const cancel = useCallback(() => {
    cancelledRef.current = true;
    clearTimers();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    finalBufferRef.current = '';
    latestInterimRef.current = '';
    setTranscript('');
    setInterim('');
    setListening(false);
  }, [clearTimers]);

  const clear = useCallback(() => {
    clearTimers();
    finalBufferRef.current = '';
    latestInterimRef.current = '';
    setTranscript('');
    setInterim('');
    setErrorVi(null);
  }, [clearTimers]);

  const startInternal = useCallback(
    (isAutoRestart = false) => {
      const Ctor = getSpeechCtor();
      if (!Ctor) {
        setErrorVi('Trình duyệt chưa hỗ trợ thu âm trực tiếp (hãy mở bằng Chrome/Edge hoặc gõ bên dưới).');
        return;
      }

      clearTimers();
      if (recognitionRef.current) {
        const oldRec = recognitionRef.current;
        recognitionRef.current = null;
        try {
          oldRec.abort();
        } catch {
          // ignore
        }
      }

      if (!isAutoRestart) {
        setErrorVi(null);
        emptyRestartsRef.current = 0;
        finalBufferRef.current = '';
        latestInterimRef.current = '';
        setTranscript('');
        setInterim('');
      }
      cancelledRef.current = false;
      submittedRef.current = false;

      const rec = new Ctor();
      rec.lang = lang;
      rec.continuous = continuous;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        if (recognitionRef.current !== rec) return;
        setListening(true);
      };

      rec.onresult = (event: SpeechRecognitionEventLike) => {
        if (recognitionRef.current !== rec) return;
        emptyRestartsRef.current = 0;
        let interimChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const piece = res[0]?.transcript || '';
          if (res.isFinal) {
            finalBufferRef.current = `${finalBufferRef.current} ${piece}`.trim();
          } else {
            interimChunk += piece;
          }
        }
        latestInterimRef.current = interimChunk.trim();
        setTranscript(finalBufferRef.current);
        setInterim(latestInterimRef.current);

        // Auto-detect end of utterance so user never has to press Stop + Send
        const totalSoFar = `${finalBufferRef.current} ${latestInterimRef.current}`.trim();
        if (totalSoFar && silenceSubmitMs > 0) {
          if (silenceTimerRef.current !== null) {
            window.clearTimeout(silenceTimerRef.current);
          }
          silenceTimerRef.current = window.setTimeout(() => {
            try {
              rec.stop();
            } catch {
              // ignore
            }
          }, silenceSubmitMs);
        }
      };

      rec.onerror = (event: SpeechRecognitionErrorEventLike) => {
        if (recognitionRef.current !== rec) return;
        clearTimers();
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          cancelledRef.current = true;
          setErrorVi('Hãy cho phép quyền Micro trên trình duyệt để nói chuyện tự động (hoặc gõ bên dưới).');
          setListening(false);
        } else if (event.error === 'audio-capture') {
          cancelledRef.current = true;
          setErrorVi('Không tìm thấy Micro trên máy — kiểm tra tai nghe/mic hoặc gõ bên dưới.');
          setListening(false);
        } else if (event.error !== 'aborted' && event.error !== 'no-speech') {
          setErrorVi(`Micro tạm ngắt (${event.error}) — bấm biểu tượng Micro để nói tiếp.`);
          setListening(false);
        }
      };

      rec.onend = () => {
        // Ignore stale onend from previously aborted recognition instances!
        if (recognitionRef.current !== rec) return;
        clearTimers();
        setInterim('');

        if (cancelledRef.current || submittedRef.current) {
          setListening(false);
          return;
        }

        const captured = `${finalBufferRef.current} ${latestInterimRef.current}`.trim();
        if (captured && onFinalEndRef.current) {
          submittedRef.current = true;
          finalBufferRef.current = '';
          latestInterimRef.current = '';
          setTranscript('');
          setListening(false);
          onFinalEndRef.current(captured);
          return;
        }

        // Student hasn't spoken yet (still thinking) -> keep mic alive seamlessly instead of dying!
        if (autoRestartOnNoSpeech && emptyRestartsRef.current < 8) {
          emptyRestartsRef.current += 1;
          restartTimerRef.current = window.setTimeout(() => {
            if (!cancelledRef.current && !submittedRef.current) {
              startInternalRef.current(true);
            }
          }, 180);
          return;
        }

        setListening(false);
      };

      recognitionRef.current = rec;
      try {
        rec.start();
        setListening(true);
      } catch (err) {
        setListening(false);
        const msg = err instanceof Error ? err.message : '';
        if (!isAutoRestart && msg) {
          setErrorVi('Bấm biểu tượng Micro đỏ để bật thu âm tiếng Anh.');
        }
      }
    },
    [lang, continuous, silenceSubmitMs, autoRestartOnNoSpeech, clearTimers]
  );

  useEffect(() => {
    startInternalRef.current = startInternal;
  }, [startInternal]);

  const start = useCallback(() => {
    startInternal(false);
  }, [startInternal]);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      clearTimers();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }
    };
  }, [clearTimers]);

  return {
    supported,
    listening,
    transcript,
    interim,
    combinedText: `${transcript} ${interim}`.trim(),
    errorVi,
    start,
    stop,
    commitNow,
    cancel,
    clear,
  };
}
