import { create } from 'zustand'
import { flushTextEditor } from './textFlush'

export type Tool = 'pen' | 'highlighter' | 'eraser' | 'select' | 'text'

export const PEN_COLORS = ['#1f2430', '#1d4ed8', '#b91c1c', '#15803d', '#7c3aed', '#c2410c']
export const PEN_SIZES = [1.5, 2.5, 4, 6]
export const HIGHLIGHTER_COLORS = ['#facc15', '#4ade80', '#f472b6', '#60a5fa', '#fb923c']
export const HIGHLIGHTER_SIZES = [10, 16, 24]
/** Borrachas prontas: diâmetro em pontos da página. */
export const ERASER_SIZES = [
  { id: 'small', label: 'Pequena', size: 6 },
  { id: 'medium', label: 'Média', size: 14 },
  { id: 'large', label: 'Grande', size: 30 },
] as const
export const DEFAULT_FONT_SIZE = 18
export const MIN_ZOOM = 0.5
export const MAX_ZOOM = 3

export interface Selection { pageId: string; ids: string[] }
export interface TextDraft { pageId: string; x: number; y: number }

interface EditorState {
  tool: Tool
  pen: { color: string; size: number }
  highlighter: { color: string; size: number }
  /** Diâmetro da borracha (um dos ERASER_SIZES). */
  eraserSize: number
  /** Permite desenhar com o dedo (quando não houver Apple Pencil). */
  fingerDraws: boolean
  zoom: number
  selection: Selection | null
  editingTextId: string | null
  textDraft: TextDraft | null
  setTool: (tool: Tool) => void
  setPen: (patch: Partial<EditorState['pen']>) => void
  setHighlighter: (patch: Partial<EditorState['highlighter']>) => void
  setEraserSize: (size: number) => void
  setFingerDraws: (on: boolean) => void
  setZoom: (zoom: number) => void
  setSelection: (selection: Selection | null) => void
  setEditingText: (id: string | null) => void
  setTextDraft: (draft: TextDraft | null) => void
}

export const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(z * 100) / 100))

export const useEditor = create<EditorState>((set) => ({
  tool: 'pen',
  pen: { color: PEN_COLORS[0], size: PEN_SIZES[1] },
  highlighter: { color: HIGHLIGHTER_COLORS[0], size: HIGHLIGHTER_SIZES[1] },
  eraserSize: ERASER_SIZES[1].size,
  fingerDraws: false,
  zoom: 1,
  selection: null,
  editingTextId: null,
  textDraft: null,
  setTool: (tool) => {
    flushTextEditor()
    set({ tool, selection: null, editingTextId: null, textDraft: null })
  },
  setPen: (patch) => set((s) => ({ pen: { ...s.pen, ...patch } })),
  setHighlighter: (patch) => set((s) => ({ highlighter: { ...s.highlighter, ...patch } })),
  setEraserSize: (eraserSize) => set({ eraserSize }),
  setFingerDraws: (fingerDraws) => set({ fingerDraws }),
  setZoom: (zoom) => set({ zoom: clampZoom(zoom) }),
  setSelection: (selection) => set({ selection }),
  setEditingText: (editingTextId) => {
    if (editingTextId) flushTextEditor()
    set({ editingTextId, textDraft: null })
  },
  setTextDraft: (textDraft) => {
    if (textDraft) flushTextEditor()
    set({ textDraft, editingTextId: null })
  },
}))
