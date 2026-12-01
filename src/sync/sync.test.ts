import { beforeEach, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { db } from '../db/db'
import { createFolder, createNotebook, createPdfNotebook, listFolders, listNotebooks, listPages, updateNotebook } from '../db/repo'
import { notebookToRow, rowToNotebook, shouldApplyRemote } from './mapping'
import { downloadPdf, pdfPath, syncNow } from './sync'

type Row = Record<string, unknown> & { id: string; server_updated_at?: string }

/** Supabase em memória: só o que a sincronização usa. */
function fakeSupabase() {
  const tables: Record<string, Row[]> = { folders: [], notebooks: [], pages: [], elements: [] }
  const files: Record<string, Blob> = {}
  let clock = 0
  const client = {
    from(name: string) {
      return {
        async upsert(rows: Row[]) {
          for (const row of rows) {
            const stamped = { ...row, server_updated_at: new Date(Date.UTC(2026, 0, 1) + ++clock).toISOString() }
            tables[name] = tables[name].filter((r) => r.id !== row.id).concat(stamped)
          }
          return { error: null }
        },
        select() {
          let since = ''
          let max = Infinity
          const q = {
            gt(_col: string, v: string) { since = v; return q },
            order() { return q },
            limit(n: number) { max = n; return q },
            then(resolve: (v: { data: Row[]; error: null }) => void) {
              const data = tables[name]
                .filter((r) => r.server_updated_at! > since)
                .sort((a, b) => a.server_updated_at!.localeCompare(b.server_updated_at!))
                .slice(0, max)
              resolve({ data, error: null })
            },
          }
          return q
        },
      }
    },
    storage: {
      from() {
        return {
          async upload(path: string, blob: Blob) { files[path] = blob; return { error: null } },
          async download(path: string) {
            return files[path] ? { data: files[path], error: null } : { data: null, error: { message: 'not found' } }
          },
        }
      },
    },
  }
  return { client: client as unknown as SupabaseClient, tables, files }
}

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})

describe('mapeamento', () => {
  it('ida e volta preserva o caderno (com a capa) e zera o dirty', async () => {
    const nb = await createNotebook('u1', { title: 'A', paper: 'grid', cover: '#2f5d50' })
    expect(notebookToRow(nb).cover_color).toBe('#2f5d50')
    expect(rowToNotebook(notebookToRow(nb))).toEqual({ ...nb, dirty: 0 })
  })
  it('a estrela vai e volta do servidor; caderno antigo sem o campo fica sem estrela', async () => {
    const nb = await createNotebook('u1', { title: 'A', paper: 'grid' })
    expect(notebookToRow({ ...nb, favorite: true }).favorite).toBe(true)
    expect(rowToNotebook(notebookToRow({ ...nb, favorite: true })).favorite).toBe(true)
    const { favorite: _, ...antigo } = nb
    expect(notebookToRow(antigo).favorite).toBe(false)
  })
  it('alteração local pendente só perde para versão remota mais nova', () => {
    expect(shouldApplyRemote(undefined, 1)).toBe(true)
    expect(shouldApplyRemote({ dirty: 0, updatedAt: 10 }, 5)).toBe(true)
    expect(shouldApplyRemote({ dirty: 1, updatedAt: 10 }, 5)).toBe(false)
    expect(shouldApplyRemote({ dirty: 1, updatedAt: 10 }, 11)).toBe(true)
  })
})

describe('syncNow', () => {
  it('envia alterações, limpa o dirty e não envia dados de outro usuário', async () => {
    const { client, tables } = fakeSupabase()
    const nb = await createNotebook('u1', { title: 'Meu', paper: 'grid' })
    await createNotebook('local', { title: 'Modo local', paper: 'plain' })

    await syncNow(client, 'u1')

    expect(tables.notebooks.map((r) => r.title)).toEqual(['Meu'])
    expect(tables.pages).toHaveLength(1)
    expect((await db.notebooks.get(nb.id))?.dirty).toBe(0)
  })

  it('outro aparelho recebe os cadernos e o PDF', async () => {
    const { client, files } = fakeSupabase()
    const nb = await createNotebook('u1', { title: 'Química', paper: 'grid' })
    const pdfNb = await createPdfNotebook('u1', {
      title: 'Apostila', fileName: 'a.pdf', data: new TextEncoder().encode('%PDF-1.7').buffer, pageSizes: [{ width: 600, height: 800 }],
    })
    await syncNow(client, 'u1')
    expect(Object.keys(files)).toEqual([pdfPath('u1', pdfNb.pdfId!)])

    // "outro aparelho": banco local vazio
    await Promise.all(db.tables.map((t) => t.clear()))
    const { pulled } = await syncNow(client, 'u1')
    expect(pulled).toBeGreaterThanOrEqual(4)
    expect((await listNotebooks('u1')).map((n) => n.title).sort()).toEqual(['Apostila', 'Química'])
    expect(await listPages(nb.id)).toHaveLength(1)

    const uploaded = files[pdfPath('u1', pdfNb.pdfId!)]
    expect(uploaded.type).toBe('application/pdf')
    expect(new TextDecoder().decode(await uploaded.arrayBuffer())).toBe('%PDF-1.7')

    const bytes = await downloadPdf(client, 'u1', pdfNb.pdfId!)
    expect(new TextDecoder().decode(bytes)).toBe('%PDF-1.7')
    expect(await db.pdfs.get(pdfNb.pdfId!)).toMatchObject({ uploaded: 1, userId: 'u1', size: 8 })
  })

  it('pastas e a pasta de cada caderno chegam ao outro aparelho', async () => {
    const { client, tables } = fakeSupabase()
    const ti = await createFolder('u1', 'TI')
    await createNotebook('u1', { title: 'Redes', paper: 'grid', folderId: ti.id })
    await syncNow(client, 'u1')
    expect(tables.folders.map((r) => r.name)).toEqual(['TI'])
    expect(tables.notebooks[0].folder_id).toBe(ti.id)

    await Promise.all(db.tables.map((t) => t.clear()))
    await syncNow(client, 'u1')
    expect((await listFolders('u1')).map((f) => f.name)).toEqual(['TI'])
    expect((await listNotebooks('u1'))[0]).toMatchObject({ title: 'Redes', folderId: ti.id })
  })

  it('uma segunda sincronização não baixa de novo o que já tem', async () => {
    const { client } = fakeSupabase()
    await createNotebook('u1', { title: 'A', paper: 'plain' })
    await syncNow(client, 'u1')
    const second = await syncNow(client, 'u1')
    expect(second).toEqual({ pushed: 0, pulled: 0 })
  })

  it('edição feita depois do envio continua pendente', async () => {
    const { client } = fakeSupabase()
    const nb = await createNotebook('u1', { title: 'A', paper: 'plain' })
    await syncNow(client, 'u1')
    await updateNotebook(nb.id, { title: 'B' })
    expect((await db.notebooks.get(nb.id))?.dirty).toBe(1)
    await syncNow(client, 'u1')
    expect((await db.notebooks.get(nb.id))).toMatchObject({ title: 'B', dirty: 0 })
  })
})
