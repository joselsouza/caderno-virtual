import { create } from 'zustand'

export type SyncStatus = 'idle' | 'syncing' | 'error' | 'offline'

interface SyncState {
  status: SyncStatus
  lastSyncedAt: number | null
  /** Mensagem técnica do último erro (rede ou servidor). */
  error: string | null
  /** Pede uma sincronização agora (definido pelo useAutoSync). */
  retry: () => void
  set: (patch: Partial<Omit<SyncState, 'set'>>) => void
}

export const useSyncStore = create<SyncState>((set) => ({
  status: 'idle',
  lastSyncedAt: null,
  error: null,
  retry: () => {},
  set: (patch) => set(patch),
}))
