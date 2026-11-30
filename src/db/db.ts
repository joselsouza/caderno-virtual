import Dexie, { type EntityTable } from 'dexie'
import type { Folder, Meta, Notebook, Page, PageElement, PdfFile } from './types'

export class CadernoDB extends Dexie {
  folders!: EntityTable<Folder, 'id'>
  notebooks!: EntityTable<Notebook, 'id'>
  pages!: EntityTable<Page, 'id'>
  elements!: EntityTable<PageElement, 'id'>
  pdfs!: EntityTable<PdfFile, 'id'>
  meta!: EntityTable<Meta, 'key'>

  constructor(name = 'caderno-virtual') {
    super(name)
    this.version(1).stores({
      notebooks: 'id, userId, dirty',
      pages: 'id, notebookId, userId, dirty',
      elements: 'id, notebookId, pageId, userId, dirty',
      pdfs: 'id, userId, uploaded',
      meta: 'key',
    })
    // v2: pastas
    this.version(2).stores({ folders: 'id, userId, dirty' })
  }
}

export const db = new CadernoDB()
