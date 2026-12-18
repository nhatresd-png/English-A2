export interface BackendProxyStatus {
  ok: boolean;
  mode: string;
  hasNineRouter: boolean;
  hasShopAiKey?: boolean;
  hasGemini: boolean;
  geminiKeyCount: number;
  hasElevenLabs: boolean;
  elevenKeyCount: number;
  defaultModels?: string[];
}

let cachedSuccess: BackendProxyStatus | null = null;
let inflightPromise: Promise<BackendProxyStatus | null> | null = null;

export function getBackendProxyStatus(): Promise<BackendProxyStatus | null> {
  if (cachedSuccess) return Promise.resolve(cachedSuccess);
  if (inflightPromise) return inflightPromise;

  inflightPromise = (async () => {
    if (typeof window === 'undefined') return null;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 6000);
    try {
      const res = await fetch('/api/status', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: ctrl.signal,
      });
      window.clearTimeout(timer);
      if (!res.ok) return null;
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) return null;
      const data = (await res.json()) as BackendProxyStatus;
      if (data?.ok) {
        cachedSuccess = data;
        return data;
      }
      return null;
    } catch {
      window.clearTimeout(timer);
      return null;
    } finally {
      inflightPromise = null;
    }
  })();

  return inflightPromise;
}
