export type PaperType = 'plain' | 'grid'
export type NotebookKind = 'notebook' | 'pdf'

/** Campos usados pela sincronização offline-first. */
export interface SyncFields {
  userId: string
  createdAt: number
  updatedAt: number
  /** Exclusão lógica (0/1, porque o IndexedDB não indexa booleanos). */
  deleted: 0 | 1
  /** 1 = alteração local ainda não enviada ao Supabase. */
  dirty: 0 | 1
}

export interface Folder extends SyncFields {
  id: string
  name: string
}

export interface Notebook extends SyncFields {
  id: string
  /** Pasta onde o caderno está; null (ou ausente, em dados antigos) = fora de pasta. */
  folderId?: string | null
  title: string
  kind: NotebookKind
  paper: PaperType
  /** Cor da capa (#rrggbb); null em PDFs. Cadernos antigos podem não ter o campo. */
  cover?: string | null
  pdfId: string | null
  /** Marcado com a estrela: aparece também em Favoritos. Cadernos antigos podem não ter o campo. */
  favorite?: boolean
}

/** Dimensões em pontos tipográficos (1pt = 1/72 pol). A4 = 595 × 842. */
export interface Page extends SyncFields {
  id: string
  notebookId: string
  index: number
  width: number
  height: number
  paper: PaperType
  /** Índice (0-based) da página do PDF usada como fundo; null em cadernos. */
  pdfPageIndex: number | null
}

/** [x, y, pressão] em coordenadas da página. */
export type Point = [number, number, number]

export type StrokeTool = 'pen' | 'highlighter'

export interface StrokeData {
  type: 'stroke'
  tool: StrokeTool
  color: string
  size: number
  /** true quando os pontos trazem pressão real (Apple Pencil). */
  pressure: boolean
  points: Point[]
}

export interface TextData {
  type: 'text'
  x: number
  y: number
  width: number
  text: string
  fontSize: number
  color: string
}

export type ElementData = StrokeData | TextData

export interface PageElement extends SyncFields {
  id: string
  pageId: string
  notebookId: string
  z: number
  data: ElementData
}

export interface PdfFile {
  id: string
  userId: string
  name: string
  size: number
  /** Bytes do PDF. ArrayBuffer em vez de Blob: o Safari recusa Blob no IndexedDB em alguns modos. */
  data: ArrayBuffer
  uploaded: 0 | 1
  createdAt: number
}

export interface Meta {
  key: string
  value: string
}
