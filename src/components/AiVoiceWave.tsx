import { useEffect, useState } from 'react';
import { subscribeLipSync, type LipSyncFrameState } from '../services/lipSyncEngine';

interface AiVoiceWaveProps {
  mode: 'idle' | 'speaking' | 'listening' | 'thinking';
  compact?: boolean;
}

const BAR_COUNT = 13;

export function AiVoiceWave({ mode, compact = false }: AiVoiceWaveProps) {
  const [lip, setLip] = useState<LipSyncFrameState | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    return subscribeLipSync(setLip);
  }, []);

  useEffect(() => {
    if (mode !== 'listening' && mode !== 'thinking') return;
    let raf = 0;
    let last = 0;
    const loop = (now: number) => {
      if (now - last > 55) {
        last = now;
        setTick((t) => (t + 1) % 360);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [mode]);

  const effectiveMode = lip?.speaking ? 'speaking' : mode;
  const maxH = compact ? 18 : 26;

  return (
    <div
      className={`inline-flex items-center justify-center gap-[3px] ${compact ? 'h-5' : 'h-7'}`}
      aria-hidden="true"
    >
      {Array.from({ length: BAR_COUNT }).map((_, i) => {
        const centerDist = Math.abs(i - (BAR_COUNT - 1) / 2) / ((BAR_COUNT - 1) / 2);
        const envelope = 1 - centerDist * 0.55;

        let level = 0.16;
        if (effectiveMode === 'speaking' && lip) {
          const bandVal = lip.bands[i % lip.bands.length] ?? lip.volume;
          level = Math.max(0.18, Math.min(1, (bandVal * 0.85 + lip.volume * 0.45) * envelope));
        } else if (effectiveMode === 'listening') {
          level = Math.max(0.2, (0.45 + 0.52 * Math.abs(Math.sin(tick * 0.24 + i * 0.55))) * envelope);
        } else if (effectiveMode === 'thinking') {
          level = Math.max(0.18, (0.35 + 0.55 * Math.abs(Math.sin(tick * 0.16 + i * 0.45))) * envelope);
        }

        const heightPx = Math.round(4 + level * (maxH - 4));
        const barColor =
          effectiveMode === 'listening'
            ? 'from-rose-400 via-pink-400 to-amber-300 shadow-[0_0_8px_rgba(244,63,94,0.75)]'
            : effectiveMode === 'speaking'
            ? 'from-emerald-400 via-cyan-300 to-sky-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]'
            : effectiveMode === 'thinking'
            ? 'from-amber-300 via-fuchsia-400 to-indigo-400 shadow-[0_0_8px_rgba(168,85,247,0.7)]'
            : 'from-indigo-400/50 to-violet-400/50';

        return (
          <span
            key={i}
            style={{ height: `${heightPx}px` }}
            className={`w-[3px] rounded-full bg-gradient-to-t transition-[height] duration-75 ${barColor}`}
          />
        );
      })}
    </div>
  );
}
