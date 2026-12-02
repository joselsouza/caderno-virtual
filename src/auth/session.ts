import type { Session } from '@supabase/supabase-js'
import type { AppUser } from './context'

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

export function hasAuthCodeInUrl(): boolean {
  try {
    return new URL(window.location.href).searchParams.has('code')
  } catch {
    return false
  }
}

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
  }
}

export const authLog = (...args: unknown[]) => console.info('[meuCaderno/login]', ...args)
