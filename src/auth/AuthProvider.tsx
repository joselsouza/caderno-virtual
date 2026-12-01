import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { isAuthRetryableFetchError, type Session, type SupabaseClient } from '@supabase/supabase-js'
import { supabase as defaultClient } from '../lib/supabase'
import { allowLocalMode } from '../lib/env'
import { AuthContext, type AppUser, type AuthValue } from './context'
import {
  authLog, clearAuthCodeFromUrl, hasAuthCodeInUrl, LOCAL_USER, readLocalFlag, userFromSession, writeLocalFlag,
} from './session'

/** Enquanto estiver em modo offline, tenta renovar o login a cada 30 s (e quando a internet voltar). */
const OFFLINE_RETRY_MS = 30_000
/**
 * Sem internet, o supabase-js insiste em renovar o token por ~25 s antes de desistir.
 * Com conta guardada, o app não espera: entra em modo offline na hora (aparelho offline)
 * ou depois deste tempo (rede que não responde). A renovação continua em segundo plano.
 */
const OFFLINE_GRACE_MS = 1500
/** Prazo para confirmar o login (troca do código do Google / renovação). Passou disso: tela de login, nunca tela branca. */
export const LOGIN_TIMEOUT_MS = 10_000
export const LOGIN_FAILED_MESSAGE = 'Não foi possível concluir o login. Tente entrar de novo.'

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
  loginTimeoutMs?: number
}

export function AuthProvider({ children, client = defaultClient, localModeAllowed = allowLocalMode, loginTimeoutMs = LOGIN_TIMEOUT_MS }: Props) {
  // Sem Supabase, o estado inicial já é conhecido (não precisa esperar efeito).
  const initialLocal = !client && localModeAllowed && readLocalFlag()
  const [status, setStatus] = useState<AuthValue['status']>(client ? 'loading' : initialLocal ? 'signedIn' : 'signedOut')
  const [user, setUser] = useState<AppUser | null>(initialLocal ? LOCAL_USER : null)
  const [loginError, setLoginError] = useState<string | null>(null)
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
      if (u) setLoginError(null)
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
      const fromGoogle = hasAuthCodeInUrl()
      authLog('confirmando login', { voltaDoGoogle: fromGoogle, contaGuardada: Boolean(stored) })
      const started = Date.now()
      let limit = 0
      try {
        // A troca do ?code= pela sessão (e a renovação do token) é uma requisição sem prazo no supabase-js:
        // se não responder, getSession() espera para sempre. Aqui ela tem limite.
        const timedOut = new Promise<'timeout'>((r) => { limit = window.setTimeout(() => r('timeout'), loginTimeoutMs) })
        const result = await Promise.race([client.auth.getSession(), timedOut])
        if (!active || signedOutRef.current) return
        if (result === 'timeout') {
          console.error(`[meuCaderno/login] o login não confirmou em ${loginTimeoutMs / 1000} s`)
          if (stored) return enterOffline()
          clearAuthCodeFromUrl()
          if (fromGoogle) setLoginError(LOGIN_FAILED_MESSAGE)
          return apply(null)
        }
        const { data, error } = result
        authLog(`resposta em ${Date.now() - started} ms`, { sessao: Boolean(data.session), erro: error?.message ?? null })
        if (data.session) return apply(data.session)
        // Token vencido e sem internet: entra com a conta já guardada (o app é offline-first).
        // Só para falha de REDE; sessão revogada/inválida cai no login.
        if (error && isAuthRetryableFetchError(error) && stored) return enterOffline()
        // código do Google inválido/vencido: o supabase-js deixa o ?code= na URL; tira e avisa
        if (fromGoogle && hasAuthCodeInUrl()) {
          console.error('[meuCaderno/login] a volta do Google não gerou sessão (código inválido ou já usado)')
          clearAuthCodeFromUrl()
          setLoginError(LOGIN_FAILED_MESSAGE)
        }
        apply(null)
      } catch (e) {
        console.error('[meuCaderno/login] erro ao confirmar o login', e)
        if (!active || signedOutRef.current) return
        if (stored) return enterOffline()
        clearAuthCodeFromUrl()
        if (fromGoogle) setLoginError(LOGIN_FAILED_MESSAGE)
        apply(null)
      } finally {
        window.clearTimeout(grace)
        window.clearTimeout(limit)
      }
    }
    resolve()

    const { data } = client.auth.onAuthStateChange((event, session) => {
      // renovação que terminou depois do Sair (ex.: internet voltou): não reloga
      if (session && signedOutRef.current) return clearStoredSession(client)
      if (session) {
        authLog('evento', event)
        return apply(session)
      }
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
  }, [client, loginTimeoutMs])

  const signInWithGoogle = useCallback(async () => {
    if (!client) throw new Error('Supabase não configurado. Veja o README.')
    setLoginError(null)
    authLog('indo para o Google')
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
    () => ({ status, user, mode, loginError, signInWithGoogle, signInLocal, signOut }),
    [status, user, mode, loginError, signInWithGoogle, signInLocal, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
