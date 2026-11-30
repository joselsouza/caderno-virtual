import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { supabase as defaultClient } from '../lib/supabase'
import { allowLocalMode } from '../lib/env'
import { AuthContext, type AppUser, type AuthValue } from './context'
import { LOCAL_USER, readLocalFlag, userFromSession, writeLocalFlag } from './session'


interface Props {
  children: ReactNode
  client?: SupabaseClient | null
  localModeAllowed?: boolean
}

export function AuthProvider({ children, client = defaultClient, localModeAllowed = allowLocalMode }: Props) {
  // Sem Supabase, o estado inicial já é conhecido (não precisa esperar efeito).
  const initialLocal = !client && localModeAllowed && readLocalFlag()
  const [status, setStatus] = useState<AuthValue['status']>(client ? 'loading' : initialLocal ? 'signedIn' : 'signedOut')
  const [user, setUser] = useState<AppUser | null>(initialLocal ? LOCAL_USER : null)
  const mode: AuthValue['mode'] = client ? 'supabase' : localModeAllowed ? 'local' : 'unconfigured'

  useEffect(() => {
    if (!client) return
    let active = true
    const apply = (session: Session | null) => {
      if (!active) return
      const u = userFromSession(session)
      setUser(u)
      setStatus(u ? 'signedIn' : 'signedOut')
    }
    client.auth.getSession().then(({ data }) => apply(data.session))
    const { data } = client.auth.onAuthStateChange((_event, session) => apply(session))
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [client])

  const signInWithGoogle = useCallback(async () => {
    if (!client) throw new Error('Supabase não configurado. Veja o README.')
    const { error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/` },
    })
    if (error) throw error
  }, [client])

  const signInLocal = useCallback(() => {
    if (!localModeAllowed) return
    writeLocalFlag(true)
    setUser(LOCAL_USER)
    setStatus('signedIn')
  }, [localModeAllowed])

  const signOut = useCallback(async () => {
    if (client) {
      const { error } = await client.auth.signOut()
      if (error) throw error
      return
    }
    writeLocalFlag(false)
    setUser(null)
    setStatus('signedOut')
  }, [client])

  const value = useMemo<AuthValue>(
    () => ({ status, user, mode, signInWithGoogle, signInLocal, signOut }),
    [status, user, mode, signInWithGoogle, signInLocal, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
