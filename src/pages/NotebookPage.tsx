import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { getPdfData } from '../db/repo'
import { useDoc } from '../editor/docStore'
import { clampZoom, useEditor } from '../editor/editorStore'
import { PageView } from '../editor/PageView'
import { Toolbar } from '../editor/Toolbar'
import { supabase } from '../lib/supabase'
import type { PdfDoc } from '../pdf/pdf'
import { downloadPdf } from '../sync/sync'

const isStylus = (e: TouchEvent) =>
  Array.from(e.touches).some((t) => (t as Touch & { touchType?: string }).touchType === 'stylus')

const touchDistance = (e: TouchEvent) =>
  Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY)

function deleteSelection() {
  const sel = useEditor.getState().selection
  if (!sel) return
  const doc = useDoc.getState()
  const ids = new Set(sel.ids)
  const targets = (doc.elements[sel.pageId] ?? []).filter((e) => ids.has(e.id))
  doc.commit(targets.map((el) => ({ before: el, after: null })))
  useEditor.getState().setSelection(null)
}

export function NotebookPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { user, mode } = useAuth()
  const notebook = useDoc((s) => s.notebook)
  const pages = useDoc((s) => s.pages)
  const status = useDoc((s) => s.status)
  const error = useDoc((s) => s.error)
  const zoom = useEditor((s) => s.zoom)
  const setZoom = useEditor((s) => s.setZoom)
  const fingerDraws = useEditor((s) => s.fingerDraws)
  const [pdf, setPdf] = useState<PdfDoc | null>(null)
  const [pdfFailure, setPdfFailure] = useState<{ pdfId: string; message: string } | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const pagesRef = useRef<HTMLDivElement>(null)
  const fitted = useRef<string | null>(null)

  useEffect(() => {
    useDoc.getState().load(id)
    useEditor.getState().setSelection(null)
    return () => useDoc.getState().reset()
  }, [id])

  // Abre o PDF de fundo (local; se não houver, baixa do Supabase)
  const pdfId = notebook?.kind === 'pdf' ? notebook.pdfId : null
  useEffect(() => {
    if (!pdfId) return
    let cancelled = false
    let doc: PdfDoc | null = null
    let closer: ((d: PdfDoc) => Promise<void>) | null = null
    ;(async () => {
      let bytes = await getPdfData(pdfId)
      if (!bytes && supabase && mode === 'supabase' && user) bytes = await downloadPdf(supabase, user.id, pdfId)
      if (!bytes) throw new Error('O arquivo PDF não está neste aparelho.')
      const pdfjs = await import('../pdf/pdf')
      closer = pdfjs.closePdf
      doc = await pdfjs.openPdf(bytes)
      if (cancelled) closer(doc)
      else setPdf(doc)
    })().catch((e) => !cancelled && setPdfFailure({ pdfId, message: e instanceof Error ? e.message : String(e) }))
    return () => {
      cancelled = true
      if (doc && closer) closer(doc)
      setPdf(null)
    }
  }, [pdfId, mode, user])

  const pdfError = pdfFailure && pdfFailure.pdfId === pdfId ? pdfFailure.message : null

  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  async function handleExport() {
    const { notebook: nb, pages: pgs, elements } = useDoc.getState()
    if (!nb) return
    setExporting(true)
    setExportError(null)
    try {
      let pdfBytes: ArrayBuffer | undefined
      if (nb.kind === 'pdf' && nb.pdfId) {
        pdfBytes = await getPdfData(nb.pdfId)
        if (!pdfBytes && supabase && mode === 'supabase' && user) pdfBytes = await downloadPdf(supabase, user.id, nb.pdfId)
      }
      // pdf-lib só é carregado quando alguém exporta
      const [{ exportNotebookPdf, exportFileName, downloadPdf: save }, { canvasGlyphRenderer }] = await Promise.all([
        import('../pdf/exportPdf'),
        import('../pdf/glyphCanvas'),
      ])
      const bytes = await exportNotebookPdf({ notebook: nb, pages: pgs, elements, pdfBytes, renderGlyph: canvasGlyphRenderer })
      save(bytes, exportFileName(nb))
    } catch (e) {
      setExportError(`Não foi possível exportar: ${e instanceof Error ? e.message : e}`)
    } finally {
      setExporting(false)
    }
  }

  // Zoom inicial: página na largura da tela
  useEffect(() => {
    const el = scrollRef.current
    if (status !== 'ready' || !el || fitted.current === id || pages.length === 0) return
    fitted.current = id
    const widest = Math.max(...pages.map((p) => p.width))
    setZoom(Math.min(1.6, (el.clientWidth - 32) / widest))
  }, [status, pages, id, setZoom])

  // Atalhos de teclado (teclado do iPad ou computador)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.closest('input, textarea, [contenteditable]')) return
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) useDoc.getState().redo()
        else useDoc.getState().undo()
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        useDoc.getState().redo()
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        deleteSelection()
      } else if (e.key === 'Escape') {
        useEditor.getState().setSelection(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Caneta não rola a página; dois dedos fazem zoom (pinça)
  useEffect(() => {
    const el = scrollRef.current
    const content = pagesRef.current
    if (!el || !content) return
    let pinch: { start: number; zoom: number; ratio: number } | null = null

    const onStart = (e: TouchEvent) => {
      if (isStylus(e)) return e.preventDefault()
      if (e.touches.length === 2) {
        e.preventDefault()
        pinch = { start: touchDistance(e), zoom: useEditor.getState().zoom, ratio: 1 }
        content.style.transformOrigin = `50% ${el.scrollTop + el.clientHeight / 2}px`
      }
    }
    const onMove = (e: TouchEvent) => {
      if (isStylus(e)) return e.preventDefault()
      if (pinch && e.touches.length === 2) {
        e.preventDefault()
        const target = clampZoom(pinch.zoom * (touchDistance(e) / pinch.start))
        pinch.ratio = target / pinch.zoom
        content.style.transform = `scale(${pinch.ratio})`
      }
    }
    const onEnd = (e: TouchEvent) => {
      if (!pinch || e.touches.length >= 2) return
      const { zoom: from, ratio } = pinch
      pinch = null
      content.style.transform = ''
      const center = el.scrollTop + el.clientHeight / 2
      setZoom(from * ratio)
      requestAnimationFrame(() => {
        el.scrollTop = center * ratio - el.clientHeight / 2
      })
    }
    el.addEventListener('touchstart', onStart, { passive: false })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd)
    el.addEventListener('touchcancel', onEnd)
    return () => {
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', onEnd)
    }
  }, [status, setZoom])

  if (status === 'missing') {
    return (
      <main className="empty-state">
        <p>Caderno não encontrado.</p>
        <Link to="/">Voltar aos cadernos</Link>
      </main>
    )
  }

  return (
    <div className="editor">
      <Toolbar title={notebook?.title ?? ''} onBack={() => navigate(notebook?.folderId ? `/pasta/${notebook.folderId}` : '/')} onExport={handleExport} exporting={exporting} />
      {(error || pdfError || exportError) && <div className="banner error" role="alert">{error ?? pdfError ?? exportError}</div>}
      <div ref={scrollRef} className="pages-scroll" style={{ touchAction: fingerDraws ? 'none' : 'pan-x pan-y' }}>
        <div ref={pagesRef} className="pages">
          {status !== 'ready' && <p className="muted">Abrindo…</p>}
          {pages.map((page, i) => (
            <PageView key={page.id} page={page} zoom={zoom} pdf={pdf} pageNumber={i + 1} />
          ))}
          {status === 'ready' && notebook?.kind === 'notebook' && (
            <button className="add-page" onClick={() => useDoc.getState().addPage()}>+ Nova página</button>
          )}
        </div>
      </div>
    </div>
  )
}
