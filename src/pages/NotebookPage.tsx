import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { Modal } from '../components/Modal'
import { getPdfData } from '../db/repo'
import { useDoc } from '../editor/docStore'
import { clampZoom, useEditor } from '../editor/editorStore'
import { PageView } from '../editor/PageView'
import { PagesPanel } from '../editor/PagesPanel'
import { Toolbar } from '../editor/Toolbar'
import { supabase } from '../lib/supabase'
import type { Page } from '../db/types'
import type { PdfDoc } from '../pdf/pdf'
import { downloadPdf } from '../sync/sync'

const isStylus = (e: TouchEvent) =>
  Array.from(e.touches).some((t) => (t as Touch & { touchType?: string }).touchType === 'stylus')

const PANEL_KEY = 'meucaderno:pages-panel'
function readPanelPref(): boolean {
  try {
    return localStorage.getItem(PANEL_KEY) === '1'
  } catch {
    return false
  }
}
function writePanelPref(open: boolean) {
  try {
    localStorage.setItem(PANEL_KEY, open ? '1' : '0')
  } catch {
    /* sem armazenamento: só não lembra a escolha */
  }
}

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
  const zoom = useEditor((s) => s.zoom)
  const setZoom = useEditor((s) => s.setZoom)
  const fingerDraws = useEditor((s) => s.fingerDraws)
  const [pdf, setPdf] = useState<PdfDoc | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const pagesRef = useRef<HTMLDivElement>(null)
  const fitted = useRef<string | null>(null)
  const [panelOpen, setPanelOpen] = useState(readPanelPref)
  const [currentPage, setCurrentPage] = useState(0)
  const [toDelete, setToDelete] = useState<{ page: Page; index: number } | null>(null)
  const [deleting, setDeleting] = useState(false)

  function togglePanel() {
    setPanelOpen((open) => {
      writePanelPref(!open)
      return !open
    })
  }

  // Descobre qual página está visível (a que ocupa o terço de cima da tela)
  const updateCurrent = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    const line = el.getBoundingClientRect().top + el.clientHeight / 3
    const nodes = el.querySelectorAll<HTMLElement>('.page')
    let idx = 0
    nodes.forEach((node, i) => {
      if (node.getBoundingClientRect().top <= line) idx = i
    })
    setCurrentPage(idx)
  }, [])

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    let frame = 0
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(updateCurrent)
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    updateCurrent()
    return () => {
      el.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [status, pages.length, zoom, updateCurrent])

  function goToPage(index: number) {
    const el = scrollRef.current
    const node = el?.querySelectorAll<HTMLElement>('.page')[index]
    if (!el || !node) return
    const top = node.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - 16
    el.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
    setCurrentPage(index)
    // Em tela estreita o painel cobre a folha: fecha depois de escolher
    if (window.matchMedia('(max-width: 700px)').matches) setPanelOpen(false)
  }

  async function confirmDelete() {
    if (!toDelete) return
    setDeleting(true)
    try {
      const sel = useEditor.getState().selection
      if (sel?.pageId === toDelete.page.id) useEditor.getState().setSelection(null)
      await useDoc.getState().deletePage(toDelete.page.id)
      setToDelete(null)
    } catch (e) {
      console.error('Não foi possível excluir a página:', e)
    } finally {
      setDeleting(false)
    }
  }

  async function addPageAndGo() {
    await useDoc.getState().addPage()
    requestAnimationFrame(() => goToPage(useDoc.getState().pages.length - 1))
  }

  useEffect(() => {
    useDoc.getState().load(id)
    useEditor.getState().setSelection(null)
    return () => useDoc.getState().reset()
  }, [id])

  // Abre o PDF de fundo (local; se não houver, baixa do Supabase)
  // PDF importado ou caderno importado de um PDF: as páginas usam o PDF como fundo
  const pdfId = notebook?.pdfId ?? null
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
    })().catch((e) => !cancelled && console.error('Não foi possível abrir o PDF:', e))
    return () => {
      cancelled = true
      if (doc && closer) closer(doc)
      setPdf(null)
    }
  }, [pdfId, mode, user])


  const [exporting, setExporting] = useState(false)
  async function handleExport() {
    const { notebook: nb, pages: pgs, elements } = useDoc.getState()
    if (!nb) return
    setExporting(true)
    try {
      let pdfBytes: ArrayBuffer | undefined
      if (nb.pdfId) {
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
      console.error('Não foi possível exportar:', e)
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
      <Toolbar title={notebook?.title ?? ''} onBack={() => navigate(notebook?.folderId ? `/pasta/${notebook.folderId}` : '/')} onExport={handleExport} exporting={exporting}
        pagesOpen={panelOpen} onTogglePages={togglePanel} />
      <div className="editor-body">
      {panelOpen && status === 'ready' && (
        <PagesPanel pages={pages} current={currentPage} onGo={goToPage}
          onDelete={(page, index) => setToDelete({ page, index })}
          onAdd={notebook?.kind === 'notebook' ? addPageAndGo : undefined}
          onClose={togglePanel} />
      )}
      <div ref={scrollRef} className="pages-scroll" style={{ touchAction: fingerDraws ? 'none' : 'pan-x pan-y' }}>
        <div ref={pagesRef} className="pages">
          {status !== 'ready' && <p className="muted">Abrindo…</p>}
          {pages.map((page, i) => (
            <PageView key={page.id} page={page} zoom={zoom} pdf={pdf} pageNumber={i + 1} />
          ))}
          {status === 'ready' && pages.length === 0 && <p className="muted">Este caderno não tem páginas.</p>}
          {status === 'ready' && notebook?.kind === 'notebook' && (
            <button className="add-page" onClick={() => useDoc.getState().addPage()}>+ Nova página</button>
          )}
        </div>
      </div>
      </div>
      {toDelete && (
        <Modal title={`Excluir a página ${toDelete.index + 1}?`} onClose={() => !deleting && setToDelete(null)}>
          <p className="muted">Tudo o que foi escrito nesta página será apagado. Essa ação não pode ser desfeita.</p>
          <div className="modal-actions">
            <button className="btn" onClick={() => setToDelete(null)} disabled={deleting}>Cancelar</button>
            <button className="btn danger" onClick={confirmDelete} disabled={deleting}>{deleting ? 'Excluindo…' : 'Excluir página'}</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
