import { useCallback, useState } from 'react';
import { useAiEngine } from '../contexts/AiEngineContext';
import { getCachedTranslationVi, translateLinesContextualVi } from '../services/aiRouter';

interface TranslationState {
  cacheKey: string;
  visible: boolean;
  loading: boolean;
  lines: string[] | null;
  error: string | null;
}

export function useBilingualTranslation(cacheKey: string, contextTitle: string, sourceLines: string[]) {
  const { config } = useAiEngine();
  const [state, setState] = useState<TranslationState>(() => ({
    cacheKey,
    visible: false,
    loading: false,
    lines: getCachedTranslationVi(cacheKey, sourceLines.length),
    error: null,
  }));

  // Derive current state cleanly if cacheKey changed (no setState inside useEffect!)
  const isSameKey = state.cacheKey === cacheKey;
  const cachedNow = isSameKey ? state.lines : getCachedTranslationVi(cacheKey, sourceLines.length);
  const visible = isSameKey ? state.visible : false;
  const loading = isSameKey ? state.loading : false;
  const error = isSameKey ? state.error : null;

  const toggle = useCallback(async () => {
    if (loading) return;

    if (visible) {
      setState({ cacheKey, visible: false, loading: false, lines: cachedNow, error: null });
      return;
    }

    const existing =
      cachedNow && cachedNow.length === sourceLines.length
        ? cachedNow
        : getCachedTranslationVi(cacheKey, sourceLines.length);
    if (existing) {
      setState({ cacheKey, visible: true, loading: false, lines: existing, error: null });
      return;
    }

    setState({ cacheKey, visible: false, loading: true, lines: null, error: null });
    try {
      const res = await translateLinesContextualVi(config, {
        cacheKey,
        contextTitle,
        lines: sourceLines,
      });
      setState({ cacheKey, visible: true, loading: false, lines: res.translations, error: null });
    } catch (err) {
      setState({
        cacheKey,
        visible: false,
        loading: false,
        lines: null,
        error: err instanceof Error ? err.message : 'Không dịch được lúc này, thử lại nhé!',
      });
    }
  }, [loading, visible, cachedNow, cacheKey, sourceLines, config, contextTitle]);

  return {
    visible,
    loading,
    lines: visible ? cachedNow : null,
    error,
    toggle,
  };
}
