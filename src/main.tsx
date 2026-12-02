import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { AppErrorBoundary } from './components/AppErrorBoundary'
import { ServiceWorkerUpdater } from './components/ServiceWorkerUpdater'
import './index.css'

declare global {
  interface Window {
    __meuCadernoMounted?: boolean
    __meuCadernoBootOk?: () => void
  }
}

function Mounted() {
  useEffect(() => {
    window.__meuCadernoMounted = true
    window.__meuCadernoBootOk?.()
  }, [])
  return null
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
    <Mounted />
    <ServiceWorkerUpdater />
  </StrictMode>,
)
