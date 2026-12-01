import { Icon, type IconName } from '../components/Icon'
import { SyncBadge } from '../components/SyncBadge'
import { useDoc } from './docStore'
import {
  ERASER_SIZES, HIGHLIGHTER_COLORS, HIGHLIGHTER_SIZES, PEN_COLORS, PEN_SIZES, useEditor, type Tool,
} from './editorStore'

const TOOLS: { id: Tool; icon: IconName; label: string }[] = [
  { id: 'pen', icon: 'pen', label: 'Caneta' },
  { id: 'highlighter', icon: 'highlighter', label: 'Marca-texto' },
  { id: 'eraser', icon: 'eraser', label: 'Borracha' },
  { id: 'select', icon: 'select', label: 'Selecionar' },
  { id: 'text', icon: 'text', label: 'Texto' },
]

const COLOR_NAMES: Record<string, string> = {
  '#1f2430': 'Preto', '#1d4ed8': 'Azul', '#b91c1c': 'Vermelho', '#15803d': 'Verde', '#7c3aed': 'Roxo',
  '#c2410c': 'Laranja', '#facc15': 'Amarelo', '#4ade80': 'Verde', '#f472b6': 'Rosa', '#60a5fa': 'Azul',
  '#fb923c': 'Laranja',
}

function Swatches({ colors, value, onChange }: { colors: string[]; value: string; onChange: (c: string) => void }) {
  return (
    <div className="group swatches" role="radiogroup" aria-label="Cor">
      {colors.map((c) => (
        <button key={c} role="radio" aria-checked={c === value} aria-label={COLOR_NAMES[c] ?? c}
          className={`swatch${c === value ? ' active' : ''}`} style={{ background: c }} onClick={() => onChange(c)} />
      ))}
      <label className={`swatch custom${colors.includes(value) ? '' : ' active'}`} title="Outra cor"
        style={colors.includes(value) ? undefined : { background: value }}>
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Outra cor" />
      </label>
    </div>
  )
}

function Sizes({ sizes, value, onChange, scale }: { sizes: number[]; value: number; onChange: (s: number) => void; scale: number }) {
  return (
    <div className="group sizes" role="radiogroup" aria-label="Espessura">
      {sizes.map((s) => (
        <button key={s} role="radio" aria-checked={s === value} aria-label={`Espessura ${s}`}
          className={`size${s === value ? ' active' : ''}`} onClick={() => onChange(s)}>
          <span style={{ width: Math.max(3, s * scale), height: Math.max(3, s * scale) }} />
        </button>
      ))}
    </div>
  )
}

export function Toolbar({ title, onBack, onExport, exporting, pagesOpen, onTogglePages }: {
  pagesOpen: boolean
  onTogglePages: () => void
  title: string
  onBack: () => void
  onExport: () => void
  exporting: boolean
}) {
  const { tool, setTool, pen, setPen, highlighter, setHighlighter, eraserSize, setEraserSize, fingerDraws, setFingerDraws, zoom, setZoom } = useEditor()
  const undo = useDoc((s) => s.undo)
  const redo = useDoc((s) => s.redo)
  const canUndo = useDoc((s) => s.undoStack.length > 0)
  const canRedo = useDoc((s) => s.redoStack.length > 0)

  return (
    <header className="toolbar">
      <div className="toolbar-row">
        <button className="icon-btn" onClick={onBack} aria-label="Voltar aos cadernos"><Icon name="back" /></button>
        <button className={`icon-btn${pagesOpen ? ' active' : ''}`} aria-pressed={pagesOpen} onClick={onTogglePages}
          aria-label="Páginas" title="Páginas"><Icon name="pages" /></button>
        <h1 className="toolbar-title" title={title}>{title}</h1>

        <div className="group">
          <button className="icon-btn" onClick={undo} disabled={!canUndo} aria-label="Desfazer" title="Desfazer"><Icon name="undo" /></button>
          <button className="icon-btn" onClick={redo} disabled={!canRedo} aria-label="Refazer" title="Refazer"><Icon name="redo" /></button>
        </div>

        <div className="group zoom">
          <button className="icon-btn" onClick={() => setZoom(zoom - 0.1)} aria-label="Diminuir zoom"><Icon name="minus" size={18} /></button>
          <button className="zoom-value" onClick={() => setZoom(1)} title="Voltar para 100%">{Math.round(zoom * 100)}%</button>
          <button className="icon-btn" onClick={() => setZoom(zoom + 0.1)} aria-label="Aumentar zoom"><Icon name="plus" size={18} /></button>
        </div>

        <button className="btn export-btn" onClick={onExport} disabled={exporting} title="Exportar PDF com as anotações">
          <Icon name="download" size={18} /> {exporting ? 'Gerando…' : 'Exportar PDF'}
        </button>

        <button className={`icon-btn${fingerDraws ? ' active' : ''}`} aria-pressed={fingerDraws}
          onClick={() => setFingerDraws(!fingerDraws)} title="Desenhar com o dedo" aria-label="Desenhar com o dedo">
          <Icon name="hand" />
        </button>
      </div>

      <div className="toolbar-row options">
        <div className="draw-bar" role="toolbar" aria-label="Ferramentas">
          <div className="group tools">
            {TOOLS.map((t) => (
              <button key={t.id} className={`icon-btn${tool === t.id ? ' active' : ''}`} aria-pressed={tool === t.id}
                aria-label={t.label} title={t.label} onClick={() => setTool(t.id)}>
                <Icon name={t.icon} />
              </button>
            ))}
          </div>
          {tool !== 'select' && (
            <div className="draw-options">
              {(tool === 'pen' || tool === 'text') && (
                <Swatches colors={PEN_COLORS} value={pen.color} onChange={(color) => setPen({ color })} />
              )}
              {tool === 'pen' && <Sizes sizes={PEN_SIZES} value={pen.size} onChange={(size) => setPen({ size })} scale={2} />}
              {tool === 'highlighter' && (
                <>
                  <Swatches colors={HIGHLIGHTER_COLORS} value={highlighter.color} onChange={(color) => setHighlighter({ color })} />
                  <Sizes sizes={HIGHLIGHTER_SIZES} value={highlighter.size} onChange={(size) => setHighlighter({ size })} scale={0.8} />
                </>
              )}
              {tool === 'eraser' && (
                <div className="group sizes erasers" role="radiogroup" aria-label="Tamanho da borracha">
                  {ERASER_SIZES.map((e) => (
                    <button key={e.id} role="radio" aria-checked={eraserSize === e.size} aria-label={`Borracha ${e.label.toLowerCase()}`}
                      title={`Borracha ${e.label.toLowerCase()}`} className={`size${eraserSize === e.size ? ' active' : ''}`}
                      onClick={() => setEraserSize(e.size)}>
                      <span className="eraser-dot" style={{ width: e.size * 0.6 + 6, height: e.size * 0.6 + 6 }} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
        {tool === 'text' && <span className="hint">Toque na folha para escrever. Toque num texto para editar.</span>}
        {tool === 'eraser' && <span className="hint">Passe a borracha por cima do que quer apagar. Encostar num texto apaga a caixa inteira.</span>}
        {tool === 'select' && <span className="hint">Arraste na diagonal para selecionar com um retângulo. Arraste a caixa para mover e as bolinhas dos cantos para redimensionar.</span>}
        <span className="toolbar-sync"><SyncBadge /></span>
      </div>
    </header>
  )
}
