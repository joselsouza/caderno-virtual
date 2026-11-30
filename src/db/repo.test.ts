import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import {
  A4, addPage, createNotebook, createPdfNotebook, deleteNotebook, getNotebook, listElements,
  listNotebooks, listPages, saveElements, updateNotebook,
} from './repo'
import type { PageElement } from './types'

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})

const element = (pageId: string, notebookId: string, id = 'e1'): PageElement => ({
  id, pageId, notebookId, userId: 'u1', z: 0, createdAt: 1, updatedAt: 1, deleted: 0, dirty: 0,
  data: { type: 'stroke', tool: 'pen', color: '#000', size: 2, pressure: false, points: [[1, 1, 0.5]] },
})

describe('repositório local', () => {
  it('cria caderno com uma página A4 e a folha escolhida', async () => {
    const nb = await createNotebook('u1', { title: '  Física  ', paper: 'grid' })
    expect(nb.title).toBe('Física')
    expect(nb.dirty).toBe(1)
    const pages = await listPages(nb.id)
    expect(pages).toHaveLength(1)
    expect(pages[0]).toMatchObject({ width: A4.width, height: A4.height, paper: 'grid', pdfPageIndex: null })
  })

  it('guarda a cor da capa; sem cor válida usa a padrão; PDF não tem capa', async () => {
    expect((await createNotebook('u1', { title: 'A', paper: 'plain', cover: '#7A1F2B' })).cover).toBe('#7a1f2b')
    expect((await createNotebook('u1', { title: 'B', paper: 'plain', cover: 'azul' })).cover).toBe('#1c1c1c')
    const pdf = await createPdfNotebook('u1', {
      title: 'P', fileName: 'p.pdf', data: new ArrayBuffer(4), pageSizes: [{ width: 1, height: 1 }],
    })
    expect(pdf.cover).toBeNull()
  })

  it('troca a cor da capa ao editar', async () => {
    const nb = await createNotebook('u1', { title: 'A', paper: 'plain', cover: '#1f3a5f' })
    await updateNotebook(nb.id, { cover: '#d9a42b' })
    expect((await getNotebook(nb.id))?.cover).toBe('#d9a42b')
    await updateNotebook(nb.id, { title: 'Só o nome' })
    expect((await getNotebook(nb.id))?.cover).toBe('#d9a42b')
  })

  it('usa "Sem título" quando o nome fica vazio', async () => {
    expect((await createNotebook('u1', { title: '   ', paper: 'plain' })).title).toBe('Sem título')
  })

  it('lista só os cadernos do usuário, mais recentes primeiro', async () => {
    const a = await createNotebook('u1', { title: 'A', paper: 'plain' })
    await createNotebook('u2', { title: 'Outro usuário', paper: 'plain' })
    await new Promise((r) => setTimeout(r, 5))
    const b = await createNotebook('u1', { title: 'B', paper: 'plain' })
    expect((await listNotebooks('u1')).map((n) => n.id)).toEqual([b.id, a.id])
  })

  it('edita nome e folha (inclusive das páginas)', async () => {
    const nb = await createNotebook('u1', { title: 'A', paper: 'plain' })
    await addPage(nb)
    await updateNotebook(nb.id, { title: 'Cálculo', paper: 'grid' })
    expect((await getNotebook(nb.id))?.title).toBe('Cálculo')
    expect((await listPages(nb.id)).map((p) => p.paper)).toEqual(['grid', 'grid'])
  })

  it('adiciona páginas no fim', async () => {
    const nb = await createNotebook('u1', { title: 'A', paper: 'plain' })
    await addPage(nb)
    await addPage(nb)
    expect((await listPages(nb.id)).map((p) => p.index)).toEqual([0, 1, 2])
  })

  it('cria caderno a partir de PDF com uma página por página do PDF', async () => {
    const nb = await createPdfNotebook('u1', {
      title: '', fileName: 'apostila.pdf', data: new TextEncoder().encode('%PDF').buffer,
      pageSizes: [{ width: 612, height: 792 }, { width: 842, height: 595 }],
    })
    expect(nb).toMatchObject({ kind: 'pdf', title: 'apostila' })
    const pages = await listPages(nb.id)
    expect(pages.map((p) => [p.pdfPageIndex, p.width])).toEqual([[0, 612], [1, 842]])
    expect(await db.pdfs.get(nb.pdfId!)).toMatchObject({ name: 'apostila.pdf', uploaded: 0 })
  })

  it('salva e exclui elementos marcando para sincronizar', async () => {
    const nb = await createNotebook('u1', { title: 'A', paper: 'plain' })
    const [page] = await listPages(nb.id)
    await saveElements([element(page.id, nb.id)], [])
    expect(await listElements(nb.id)).toHaveLength(1)
    expect((await db.elements.get('e1'))?.dirty).toBe(1)
    await saveElements([], [element(page.id, nb.id)])
    expect(await listElements(nb.id)).toHaveLength(0)
    expect((await db.elements.get('e1'))?.deleted).toBe(1)
  })

  it('exclusão do caderno é lógica e se propaga para páginas e elementos', async () => {
    const nb = await createNotebook('u1', { title: 'A', paper: 'plain' })
    const [page] = await listPages(nb.id)
    await saveElements([element(page.id, nb.id)], [])
    await deleteNotebook(nb.id)
    expect(await listNotebooks('u1')).toHaveLength(0)
    expect(await getNotebook(nb.id)).toBeUndefined()
    expect((await db.pages.get(page.id))?.deleted).toBe(1)
    expect((await db.elements.get('e1'))?.deleted).toBe(1)
  })
})
