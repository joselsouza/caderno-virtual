import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../db/db'
import { createNotebook, listElements } from '../db/repo'
import type { StrokeData } from '../db/types'
import { useDoc } from './docStore'
import { translateElement } from './geometry'

const line: StrokeData = { type: 'stroke', tool: 'pen', color: '#000', size: 2, pressure: true, points: [[0, 0, 0.5], [10, 10, 0.5]] }
const flush = () => new Promise((r) => setTimeout(r, 20))

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  useDoc.getState().reset()
})

describe('documento (desfazer/refazer)', () => {
  it('desenha, move, desfaz e refaz gravando no banco local', async () => {
    const nb = await createNotebook('u1', { title: 'A', paper: 'grid' })
    await useDoc.getState().load(nb.id)
    const page = useDoc.getState().pages[0]
    const doc = () => useDoc.getState()

    const el = doc().makeElement(page, line)
    doc().commit([{ before: null, after: el }])
    expect(doc().elements[page.id]).toHaveLength(1)

    const moved = translateElement(el, 5, 5)
    doc().commit([{ before: el, after: moved }])
    expect((doc().elements[page.id][0].data as StrokeData).points[0]).toEqual([5, 5, 0.5])

    doc().undo()
    expect((doc().elements[page.id][0].data as StrokeData).points[0]).toEqual([0, 0, 0.5])
    doc().undo()
    expect(doc().elements[page.id]).toHaveLength(0)
    await flush()
    expect(await listElements(nb.id)).toHaveLength(0)

    doc().redo()
    doc().redo()
    await flush()
    const saved = await listElements(nb.id)
    expect(saved).toHaveLength(1)
    expect((saved[0].data as StrokeData).points[0]).toEqual([5, 5, 0.5])
    expect(doc().redoStack).toHaveLength(0)
  })

  it('nova ação limpa o "refazer"', async () => {
    const nb = await createNotebook('u1', { title: 'A', paper: 'plain' })
    await useDoc.getState().load(nb.id)
    const page = useDoc.getState().pages[0]
    const d = useDoc.getState()
    d.commit([{ before: null, after: d.makeElement(page, line) }])
    useDoc.getState().undo()
    expect(useDoc.getState().redoStack).toHaveLength(1)
    useDoc.getState().commit([{ before: null, after: useDoc.getState().makeElement(page, line) }])
    expect(useDoc.getState().redoStack).toHaveLength(0)
  })

  it('caderno inexistente fica "missing"', async () => {
    await useDoc.getState().load('nao-existe')
    expect(useDoc.getState().status).toBe('missing')
  })
})

describe('exclusão de página no editor', () => {
  it('remove a página e limpa o histórico dela', async () => {
    const nb = await createNotebook('u1', { title: 'A', paper: 'plain' })
    await useDoc.getState().load(nb.id)
    await useDoc.getState().addPage()
    const doc = () => useDoc.getState()
    const [p1, p2] = doc().pages
    doc().commit([{ before: null, after: doc().makeElement(p1, line) }])
    doc().commit([{ before: null, after: doc().makeElement(p2, line) }])
    await flush()

    await doc().deletePage(p2.id)
    expect(doc().pages.map((p) => p.id)).toEqual([p1.id])
    expect(doc().elements[p2.id]).toBeUndefined()
    expect(doc().undoStack).toHaveLength(1)

    doc().undo()
    await flush()
    expect(await listElements(nb.id)).toHaveLength(0)
  })
})
