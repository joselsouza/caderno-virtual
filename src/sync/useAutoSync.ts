import { useEffect } from 'react'
import { useAuth } from '../auth/context'
import { supabase } from '../lib/supabase'
import { syncNow } from './sync'
import { useSyncStore } from './syncStore'

const INTERVAL_MS = 30_000

/** Sincroniza ao entrar, a cada 30 s, ao voltar a conexão e ao sair do app. */
export function useAutoSync() {
  const { user, mode } = useAuth()
  const userId = mode === 'supabase' ? user?.id : undefined

  useEffect(() => {
    if (!supabase || !userId) return
    const client = supabase
    let running = false
    let cancelled = false
    const { set } = useSyncStore.getState()

    const run = async () => {
      if (running || cancelled) return
      if (!navigator.onLine) return set({ status: 'offline' })
      running = true
      set({ status: 'syncing' })
      try {
        await syncNow(client, userId)
        if (!cancelled) set({ status: 'idle', lastSyncedAt: Date.now(), error: null })
      } catch (e) {
        if (!cancelled) set({ status: 'error', error: e instanceof Error ? e.message : String(e) })
      } finally {
        running = false
      }
    }

    const onVisibility = () => document.visibilityState === 'hidden' && run()
    const onOffline = () => set({ status: 'offline' })
    run()
    const timer = window.setInterval(run, INTERVAL_MS)
    window.addEventListener('online', run)
    window.addEventListener('offline', onOffline)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      window.removeEventListener('online', run)
      window.removeEventListener('offline', onOffline)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [userId])
}
