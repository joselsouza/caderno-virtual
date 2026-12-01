import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { ServiceWorkerUpdater } from './components/ServiceWorkerUpdater'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <ServiceWorkerUpdater />
  </StrictMode>,
)
