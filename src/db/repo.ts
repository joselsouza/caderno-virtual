import { normalizeCover } from '../lib/covers'
import { newId } from '../lib/id'
import { db } from './db'
import type { Folder, Notebook, Page, PageElement, PaperType } from './types'

export const A4 = { width: 595.28, height: 841.89 } as const

const now = () => Date.now()

function syncBase(userId: string) {
  const t = now()
  return { userId, createdAt: t, updatedAt: t, deleted: 0 as const, dirty: 1 as const }
}

function makePage(
  userId: string,
  notebookId: string,
  index: number,
  size: { width: number; height: number },
  paper: PaperType,
  pdfPageIndex: number | null,
): Page {
  return {
    ...syncBase(userId),
    id: newId(),
    notebookId,
    index,
    width: size.width,
    height: size.height,
    paper,
    pdfPageIndex,
  }
}

/* ---------- Pastas ---------- */

export async function listFolders(userId: string): Promise<Folder[]> {
  const rows = await db.folders.where('userId').equals(userId).toArray()
  return rows.filter((f) => !f.deleted).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }))
}

export async function getFolder(id: string): Promise<Folder | undefined> {
  const f = await db.folders.get(id)
  return f && !f.deleted ? f : undefined
}

export async function createFolder(userId: string, name: string): Promise<Folder> {
  const folder: Folder = { ...syncBase(userId), id: newId(), name: name.trim() || 'Nova pasta' }
  await db.folders.add(folder)
  return folder
}

export async function renameFolder(id: string, name: string): Promise<void> {
  const f = await db.folders.get(id)
  if (!f) throw new Error('Pasta não encontrada.')
  await db.folders.put({ ...f, name: name.trim() || f.name, updatedAt: now(), dirty: 1 })
}

/** Exclui a pasta; os cadernos dela voltam para "Meus cadernos" (nada é apagado). */
export async function deleteFolder(id: string): Promise<void> {
  const t = now()
  await db.transaction('rw', db.folders, db.notebooks, async () => {
    await db.folders.update(id, { deleted: 1, dirty: 1, updatedAt: t })
    await db.notebooks.filter((n) => n.folderId === id).modify({ folderId: null, dirty: 1, updatedAt: t })
  })
}

export async function moveNotebook(id: string, folderId: string | null): Promise<void> {
  await db.notebooks.update(id, { folderId, dirty: 1, updatedAt: now() })
}

/* ---------- Cadernos ---------- */

/** Liga/desliga a estrela. Muda o updatedAt para a escolha vencer na sincronização. */
export async function setFavorite(id: string, favorite: boolean): Promise<void> {
  await db.notebooks.update(id, { favorite, dirty: 1, updatedAt: now() })
}

/** Todos os cadernos do usuário (qualquer pasta), mais recentes primeiro. */
export async function listNotebooks(userId: string): Promise<Notebook[]> {
  const rows = await db.notebooks.where('userId').equals(userId).toArray()
  return rows.filter((n) => !n.deleted).sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function getNotebook(id: string): Promise<Notebook | undefined> {
  const nb = await db.notebooks.get(id)
  return nb && !nb.deleted ? nb : undefined
}

export async function createNotebook(
  userId: string,
  input: { title: string; paper: PaperType; cover?: string; folderId?: string | null },
): Promise<Notebook> {
  const notebook: Notebook = {
    ...syncBase(userId),
    id: newId(),
    folderId: input.folderId ?? null,
    title: input.title.trim() || 'Sem título',
    kind: 'notebook',
    paper: input.paper,
    cover: normalizeCover(input.cover),
    pdfId: null,
    favorite: false,
  }
  const page = makePage(userId, notebook.id, 0, A4, input.paper, null)
  await db.transaction('rw', db.notebooks, db.pages, async () => {
    await db.notebooks.add(notebook)
    await db.pages.add(page)
  })
  return notebook
}

export async function createPdfNotebook(
  userId: string,
  input: {
    title: string
    fileName: string
    data: ArrayBuffer
    pageSizes: { width: number; height: number }[]
    folderId?: string | null
    /**
     * 'pdf' (padrão): fica em PDF's, sem capa.
     * 'notebook': "Importar caderno" — o PDF vira um caderno (capa, seção Cadernos, aceita páginas novas).
     */
    kind?: Notebook['kind']
    cover?: string
  },
): Promise<Notebook> {
  if (input.pageSizes.length === 0) throw new Error('O PDF não tem páginas.')
  const pdfId = newId()
  const kind = input.kind ?? 'pdf'
  const notebook: Notebook = {
    ...syncBase(userId),
    id: newId(),
    title: input.title.trim() || input.fileName.replace(/\.pdf$/i, '') || (kind === 'pdf' ? 'PDF' : 'Caderno importado'),
    folderId: input.folderId ?? null,
    kind,
    paper: 'plain',
    cover: kind === 'notebook' ? normalizeCover(input.cover) : null,
    pdfId,
    favorite: false,
  }
  const pages = input.pageSizes.map((size, i) => makePage(userId, notebook.id, i, size, 'plain', i))
  await db.transaction('rw', db.notebooks, db.pages, db.pdfs, async () => {
    await db.pdfs.add({
      id: pdfId,
      userId,
      name: input.fileName,
      size: input.data.byteLength,
      data: input.data,
      uploaded: 0,
      createdAt: now(),
    })
    await db.notebooks.add(notebook)
    await db.pages.bulkAdd(pages)
  })
  return notebook
}

export async function updateNotebook(
  id: string,
  patch: { title?: string; paper?: PaperType; cover?: string },
): Promise<void> {
  await db.transaction('rw', db.notebooks, db.pages, async () => {
    const nb = await db.notebooks.get(id)
    if (!nb) throw new Error('Caderno não encontrado.')
    const t = now()
    const title = patch.title !== undefined ? patch.title.trim() || nb.title : nb.title
    const paper = nb.kind === 'notebook' && patch.paper ? patch.paper : nb.paper
    const cover = nb.kind === 'notebook' && patch.cover !== undefined ? normalizeCover(patch.cover) : nb.cover
    await db.notebooks.put({ ...nb, title, paper, cover, updatedAt: t, dirty: 1 })
    if (paper !== nb.paper) {
      await db.pages
        .where('notebookId')
        .equals(id)
        .modify({ paper, updatedAt: t, dirty: 1 })
    }
  })
}

export async function touchNotebook(id: string): Promise<void> {
  await db.notebooks.update(id, { updatedAt: now(), dirty: 1 })
}

export async function deleteNotebook(id: string): Promise<void> {
  const t = now()
  const tombstone = { deleted: 1 as const, dirty: 1 as const, updatedAt: t }
  await db.transaction('rw', db.notebooks, db.pages, db.elements, async () => {
    await db.notebooks.update(id, tombstone)
    await db.pages.where('notebookId').equals(id).modify(tombstone)
    await db.elements.where('notebookId').equals(id).modify(tombstone)
  })
}

export async function listPages(notebookId: string): Promise<Page[]> {
  const rows = await db.pages.where('notebookId').equals(notebookId).toArray()
  return rows.filter((p) => !p.deleted).sort((a, b) => a.index - b.index)
}

export async function addPage(notebook: Notebook): Promise<Page> {
  const pages = await listPages(notebook.id)
  const last = pages[pages.length - 1]
  const index = last ? last.index + 1 : 0
  const page = makePage(notebook.userId, notebook.id, index, A4, last?.paper ?? notebook.paper, null)
  await db.pages.add(page)
  await touchNotebook(notebook.id)
  return page
}

/** Exclui a página (lógica) e tudo o que foi escrito nela. As outras páginas mantêm a ordem. */
export async function deletePage(pageId: string): Promise<void> {
  const t = now()
  const tombstone = { deleted: 1 as const, dirty: 1 as const, updatedAt: t }
  await db.transaction('rw', db.notebooks, db.pages, db.elements, async () => {
    const page = await db.pages.get(pageId)
    if (!page) throw new Error('Página não encontrada.')
    await db.pages.update(pageId, tombstone)
    await db.elements.where('pageId').equals(pageId).modify(tombstone)
    await db.notebooks.update(page.notebookId, { updatedAt: t, dirty: 1 })
  })
}

export async function listElements(notebookId: string): Promise<PageElement[]> {
  const rows = await db.elements.where('notebookId').equals(notebookId).toArray()
  return rows.filter((e) => !e.deleted).sort((a, b) => a.z - b.z)
}

/** Grava inclusões/alterações e exclusões (lógicas) de elementos numa única transação. */
export async function saveElements(upserts: PageElement[], removals: PageElement[]): Promise<void> {
  const t = now()
  await db.transaction('rw', db.elements, async () => {
    if (upserts.length) {
      await db.elements.bulkPut(upserts.map((e) => ({ ...e, updatedAt: t, deleted: 0, dirty: 1 })))
    }
    if (removals.length) {
      await db.elements.bulkPut(removals.map((e) => ({ ...e, updatedAt: t, deleted: 1, dirty: 1 })))
    }
  })
}

export async function getPdfData(pdfId: string): Promise<ArrayBuffer | undefined> {
  return (await db.pdfs.get(pdfId))?.data
}
