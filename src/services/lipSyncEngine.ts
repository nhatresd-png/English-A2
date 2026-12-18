import { Lipsync, VISEMES } from 'wawa-lipsync';

export type VisemeGroup = 'sil' | 'aa' | 'ee' | 'oo' | 'mm';

export interface LipSyncFrameState {
  speaking: boolean;
  viseme: string;
  group: VisemeGroup;
  volume: number; // 0..1
  bands: number[]; // 7 normalized frequency bands (0..1) for real-time LED equalizer
  mode: 'webaudio' | 'phonetic' | 'idle';
}

type LipSyncListener = (state: LipSyncFrameState) => void;

const listeners = new Set<LipSyncListener>();
const ZERO_BANDS = [0, 0, 0, 0, 0, 0, 0];

let currentState: LipSyncFrameState = {
  speaking: false,
  viseme: 'viseme_sil',
  group: 'sil',
  volume: 0,
  bands: ZERO_BANDS,
  mode: 'idle',
};

let lipsyncInstance: Lipsync | null = null;
const connectedMediaElements = new WeakSet<HTMLMediaElement>();
let rafId = 0;

/**
 * Call SYNCHRONOUSLY inside a user tap/click handler so iOS Safari / Android Chrome
 * unlock the Web AudioContext before any async fetch/playback happens.
 */
export function unlockLipSyncAudioContext(): void {
  try {
    if (!lipsyncInstance) {
      lipsyncInstance = new Lipsync({ fftSize: 1024, historySize: 6 });
    }
    const ctx = (lipsyncInstance as unknown as { audioContext?: AudioContext }).audioContext;
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
  } catch {
    // ignore if AudioContext is unavailable
  }
}

function emit(next: LipSyncFrameState) {
  currentState = next;
  listeners.forEach((fn) => fn(next));
}

export function subscribeLipSync(fn: LipSyncListener): () => void {
  listeners.add(fn);
  fn(currentState);
  return () => {
    listeners.delete(fn);
  };
}

export function mapOculusVisemeToGroup(v: string): VisemeGroup {
  switch (v) {
    case VISEMES.aa:
    case VISEMES.kk:
    case VISEMES.DD:
      return 'aa';
    case VISEMES.E:
    case VISEMES.I:
    case VISEMES.SS:
    case VISEMES.CH:
    case VISEMES.TH:
    case VISEMES.nn:
      return 'ee';
    case VISEMES.O:
    case VISEMES.U:
    case VISEMES.RR:
      return 'oo';
    case VISEMES.PP:
    case VISEMES.FF:
      return 'mm';
    default:
      return 'sil';
  }
}

interface TimelineStep {
  charIndex: number;
  viseme: string;
  group: VisemeGroup;
  durationMs: number;
  volume: number;
}

/**
 * TalkingHead-inspired grapheme-to-viseme sequence builder with exact `charIndex`
 * mapping and natural syllable rhythm (merges duplicate consecutive visemes so the
 * mouth glides fluidly instead of chattering on every character).
 */
export function textToVisemeTimeline(text: string, rate = 0.95): TimelineStep[] {
  const raw: TimelineStep[] = [];
  const baseMs = Math.round(62 / Math.max(0.75, Math.min(1.25, rate)));
  const cleaned = text.toLowerCase();

  let i = 0;
  while (i < cleaned.length) {
    const ch = cleaned[i];
    const pair = cleaned.slice(i, i + 2);

    if (/[.,!?;:—–-]/.test(ch)) {
      raw.push({ charIndex: i, viseme: VISEMES.sil, group: 'sil', durationMs: Math.round(baseMs * 2.5), volume: 0 });
      i += 1;
      continue;
    }
    if (/\s/.test(ch)) {
      raw.push({ charIndex: i, viseme: VISEMES.sil, group: 'sil', durationMs: Math.round(baseMs * 0.48), volume: 0.05 });
      i += 1;
      continue;
    }

    if (pair === 'oo' || pair === 'ou' || pair === 'ow' || pair === 'oa') {
      raw.push({ charIndex: i, viseme: VISEMES.O, group: 'oo', durationMs: Math.round(baseMs * 1.45), volume: 0.82 });
      i += 2;
      continue;
    }
    if (pair === 'ee' || pair === 'ea' || pair === 'ie') {
      raw.push({ charIndex: i, viseme: VISEMES.I, group: 'ee', durationMs: Math.round(baseMs * 1.4), volume: 0.76 });
      i += 2;
      continue;
    }
    if (pair === 'th') {
      raw.push({ charIndex: i, viseme: VISEMES.TH, group: 'ee', durationMs: baseMs, volume: 0.52 });
      i += 2;
      continue;
    }
    if (pair === 'sh' || pair === 'ch') {
      raw.push({ charIndex: i, viseme: VISEMES.CH, group: 'ee', durationMs: baseMs, volume: 0.58 });
      i += 2;
      continue;
    }

    if ('aáàảãạăắằẳẵặâấầẩẫậ'.includes(ch)) {
      raw.push({ charIndex: i, viseme: VISEMES.aa, group: 'aa', durationMs: Math.round(baseMs * 1.3), volume: 0.88 });
    } else if ('eéèẻẽẹêếềểễệiíìỉĩịyýỳỷỹỵ'.includes(ch)) {
      raw.push({ charIndex: i, viseme: VISEMES.E, group: 'ee', durationMs: Math.round(baseMs * 1.2), volume: 0.74 });
    } else if ('oóòỏõọôốồổỗộơớờởỡợuúùủũụưứừửữựw'.includes(ch)) {
      raw.push({ charIndex: i, viseme: VISEMES.O, group: 'oo', durationMs: Math.round(baseMs * 1.25), volume: 0.8 });
    } else if ('pbm'.includes(ch)) {
      raw.push({ charIndex: i, viseme: VISEMES.PP, group: 'mm', durationMs: Math.round(baseMs * 0.85), volume: 0.45 });
    } else if ('fv'.includes(ch)) {
      raw.push({ charIndex: i, viseme: VISEMES.FF, group: 'mm', durationMs: Math.round(baseMs * 0.85), volume: 0.48 });
    } else if ('szcxj'.includes(ch)) {
      raw.push({ charIndex: i, viseme: VISEMES.SS, group: 'ee', durationMs: Math.round(baseMs * 0.85), volume: 0.54 });
    } else if ('r'.includes(ch)) {
      raw.push({ charIndex: i, viseme: VISEMES.RR, group: 'oo', durationMs: Math.round(baseMs * 0.8), volume: 0.56 });
    } else if ('tdnlkg'.includes(ch)) {
      raw.push({ charIndex: i, viseme: VISEMES.DD, group: 'aa', durationMs: Math.round(baseMs * 0.8), volume: 0.58 });
    }
    i += 1;
  }

  // Coalesce consecutive identical visemes so mouth flows smoothly without micro-stutter
  const merged: TimelineStep[] = [];
  for (const step of raw) {
    const prev = merged[merged.length - 1];
    if (prev && prev.viseme === step.viseme && prev.durationMs < baseMs * 3) {
      prev.durationMs += Math.round(step.durationMs * 0.85);
      prev.volume = Math.max(prev.volume, step.volume);
    } else {
      merged.push({ ...step });
    }
  }

  return merged;
}

export function stopLipSyncLoop(): void {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  if (currentState.speaking || currentState.group !== 'sil') {
    emit({
      speaking: false,
      viseme: VISEMES.sil,
      group: 'sil',
      volume: 0,
      bands: ZERO_BANDS,
      mode: 'idle',
    });
  }
}

/**
 * Real-time Web Audio FFT Viseme analysis using `wawa-lipsync`
 * connected directly to the active HTMLAudioElement (ElevenLabs HD stream).
 * - Waits until audio frames actually advance (`currentTime > 0`)
 * - Debounces 1-frame FFT glitches (hysteresis)
 * - Smooths volume with fast attack / gentle release for natural jaw motion
 */
export function startAudioElementLipSync(audio: HTMLAudioElement, fallbackText?: string): void {
  stopLipSyncLoop();
  const isMobile =
    typeof navigator !== 'undefined' && /iphone|ipad|ipod|android/i.test(navigator.userAgent || '');
  try {
    if (!lipsyncInstance) {
      lipsyncInstance = new Lipsync({ fftSize: 1024, historySize: 6 });
    }
    const ctx = (lipsyncInstance as unknown as { audioContext?: AudioContext }).audioContext;
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    // CRITICAL FOR iOS/ANDROID: If AudioContext is still suspended on mobile, NEVER attach
    // MediaElementAudioSourceNode because routing audio into a suspended AudioContext MUTES the phone!
    if (isMobile && ctx && ctx.state !== 'running') {
      startPhoneticLipSync(fallbackText || 'Hello welcome to your speaking test', audio.playbackRate || 1);
      return;
    }
    if (!connectedMediaElements.has(audio)) {
      lipsyncInstance.connectAudio(audio);
      connectedMediaElements.add(audio);
    }

    let smoothedVol = 0;
    let stableViseme: string = VISEMES.sil;
    let candidateViseme: string = VISEMES.sil;
    let candidateFrames = 0;
    let lastAudioTime = -1;
    let stalledFrames = 0;

    const tick = () => {
      if (audio.paused || audio.ended) {
        stopLipSyncLoop();
        return;
      }

      // Wait until audio clock is genuinely advancing (prevents mouth moving while buffering)
      if (audio.currentTime <= 0.001) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      if (Math.abs(audio.currentTime - lastAudioTime) < 0.0005) {
        stalledFrames += 1;
        if (stalledFrames > 8) {
          // Audio element is buffering/stalled — gently close mouth until frames resume
          smoothedVol *= 0.7;
          emit({
            speaking: true,
            viseme: VISEMES.sil,
            group: 'sil',
            volume: smoothedVol > 0.02 ? smoothedVol : 0,
            bands: ZERO_BANDS,
            mode: 'webaudio',
          });
          rafId = requestAnimationFrame(tick);
          return;
        }
      } else {
        stalledFrames = 0;
        lastAudioTime = audio.currentTime;
      }

      lipsyncInstance!.processAudio();
      const rawViseme = lipsyncInstance!.viseme || VISEMES.sil;
      const instantVol = Math.min(1, (lipsyncInstance!.features?.volume ?? 0) * 2.5);

      // Fast attack, smooth natural release
      smoothedVol =
        instantVol > smoothedVol
          ? smoothedVol + (instantVol - smoothedVol) * 0.55
          : smoothedVol + (instantVol - smoothedVol) * 0.24;

      // 2-frame hysteresis prevents jittery single-frame FFT flips
      if (rawViseme === candidateViseme) {
        candidateFrames += 1;
        if (candidateFrames >= 2) {
          stableViseme = rawViseme;
        }
      } else {
        candidateViseme = rawViseme;
        candidateFrames = 1;
      }

      const rawBands = lipsyncInstance!.features?.bands || ZERO_BANDS;
      const bands = rawBands.map((b) => Math.min(1, b * 1.9));
      const isAudible = smoothedVol >= 0.035;
      const activeViseme = isAudible ? stableViseme : VISEMES.sil;
      const group = isAudible ? mapOculusVisemeToGroup(activeViseme) : 'sil';

      emit({
        speaking: true,
        viseme: activeViseme,
        group,
        volume: isAudible ? smoothedVol : 0,
        bands,
        mode: 'webaudio',
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  } catch {
    startPhoneticLipSync('Hello welcome to your speaking test', audio.playbackRate || 1);
  }
}

/**
 * Synchronized phonetic viseme timeline with:
 * - Exact `charIndex` word-boundary snapping + live tempo auto-calibration
 * - Smooth cosine syllable envelope (no robotic square-wave chattering)
 * - Automatic pause/stop tracking for SpeechSynthesis lifecycle events
 * IMPORTANT: Call ONLY inside `utter.onstart` / `utter.onboundary`!
 */
export function startPhoneticLipSync(text: string, rate: number, utter?: SpeechSynthesisUtterance): void {
  stopLipSyncLoop();
  const timeline = textToVisemeTimeline(text, rate);
  if (timeline.length === 0) return;

  const cumulative: number[] = [];
  let acc = 0;
  for (const step of timeline) {
    cumulative.push(acc);
    acc += step.durationMs;
  }
  const totalMs = acc;

  let startPerf = performance.now();
  let tempoScale = 1.0; // Dynamically adapts to the actual browser voice speed via boundary events
  let smoothedVol = 0;
  let paused = false;
  let pausedAt = 0;
  let notSpeakingFrames = 0;

  if (utter && text.length > 0) {
    utter.addEventListener('boundary', (ev: SpeechSynthesisEvent) => {
      if (typeof ev.charIndex !== 'number') return;
      let targetIdx = 0;
      for (let k = 0; k < timeline.length; k++) {
        if (timeline[k].charIndex >= ev.charIndex) {
          targetIdx = k;
          break;
        }
        targetIdx = k;
      }
      const now = performance.now();
      const expectedAtChar = cumulative[targetIdx];
      const realElapsed = now - startPerf;
      // Gently adapt tempoScale if we have enough elapsed time (prevents drift between boundaries!)
      if (expectedAtChar > 250 && realElapsed > 250) {
        const observedScale = expectedAtChar / realElapsed;
        if (observedScale > 0.55 && observedScale < 1.8) {
          tempoScale = tempoScale * 0.7 + observedScale * 0.3;
        }
      }
      startPerf = now - expectedAtChar / tempoScale;
    });

    utter.addEventListener('pause', () => {
      paused = true;
      pausedAt = performance.now();
    });

    utter.addEventListener('resume', () => {
      if (paused && pausedAt > 0) {
        startPerf += performance.now() - pausedAt;
      }
      paused = false;
      pausedAt = 0;
    });
  }

  const tick = () => {
    const now = performance.now();
    const synthSpeaking =
      typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.speaking;

    if (!synthSpeaking && now - startPerf > 350) {
      notSpeakingFrames += 1;
      if (notSpeakingFrames > 10) {
        stopLipSyncLoop();
        return;
      }
    } else {
      notSpeakingFrames = 0;
    }

    if (paused) {
      smoothedVol *= 0.72;
      emit({
        speaking: true,
        viseme: VISEMES.sil,
        group: 'sil',
        volume: smoothedVol > 0.02 ? smoothedVol : 0,
        bands: ZERO_BANDS,
        mode: 'phonetic',
      });
      rafId = requestAnimationFrame(tick);
      return;
    }

    const elapsed = (now - startPerf) * tempoScale;

    if (elapsed >= totalMs + 100) {
      if (synthSpeaking) {
        smoothedVol *= 0.78;
        emit({
          speaking: true,
          viseme: VISEMES.sil,
          group: 'sil',
          volume: smoothedVol > 0.02 ? smoothedVol : 0,
          bands: ZERO_BANDS,
          mode: 'phonetic',
        });
        rafId = requestAnimationFrame(tick);
        return;
      }
      stopLipSyncLoop();
      return;
    }

    let idx = timeline.length - 1;
    for (let k = 0; k < cumulative.length; k++) {
      if (elapsed >= cumulative[k] && (k === cumulative.length - 1 || elapsed < cumulative[k + 1])) {
        idx = k;
        break;
      }
    }
    const item = timeline[idx];
    const stepElapsed = Math.max(0, elapsed - cumulative[idx]);
    const progress = Math.min(1, stepElapsed / Math.max(1, item.durationMs));

    // Smooth syllable envelope: swells gently in the middle of each phoneme instead of harsh step jumps
    const envelope = item.viseme === VISEMES.sil ? 0 : 0.65 + 0.35 * Math.sin(progress * Math.PI);
    const targetVol = item.volume * envelope;
    smoothedVol =
      targetVol > smoothedVol
        ? smoothedVol + (targetVol - smoothedVol) * 0.5
        : smoothedVol + (targetVol - smoothedVol) * 0.28;

    const phase = elapsed * 0.014;
    const synthBands = [0, 1, 2, 3, 4, 5, 6].map((b) =>
      Math.max(0.04, Math.min(1, smoothedVol * (0.55 + 0.45 * Math.abs(Math.sin(phase + b * 0.85)))))
    );

    emit({
      speaking: true,
      viseme: smoothedVol < 0.04 ? VISEMES.sil : item.viseme,
      group: smoothedVol < 0.04 ? 'sil' : item.group,
      volume: smoothedVol,
      bands: synthBands,
      mode: 'phonetic',
    });

    rafId = requestAnimationFrame(tick);
  };

  rafId = requestAnimationFrame(tick);
}
