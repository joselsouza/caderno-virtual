import { act, render, screen, within } from '@testing-library/react'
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

  it('quando o Supabase recusa o login, não mostra pop-up: o botão volta a ficar disponível', async () => {
    const { client, auth } = fakeAuthClient(null)
    auth.signInWithOAuth.mockResolvedValueOnce({ data: {}, error: new Error('provider is not enabled') })
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    renderApp('/', { client })
    await userEvent.click(await screen.findByRole('button', { name: /entrar com google/i }))
    expect(await screen.findByRole('button', { name: /entrar com google/i })).toBeEnabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(log).toHaveBeenCalled()
    log.mockRestore()
  })

  it('com sessão, abre os cadernos e mostra o usuário; "Sair" volta ao login', async () => {
    const { client, auth } = fakeAuthClient(session)
    renderApp('/', { client })
    expect(await screen.findByText('Meus cadernos')).toBeInTheDocument()
    expect(screen.getByText('Pessoa Teste')).toBeInTheDocument()
    // as listas ficam no rodapé; foto/nome abrem só o e-mail e o Sair
    const footer = screen.getByRole('navigation', { name: 'Navegação' })
    for (const item of ['Início', 'Minhas pastas', 'Meus cadernos', 'Favoritos', "PDF's"]) {
      expect(within(footer).getByRole('link', { name: item })).toBeInTheDocument()
    }
    await userEvent.click(screen.getByRole('button', { name: 'Menu de Pessoa Teste' }))
    expect(screen.getByText('pessoa@exemplo.com')).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Minhas pastas' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('menuitem', { name: 'Sair' }))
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

  it('sem Supabase configurado, desativa o botão (sem aviso na tela)', async () => {
    renderApp('/', { client: null })
    expect(await screen.findByRole('button', { name: /entrar com google/i })).toBeDisabled()
    expect(screen.queryByText(/supabase não configurado/i)).not.toBeInTheDocument()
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

describe('pastas (modo local de desenvolvimento)', () => {
  it('cria pasta, cria caderno dentro, move outro para ela e exclui sem perder cadernos', async () => {
    const u = userEvent.setup()
    renderApp('/', { client: null, localModeAllowed: true })
    await u.click(await screen.findByText(/continuar sem conta/i))

    // nova pasta
    await u.click(await screen.findByRole('button', { name: /novo/i }))
    await u.click(screen.getByRole('menuitem', { name: /nova pasta/i }))
    await u.type(screen.getByLabelText('Nome da pasta'), 'Concurso Público')
    await u.click(screen.getByRole('button', { name: 'Criar pasta' }))
    expect(await screen.findByText('0 cadernos')).toBeInTheDocument()

    // entra na pasta e cria um caderno lá dentro
    await u.click(screen.getByRole('button', { name: 'Abrir pasta Concurso Público' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Concurso Público' })).toBeInTheDocument()
    expect(screen.getByText('Esta pasta está vazia.')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: /novo/i }))
    expect(screen.queryByRole('menuitem', { name: /nova pasta/i })).not.toBeInTheDocument()
    await u.click(screen.getByRole('menuitem', { name: /novo caderno/i }))
    await u.type(screen.getByLabelText('Nome'), 'Português')
    await u.click(screen.getByRole('button', { name: 'Criar' }))
    await screen.findByRole('heading', { level: 1, name: 'Português' })

    // voltar do editor cai dentro da pasta
    await u.click(screen.getByRole('button', { name: 'Voltar aos cadernos' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Concurso Público' })).toBeInTheDocument()
    expect(await screen.findByText('Português')).toBeInTheDocument()

    // na raiz: a pasta mostra 1 caderno e o caderno não aparece solto
    await u.click(screen.getByRole('button', { name: 'Voltar para Meus cadernos' }))
    expect(await screen.findByText('1 caderno')).toBeInTheDocument()
    expect(screen.queryByText('Português')).not.toBeInTheDocument()

    // cria um caderno solto e move para a pasta
    await u.click(screen.getByRole('button', { name: /novo/i }))
    await u.click(screen.getByRole('menuitem', { name: /novo caderno/i }))
    await u.type(screen.getByLabelText('Nome'), 'Direito')
    await u.click(screen.getByRole('button', { name: 'Criar' }))
    await screen.findByRole('heading', { level: 1, name: 'Direito' })
    await u.click(screen.getByRole('button', { name: 'Voltar aos cadernos' }))
    await screen.findByRole('heading', { level: 3, name: 'Direito' })
    await u.click(screen.getByRole('button', { name: 'Opções do caderno' }))
    await u.click(screen.getByRole('menuitem', { name: 'Mover para pasta' }))
    await u.click(screen.getByRole('radio', { name: /concurso público/i }))
    await u.click(screen.getByRole('button', { name: 'Mover' }))
    expect(await screen.findByText('2 cadernos')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 3, name: 'Direito' })).not.toBeInTheDocument()

    // excluir a pasta devolve os cadernos para a raiz
    await u.click(screen.getByRole('button', { name: 'Opções da pasta' }))
    await u.click(screen.getByRole('menuitem', { name: 'Excluir pasta' }))
    expect(screen.getByText(/não serão apagados/)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Excluir pasta' }))
    expect(await screen.findByRole('heading', { level: 3, name: 'Direito' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Português' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 2, name: 'Pastas' })).not.toBeInTheDocument()
  })
})

describe('rodapé: Minhas pastas | Meus cadernos | PDF\'s', () => {
  it('cada lista mostra só o seu tipo, e a página inicial continua igual', async () => {
    const u = userEvent.setup()
    // dados prontos: 1 pasta com 1 caderno, 1 caderno solto e 1 PDF
    const { createFolder, createNotebook, createPdfNotebook } = await import('../db/repo')
    const ti = await createFolder('local', 'TI')
    await createNotebook('local', { title: 'Redes', paper: 'grid', folderId: ti.id })
    await createNotebook('local', { title: 'Rascunhos', paper: 'plain' })
    await createPdfNotebook('local', { title: 'Edital', fileName: 'e.pdf', data: new ArrayBuffer(4), pageSizes: [{ width: 1, height: 1 }] })
    await createPdfNotebook('local', { title: 'Prova 2023', fileName: 'p.pdf', data: new ArrayBuffer(4), pageSizes: [{ width: 1, height: 1 }], folderId: ti.id })
    localStorage.setItem('caderno.localMode', '1')
    renderApp('/', { client: null, localModeAllowed: true })

    // página inicial: pasta + itens soltos (Redes fica dentro da pasta)
    expect(await screen.findByRole('heading', { level: 1, name: 'Meus cadernos' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { level: 2, name: 'Pastas' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Rascunhos' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Edital' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 3, name: 'Redes' })).not.toBeInTheDocument()
    // PDFs não ficam entre os cadernos: vão para "PDF's"
    const cadernos = screen.getByRole('region', { name: 'Cadernos' })
    const pdfs = screen.getByRole('region', { name: "PDF's" })
    expect(within(cadernos).getByRole('heading', { level: 3, name: 'Rascunhos' })).toBeInTheDocument()
    expect(within(cadernos).queryByRole('heading', { level: 3, name: 'Edital' })).not.toBeInTheDocument()
    expect(within(pdfs).getByRole('heading', { level: 3, name: 'Edital' })).toBeInTheDocument()
    expect(within(pdfs).getByText("PDF's", { selector: 'h2' })).toBeInTheDocument()
    // a pasta conta cadernos e PDFs separados
    expect(screen.getByText('1 caderno · 1 PDF')).toBeInTheDocument()

    const go = async (item: string) => {
      await u.click(within(screen.getByRole('navigation', { name: 'Navegação' })).getByRole('link', { name: item }))
    }

    await go('Minhas pastas')
    expect(await screen.findByRole('heading', { level: 1, name: 'Minhas pastas' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'TI' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 3, name: 'Rascunhos' })).not.toBeInTheDocument()

    await go('Meus cadernos')
    expect(await screen.findByRole('heading', { level: 1, name: 'Meus cadernos' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Redes' })).toBeInTheDocument()
    expect(screen.getByText(/TI ·/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Rascunhos' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 3, name: 'Edital' })).not.toBeInTheDocument()

    await go("PDF's")
    expect(await screen.findByRole('heading', { level: 1, name: "PDF's" })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Edital' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Prova 2023' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 3, name: 'Rascunhos' })).not.toBeInTheDocument()

    // + Novo mostra só o que faz sentido na lista de PDFs
    await u.click(screen.getByRole('button', { name: /novo/i }))
    expect(screen.getByRole('menuitem', { name: /abrir novo pdf/i })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: /nova pasta/i })).not.toBeInTheDocument()

    await u.click(screen.getByRole('button', { name: 'Voltar para Meus cadernos' }))
    expect(await screen.findByRole('heading', { level: 2, name: 'Pastas' })).toBeInTheDocument()
  })
})

describe('favoritos', () => {
  it('a estrela favorita vários; o favorito aparece na seção de sempre e em Favoritos', async () => {
    const u = userEvent.setup()
    const { createFolder, createNotebook, createPdfNotebook } = await import('../db/repo')
    const ti = await createFolder('local', 'TI')
    await createNotebook('local', { title: 'Redes', paper: 'grid', folderId: ti.id })
    await createNotebook('local', { title: 'Rascunhos', paper: 'plain' })
    await createNotebook('local', { title: 'Diário', paper: 'plain' })
    await createPdfNotebook('local', { title: 'Edital', fileName: 'e.pdf', data: new ArrayBuffer(4), pageSizes: [{ width: 1, height: 1 }] })
    localStorage.setItem('caderno.localMode', '1')
    renderApp('/', { client: null, localModeAllowed: true })

    await screen.findByRole('heading', { level: 3, name: 'Rascunhos' })
    expect(screen.queryByRole('region', { name: 'Favoritos' })).not.toBeInTheDocument()

    await u.click(screen.getByRole('button', { name: 'Favoritar Rascunhos' }))
    await u.click(screen.getByRole('button', { name: 'Favoritar Edital' }))

    // aparece em Favoritos e continua na seção de sempre
    const favs = await screen.findByRole('region', { name: 'Favoritos' })
    expect(await within(favs).findByRole('heading', { level: 3, name: 'Edital' })).toBeInTheDocument()
    expect(within(favs).getByRole('heading', { level: 3, name: 'Rascunhos' })).toBeInTheDocument()
    expect(within(favs).queryByRole('heading', { level: 3, name: 'Diário' })).not.toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Cadernos' })).getByRole('heading', { level: 3, name: 'Rascunhos' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: "PDF's" })).getByRole('heading', { level: 3, name: 'Edital' })).toBeInTheDocument()
    expect(within(favs).getByRole('button', { name: 'Tirar Rascunhos dos favoritos' })).toHaveAttribute('aria-pressed', 'true')

    // caderno dentro de pasta: favorita pela lista "Meus cadernos" e aparece em Favoritos no rodapé
    const nav = () => within(screen.getByRole('navigation', { name: 'Navegação' }))
    await u.click(nav().getByRole('link', { name: 'Meus cadernos' }))
    await u.click(await screen.findByRole('button', { name: 'Favoritar Redes' }))
    await u.click(nav().getByRole('link', { name: 'Favoritos' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Favoritos' })).toBeInTheDocument()
    for (const t of ['Redes', 'Rascunhos', 'Edital']) {
      expect(await screen.findByRole('heading', { level: 3, name: t })).toBeInTheDocument()
    }
    expect(screen.queryByRole('heading', { level: 3, name: 'Diário' })).not.toBeInTheDocument()

    // tirar a estrela remove só de Favoritos
    await u.click(screen.getByRole('button', { name: 'Tirar Redes dos favoritos' }))
    await vi.waitFor(() => expect(screen.queryByRole('heading', { level: 3, name: 'Redes' })).not.toBeInTheDocument())
    await u.click(nav().getByRole('link', { name: 'Meus cadernos' }))
    expect(await screen.findByRole('heading', { level: 3, name: 'Redes' })).toBeInTheDocument()
  })
})

describe('importar caderno: somente PDF', () => {
  it('arquivo que não é PDF fica bloqueado; PDF libera o Importar e sugere o nome', async () => {
    const u = userEvent.setup({ applyAccept: false })
    renderApp('/', { client: null, localModeAllowed: true })
    await u.click(await screen.findByText(/continuar sem conta/i))
    await u.click(await screen.findByRole('button', { name: /novo/i }))
    await u.click(screen.getByRole('menuitem', { name: /importar caderno/i }))
    const input = screen.getByLabelText('Arquivo') as HTMLInputElement
    expect(input.accept).toBe('application/pdf,.pdf')
    const importar = screen.getByRole('button', { name: 'Importar' })
    expect(importar).toBeDisabled()

    // imagem renomeada para .pdf: o conteúdo denuncia
    await u.upload(input, new File(['\x89PNG\r\n'], 'foto.pdf', { type: 'application/pdf' }))
    expect(await screen.findByText(/não é um PDF/)).toBeInTheDocument()
    expect(importar).toBeDisabled()
    // texto comum
    await u.upload(input, new File(['ola'], 'notas.txt', { type: 'text/plain' }))
    expect(importar).toBeDisabled()

    // PDF de verdade
    await u.upload(input, new File(['%PDF-1.7\n%...'], 'Caderno de Física.pdf', { type: 'application/pdf' }))
    expect(await screen.findByText('Caderno de Física.pdf')).toBeInTheDocument()
    expect(screen.getByLabelText('Nome')).toHaveValue('Caderno de Física')
    expect(importar).toBeEnabled()
  })
})

describe('volta do Google (?code=) nunca deixa tela branca', () => {
  function renderCallback(client: SupabaseClient, loginTimeoutMs: number) {
    window.history.replaceState(null, '', '/?code=codigo-teste')
    return render(
      <MemoryRouter initialEntries={['/?code=codigo-teste']}>
        <AuthProvider client={client} localModeAllowed={false} loginTimeoutMs={loginTimeoutMs}>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    )
  }

  it('confirmação do login que não responde: depois do prazo, tela de login com aviso e URL sem ?code=', async () => {
    const { client, auth } = fakeAuthClient(null)
    auth.getSession.mockReturnValue(new Promise(() => {}))
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    renderCallback(client, 50)
    expect(screen.getByRole('status')).toHaveTextContent('Carregando…')
    expect(await screen.findByRole('alert')).toHaveTextContent(/não foi possível concluir o login/i)
    expect(screen.getByRole('button', { name: /entrar com google/i })).toBeEnabled()
    expect(window.location.search).toBe('')
    err.mockRestore()
  })

  it('código inválido ou já usado: tela de login com aviso e URL sem ?code=', async () => {
    const { client } = fakeAuthClient(null)
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    renderCallback(client, 10_000)
    expect(await screen.findByRole('alert')).toHaveTextContent(/não foi possível concluir o login/i)
    expect(window.location.search).toBe('')
    err.mockRestore()
  })

  it('troca bem-sucedida: entra direto, sem aviso', async () => {
    const { client } = fakeAuthClient(session)
    renderCallback(client, 10_000)
    expect(await screen.findByText('Meus cadernos')).toBeInTheDocument()
    expect(screen.queryByText(/não foi possível concluir/i)).not.toBeInTheDocument()
  })
})
