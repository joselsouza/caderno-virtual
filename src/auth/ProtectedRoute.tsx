import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from './context'
import { stripAuthCode } from './session'

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { status } = useAuth()
  const location = useLocation()
  if (status === 'loading') return <div className="splash" role="status">Carregando…</div>
  if (status === 'signedOut') {
    return <Navigate to="/login" replace state={{ from: stripAuthCode(location.pathname + location.search) }} />
  }
  return <>{children}</>
}
