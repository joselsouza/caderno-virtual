import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { isAuthRetryableFetchError, type Session, type SupabaseClient } from '@supabase/supabase-js'
import { supabase as defaultClient } from '../lib/supabase'
import { allowLocalMode } from '../lib/env'
import { AuthContext, type AppUser, type AuthValue } from './context'
import { LOCAL_USER, readLocalFlag, userFromSession, writeLocalFlag } from './session'

/** Enquanto estiver em modo offline, tenta renovar o login a cada 30 s (e quando a internet voltar). */
const OFFLINE_RETRY_MS = 30_000
/**
 * Sem internet, o supabase-js insiste em renovar o token por ~25 s antes de desistir.
 * Com conta guardada, o app não espera: entra em modo offline na hora (aparelho offline)
 * ou depois deste tempo (rede que não responde). A renovação continua em segundo plano.
 */
const OFFLINE_GRACE_MS = 1500

const storageKeyOf = (client: SupabaseClient) => (client.auth as unknown as { storageKey?: string }).storageKey

/** Sessão guardada no aparelho pelo supabase-js (mesmo com o token vencido). */
function readStoredSession(client: SupabaseClient): Session | null {
  const key = storageKeyOf(client)
  if (!key) return null
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    const session = parsed?.currentSession ?? parsed
    return session?.user?.id && session?.refresh_token ? (session as Session) : null
  } catch {
    return null
  }
}

/** Apaga a conta deste aparelho sem depender do servidor (Sair sem internet). */
function clearStoredSession(client: SupabaseClient) {
  const key = storageKeyOf(client)
  if (!key) return
  try {
    for (const k of Object.keys(localStorage)) if (k === key || k.startsWith(`${key}-`)) localStorage.removeItem(k)
  } catch {
    /* armazenamento indisponível */
  }
}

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
  // dentro do app com a conta guardada, sem conseguir renovar o login (sem internet)
  const offlineRef = useRef(false)
  // tocou em Sair: ignora qualquer renovação de login que ainda estivesse em andamento
  const signedOutRef = useRef(false)

  useEffect(() => {
    if (!client) return
    let active = true
    const apply = (session: Session | null) => {
      if (!active) return
      offlineRef.current = false
      const u = userFromSession(session)
      setUser(u)
      setStatus(u ? 'signedIn' : 'signedOut')
    }

    const resolve = async () => {
      const stored = readStoredSession(client)
      const enterOffline = () => {
        if (!active || !stored || signedOutRef.current) return
        offlineRef.current = true
        setUser(userFromSession(stored))
        setStatus('signedIn')
      }
      let grace = 0
      if (stored && !offlineRef.current) {
        if (navigator.onLine === false) enterOffline()
        else grace = window.setTimeout(enterOffline, OFFLINE_GRACE_MS)
      }
      try {
        const { data, error } = await client.auth.getSession()
        if (!active || signedOutRef.current) return
        if (data.session) return apply(data.session)
        // Token vencido e sem internet: entra com a conta já guardada (o app é offline-first).
        // Só para falha de REDE; sessão revogada/inválida cai no login.
        if (error && isAuthRetryableFetchError(error) && stored) return enterOffline()
        apply(null)
      } finally {
        window.clearTimeout(grace)
      }
    }
    resolve()

    const { data } = client.auth.onAuthStateChange((event, session) => {
      // renovação que terminou depois do Sair (ex.: internet voltou): não reloga
      if (session && signedOutRef.current) return clearStoredSession(client)
      if (session) return apply(session)
      // sessão nula só derruba o usuário quando é um "sair" de verdade (ou sessão revogada);
      // o evento inicial sem sessão (token vencido offline) é tratado pelo resolve()
      if (event === 'SIGNED_OUT') apply(null)
    })

    // quando a internet voltar, renova o login (o supabase-js troca o token vencido por um novo)
    const retry = () => offlineRef.current && resolve()
    window.addEventListener('online', retry)
    const timer = window.setInterval(retry, OFFLINE_RETRY_MS)
    return () => {
      active = false
      data.subscription.unsubscribe()
      window.removeEventListener('online', retry)
      window.clearInterval(timer)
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
      signedOutRef.current = true
      const signOutLocally = () => {
        clearStoredSession(client)
        offlineRef.current = false
        setUser(null)
        setStatus('signedOut')
      }
      // sem internet: apaga a conta do aparelho na hora (o supabase-js só sairia depois de ~25 s
      // tentando renovar, e sem servidor ele nem apaga a sessão)
      if (offlineRef.current || navigator.onLine === false) return signOutLocally()
      // com internet: encerra também no servidor; se não responder em 3 s, apaga só daqui
      const timeout = new Promise<{ error: Error }>((r) => setTimeout(() => r({ error: new Error('timeout') }), 3000))
      const { error } = await Promise.race([client.auth.signOut(), timeout])
      if (error) signOutLocally()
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
