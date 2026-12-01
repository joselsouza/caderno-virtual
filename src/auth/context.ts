import { createContext, useContext } from 'react'

export interface AppUser {
  id: string
  email: string | null
  name: string | null
  avatarUrl: string | null
}

export type AuthMode = 'supabase' | 'local' | 'unconfigured'

export interface AuthValue {
  status: 'loading' | 'signedIn' | 'signedOut'
  user: AppUser | null
  mode: AuthMode
  /** Mensagem da última tentativa de login que não deu certo (ex.: volta do Google que não confirmou). */
  loginError: string | null
  signInWithGoogle: () => Promise<void>
  signInLocal: () => void
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthValue | null>(null)

export function useAuth(): AuthValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth precisa estar dentro de <AuthProvider>.')
  return value
}
