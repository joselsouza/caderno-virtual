import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { createClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../App'
import { db } from '../db/db'
import { AuthProvider } from './AuthProvider'

/**
 * Login sem internet, com o supabase-js REAL. Só a rede é simulada:
 * - offline: toda requisição falha como no Safari sem conexão ("Load failed");
 * - online: o servidor renova o token;
 * - revogada: o servidor recusa o refresh token (sessão revogada/inválida).
 */
const KEY = 'sb-teste-auth-token'
const now = () => Math.floor(Date.now() / 1000)
const user = { id: 'u-1', aud: 'authenticated', role: 'authenticated', email: 'pessoa@exemplo.com', user_metadata: { full_name: 'Pessoa Teste' } }
const session = (expiresAt: number, accessToken = 'token-antigo') => ({
  access_token: accessToken, refresh_token: 'refresh-1', token_type: 'bearer', expires_in: 3600, expires_at: expiresAt, user,
})

let rede: 'offline' | 'online' | 'revogada' = 'offline'
const pedidos: string[] = []
const fakeFetch: typeof fetch = async (input) => {
  const url = String(input instanceof Request ? input.url : input)
  pedidos.push(url.replace('https://teste.supabase.co', ''))
  if (rede === 'offline') throw new TypeError('Load failed')
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  if (url.includes('/auth/v1/token')) {
    if (rede === 'revogada') {
      return json(400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' })
    }
    return json(200, session(now() + 3600, 'token-novo'))
  }
  if (url.includes('/auth/v1/logout')) return new Response(null, { status: 204 })
  return json(200, [])
}

function makeClient() {
  return createClient('https://teste.supabase.co', 'chave-publica', {
    auth: { storageKey: KEY, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fakeFetch },
  })
}

const stored = () => {
  const raw = localStorage.getItem(KEY)
  return raw ? JSON.parse(raw) : null
}

function renderApp() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <AuthProvider client={makeClient()} localModeAllowed={false}>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  )
}

beforeEach(async () => {
  localStorage.clear()
  pedidos.length = 0
  rede = 'offline'
  await Promise.all(db.tables.map((t) => t.clear()))
})

describe('login sem internet', { timeout: 30000 }, () => {
  it('token ainda válido: entra normalmente', async () => {
    localStorage.setItem(KEY, JSON.stringify(session(now() + 1800)))
    renderApp()
    expect(await screen.findByRole('heading', { level: 1, name: 'Meus cadernos' })).toBeInTheDocument()
    expect(screen.getByText('Pessoa Teste')).toBeInTheDocument()
  })

  it('token vencido e conta guardada: entra em modo offline (não pede login)', async () => {
    localStorage.setItem(KEY, JSON.stringify(session(now() - 60)))
    renderApp()
    // sem esperar os ~25 s em que o supabase-js insiste em renovar
    const t0 = Date.now()
    expect(await screen.findByRole('heading', { level: 1, name: 'Meus cadernos' }, { timeout: 4000 })).toBeInTheDocument()
    expect(Date.now() - t0).toBeLessThan(4000)
    expect(screen.getByText('Pessoa Teste')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /entrar com google/i })).not.toBeInTheDocument()
    // tentou renovar e não conseguiu, mas a conta continua guardada
    expect(pedidos.some((p) => p.includes('/auth/v1/token'))).toBe(true)
    expect(stored()?.access_token).toBe('token-antigo')
  })

  it('internet volta: renova o login sozinho e continua dentro do app', async () => {
    localStorage.setItem(KEY, JSON.stringify(session(now() - 60)))
    renderApp()
    await screen.findByRole('heading', { level: 1, name: 'Meus cadernos' }, { timeout: 4000 })
    rede = 'online'
    act(() => { window.dispatchEvent(new Event('online')) })
    await waitFor(() => expect(stored()?.access_token).toBe('token-novo'), { timeout: 20000 })
    expect(stored().expires_at).toBeGreaterThan(now())
    expect(screen.getByRole('heading', { level: 1, name: 'Meus cadernos' })).toBeInTheDocument()
  })

  it('sessão revogada/inválida (com internet): volta para a tela de login', async () => {
    localStorage.setItem(KEY, JSON.stringify(session(now() - 60)))
    rede = 'revogada'
    renderApp()
    expect(await screen.findByRole('button', { name: /entrar com google/i })).toBeInTheDocument()
    await waitFor(() => expect(stored()).toBeNull())
  })

  it('revogada só aparece quando a internet volta: sai do modo offline para o login', async () => {
    localStorage.setItem(KEY, JSON.stringify(session(now() - 60)))
    renderApp()
    await screen.findByRole('heading', { level: 1, name: 'Meus cadernos' }, { timeout: 4000 })
    rede = 'revogada'
    act(() => { window.dispatchEvent(new Event('online')) })
    expect(await screen.findByRole('button', { name: /entrar com google/i }, { timeout: 20000 })).toBeInTheDocument()
  })

  it('aparelho marcado como offline (navigator.onLine = false): entra na hora, sem esperar', async () => {
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    try {
      localStorage.setItem(KEY, JSON.stringify(session(now() - 60)))
      const t0 = Date.now()
      renderApp()
      expect(await screen.findByRole('heading', { level: 1, name: 'Meus cadernos' }, { timeout: 1000 })).toBeInTheDocument()
      expect(Date.now() - t0).toBeLessThan(1000)
    } finally {
      onLine.mockRestore()
    }
  })

  it('sem conta guardada e sem internet: tela de login normal', async () => {
    renderApp()
    expect(await screen.findByRole('button', { name: /entrar com google/i })).toBeInTheDocument()
  })

  it('Sair sem internet apaga a conta do aparelho', async () => {
    const u = userEvent.setup()
    localStorage.setItem(KEY, JSON.stringify(session(now() - 60)))
    renderApp()
    await screen.findByRole('heading', { level: 1, name: 'Meus cadernos' }, { timeout: 4000 })
    await u.click(screen.getByRole('button', { name: 'Menu de Pessoa Teste' }))
    await u.click(screen.getByRole('menuitem', { name: 'Sair' }))
    expect(await screen.findByRole('button', { name: /entrar com google/i })).toBeInTheDocument()
    expect(stored()).toBeNull()
  })

  it('Sair sem internet e a internet volta logo depois: continua deslogado', async () => {
    const u = userEvent.setup()
    localStorage.setItem(KEY, JSON.stringify(session(now() - 60)))
    renderApp()
    await screen.findByRole('heading', { level: 1, name: 'Meus cadernos' }, { timeout: 4000 })
    await u.click(screen.getByRole('button', { name: 'Menu de Pessoa Teste' }))
    await u.click(screen.getByRole('menuitem', { name: 'Sair' }))
    await screen.findByRole('button', { name: /entrar com google/i })
    // a renovação que o supabase-js ainda tentava agora consegue: o app não pode relogar
    rede = 'online'
    act(() => { window.dispatchEvent(new Event('online')) })
    await waitFor(() => expect(pedidos.filter((p) => p.includes('/auth/v1/token')).length).toBeGreaterThan(3), { timeout: 15000 })
    await new Promise((r) => setTimeout(r, 4000))
    expect(screen.getByRole('button', { name: /entrar com google/i })).toBeInTheDocument()
    expect(stored()).toBeNull()
  })
})
