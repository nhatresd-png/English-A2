import { createContext, useContext } from 'react';
import type { SpeakingEngineConfig } from '../services/config';

export interface AiEngineContextValue {
  config: SpeakingEngineConfig;
  updateConfig: (next: SpeakingEngineConfig) => void;
  openSettings: () => void;
  adminUnlocked: boolean;
  adminPasscode: string;
  unlockAdmin: (password: string) => Promise<boolean>;
  lockAdmin: () => void;
}

export const AiEngineContext = createContext<AiEngineContextValue | null>(null);

export function useAiEngine(): AiEngineContextValue {
  const ctx = useContext(AiEngineContext);
  if (!ctx) {
    throw new Error('useAiEngine must be used inside AiEngineContext.Provider');
  }
  return ctx;
}
