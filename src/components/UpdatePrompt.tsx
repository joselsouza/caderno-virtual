import { useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { applyUpdate } from '../lib/applyUpdate'

const HOUR = 60 * 60 * 1000

/** Registra o service worker e avisa quando há versão nova ou quando o app já funciona offline. */
export function UpdatePrompt() {
  const [updating, setUpdating] = useState(false)
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      // procura versão nova a cada hora (o app pode ficar aberto o dia todo no iPad)
      if (registration) setInterval(() => registration.update().catch(() => {}), HOUR)
    },
  })

  useEffect(() => {
    if (!offlineReady) return
    const t = setTimeout(() => setOfflineReady(false), 5000)
    return () => clearTimeout(t)
  }, [offlineReady, setOfflineReady])

  if (needRefresh) {
    return (
      <div className="toast" role="status">
        <span>Nova versão do Caderno disponível.</span>
        <button
          className="btn primary"
          disabled={updating}
          onClick={() => {
            setUpdating(true)
            applyUpdate().catch(() => window.location.reload())
          }}
        >
          {updating ? 'Atualizando…' : 'Atualizar'}
        </button>
        {!updating && <button className="btn" onClick={() => setNeedRefresh(false)}>Depois</button>}
      </div>
    )
  }
  if (offlineReady) {
    return (
      <div className="toast" role="status">
        <span>Pronto: o Caderno agora abre mesmo sem internet.</span>
        <button className="btn" onClick={() => setOfflineReady(false)}>OK</button>
      </div>
    )
  }
  return null
}
