import { useRef, useState } from 'react';
import { Headphones, Pause, Play, RotateCcw, RotateCw, Volume2, VolumeX } from 'lucide-react';
import { trackStudentEvent } from '../services/sessionTracker';

interface AudioPlayerProps {
  src: string;
  title: string;
  compact?: boolean;
}

const SPEEDS = [0.75, 0.9, 1, 1.15];

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function AudioPlayerBody({ src, title, compact = false }: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      try {
        el.playbackRate = speed;
        await el.play();
        setPlaying(true);
        setError(null);
        trackStudentEvent('audio_play', 'Nghe audio bài thi', title, 'listening');
      } catch {
        setError('Không phát được audio — hãy thử bấm lại.');
      }
    }
  };

  const changeSpeed = (nextSpeed: number) => {
    setSpeed(nextSpeed);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextSpeed;
    }
  };

  const skip = (delta: number) => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = Math.max(0, Math.min(duration || 9999, el.currentTime + delta));
    setCurrentTime(el.currentTime);
  };

  const handleSeek = (val: number) => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = val;
    setCurrentTime(val);
  };

  const toggleMute = () => {
    const el = audioRef.current;
    if (!el) return;
    el.muted = !muted;
    setMuted(!muted);
  };

  const progress = duration > 0 ? (currentTime / duration) * 100 : 0;

  return (
    <div
      className={`tactile-card border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/30 ${
        compact ? 'p-3' : 'p-3.5 sm:p-4'
      }`}
    >
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => {
          e.currentTarget.playbackRate = speed;
          setDuration(e.currentTarget.duration);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onEnded={() => setPlaying(false)}
        onError={() => setError('Không tải được file nghe.')}
      />

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {/* Left: Play + Skip + Title */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={togglePlay}
            className="tactile-btn h-10 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white border-amber-700 font-extrabold text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            {playing ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
            <span>{playing ? 'Dừng' : 'Nghe'}</span>
          </button>

          <button
            type="button"
            onClick={() => skip(-5)}
            className="w-8 h-8 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-800 text-amber-900 dark:text-amber-200 flex items-center justify-center hover:bg-amber-100 cursor-pointer"
            title="Lùi 5s"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => skip(5)}
            className="w-8 h-8 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-800 text-amber-900 dark:text-amber-200 flex items-center justify-center hover:bg-amber-100 cursor-pointer"
            title="Tới 5s"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>

          <span className="hidden md:inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-950 dark:text-amber-100 ml-1">
            <Headphones className="w-3.5 h-3.5 text-amber-600" />
            {title}
          </span>
        </div>

        {/* Center: Scrubber */}
        <div className="flex-1 min-w-[170px] flex items-center gap-2">
          <span className="font-mono-num text-xs font-bold text-amber-950 dark:text-amber-200 w-10 text-right">
            {formatTime(currentTime)}
          </span>
          <input
            type="range"
            min={0}
            max={duration || 100}
            step={0.5}
            value={currentTime}
            onChange={(e) => handleSeek(Number(e.target.value))}
            aria-label="Thanh tiến trình âm thanh"
            className="flex-1 h-2 rounded-full appearance-none cursor-pointer accent-amber-600 bg-amber-200 dark:bg-amber-900/70"
            style={{
              background: `linear-gradient(to right, #f59e0b ${progress}%, rgba(251,191,36,0.28) ${progress}%)`,
            }}
          />
          <span className="font-mono-num text-xs font-bold text-amber-800 dark:text-amber-300 w-10">
            {formatTime(duration)}
          </span>
        </div>

        {/* Right: Speed & Mute */}
        <div className="flex items-center gap-1">
          <div className="flex items-center gap-0.5 bg-white dark:bg-slate-800 rounded-lg p-0.5 border border-amber-300 dark:border-amber-700">
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => changeSpeed(s)}
                className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold font-mono-num cursor-pointer transition ${
                  speed === s
                    ? 'bg-amber-500 text-white'
                    : 'text-amber-900 hover:bg-amber-100 dark:text-amber-200 dark:hover:bg-slate-700'
                }`}
              >
                {s}x
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Bật tiếng' : 'Tắt tiếng'}
            className="w-8 h-8 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-800 text-amber-900 dark:text-amber-200 flex items-center justify-center hover:bg-amber-100 cursor-pointer"
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {error && <p className="mt-1.5 text-xs font-bold text-rose-600 dark:text-rose-400">{error}</p>}
    </div>
  );
}

// Keying by `src` resets state cleanly without synchronous setState inside useEffect!
export function AudioPlayer(props: AudioPlayerProps) {
  return <AudioPlayerBody key={props.src} {...props} />;
}
