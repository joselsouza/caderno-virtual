import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { useAuth } from '../auth/context'
import {
  createFolder, createNotebook, createPdfNotebook, deleteFolder, deleteNotebook, getPdfData, listFolders, listNotebooks,
  moveNotebook, renameFolder, setFavorite, updateNotebook,
} from '../db/repo'
import type { Folder, Notebook, PaperType } from '../db/types'
import { BottomNav } from '../components/BottomNav'
import { Icon } from '../components/Icon'
import { Logo } from '../components/Logo'
import { COVER_COLORS, coverName, isLightColor, normalizeCover } from '../lib/covers'
import { hasPdfName, looksLikePdf } from '../lib/pdfFile'
import { useInView } from '../editor/useInView'
import { supabase } from '../lib/supabase'
import { pdfCoverUrl } from '../pdf/pdfThumb'
import { downloadPdf } from '../sync/sync'
import { Modal } from '../components/Modal'
import { ProfileMenu } from '../components/ProfileMenu'
import { SyncBadge } from '../components/SyncBadge'
import { useClickOutside } from '../components/useClickOutside'

type Dialog =
  | { kind: 'new' }
  | { kind: 'edit'; notebook: Notebook }
  | { kind: 'delete'; notebook: Notebook }
  | { kind: 'move'; notebook: Notebook }
  | { kind: 'newFolder' }
  | { kind: 'import' }
  | { kind: 'renameFolder'; folder: Folder }
  | { kind: 'deleteFolder'; folder: Folder }
  | null

const dateFmt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

function PaperPicker({ value, onChange }: { value: PaperType; onChange: (p: PaperType) => void }) {
  return (
    <fieldset className="paper-picker">
      <legend>Folha</legend>
      {(['plain', 'grid'] as const).map((p) => (
        <label key={p} className={`paper-option${value === p ? ' active' : ''}`}>
          <input type="radio" name="paper" value={p} checked={value === p} onChange={() => onChange(p)} />
          <span className={`paper-preview ${p}`} />
          {p === 'plain' ? 'Lisa' : 'Quadriculada'}
        </label>
      ))}
    </fieldset>
  )
}

function CoverArt({ color, size = 'full' }: { color: string; size?: 'full' | 'mini' }) {
  const c = normalizeCover(color)
  return (
    <span className={`cover-art ${size}${isLightColor(c) ? ' light' : ''}`} style={{ background: c }}>
      <span className="cover-spine" />
      <span className="cover-band" />
    </span>
  )
}

/** Capa de PDF: a 1ª página do próprio documento (gerada só quando o card aparece na tela). */
function PdfCover({ pdfId }: { pdfId: string | null }) {
  const { user, mode } = useAuth()
  const ref = useRef<HTMLSpanElement>(null)
  const visible = useInView(ref, '300px 0px')
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!pdfId || !visible || url) return
    let alive = true
    pdfCoverUrl(pdfId, async () => {
      const local = await getPdfData(pdfId)
      if (local || !supabase || mode !== 'supabase' || !user) return local
      return downloadPdf(supabase, user.id, pdfId)
    }).then((u) => { if (alive) setUrl(u) })
    return () => { alive = false }
  }, [pdfId, visible, url, mode, user])
  return (
    <span ref={ref} className="pdf-cover">
      {url && <img src={url} alt="" draggable={false} />}
      <span className="cover-badge"><Icon name="file" size={16} /> PDF</span>
    </span>
  )
}

function CoverPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  const custom = !COVER_COLORS.some((c) => c.color === value)
  return (
    <fieldset className="cover-picker">
      <legend>Capa</legend>
      <div className="cover-swatches" role="radiogroup" aria-label="Cor da capa">
        {COVER_COLORS.map(({ color, name }) => (
          <button key={color} type="button" role="radio" aria-checked={value === color} aria-label={name} title={name}
            className={`cover-swatch${value === color ? ' active' : ''}`} style={{ background: color }}
            onClick={() => onChange(color)} />
        ))}
        <label className={`cover-swatch custom${custom ? ' active' : ''}`} title="Outra cor"
          style={custom ? { background: value } : undefined}>
          <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Outra cor de capa" />
        </label>
      </div>
      <span className="muted small">{coverName(value)}</span>
    </fieldset>
  )
}

function NotebookForm({ initial, showPaper, submitLabel, onSubmit, onCancel }: {
  initial: { title: string; paper: PaperType; cover: string }
  showPaper: boolean
  submitLabel: string
  onSubmit: (v: { title: string; paper: PaperType; cover: string }) => Promise<void>
  onCancel: () => void
}) {
  const [title, setTitle] = useState(initial.title)
  const [paper, setPaper] = useState<PaperType>(initial.paper)
  const [cover, setCover] = useState(normalizeCover(initial.cover))
  const [busy, setBusy] = useState(false)
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        try {
          await onSubmit({ title, paper, cover })
        } finally {
          setBusy(false)
        }
      }}
    >
      <label className="field">
        Nome
        <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Sem título" maxLength={120} />
      </label>
      {showPaper && (
        <div className="cover-row">
          <CoverArt color={cover} size="mini" />
          <CoverPicker value={cover} onChange={setCover} />
        </div>
      )}
      {showPaper && <PaperPicker value={paper} onChange={setPaper} />}
      <div className="modal-actions">
        <button type="button" className="btn" onClick={onCancel}>Cancelar</button>
        <button type="submit" className="btn primary" disabled={busy}>{submitLabel}</button>
      </div>
    </form>
  )
}

interface ImportValue { fileName: string; data: ArrayBuffer; title: string; cover: string }

/** "Importar caderno": recebe somente PDF; cada página do PDF vira uma página do caderno. */
function ImportNotebookForm({ onSubmit, onCancel }: {
  onSubmit: (v: ImportValue) => Promise<void>
  onCancel: () => void
}) {
  const [picked, setPicked] = useState<{ fileName: string; data: ArrayBuffer } | null>(null)
  const [problem, setProblem] = useState<'not-pdf' | 'unreadable' | null>(null)
  const [title, setTitle] = useState('')
  const [cover, setCover] = useState(COVER_COLORS[0].color)
  const [busy, setBusy] = useState(false)

  async function pick(file: File | undefined) {
    if (!file) return
    const data = await file.arrayBuffer()
    // extensão/tipo e conteúdo: só passa PDF de verdade
    if (!hasPdfName(file) || !looksLikePdf(data)) {
      setPicked(null)
      setProblem('not-pdf')
      return
    }
    setProblem(null)
    setPicked({ fileName: file.name, data })
    setTitle((t) => t || file.name.replace(/\.pdf$/i, ''))
  }

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        if (!picked) return
        setBusy(true)
        try {
          await onSubmit({ ...picked, title, cover })
        } catch (err) {
          console.error('Não foi possível importar o caderno:', err)
          setProblem('unreadable')
          setPicked(null)
        } finally {
          setBusy(false)
        }
      }}
    >
      <label className="field">
        Arquivo
        <input className="file-input" type="file" accept="application/pdf,.pdf" onChange={(e) => pick(e.target.files?.[0])} />
      </label>
      <span className="muted small" aria-live="polite">
        {picked
          ? picked.fileName
          : problem === 'not-pdf'
            ? 'Esse arquivo não é um PDF. Somente PDF.'
            : problem === 'unreadable'
              ? 'Não foi possível ler esse PDF. Escolha outro arquivo.'
              : 'Somente PDF.'}
      </span>
      <label className="field">
        Nome
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Nome do caderno" maxLength={120} />
      </label>
      <div className="cover-row">
        <CoverArt color={cover} size="mini" />
        <CoverPicker value={cover} onChange={setCover} />
      </div>
      <div className="modal-actions">
        <button type="button" className="btn" onClick={onCancel}>Cancelar</button>
        <button type="submit" className="btn primary" disabled={!picked || busy}>{busy ? 'Importando…' : 'Importar'}</button>
      </div>
    </form>
  )
}

function NameForm({ initial, label, submitLabel, placeholder, onSubmit, onCancel }: {
  initial: string
  label: string
  submitLabel: string
  placeholder: string
  onSubmit: (name: string) => Promise<void>
  onCancel: () => void
}) {
  const [name, setName] = useState(initial)
  const [busy, setBusy] = useState(false)
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        try {
          await onSubmit(name)
        } finally {
          setBusy(false)
        }
      }}
    >
      <label className="field">
        {label}
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={placeholder} maxLength={80} />
      </label>
      <div className="modal-actions">
        <button type="button" className="btn" onClick={onCancel}>Cancelar</button>
        <button type="submit" className="btn primary" disabled={busy}>{submitLabel}</button>
      </div>
    </form>
  )
}

function FolderArt() {
  return (
    <svg viewBox="0 0 120 90" aria-hidden="true">
      <path d="M6 16a8 8 0 0 1 8-8h28c2 0 4 .8 5.5 2.3L56 18h50a8 8 0 0 1 8 8v48a8 8 0 0 1-8 8H14a8 8 0 0 1-8-8z" fill="#111111" />
      <path d="M6 32a8 8 0 0 1 8-8h92a8 8 0 0 1 8 8v42a8 8 0 0 1-8 8H14a8 8 0 0 1-8-8z" fill="#2b2b2b" />
    </svg>
  )
}

/** "2 cadernos · 1 PDF" — PDFs contam à parte, não como cadernos. */
function folderCountLabel({ notebooks, docs }: { notebooks: number; docs: number }): string {
  // espaço inquebrável: a linha só quebra no "·", nunca no meio de "1 PDF"
  const nb = notebooks === 1 ? '1\u00a0caderno' : `${notebooks}\u00a0cadernos`
  if (!docs) return nb
  const dc = docs === 1 ? '1\u00a0PDF' : `${docs}\u00a0PDF's`
  return notebooks ? `${nb} · ${dc}` : dc
}

function FolderCard({ folder, count, onOpen, onRename, onDelete }: {
  folder: Folder; count: { notebooks: number; docs: number }; onOpen: () => void; onRename: () => void; onDelete: () => void
}) {
  const [menu, setMenu] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useClickOutside(ref, menu, () => setMenu(false))
  return (
    <div className="card folder-card" ref={ref}>
      <button className="folder-art" onClick={onOpen} aria-label={`Abrir pasta ${folder.name}`}>
        <FolderArt />
      </button>
      <div className="card-info">
        <div>
          <h3 title={folder.name}>{folder.name}</h3>
          <p className="muted small">{folderCountLabel(count)}</p>
        </div>
        <button className="icon-btn" onClick={() => setMenu((m) => !m)} aria-label="Opções da pasta" aria-expanded={menu}>
          <Icon name="more" />
        </button>
      </div>
      {menu && (
        <div className="menu card-menu" role="menu">
          <button role="menuitem" onClick={() => { setMenu(false); onRename() }}>Renomear</button>
          <button role="menuitem" className="danger" onClick={() => { setMenu(false); onDelete() }}>Excluir pasta</button>
        </div>
      )}
    </div>
  )
}

function NotebookCard({ notebook, folderName, onOpen, onEdit, onMove, onDelete, onToggleFavorite }: {
  notebook: Notebook
  /** Nas listas gerais (Meus cadernos / PDF's), mostra em qual pasta o caderno está. */
  folderName?: string | null
  onOpen: () => void; onEdit: () => void; onMove: () => void; onDelete: () => void; onToggleFavorite: () => void
}) {
  const fav = notebook.favorite === true
  const [menu, setMenu] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useClickOutside(ref, menu, () => setMenu(false))

  return (
    <div className="card" ref={ref}>
      <button className={`cover ${notebook.kind === 'pdf' ? 'pdf' : 'notebook'}`} onClick={onOpen} aria-label={`Abrir ${notebook.title}`}>
        {notebook.kind === 'pdf'
          ? <PdfCover pdfId={notebook.pdfId} />
          : <CoverArt color={notebook.cover ?? ''} />}
      </button>
      <div className="card-info">
        <div>
          <h3 title={notebook.title}>{notebook.title}</h3>
          <p className="muted small">
            {folderName ? <span className="card-folder"><Icon name="folder" size={13} /> {folderName} · </span> : null}
            {dateFmt.format(notebook.updatedAt)}
          </p>
        </div>
        <div className="card-buttons">
          <button className={`icon-btn star-btn${fav ? ' on' : ''}`} onClick={onToggleFavorite} aria-pressed={fav}
            aria-label={fav ? `Tirar ${notebook.title} dos favoritos` : `Favoritar ${notebook.title}`}
            title={fav ? 'Tirar dos favoritos' : 'Favoritar'}>
            <Icon name="star" size={20} filled={fav} />
          </button>
          <button className="icon-btn" onClick={() => setMenu((m) => !m)} aria-label="Opções do caderno" aria-expanded={menu}>
            <Icon name="more" />
          </button>
        </div>
      </div>
      {menu && (
        <div className="menu card-menu" role="menu">
          <button role="menuitem" onClick={() => { setMenu(false); onEdit() }}>
            {notebook.kind === 'pdf' ? 'Renomear' : 'Editar nome, capa e folha'}
          </button>
          <button role="menuitem" onClick={() => { setMenu(false); onMove() }}>Mover para pasta</button>
          <button role="menuitem" className="danger" onClick={() => { setMenu(false); onDelete() }}>Excluir</button>
        </div>
      )}
    </div>
  )
}

function MoveForm({ notebook, folders, onSubmit, onCancel }: {
  notebook: Notebook; folders: Folder[]; onSubmit: (folderId: string | null) => Promise<void>; onCancel: () => void
}) {
  const [target, setTarget] = useState<string | null>(notebook.folderId ?? null)
  const options = [{ id: null as string | null, name: 'Meus cadernos (sem pasta)' }, ...folders.map((f) => ({ id: f.id as string | null, name: f.name }))]
  return (
    <>
      <div className="move-list" role="radiogroup" aria-label="Pasta de destino">
        {options.map((o) => (
          <button key={o.id ?? 'root'} type="button" role="radio" aria-checked={target === o.id}
            className={`move-option${target === o.id ? ' active' : ''}`} onClick={() => setTarget(o.id)}>
            {o.id ? <span className="move-icon"><FolderArt /></span> : <Logo size={22} />}
            {o.name}
          </button>
        ))}
      </div>
      {folders.length === 0 && (
        <p className="muted small">Você ainda não tem pastas. Crie uma em <strong>+ Novo → Nova pasta</strong>.</p>
      )}
      <div className="modal-actions">
        <button type="button" className="btn" onClick={onCancel}>Cancelar</button>
        <button type="button" className="btn primary" disabled={target === (notebook.folderId ?? null)}
          onClick={() => onSubmit(target)}>Mover</button>
      </div>
    </>
  )
}

/** home: página inicial (favoritos + pastas + cadernos soltos) · folders/notebooks/favorites/pdfs: listas do rodapé. */
export type LibraryView = 'home' | 'folders' | 'notebooks' | 'favorites' | 'pdfs'

const VIEW_TITLES: Record<Exclude<LibraryView, 'home'>, string> = {
  folders: 'Minhas pastas',
  notebooks: 'Meus cadernos',
  favorites: 'Favoritos',
  pdfs: "PDF's",
}

export function LibraryPage({ view = 'home' }: { view?: LibraryView }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { folderId: folderParam } = useParams()
  const folderId = folderParam ?? null
  const userId = user!.id
  const folders = useLiveQuery(() => listFolders(userId), [userId])
  const allNotebooks = useLiveQuery(() => listNotebooks(userId), [userId])
  const [dialog, setDialog] = useState<Dialog>(null)
  const [newMenu, setNewMenu] = useState(false)
  const [importing, setImporting] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const newRef = useRef<HTMLDivElement>(null)
  useClickOutside(newRef, newMenu, () => setNewMenu(false))

  const folder = folderId ? folders?.find((f) => f.id === folderId) : undefined
  const folderIds = useMemo(() => new Set((folders ?? []).map((f) => f.id)), [folders])
  // caderno cuja pasta não existe mais (ex.: excluída em outro aparelho) aparece fora de pasta
  const folderOf = (n: Notebook) => (n.folderId && folderIds.has(n.folderId) ? n.folderId : null)
  const listView = view === 'home' ? null : view
  const folderName = (n: Notebook) => folders?.find((f) => f.id === folderOf(n))?.name ?? null
  const notebooks = allNotebooks?.filter((n) =>
    listView === 'notebooks' ? n.kind === 'notebook'
      : listView === 'pdfs' ? n.kind === 'pdf'
        : listView === 'favorites' ? n.favorite === true
        : listView === 'folders' ? false
          : folderOf(n) === folderId,
  )
  /** Por pasta: quantos cadernos e quantos PDFs. */
  const counts = useMemo(() => {
    const m = new Map<string, { notebooks: number; docs: number }>()
    for (const n of allNotebooks ?? []) {
      if (!n.folderId) continue
      const c = m.get(n.folderId) ?? { notebooks: 0, docs: 0 }
      if (n.kind === 'pdf') c.docs++
      else c.notebooks++
      m.set(n.folderId, c)
    }
    return m
  }, [allNotebooks])
  const loading = folders === undefined || allNotebooks === undefined

  // pasta aberta foi excluída (aqui ou em outro aparelho): volta para o início
  useEffect(() => {
    if (folderId && folders && !folder) navigate('/', { replace: true })
  }, [folderId, folders, folder, navigate])

  async function importPdf(file: File) {
    setImporting(true)
    try {
      const buffer = await file.arrayBuffer()
      if (!looksLikePdf(buffer)) throw new Error(`"${file.name}" não é um PDF`)
      const { openPdf, readPageSizes, closePdf } = await import('../pdf/pdf')
      const doc = await openPdf(buffer)
      const pageSizes = await readPageSizes(doc)
      await closePdf(doc)
      const nb = await createPdfNotebook(userId, {
        title: file.name.replace(/\.pdf$/i, ''),
        fileName: file.name,
        data: buffer,
        pageSizes,
        folderId,
      })
      navigate(`/caderno/${nb.id}`)
    } catch (e) {
      console.error('Não foi possível abrir o PDF:', e)
    } finally {
      setImporting(false)
    }
  }

  async function importNotebook(v: ImportValue) {
    const { openPdf, readPageSizes, closePdf } = await import('../pdf/pdf')
    const doc = await openPdf(v.data)
    const pageSizes = await readPageSizes(doc)
    await closePdf(doc)
    const nb = await createPdfNotebook(userId, {
      title: v.title, fileName: v.fileName, data: v.data, pageSizes, folderId, kind: 'notebook', cover: v.cover,
    })
    setDialog(null)
    navigate(`/caderno/${nb.id}`)
  }

  const isHome = view === 'home' && !folderId
  const showFolders = (isHome || view === 'folders') && (folders?.length ?? 0) > 0
  // Na página inicial, os favoritos (de qualquer pasta) aparecem no topo e continuam na seção de sempre.
  const favorites = isHome ? (allNotebooks ?? []).filter((n) => n.favorite === true) : []
  const empty = !loading && (notebooks?.length ?? 0) === 0 && !showFolders && favorites.length === 0
  // No painel principal e nas pastas, PDFs ficam em "PDF's", separados dos cadernos.
  const sections = listView
    ? [{ title: VIEW_TITLES[listView], items: notebooks ?? [] }].filter((s) => s.items.length)
    : [
        { title: 'Cadernos', items: (notebooks ?? []).filter((n) => n.kind === 'notebook') },
        { title: "PDF's", items: (notebooks ?? []).filter((n) => n.kind === 'pdf') },
      ].filter((s) => s.items.length)
  // títulos só quando há mais de um grupo na tela
  const showTitles = !listView && sections.length + (showFolders ? 1 : 0) + (favorites.length ? 1 : 0) > 1

  const card = (nb: Notebook, withFolder: boolean) => (
    <NotebookCard
      key={nb.id}
      notebook={nb}
      folderName={withFolder ? folderName(nb) : null}
      onOpen={() => navigate(`/caderno/${nb.id}`)}
      onEdit={() => setDialog({ kind: 'edit', notebook: nb })}
      onMove={() => setDialog({ kind: 'move', notebook: nb })}
      onDelete={() => setDialog({ kind: 'delete', notebook: nb })}
      onToggleFavorite={() => { setFavorite(nb.id, !nb.favorite).catch((e) => console.error('Não foi possível favoritar:', e)) }}
    />
  )

  return (
    <div className="library">
      <header className="library-header">
        <div className="library-title">
          {folder || listView ? (
            <>
              <button className="icon-btn" onClick={() => navigate('/')} aria-label="Voltar para Meus cadernos">
                <Icon name="back" />
              </button>
              <div>
                <p className="breadcrumb">{folder ? 'Meus cadernos' : 'Início'}</p>
                <h1>{folder ? folder.name : VIEW_TITLES[listView!]}</h1>
              </div>
            </>
          ) : (
            <>
              <Logo size={36} />
              <h1>Meus cadernos</h1>
            </>
          )}
        </div>
        <div className="library-actions">
          <SyncBadge />
          {view !== 'favorites' && <div className="new-menu" ref={newRef}>
            <button className="btn primary" onClick={() => setNewMenu((m) => !m)} aria-expanded={newMenu} disabled={importing}>
              <Icon name="plus" size={18} /> {importing ? 'Abrindo PDF…' : 'Novo'}
            </button>
            {newMenu && (
              <div className="menu" role="menu">
                {!folderId && (view === 'home' || view === 'folders') && (
                  <button role="menuitem" onClick={() => { setNewMenu(false); setDialog({ kind: 'newFolder' }) }}>
                    <Icon name="folder" size={18} /> Nova pasta
                  </button>
                )}
                {(view === 'home' || view === 'notebooks') && (
                  <button role="menuitem" onClick={() => { setNewMenu(false); setDialog({ kind: 'new' }) }}>
                    <Icon name="book" size={18} /> Novo caderno
                  </button>
                )}
                {(view === 'home' || view === 'notebooks') && (
                  <button role="menuitem" onClick={() => { setNewMenu(false); setDialog({ kind: 'import' }) }}>
                    <Icon name="download" size={18} /> Importar caderno
                  </button>
                )}
                {(view === 'home' || view === 'pdfs') && (
                  <button role="menuitem" onClick={() => { setNewMenu(false); fileRef.current?.click() }}>
                    <Icon name="file" size={18} /> Abrir novo PDF
                  </button>
                )}
              </div>
            )}
          </div>}
          <ProfileMenu />
        </div>
      </header>

      <input
        ref={fileRef}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) importPdf(file)
        }}
      />


      {loading ? (
        <p className="muted pad">Carregando…</p>
      ) : empty ? (
        <div className="empty-state">
          <Icon name={folderId || view === 'folders' ? 'folder' : view === 'pdfs' ? 'file' : view === 'favorites' ? 'star' : 'book'} size={40} />
          {view === 'favorites' ? (
            <>
              <p>Nenhum favorito ainda.</p>
              <p className="muted">Toque na <strong>estrela</strong> ao lado de um caderno ou PDF para guardá-lo aqui.</p>
            </>
          ) : view === 'folders' ? (
            <>
              <p>Nenhuma pasta ainda.</p>
              <p className="muted">Toque em <strong>+ Novo → Nova pasta</strong> para organizar seus cadernos (ex.: Concurso Público, TI).</p>
            </>
          ) : view === 'notebooks' ? (
            <>
              <p>Nenhum caderno ainda.</p>
              <p className="muted">Toque em <strong>+ Novo → Novo caderno</strong>.</p>
            </>
          ) : view === 'pdfs' ? (
            <>
              <p>Nenhum PDF ainda.</p>
              <p className="muted">Toque em <strong>+ Novo → Abrir novo PDF</strong> para anotar em um PDF.</p>
            </>
          ) : folderId ? (
            <>
              <p>Esta pasta está vazia.</p>
              <p className="muted">Toque em <strong>+ Novo</strong> para criar um caderno aqui, ou use <strong>Mover para pasta</strong> no menu ⋯ de um caderno.</p>
            </>
          ) : (
            <>
              <p>Nenhum caderno ainda.</p>
              <p className="muted">Toque em <strong>+ Novo</strong> para criar uma pasta, um caderno ou abrir um PDF.</p>
            </>
          )}
        </div>
      ) : (
        <>
          {favorites.length > 0 && (
            <section aria-label="Favoritos">
              {showTitles && <h2 className="section-title">Favoritos</h2>}
              <div className="grid">{favorites.map((nb) => card(nb, true))}</div>
            </section>
          )}
          {showFolders && (
            <section aria-label="Pastas">
              {view === 'home' && showTitles && <h2 className="section-title">Pastas</h2>}
              <div className="grid">
                {folders!.map((f) => (
                  <FolderCard
                    key={f.id}
                    folder={f}
                    count={counts.get(f.id) ?? { notebooks: 0, docs: 0 }}
                    onOpen={() => navigate(`/pasta/${f.id}`)}
                    onRename={() => setDialog({ kind: 'renameFolder', folder: f })}
                    onDelete={() => setDialog({ kind: 'deleteFolder', folder: f })}
                  />
                ))}
              </div>
            </section>
          )}
          {sections.map((sec) => (
            <section key={sec.title} aria-label={sec.title}>
              {showTitles && <h2 className="section-title">{sec.title}</h2>}
              <div className="grid">{sec.items.map((nb) => card(nb, !!listView))}</div>
            </section>
          ))}
        </>
      )}

      {dialog?.kind === 'new' && (
        <Modal title={folder ? `Novo caderno em "${folder.name}"` : 'Novo caderno'} onClose={() => setDialog(null)}>
          <NotebookForm
            initial={{ title: '', paper: 'grid', cover: COVER_COLORS[0].color }}
            showPaper
            submitLabel="Criar"
            onCancel={() => setDialog(null)}
            onSubmit={async (v) => {
              const nb = await createNotebook(userId, { ...v, folderId })
              setDialog(null)
              navigate(`/caderno/${nb.id}`)
            }}
          />
        </Modal>
      )}
      {dialog?.kind === 'edit' && (
        <Modal title={dialog.notebook.kind === 'pdf' ? 'Renomear PDF' : 'Editar caderno'} onClose={() => setDialog(null)}>
          <NotebookForm
            initial={{ title: dialog.notebook.title, paper: dialog.notebook.paper, cover: dialog.notebook.cover ?? '' }}
            showPaper={dialog.notebook.kind === 'notebook'}
            submitLabel="Salvar"
            onCancel={() => setDialog(null)}
            onSubmit={async (v) => {
              await updateNotebook(dialog.notebook.id, v)
              setDialog(null)
            }}
          />
        </Modal>
      )}
      {dialog?.kind === 'move' && (
        <Modal title={`Mover "${dialog.notebook.title}"`} onClose={() => setDialog(null)}>
          <MoveForm
            notebook={dialog.notebook}
            folders={folders ?? []}
            onCancel={() => setDialog(null)}
            onSubmit={async (target) => {
              await moveNotebook(dialog.notebook.id, target)
              setDialog(null)
            }}
          />
        </Modal>
      )}
      {dialog?.kind === 'delete' && (
        <Modal title="Excluir caderno?" onClose={() => setDialog(null)}>
          <p>
            <strong>{dialog.notebook.title}</strong> e todas as anotações serão excluídos em todos os seus aparelhos.
          </p>
          <div className="modal-actions">
            <button className="btn" onClick={() => setDialog(null)}>Cancelar</button>
            <button
              className="btn danger"
              onClick={async () => {
                await deleteNotebook(dialog.notebook.id)
                setDialog(null)
              }}
            >
              Excluir
            </button>
          </div>
        </Modal>
      )}
      {dialog?.kind === 'import' && (
        <Modal title={folder ? `Importar caderno em "${folder.name}"` : 'Importar caderno'} onClose={() => setDialog(null)}>
          <ImportNotebookForm onCancel={() => setDialog(null)} onSubmit={importNotebook} />
        </Modal>
      )}
      {dialog?.kind === 'newFolder' && (
        <Modal title="Nova pasta" onClose={() => setDialog(null)}>
          <NameForm
            initial=""
            label="Nome da pasta"
            placeholder="Ex.: Concurso Público"
            submitLabel="Criar pasta"
            onCancel={() => setDialog(null)}
            onSubmit={async (name) => {
              await createFolder(userId, name)
              setDialog(null)
            }}
          />
        </Modal>
      )}
      {dialog?.kind === 'renameFolder' && (
        <Modal title="Renomear pasta" onClose={() => setDialog(null)}>
          <NameForm
            initial={dialog.folder.name}
            label="Nome da pasta"
            placeholder="Nome da pasta"
            submitLabel="Salvar"
            onCancel={() => setDialog(null)}
            onSubmit={async (name) => {
              await renameFolder(dialog.folder.id, name)
              setDialog(null)
            }}
          />
        </Modal>
      )}
      {dialog?.kind === 'deleteFolder' && (
        <Modal title="Excluir pasta?" onClose={() => setDialog(null)}>
          <p>
            A pasta <strong>{dialog.folder.name}</strong> será excluída. Os cadernos que estão nela{' '}
            <strong>não serão apagados</strong>: eles voltam para Meus cadernos.
          </p>
          <div className="modal-actions">
            <button className="btn" onClick={() => setDialog(null)}>Cancelar</button>
            <button
              className="btn danger"
              onClick={async () => {
                await deleteFolder(dialog.folder.id)
                setDialog(null)
              }}
            >
              Excluir pasta
            </button>
          </div>
        </Modal>
      )}
      <BottomNav />
    </div>
  )
}
