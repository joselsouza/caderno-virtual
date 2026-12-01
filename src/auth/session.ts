import type { Session } from '@supabase/supabase-js'
import type { AppUser } from './context'

const LOCAL_FLAG = 'caderno.localMode'
export const LOCAL_USER: AppUser = { id: 'local', email: null, name: 'Modo local', avatarUrl: null }

export function userFromSession(session: Session | null): AppUser | null {
  if (!session) return null
  const meta = session.user.user_metadata ?? {}
  return {
    id: session.user.id,
    email: session.user.email ?? null,
    name: (meta.full_name as string) ?? (meta.name as string) ?? null,
    avatarUrl: (meta.avatar_url as string) ?? (meta.picture as string) ?? null,
  }
}

export function readLocalFlag(): boolean {
  try {
    return localStorage.getItem(LOCAL_FLAG) === '1'
  } catch {
    return false
  }
}

export function writeLocalFlag(on: boolean) {
  try {
    if (on) localStorage.setItem(LOCAL_FLAG, '1')
    else localStorage.removeItem(LOCAL_FLAG)
  } catch {
    /* armazenamento indisponível: o modo local só dura a sessão */
  }
}

/** Volta do Google (PKCE): a URL traz ?code=… até o supabase-js trocar o código pela sessão. */
export function hasAuthCodeInUrl(): boolean {
  try {
    return new URL(window.location.href).searchParams.has('code')
  } catch {
    return false
  }
}

/** Tira ?code= (e o flow id) da URL e de um caminho "from", para um recarregamento não tentar o código de novo. */
export function stripAuthCode(pathWithSearch: string): string {
  const url = new URL(pathWithSearch, 'http://x')
  url.searchParams.delete('code')
  url.searchParams.delete('sb_flow_id')
  return url.pathname + url.search + url.hash
}

export function clearAuthCodeFromUrl() {
  try {
    const clean = stripAuthCode(window.location.pathname + window.location.search + window.location.hash)
    window.history.replaceState(window.history.state, '', clean)
  } catch {
    /* sem history: ignora */
  }
}

/** Log das etapas do login (aparece no Console do DevTools, para diagnóstico). */
export const authLog = (...args: unknown[]) => console.info('[meuCaderno/login]', ...args)
