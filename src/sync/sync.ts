import type { SupabaseClient } from '@supabase/supabase-js'
import type { Table } from 'dexie'
import { db } from '../db/db'
import {
  elementToRow, folderToRow, notebookToRow, rowToFolder, pageToRow, rowToElement, rowToNotebook, rowToPage, shouldApplyRemote,
} from './mapping'

export const PDF_BUCKET = 'pdfs'
const PAGE_SIZE = 500

export const pdfPath = (userId: string, pdfId: string) => `${userId}/${pdfId}.pdf`

type Syncable = { id: string; userId: string; dirty: 0 | 1; updatedAt: number }

interface SyncSpec {
  remote: 'folders' | 'notebooks' | 'pages' | 'elements'
  local: Table<Syncable, string>
  toRow: (l: Syncable) => object
  fromRow: (r: unknown) => Syncable
}

// As três tabelas seguem o mesmo protocolo; o cast apaga só a diferença de tipos entre elas.
const specs = (): SyncSpec[] => [
  { remote: 'folders', local: db.folders, toRow: folderToRow, fromRow: rowToFolder },
  { remote: 'notebooks', local: db.notebooks, toRow: notebookToRow, fromRow: rowToNotebook },
  { remote: 'pages', local: db.pages, toRow: pageToRow, fromRow: rowToPage },
  { remote: 'elements', local: db.elements, toRow: elementToRow, fromRow: rowToElement },
] as unknown as SyncSpec[]

async function push(client: SupabaseClient, userId: string, spec: SyncSpec) {
  const dirty = (await spec.local.where('dirty').equals(1).toArray()).filter((r) => r.userId === userId)
  for (let i = 0; i < dirty.length; i += PAGE_SIZE) {
    const chunk = dirty.slice(i, i + PAGE_SIZE)
    const { error } = await client.from(spec.remote).upsert(chunk.map(spec.toRow))
    if (error) throw new Error(`Falha ao enviar ${spec.remote}: ${error.message}`)
    // Só limpa o "dirty" se o registro não mudou enquanto o envio acontecia.
    await db.transaction('rw', spec.local, async () => {
      for (const sent of chunk) {
        const current = await spec.local.get(sent.id)
        if (current && current.updatedAt === sent.updatedAt) await spec.local.update(sent.id, { dirty: 0 })
      }
    })
  }
  return dirty.length
}

async function pull(client: SupabaseClient, userId: string, spec: SyncSpec) {
  const metaKey = `lastPull:${userId}:${spec.remote}`
  let since = (await db.meta.get(metaKey))?.value ?? '1970-01-01T00:00:00Z'
  let total = 0
  for (;;) {
    const { data, error } = await client
      .from(spec.remote)
      .select('*')
      .gt('server_updated_at', since)
      .order('server_updated_at', { ascending: true })
      .limit(PAGE_SIZE)
    if (error) throw new Error(`Falha ao baixar ${spec.remote}: ${error.message}`)
    const rows = (data ?? []) as { id: string; updated_at: number; server_updated_at: string }[]
    if (rows.length === 0) break
    await db.transaction('rw', spec.local, async () => {
      for (const row of rows) {
        const local = await spec.local.get(row.id)
        if (shouldApplyRemote(local, Number(row.updated_at))) await spec.local.put(spec.fromRow(row))
      }
    })
    total += rows.length
    since = rows[rows.length - 1].server_updated_at
    await db.meta.put({ key: metaKey, value: since })
    if (rows.length < PAGE_SIZE) break
  }
  return total
}

async function uploadPdfs(client: SupabaseClient, userId: string) {
  const pending = (await db.pdfs.where('uploaded').equals(0).toArray()).filter((p) => p.userId === userId)
  for (const pdf of pending) {
    const { error } = await client.storage
      .from(PDF_BUCKET)
      .upload(pdfPath(userId, pdf.id), new Blob([pdf.data], { type: 'application/pdf' }), { upsert: true, contentType: 'application/pdf' })
    if (error) throw new Error(`Falha ao enviar PDF "${pdf.name}": ${error.message}`)
    await db.pdfs.update(pdf.id, { uploaded: 1 })
  }
  return pending.length
}

export async function syncNow(client: SupabaseClient, userId: string) {
  let pushed = await uploadPdfs(client, userId)
  for (const spec of specs()) pushed += await push(client, userId, spec)
  let pulled = 0
  for (const spec of specs()) pulled += await pull(client, userId, spec)
  return { pushed, pulled }
}

/** Baixa o PDF original do Storage quando o caderno veio de outro aparelho. */
export async function downloadPdf(client: SupabaseClient, userId: string, pdfId: string): Promise<ArrayBuffer> {
  const { data, error } = await client.storage.from(PDF_BUCKET).download(pdfPath(userId, pdfId))
  if (error || !data) throw new Error(`Não foi possível baixar o PDF: ${error?.message ?? 'arquivo vazio'}`)
  const bytes = await data.arrayBuffer()
  await db.pdfs.put({
    id: pdfId, userId, name: `${pdfId}.pdf`, size: bytes.byteLength, data: bytes, uploaded: 1, createdAt: Date.now(),
  })
  return bytes
}
