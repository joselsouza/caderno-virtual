import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../App'
import { db } from '../db/db'
import { AuthProvider } from './AuthProvider'

const session = {
  user: { id: 'user-1', email: 'pessoa@exemplo.com', user_metadata: { full_name: 'Pessoa Teste' } },
} as unknown as Session

function fakeAuthClient(initial: Session | null) {
  let listener: ((event: string, s: Session | null) => void) | null = null
  const auth = {
    getSession: vi.fn().mockResolvedValue({ data: { session: initial } }),
    onAuthStateChange: vi.fn((cb) => {
      listener = cb
      return { data: { subscription: { unsubscribe: vi.fn() } } }
    }),
    signInWithOAuth: vi.fn().mockResolvedValue({ data: {}, error: null }),
    signOut: vi.fn(async () => {
      listener?.('SIGNED_OUT', null)
      return { error: null }
    }),
  }
  return { client: { auth } as unknown as SupabaseClient, auth, emit: (s: Session | null) => listener?.('SIGNED_IN', s) }
}

function renderApp(path: string, props: { client: SupabaseClient | null; localModeAllowed?: boolean }) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider client={props.client} localModeAllowed={props.localModeAllowed ?? false}>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  )
}

beforeEach(async () => {
  localStorage.clear()
  await Promise.all(db.tables.map((t) => t.clear()))
})

describe('login com Google', () => {
  it('rota protegida manda para o login quando não há sessão', async () => {
    const { client } = fakeAuthClient(null)
    renderApp('/', { client })
    expect(await screen.findByRole('button', { name: /entrar com google/i })).toBeEnabled()
    expect(screen.queryByText('Meus cadernos')).not.toBeInTheDocument()
  })

  it('botão inicia o OAuth do Google voltando para o app', async () => {
    const { client, auth } = fakeAuthClient(null)
    renderApp('/', { client })
    await userEvent.click(await screen.findByRole('button', { name: /entrar com google/i }))
    expect(auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/` },
    })
  })

  it('mostra o erro quando o Supabase recusa o login', async () => {
    const { client, auth } = fakeAuthClient(null)
    auth.signInWithOAuth.mockResolvedValueOnce({ data: {}, error: new Error('provider is not enabled') })
    renderApp('/', { client })
    await userEvent.click(await screen.findByRole('button', { name: /entrar com google/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('provider is not enabled')
  })

  it('com sessão, abre os cadernos e mostra o usuário; "Sair" volta ao login', async () => {
    const { client, auth } = fakeAuthClient(session)
    renderApp('/', { client })
    expect(await screen.findByText('Meus cadernos')).toBeInTheDocument()
    expect(screen.getByText('Pessoa Teste')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Sair' }))
    expect(auth.signOut).toHaveBeenCalled()
    expect(await screen.findByRole('button', { name: /entrar com google/i })).toBeInTheDocument()
  })

  it('volta do Google (evento de login) e cai na página pedida', async () => {
    const { client, emit } = fakeAuthClient(null)
    renderApp('/', { client })
    await screen.findByRole('button', { name: /entrar com google/i })
    act(() => emit(session))
    expect(await screen.findByText('Meus cadernos')).toBeInTheDocument()
  })

  it('sem Supabase configurado, avisa e desativa o botão', async () => {
    renderApp('/', { client: null })
    expect(await screen.findByRole('button', { name: /entrar com google/i })).toBeDisabled()
    expect(screen.getByText(/supabase não configurado/i)).toBeInTheDocument()
    expect(screen.queryByText(/continuar sem conta/i)).not.toBeInTheDocument()
  })
})

describe('cadernos (modo local de desenvolvimento)', () => {
  it('cria um caderno pelo "+ Novo" e abre o editor', async () => {
    renderApp('/', { client: null, localModeAllowed: true })
    await userEvent.click(await screen.findByText(/continuar sem conta/i))
    await userEvent.click(await screen.findByRole('button', { name: /novo/i }))
    expect(screen.getByRole('menuitem', { name: /abrir novo pdf/i })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('menuitem', { name: /novo caderno/i }))
    await userEvent.type(screen.getByLabelText('Nome'), 'Anotações de Física')
    await userEvent.click(screen.getByLabelText('Quadriculada'))
    await userEvent.click(screen.getByRole('radio', { name: 'Vinho' }))
    expect(screen.getByText('Vinho', { selector: '.muted' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Criar' }))

    expect(await screen.findByRole('button', { name: 'Caneta' })).toHaveAttribute('aria-pressed', 'true')
    expect(await screen.findByRole('heading', { level: 1, name: 'Anotações de Física' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Marca-texto' })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: '+ Nova página' })).toBeInTheDocument()
    const [nb] = await db.notebooks.toArray()
    expect(nb).toMatchObject({ title: 'Anotações de Física', paper: 'grid', cover: '#7a1f2b', userId: 'local' })
  })
})
