import Dexie, { type EntityTable } from 'dexie'
import type { Meta, Notebook, Page, PageElement, PdfFile } from './types'

export class CadernoDB extends Dexie {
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
  }
}

export const db = new CadernoDB()
