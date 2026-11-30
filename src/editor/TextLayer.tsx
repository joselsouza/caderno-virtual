import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Page, PageElement, TextData } from '../db/types'
import { useDoc } from './docStore'
import { DEFAULT_FONT_SIZE, useEditor } from './editorStore'
import { TEXT_LINE_HEIGHT, TEXT_PADDING } from './geometry'
import { registerTextEditor } from './textFlush'

const DEFAULT_WIDTH = 260

function boxStyle(data: Pick<TextData, 'x' | 'y' | 'width' | 'fontSize' | 'color'>, zoom: number) {
  return {
    left: data.x * zoom,
    top: data.y * zoom,
    width: data.width * zoom,
    fontSize: data.fontSize * zoom,
    lineHeight: TEXT_LINE_HEIGHT,
    padding: TEXT_PADDING * zoom,
    color: data.color,
  }
}

function TextEditor({ initial, style, onDone }: { initial: string; style: React.CSSProperties; onDone: (text: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const [value, setValue] = useState(initial)
  const done = useRef(false)
  const valueRef = useRef(value)
  const onDoneRef = useRef(onDone)
  useLayoutEffect(() => {
    valueRef.current = value
    onDoneRef.current = onDone
  })

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [value, style.fontSize])

  const finish = () => {
    if (done.current) return
    done.current = true
    registerTextEditor(null)
    onDoneRef.current(valueRef.current)
  }

  useEffect(() => {
    registerTextEditor(finish)
    // foco depois do toque da caneta terminar, senão o iPad não abre o teclado
    const t = setTimeout(() => ref.current?.focus(), 0)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <textarea
      ref={ref}
      className="text-el editing"
      style={style}
      value={value}
      placeholder="Digite…"
      onChange={(e) => setValue(e.target.value)}
      onBlur={finish}
      onKeyDown={(e) => e.key === 'Escape' && (e.currentTarget as HTMLTextAreaElement).blur()}
      onPointerDown={(e) => e.stopPropagation()}
    />
  )
}

interface Props {
  page: Page
  elements: PageElement[]
  zoom: number
  /** Versões provisórias (mover/redimensionar) que substituem o elemento na tela. */
  overrides: Map<string, PageElement> | null
  /** Itens escondidos enquanto a borracha passa (somem antes do commit). */
  hidden: Set<string>
}

export function TextLayer({ page, elements, zoom, overrides, hidden }: Props) {
  const tool = useEditor((s) => s.tool)
  const penColor = useEditor((s) => s.pen.color)
  const editingId = useEditor((s) => s.editingTextId)
  const draft = useEditor((s) => (s.textDraft?.pageId === page.id ? s.textDraft : null))
  const setEditing = useEditor((s) => s.setEditingText)
  const setDraft = useEditor((s) => s.setTextDraft)
  const commit = useDoc((s) => s.commit)
  const makeElement = useDoc((s) => s.makeElement)

  const texts = elements.filter((e) => e.data.type === 'text' && !hidden.has(e.id))

  return (
    <div className={`text-layer${tool === 'text' ? ' interactive' : ''}`}>
      {texts.map((el) => {
        const data = el.data as TextData
        if (el.id === editingId) {
          return (
            <TextEditor
              key={el.id}
              initial={data.text}
              style={boxStyle(data, zoom)}
              onDone={(text) => {
                setEditing(null)
                if (!text.trim()) commit([{ before: el, after: null }])
                else if (text !== data.text) commit([{ before: el, after: { ...el, data: { ...data, text } } }])
              }}
            />
          )
        }
        const shown = (overrides?.get(el.id)?.data ?? data) as TextData
        return (
          <div
            key={el.id}
            className="text-el"
            style={boxStyle(shown, zoom)}
            onPointerDown={(e) => {
              if (tool !== 'text') return
              e.stopPropagation()
              setEditing(el.id)
            }}
          >
            {data.text}
          </div>
        )
      })}
      {draft && (
        <TextEditor
          key={`draft-${draft.x}-${draft.y}`}
          initial=""
          style={boxStyle({ x: draft.x, y: draft.y, width: Math.min(DEFAULT_WIDTH, page.width - draft.x - 8), fontSize: DEFAULT_FONT_SIZE, color: penColor }, zoom)}
          onDone={(text) => {
            setDraft(null)
            if (!text.trim()) return
            const data: TextData = {
              type: 'text', x: draft.x, y: draft.y, text, fontSize: DEFAULT_FONT_SIZE, color: penColor,
              width: Math.max(80, Math.min(DEFAULT_WIDTH, page.width - draft.x - 8)),
            }
            commit([{ before: null, after: makeElement(page, data) }])
          }}
        />
      )}
    </div>
  )
}
