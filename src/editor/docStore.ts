import { create } from 'zustand'
import { addPage, deletePage, getNotebook, listElements, listPages, saveElements, touchNotebook } from '../db/repo'
import type { ElementData, Notebook, Page, PageElement } from '../db/types'
import { newId } from '../lib/id'

/** Uma alteração reversível: before=null é inclusão, after=null é exclusão. */
export interface Change { before: PageElement | null; after: PageElement | null }

const MAX_HISTORY = 200

interface DocState {
  notebook: Notebook | null
  pages: Page[]
  elements: Record<string, PageElement[]>
  undoStack: Change[][]
  redoStack: Change[][]
  status: 'idle' | 'loading' | 'ready' | 'missing'
  load: (notebookId: string) => Promise<void>
  reset: () => void
  commit: (changes: Change[]) => void
  undo: () => void
  redo: () => void
  addPage: () => Promise<void>
  deletePage: (pageId: string) => Promise<void>
  makeElement: (page: Page, data: ElementData) => PageElement
}

function groupByPage(list: PageElement[]): Record<string, PageElement[]> {
  const out: Record<string, PageElement[]> = {}
  for (const el of list) (out[el.pageId] ??= []).push(el)
  return out
}

/** Aplica alterações no sentido indicado e devolve o novo estado + o que gravar. */
export function applyChanges(
  elements: Record<string, PageElement[]>,
  changes: Change[],
  direction: 'forward' | 'back',
) {
  const next = { ...elements }
  const upserts: PageElement[] = []
  const removals: PageElement[] = []
  for (const c of changes) {
    const target = direction === 'forward' ? c.after : c.before
    const other = direction === 'forward' ? c.before : c.after
    const ref = (target ?? other)!
    const list = (next[ref.pageId] ?? []).filter((e) => e.id !== ref.id)
    if (target) {
      list.push(target)
      list.sort((a, b) => a.z - b.z)
      upserts.push(target)
    } else {
      removals.push(other!)
    }
    next[ref.pageId] = list
  }
  return { next, upserts, removals }
}

export const useDoc = create<DocState>((set, get) => {
  const persist = (upserts: PageElement[], removals: PageElement[]) => {
    const nb = get().notebook
    saveElements(upserts, removals)
      .then(() => nb && touchNotebook(nb.id))
      .catch((e) => console.error('Não foi possível salvar:', e))
  }

  return {
    notebook: null,
    pages: [],
    elements: {},
    undoStack: [],
    redoStack: [],
    status: 'idle',

    async load(notebookId) {
      set({ status: 'loading', notebook: null, pages: [], elements: {}, undoStack: [], redoStack: [] })
      const notebook = await getNotebook(notebookId)
      if (!notebook) return set({ status: 'missing' })
      const [pages, elements] = await Promise.all([listPages(notebookId), listElements(notebookId)])
      set({ notebook, pages, elements: groupByPage(elements), status: 'ready' })
    },

    reset() {
      set({ notebook: null, pages: [], elements: {}, undoStack: [], redoStack: [], status: 'idle' })
    },

    commit(changes) {
      if (changes.length === 0) return
      const { next, upserts, removals } = applyChanges(get().elements, changes, 'forward')
      set((s) => ({
        elements: next,
        undoStack: [...s.undoStack, changes].slice(-MAX_HISTORY),
        redoStack: [],
      }))
      persist(upserts, removals)
    },

    undo() {
      const { undoStack } = get()
      const changes = undoStack[undoStack.length - 1]
      if (!changes) return
      const { next, upserts, removals } = applyChanges(get().elements, changes, 'back')
      set((s) => ({ elements: next, undoStack: s.undoStack.slice(0, -1), redoStack: [...s.redoStack, changes] }))
      persist(upserts, removals)
    },

    redo() {
      const { redoStack } = get()
      const changes = redoStack[redoStack.length - 1]
      if (!changes) return
      const { next, upserts, removals } = applyChanges(get().elements, changes, 'forward')
      set((s) => ({ elements: next, redoStack: s.redoStack.slice(0, -1), undoStack: [...s.undoStack, changes] }))
      persist(upserts, removals)
    },

    async addPage() {
      const nb = get().notebook
      if (!nb) return
      const page = await addPage(nb)
      set((s) => ({ pages: [...s.pages, page] }))
    },

    async deletePage(pageId) {
      await deletePage(pageId)
      // Tira do histórico o que era dessa página, para o desfazer não ressuscitar traços numa página apagada
      const touches = (c: Change) => (c.before ?? c.after)!.pageId === pageId
      const prune = (stack: Change[][]) =>
        stack.map((batch) => batch.filter((c) => !touches(c))).filter((batch) => batch.length > 0)
      set((s) => {
        const elements = { ...s.elements }
        delete elements[pageId]
        return {
          pages: s.pages.filter((p) => p.id !== pageId),
          elements,
          undoStack: prune(s.undoStack),
          redoStack: prune(s.redoStack),
        }
      })
    },

    makeElement(page, data) {
      const list = get().elements[page.id] ?? []
      const z = list.length ? list[list.length - 1].z + 1 : 0
      const t = Date.now()
      return {
        id: newId(), pageId: page.id, notebookId: page.notebookId, userId: page.userId,
        z, data, createdAt: t, updatedAt: t, deleted: 0, dirty: 1,
      }
    },
  }
})
