import { useEffect } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { applyUpdate } from '../lib/applyUpdate'

const HOUR = 60 * 60 * 1000

/**
 * Registra o service worker e atualiza o app em silêncio (sem pop-up):
 * quando há versão nova, ela é aplicada na próxima vez que o app vai para segundo plano
 * (trocar de app, bloquear o iPad), para nunca recarregar no meio da escrita.
 */
export function ServiceWorkerUpdater() {
  const {
    needRefresh: [needRefresh],
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      // procura versão nova a cada hora (o app pode ficar aberto o dia todo no iPad)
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
