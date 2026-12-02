const FALLBACK_MS = 4000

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
  if (!waiting) return reload()
  waiting.addEventListener('statechange', () => waiting.state === 'activated' && reload())
  waiting.postMessage({ type: 'SKIP_WAITING' })
  setTimeout(reload, FALLBACK_MS)
}
