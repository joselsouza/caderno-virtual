import { useEffect } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { applyUpdate } from '../lib/applyUpdate'

const HOUR = 60 * 60 * 1000

export function ServiceWorkerUpdater() {
  const {
    needRefresh: [needRefresh],
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (registration) setInterval(() => registration.update().catch(() => {}), HOUR)
    },
  })

  useEffect(() => {
    if (!needRefresh) return
    const applyWhenHidden = () => {
      if (document.visibilityState === 'hidden') applyUpdate().catch(() => {})
    }
    applyWhenHidden()
    document.addEventListener('visibilitychange', applyWhenHidden)
    return () => document.removeEventListener('visibilitychange', applyWhenHidden)
  }, [needRefresh])

  return null
}
