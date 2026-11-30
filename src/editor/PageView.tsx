import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { Page, PageElement, Point, StrokeData } from '../db/types'
import type { PdfDoc } from '../pdf/pdf'
import { renderScale, sizeCanvas } from './canvasSize'
import { useDoc } from './docStore'
import { DEFAULT_FONT_SIZE, useEditor } from './editorStore'
import {
  CORNERS, anchorFor, cornerAt, elementBounds, hitTestElement, isElementInLasso, rectContains, resizeFactor,
  resizeTextWidth, scaleElement, topElementAt, translateElement, unionRects, withFontSize,
  type Corner, type Rect, type Vec,
} from './geometry'
import { drawPaper } from './paper'
import { drawStroke, paintOrder } from './strokes'
import { TextLayer } from './TextLayer'
import { useInView } from './useInView'

type Gesture =
  | { kind: 'draw'; pointerId: number; data: StrokeData }
  | { kind: 'erase'; pointerId: number; removed: Map<string, PageElement> }
  | { kind: 'lasso'; pointerId: number; points: Vec[] }
  | { kind: 'move'; pointerId: number; startX: number; startY: number; result: PageElement[] | null }
  | { kind: 'resize'; pointerId: number; bounds: Rect; corner: Corner; textOnly: boolean; result: PageElement[] | null }

/** Raio (em px de tela) da área de toque da alça de redimensionar. */
const HANDLE_HIT_PX = 22

const EMPTY: PageElement[] = []
const NO_IDS = new Set<string>()

interface Props {
  page: Page
  zoom: number
  pdf: PdfDoc | null
  pageNumber: number
}

export function PageView({ page, zoom, pdf, pageNumber }: Props) {
  const elements = useDoc((s) => s.elements[page.id]) ?? EMPTY
  const commit = useDoc((s) => s.commit)
  const makeElement = useDoc((s) => s.makeElement)
  const tool = useEditor((s) => s.tool)
  const pen = useEditor((s) => s.pen)
  const highlighter = useEditor((s) => s.highlighter)
  const fingerDraws = useEditor((s) => s.fingerDraws)
  const selection = useEditor((s) => (s.selection?.pageId === page.id ? s.selection : null))
  const setSelection = useEditor((s) => s.setSelection)
  const setEditingText = useEditor((s) => s.setEditingText)
  const setTextDraft = useEditor((s) => s.setTextDraft)

  const rootRef = useRef<HTMLDivElement>(null)
  const bgRef = useRef<HTMLCanvasElement>(null)
  const inkRef = useRef<HTMLCanvasElement>(null)
  const liveRef = useRef<HTMLCanvasElement>(null)
  const visible = useInView(rootRef)
  const scale = renderScale(page.width, page.height, zoom, window.devicePixelRatio || 1)

  const gesture = useRef<Gesture | null>(null)
  const frame = useRef(0)
  // Versão provisória dos itens selecionados enquanto são movidos ou redimensionados
  const [preview, setPreview] = useState<PageElement[] | null>(null)
  const [hidden, setHidden] = useState<Set<string>>(NO_IDS)

  const selectedIds = useMemo(() => (selection ? new Set(selection.ids) : NO_IDS), [selection])
  const selected = useMemo(() => elements.filter((e) => selectedIds.has(e.id)), [elements, selectedIds])
  const selectionBounds = useMemo(() => unionRects(selected.map(elementBounds)), [selected])
  const previewMap = useMemo(() => (preview ? new Map(preview.map((e) => [e.id, e])) : null), [preview])
  const shownBounds = useMemo(() => (preview ? unionRects(preview.map(elementBounds)) : selectionBounds), [preview, selectionBounds])
  const dragging = preview !== null

  const elementsRef = useRef(elements)
  useLayoutEffect(() => {
    elementsRef.current = elements
  }, [elements])

  // Fundo: folha (lisa/quadriculada) ou página do PDF
  useEffect(() => {
    const canvas = bgRef.current
    if (!visible || !canvas) return
    const ctx = sizeCanvas(canvas, page.width, page.height, scale)
    if (!ctx) return
    if (page.pdfPageIndex === null) {
      drawPaper(ctx, page.width, page.height, page.paper, scale)
      return
    }
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, page.width, page.height)
    if (!pdf) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    let cancelled = false
    let task: RenderTask | null = null
    renderPdfPageLazy(pdf, page.pdfPageIndex, canvas, scale).then((t) => {
      if (cancelled) t.cancel()
      else task = t
      t.promise.catch(() => {})
    })
    return () => {
      cancelled = true
      task?.cancel()
    }
  }, [visible, scale, page.width, page.height, page.paper, page.pdfPageIndex, pdf])

  const clearLive = useCallback(() => {
    const canvas = liveRef.current
    if (!canvas) return
    canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height)
  }, [])

  // Tinta já gravada
  useEffect(() => {
    const canvas = inkRef.current
    if (!visible || !canvas) return
    const ctx = sizeCanvas(canvas, page.width, page.height, scale)
    if (!ctx) return
    ctx.clearRect(0, 0, page.width, page.height)
    for (const el of paintOrder(elements)) {
      if (el.data.type !== 'stroke' || hidden.has(el.id)) continue
      if (dragging && selectedIds.has(el.id)) continue
      drawStroke(ctx, el.data)
    }
    if (liveRef.current) sizeCanvas(liveRef.current, page.width, page.height, scale)
    if (!gesture.current) clearLive()
  }, [visible, scale, page.width, page.height, elements, hidden, dragging, selectedIds, clearLive])

  // Camada "ao vivo": traço em andamento, laço e itens sendo movidos
  const renderLive = useCallback(() => {
    frame.current = 0
    const canvas = liveRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    const g = gesture.current
    if (!g) return
    if (g.kind === 'draw') drawStroke(ctx, g.data, false)
    if (g.kind === 'lasso' && g.points.length > 1) {
      ctx.beginPath()
      g.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
      ctx.closePath()
      ctx.fillStyle = 'rgba(37, 99, 235, 0.06)'
      ctx.fill()
      ctx.setLineDash([5 / zoom, 4 / zoom])
      ctx.lineWidth = 1.2 / zoom
      ctx.strokeStyle = '#2563eb'
      ctx.stroke()
    }
    if ((g.kind === 'move' || g.kind === 'resize') && g.result) {
      for (const el of paintOrder(g.result)) if (el.data.type === 'stroke') drawStroke(ctx, el.data)
    }
  }, [scale, zoom])

  const renderLiveRef = useRef(renderLive)
  useLayoutEffect(() => {
    renderLiveRef.current = renderLive
  }, [renderLive])
  const schedule = () => {
    if (!frame.current) frame.current = requestAnimationFrame(() => renderLiveRef.current())
  }
  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  function toPoint(ev: PointerEvent): Point {
    const rect = liveRef.current!.getBoundingClientRect()
    const x = ((ev.clientX - rect.left) * page.width) / rect.width
    const y = ((ev.clientY - rect.top) * page.height) / rect.height
    const p = ev.pointerType === 'pen' ? ev.pressure || 0.5 : 0.5
    return [Math.round(x * 100) / 100, Math.round(y * 100) / 100, Math.round(p * 1000) / 1000]
  }

  function eraseAt(g: Extract<Gesture, { kind: 'erase' }>, x: number, y: number) {
    let changed = false
    for (const el of elementsRef.current) {
      if (g.removed.has(el.id)) continue
      if (hitTestElement(el, x, y, 8 / zoom)) {
        g.removed.set(el.id, el)
        changed = true
      }
    }
    if (changed) setHidden(new Set(g.removed.keys()))
  }

  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (e.pointerType === 'touch' && !fingerDraws) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (gesture.current) return
    const [x, y, p] = toPoint(e.nativeEvent)

    if (tool === 'text') {
      const hit = topElementAt(elements.filter((el) => el.data.type === 'text'), x, y, 4 / zoom)
      if (hit) setEditingText(hit.id)
      else setTextDraft({ pageId: page.id, x, y: Math.max(0, y - DEFAULT_FONT_SIZE * 0.8) })
      return
    }

    if (tool === 'pen' || tool === 'highlighter') {
      const cfg = tool === 'pen' ? pen : highlighter
      gesture.current = {
        kind: 'draw',
        pointerId: e.pointerId,
        data: { type: 'stroke', tool, color: cfg.color, size: cfg.size, pressure: e.pointerType === 'pen', points: [[x, y, p]] },
      }
    } else if (tool === 'eraser') {
      const g = { kind: 'erase' as const, pointerId: e.pointerId, removed: new Map<string, PageElement>() }
      gesture.current = g
      eraseAt(g, x, y)
    } else if (tool === 'select') {
      const b = selectionBounds
      const corner = b ? cornerAt(b, x, y, HANDLE_HIT_PX / zoom) : undefined
      if (b && corner) {
        const textOnly = selected.every((el) => el.data.type === 'text')
        gesture.current = { kind: 'resize', pointerId: e.pointerId, bounds: b, corner, textOnly, result: null }
      } else if (b && rectContains(b, x, y, 8 / zoom)) {
        gesture.current = { kind: 'move', pointerId: e.pointerId, startX: x, startY: y, result: null }
      } else {
        if (useEditor.getState().selection) setSelection(null)
        gesture.current = { kind: 'lasso', pointerId: e.pointerId, points: [[x, y]] }
      }
    }
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    schedule()
  }

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const g = gesture.current
    if (!g || g.pointerId !== e.pointerId) return
    const coalesced = e.nativeEvent.getCoalescedEvents?.() ?? []
    const events = coalesced.length ? coalesced : [e.nativeEvent]
    for (const ev of events) {
      const pt = toPoint(ev)
      if (g.kind === 'draw') {
        const last = g.data.points[g.data.points.length - 1]
        if (Math.hypot(pt[0] - last[0], pt[1] - last[1]) < 0.35 / zoom) continue
        g.data.points.push(pt)
      } else if (g.kind === 'erase') {
        eraseAt(g, pt[0], pt[1])
      } else if (g.kind === 'lasso') {
        g.points.push([pt[0], pt[1]])
      } else if (g.kind === 'move') {
        const dx = pt[0] - g.startX
        const dy = pt[1] - g.startY
        g.result = selected.map((el) => translateElement(el, dx, dy))
      } else {
        const { bounds, corner } = g
        const [ax, ay] = anchorFor(bounds, corner)
        const s = resizeFactor(bounds, corner, pt[0], pt[1])
        g.result = g.textOnly
          ? selected.map((el) => resizeTextWidth(el, bounds, corner, pt[0]))
          : selected.map((el) => scaleElement(el, ax, ay, s))
      }
    }
    if ((g.kind === 'move' || g.kind === 'resize') && g.result) setPreview(g.result)
    schedule()
  }

  function onPointerUp(e: React.PointerEvent<HTMLCanvasElement>) {
    const g = gesture.current
    if (!g || g.pointerId !== e.pointerId) return
    gesture.current = null

    if (g.kind === 'draw') {
      // cópia "congelada": o cache de Path2D usa a identidade do objeto
      const data: StrokeData = { ...g.data, points: g.data.points.slice() }
      commit([{ before: null, after: makeElement(page, data) }])
    } else if (g.kind === 'erase') {
      if (g.removed.size) commit([...g.removed.values()].map((el) => ({ before: el, after: null })))
      setHidden(NO_IDS)
      clearLive()
    } else if (g.kind === 'lasso') {
      clearLive()
      const xs = g.points.map((p) => p[0])
      const ys = g.points.map((p) => p[1])
      const tiny = Math.max(...xs) - Math.min(...xs) < 4 && Math.max(...ys) - Math.min(...ys) < 4
      const ids = tiny
        ? [topElementAt(elements, g.points[0][0], g.points[0][1], 6 / zoom)?.id].filter((id): id is string => !!id)
        : elements.filter((el) => isElementInLasso(el, g.points)).map((el) => el.id)
      setSelection(ids.length ? { pageId: page.id, ids } : null)
    } else {
      const result = g.result
      if (result) commit(selected.map((el, i) => ({ before: el, after: result[i] })))
      setPreview(null)
      clearLive()
    }
  }

  const hasText = selected.some((el) => el.data.type === 'text')
  const changeFont = (delta: number) =>
    commit(selected.filter((el) => el.data.type === 'text').map((el) => ({ before: el, after: withFontSize(el, delta) })))
  const deleteSelection = () => {
    commit(selected.map((el) => ({ before: el, after: null })))
    setSelection(null)
  }

  const width = page.width * zoom
  const height = page.height * zoom

  return (
    <div ref={rootRef} className="page" style={{ width, height }} data-page={pageNumber}>
      {visible && (
        <>
          <canvas ref={bgRef} className="layer" style={{ width, height }} />
          <canvas ref={inkRef} className="layer ink" style={{ width, height }} />
          <TextLayer page={page} elements={elements} zoom={zoom} overrides={previewMap} />
          <canvas
            ref={liveRef}
            className={`layer live tool-${tool}`}
            style={{ width, height, touchAction: fingerDraws ? 'none' : 'pan-x pan-y' }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          />
          {shownBounds && tool === 'select' && (
            <div
              className="selection-box"
              style={{
                left: shownBounds.x * zoom - 6,
                top: shownBounds.y * zoom - 6,
                width: shownBounds.width * zoom + 12,
                height: shownBounds.height * zoom + 12,
              }}
            >
              {!dragging && CORNERS.map((c) => <span key={c} className={`selection-handle ${c}`} aria-hidden="true" />)}
              {!dragging && (
                <div className="selection-actions" onPointerDown={(e) => e.stopPropagation()}>
                  {hasText && (
                    <>
                      <button onClick={() => changeFont(-2)} aria-label="Diminuir fonte">A−</button>
                      <button onClick={() => changeFont(2)} aria-label="Aumentar fonte">A+</button>
                    </>
                  )}
                  <button onClick={deleteSelection} className="danger">Excluir</button>
                </div>
              )}
            </div>
          )}
        </>
      )}
      <span className="page-number">{pageNumber}</span>
    </div>
  )
}

/** pdf.js só é carregado quando um PDF é aberto. */
async function renderPdfPageLazy(doc: PdfDoc, index: number, canvas: HTMLCanvasElement, scale: number) {
  const { renderPdfPage } = await import('../pdf/pdf')
  return renderPdfPage(doc, index, canvas, scale)
}
