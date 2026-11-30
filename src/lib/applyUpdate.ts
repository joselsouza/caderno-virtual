/** Se a troca de versão não confirmar a tempo, recarrega mesmo assim. */
const FALLBACK_MS = 4000

/**
 * Ativa a versão nova e recarrega a página.
 * Não usa o recarregamento do workbox-window: ele só recarrega se esta aba já era controlada pelo
 * service worker ao abrir — numa aba da primeira visita (com outra aba aberta) o botão "não fazia nada".
 */
export async function applyUpdate(
  sw: ServiceWorkerContainer | undefined = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined,
  reloadPage: () => void = () => window.location.reload(),
) {
  let done = false
  const reload = () => {
    if (done) return
    done = true
    reloadPage()
  }
  if (!sw) return reload()
  sw.addEventListener('controllerchange', reload, { once: true })
  const waiting = (await sw.getRegistration())?.waiting
  // nada esperando: a versão nova já está ativa (ex.: outra aba já atualizou) — basta recarregar
  if (!waiting) return reload()
  waiting.addEventListener('statechange', () => waiting.state === 'activated' && reload())
  waiting.postMessage({ type: 'SKIP_WAITING' })
  setTimeout(reload, FALLBACK_MS)
}
