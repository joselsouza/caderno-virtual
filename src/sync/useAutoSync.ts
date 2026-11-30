import { useEffect } from 'react'
import { useAuth } from '../auth/context'
import { supabase } from '../lib/supabase'
import { isNetworkError } from './errors'
import { syncNow } from './sync'
import { useSyncStore } from './syncStore'

const INTERVAL_MS = 30_000
/** Depois de uma falha de rede, tenta de novo logo (o iPad corta a rede de apps em segundo plano). */
const RETRY_MS = 5_000

/** Sincroniza ao entrar, a cada 30 s, ao voltar a conexão, ao sair e ao voltar para o app. */
export function useAutoSync() {
  const { user, mode } = useAuth()
  const userId = mode === 'supabase' ? user?.id : undefined

  useEffect(() => {
    if (!supabase || !userId) return
    const client = supabase
    let running = false
    let cancelled = false
    let retryTimer = 0
    const { set } = useSyncStore.getState()

    const run = async () => {
      if (running || cancelled) return
      window.clearTimeout(retryTimer)
      if (!navigator.onLine) return set({ status: 'offline' })
      running = true
      set({ status: 'syncing' })
      try {
        await syncNow(client, userId)
        if (!cancelled) set({ status: 'idle', lastSyncedAt: Date.now(), error: null })
      } catch (e) {
        if (cancelled) return
        const message = e instanceof Error ? e.message : String(e)
        if (isNetworkError(message)) {
          set({ status: 'offline', error: message })
          retryTimer = window.setTimeout(run, RETRY_MS)
        } else {
          set({ status: 'error', error: message })
        }
      } finally {
        running = false
      }
    }

    const onVisibility = () => run()
    const onOffline = () => set({ status: 'offline' })
    set({ retry: run })
    run()
    const timer = window.setInterval(run, INTERVAL_MS)
    window.addEventListener('online', run)
    window.addEventListener('offline', onOffline)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      window.clearTimeout(retryTimer)
      window.removeEventListener('online', run)
      window.removeEventListener('offline', onOffline)
      document.removeEventListener('visibilitychange', onVisibility)
      set({ retry: () => {} })
    }
  }, [userId])
}
