import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { useAuth } from '../auth/context'
import { createNotebook, createPdfNotebook, deleteNotebook, listNotebooks, updateNotebook } from '../db/repo'
import type { Notebook, PaperType } from '../db/types'
import { Icon } from '../components/Icon'
import { Logo } from '../components/Logo'
import { COVER_COLORS, coverName, isLightColor, normalizeCover } from '../lib/covers'
import { Modal } from '../components/Modal'
import { SyncBadge } from '../components/SyncBadge'

type Dialog = { kind: 'new' } | { kind: 'edit'; notebook: Notebook } | { kind: 'delete'; notebook: Notebook } | null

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

function NotebookCard({ notebook, onOpen, onEdit, onDelete }: {
  notebook: Notebook; onOpen: () => void; onEdit: () => void; onDelete: () => void
}) {
  const [menu, setMenu] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menu) return
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setMenu(false)
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [menu])

  return (
    <div className="card" ref={ref}>
      <button className={`cover ${notebook.kind === 'pdf' ? 'pdf' : 'notebook'}`} onClick={onOpen} aria-label={`Abrir ${notebook.title}`}>
        {notebook.kind === 'pdf'
          ? <span className="cover-badge"><Icon name="file" size={16} /> PDF</span>
          : <CoverArt color={notebook.cover ?? ''} />}
      </button>
      <div className="card-info">
        <div>
          <h3 title={notebook.title}>{notebook.title}</h3>
          <p className="muted small">{dateFmt.format(notebook.updatedAt)}</p>
        </div>
        <button className="icon-btn" onClick={() => setMenu((m) => !m)} aria-label="Opções do caderno" aria-expanded={menu}>
          <Icon name="more" />
        </button>
      </div>
      {menu && (
        <div className="menu card-menu" role="menu">
          <button role="menuitem" onClick={() => { setMenu(false); onEdit() }}>
            {notebook.kind === 'pdf' ? 'Renomear' : 'Editar nome, capa e folha'}
          </button>
          <button role="menuitem" className="danger" onClick={() => { setMenu(false); onDelete() }}>Excluir</button>
        </div>
      )}
    </div>
  )
}

export function LibraryPage() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const userId = user!.id
  const notebooks = useLiveQuery(() => listNotebooks(userId), [userId])
  const [dialog, setDialog] = useState<Dialog>(null)
  const [newMenu, setNewMenu] = useState(false)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const newRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!newMenu) return
    const close = (e: PointerEvent) => !newRef.current?.contains(e.target as Node) && setNewMenu(false)
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [newMenu])

  async function importPdf(file: File) {
    setImporting(true)
    setError(null)
    try {
      const buffer = await file.arrayBuffer()
      const { openPdf, readPageSizes, closePdf } = await import('../pdf/pdf')
      const doc = await openPdf(buffer)
      const pageSizes = await readPageSizes(doc)
      await closePdf(doc)
      const nb = await createPdfNotebook(userId, {
        title: file.name.replace(/\.pdf$/i, ''),
        fileName: file.name,
        data: buffer,
        pageSizes,
      })
      navigate(`/caderno/${nb.id}`)
    } catch (e) {
      setError(`Não foi possível abrir o PDF: ${e instanceof Error ? e.message : e}`)
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="library">
      <header className="library-header">
        <div className="library-title">
          <Logo size={36} />
          <h1>Meus cadernos</h1>
        </div>
        <div className="library-actions">
          <SyncBadge />
          <div className="new-menu" ref={newRef}>
            <button className="btn primary" onClick={() => setNewMenu((m) => !m)} aria-expanded={newMenu} disabled={importing}>
              <Icon name="plus" size={18} /> {importing ? 'Abrindo PDF…' : 'Novo'}
            </button>
            {newMenu && (
              <div className="menu" role="menu">
                <button role="menuitem" onClick={() => { setNewMenu(false); setDialog({ kind: 'new' }) }}>
                  <Icon name="book" size={18} /> Novo caderno
                </button>
                <button role="menuitem" onClick={() => { setNewMenu(false); fileRef.current?.click() }}>
                  <Icon name="file" size={18} /> Abrir novo PDF
                </button>
              </div>
            )}
          </div>
          <div className="user">
            {user?.avatarUrl && <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" />}
            <span className="user-name">{user?.name ?? user?.email}</span>
            <button className="btn" onClick={() => signOut().catch((e) => setError(String(e)))}>Sair</button>
          </div>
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

      {error && <div className="banner error" role="alert">{error}</div>}

      {notebooks === undefined ? (
        <p className="muted pad">Carregando…</p>
      ) : notebooks.length === 0 ? (
        <div className="empty-state">
          <Icon name="book" size={40} />
          <p>Nenhum caderno ainda.</p>
          <p className="muted">Toque em <strong>+ Novo</strong> para criar um caderno ou abrir um PDF.</p>
        </div>
      ) : (
        <div className="grid">
          {notebooks.map((nb) => (
            <NotebookCard
              key={nb.id}
              notebook={nb}
              onOpen={() => navigate(`/caderno/${nb.id}`)}
              onEdit={() => setDialog({ kind: 'edit', notebook: nb })}
              onDelete={() => setDialog({ kind: 'delete', notebook: nb })}
            />
          ))}
        </div>
      )}

      {dialog?.kind === 'new' && (
        <Modal title="Novo caderno" onClose={() => setDialog(null)}>
          <NotebookForm
            initial={{ title: '', paper: 'grid', cover: COVER_COLORS[0].color }}
            showPaper
            submitLabel="Criar"
            onCancel={() => setDialog(null)}
            onSubmit={async (v) => {
              const nb = await createNotebook(userId, v)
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
    </div>
  )
}
