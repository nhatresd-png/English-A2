import { AudioLines, Cpu, Database, Laptop } from 'lucide-react';
import type { AiProviderKind } from '../services/aiRouter';
import type { VoicePlaybackResult, VoiceProvider } from '../services/voiceEngine';

interface VoiceBadgeProps {
  provider: VoiceProvider;
  voiceLabel: string;
  cached?: boolean;
  latencyMs?: number;
  fallbackReason?: string;
  compact?: boolean;
}

export function VoiceBadge({
  provider,
  voiceLabel,
  cached,
  fallbackReason,
  compact = false,
}: VoiceBadgeProps) {
  const isLocal = provider === 'local-browser';
  const isBackup = provider === 'elevenlabs-backup';

  const cls = isLocal
    ? 'bg-amber-50 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700'
    : isBackup
    ? 'bg-sky-50 text-sky-900 border-sky-300 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-700'
    : 'bg-emerald-50 text-emerald-900 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-700';

  const shortDisplay = isLocal
    ? voiceLabel.replace(/^Local\s+(EN|VI)\s*·\s*/i, 'Local $1 · ')
    : voiceLabel.replace(/^ElevenLabs\s*·\s*/i, 'HD · ');

  return (
    <span
      title={
        fallbackReason
          ? `${voiceLabel} | ${fallbackReason}`
          : `${voiceLabel}${cached ? ' (Cache 0 credit)' : ''}`
      }
      className={`inline-flex items-center gap-1 rounded-lg border font-bold ${
        compact ? 'px-2 py-0.5 text-[10.5px]' : 'px-2.5 py-0.5 text-[11px]'
      } ${cls}`}
    >
      {isLocal ? <Laptop className="w-3 h-3 shrink-0" /> : <AudioLines className="w-3 h-3 shrink-0" />}
      <span className="truncate max-w-[150px]">{shortDisplay}</span>
      {cached && <Database className="w-2.5 h-2.5 opacity-70 shrink-0" />}
    </span>
  );
}

export function VoiceResultInline({ result }: { result: VoicePlaybackResult }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <VoiceBadge
        provider={result.provider}
        voiceLabel={result.voiceLabel}
        cached={result.cached}
        latencyMs={result.latencyMs}
        fallbackReason={result.fallbackReason}
        compact
      />
      {result.fallbackReason && (
        <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
          {result.fallbackReason}
        </span>
      )}
    </div>
  );
}

export function ModelBadge({
  model,
  latencyMs,
  provider,
  viaProxy,
  fallbackNote,
}: {
  model: string;
  latencyMs?: number;
  provider?: AiProviderKind;
  viaProxy?: boolean;
  fallbackNote?: string;
}) {
  const isGemini = provider === 'gemini' || model.toLowerCase().startsWith('gemini');
  const shortModel = model
    .replace(/^9Router\s*·\s*oc\//i, '9R · ')
    .replace(/^9Router\s*·\s*/i, '9R · ')
    .replace(/^Gemini\s*·\s*/i, '')
    .replace(/-free$/i, '');

  const tooltip = [model, viaProxy ? 'Server/Proxy (0 CORS)' : null, fallbackNote || null]
    .filter(Boolean)
    .join(' | ');

  return (
    <span
      title={tooltip}
      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10.5px] font-bold ${
        isGemini
          ? 'border-teal-300 bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-200 dark:border-teal-700'
          : 'border-indigo-200 bg-indigo-50 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-700'
      }`}
    >
      <Cpu className="w-3 h-3 shrink-0 opacity-80" />
      <span className="font-mono-num truncate max-w-[140px]">{shortModel}</span>
      {typeof latencyMs === 'number' && latencyMs > 0 && (
        <span className="font-mono-num opacity-70">{(latencyMs / 1000).toFixed(1)}s</span>
      )}
    </span>
  );
}
