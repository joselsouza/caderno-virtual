import type { ElementData, Folder, Notebook, Page, PageElement } from '../db/types'

/** Linhas como existem no Postgres (snake_case). */
export interface FolderRow {
  id: string; user_id: string; name: string; created_at: number; updated_at: number; deleted: boolean
  server_updated_at?: string
}
export interface NotebookRow {
  id: string; user_id: string; title: string; kind: Notebook['kind']; paper: Notebook['paper']
  cover_color: string | null; folder_id: string | null; pdf_id: string | null; favorite: boolean; created_at: number; updated_at: number; deleted: boolean
  server_updated_at?: string
}
export interface PageRow {
  id: string; user_id: string; notebook_id: string; idx: number; width: number; height: number
  paper: Page['paper']; pdf_page_index: number | null; created_at: number; updated_at: number
  deleted: boolean; server_updated_at?: string
}
export interface ElementRow {
  id: string; user_id: string; notebook_id: string; page_id: string; z: number; data: ElementData
  created_at: number; updated_at: number; deleted: boolean; server_updated_at?: string
}

export const folderToRow = (f: Folder): FolderRow => ({
  id: f.id, user_id: f.userId, name: f.name, created_at: f.createdAt, updated_at: f.updatedAt, deleted: f.deleted === 1,
})
export const rowToFolder = (r: FolderRow): Folder => ({
  id: r.id, userId: r.user_id, name: r.name, createdAt: Number(r.created_at), updatedAt: Number(r.updated_at),
  deleted: r.deleted ? 1 : 0, dirty: 0,
})

export const notebookToRow = (n: Notebook): NotebookRow => ({
  id: n.id, user_id: n.userId, title: n.title, kind: n.kind, paper: n.paper, cover_color: n.cover ?? null, folder_id: n.folderId ?? null, pdf_id: n.pdfId,
  favorite: n.favorite === true,
  created_at: n.createdAt, updated_at: n.updatedAt, deleted: n.deleted === 1,
})
export const rowToNotebook = (r: NotebookRow): Notebook => ({
  id: r.id, userId: r.user_id, title: r.title, kind: r.kind, paper: r.paper, cover: r.cover_color ?? null, folderId: r.folder_id ?? null, pdfId: r.pdf_id,
  favorite: r.favorite === true,
  createdAt: Number(r.created_at), updatedAt: Number(r.updated_at), deleted: r.deleted ? 1 : 0, dirty: 0,
})

export const pageToRow = (p: Page): PageRow => ({
  id: p.id, user_id: p.userId, notebook_id: p.notebookId, idx: p.index, width: p.width,
  height: p.height, paper: p.paper, pdf_page_index: p.pdfPageIndex, created_at: p.createdAt,
  updated_at: p.updatedAt, deleted: p.deleted === 1,
})
export const rowToPage = (r: PageRow): Page => ({
  id: r.id, userId: r.user_id, notebookId: r.notebook_id, index: r.idx, width: Number(r.width),
  height: Number(r.height), paper: r.paper, pdfPageIndex: r.pdf_page_index,
  createdAt: Number(r.created_at), updatedAt: Number(r.updated_at), deleted: r.deleted ? 1 : 0, dirty: 0,
})

export const elementToRow = (e: PageElement): ElementRow => ({
  id: e.id, user_id: e.userId, notebook_id: e.notebookId, page_id: e.pageId, z: e.z, data: e.data,
  created_at: e.createdAt, updated_at: e.updatedAt, deleted: e.deleted === 1,
})
export const rowToElement = (r: ElementRow): PageElement => ({
  id: r.id, userId: r.user_id, notebookId: r.notebook_id, pageId: r.page_id, z: Number(r.z), data: r.data,
  createdAt: Number(r.created_at), updatedAt: Number(r.updated_at), deleted: r.deleted ? 1 : 0, dirty: 0,
})

/**
 * Decide se uma linha vinda do servidor deve substituir a local.
 * Alterações locais pendentes só perdem para versões mais novas (last-write-wins por registro).
 */
export function shouldApplyRemote(local: { dirty: 0 | 1; updatedAt: number } | undefined, remoteUpdatedAt: number): boolean {
  if (!local) return true
  if (local.dirty === 0) return true
  return remoteUpdatedAt > local.updatedAt
}
