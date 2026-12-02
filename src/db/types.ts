export type PaperType = 'plain' | 'grid'
export type NotebookKind = 'notebook' | 'pdf'

export interface SyncFields {
  userId: string
  createdAt: number
  updatedAt: number
  deleted: 0 | 1
  dirty: 0 | 1
}

export interface Folder extends SyncFields {
  id: string
  name: string
}

export interface Notebook extends SyncFields {
  id: string
  folderId?: string | null
  title: string
  kind: NotebookKind
  paper: PaperType
  cover?: string | null
  pdfId: string | null
  favorite?: boolean
}

export interface Page extends SyncFields {
  id: string
  notebookId: string
  index: number
  width: number
  height: number
  paper: PaperType
  pdfPageIndex: number | null
}

export type Point = [number, number, number]

export type StrokeTool = 'pen' | 'highlighter'

export interface StrokeData {
  type: 'stroke'
  tool: StrokeTool
  color: string
  size: number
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
  data: ArrayBuffer
  uploaded: 0 | 1
  createdAt: number
}

export interface Meta {
  key: string
  value: string
}
