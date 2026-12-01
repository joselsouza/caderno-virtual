import { useEffect, useRef } from 'react'
import { Icon } from '../components/Icon'
import type { Page } from '../db/types'

interface Props {
  pages: Page[]
  /** Índice (0-based) da página visível no momento. */
  current: number
  onGo: (index: number) => void
  onDelete: (page: Page, index: number) => void
  onAdd?: () => void
  onClose: () => void
}

/** Painel lateral com a lista de páginas: toque para ir até a página, lixeira para excluir. */
export function PagesPanel({ pages, current, onGo, onDelete, onAdd, onClose }: Props) {
  const listRef = useRef<HTMLOListElement>(null)

  // Mantém a página atual visível na lista enquanto o usuário rola o caderno
  useEffect(() => {
    const item = listRef.current?.children[current] as HTMLElement | undefined
    item?.scrollIntoView({ block: 'nearest' })
  }, [current])

  return (
    <aside className="pages-panel" aria-label="Páginas do caderno">
      <div className="pages-panel-head">
        <strong>Páginas</strong>
        <span className="muted small">{pages.length}</span>
        <button className="icon-btn pages-panel-close" onClick={onClose} aria-label="Fechar painel de páginas" title="Fechar">
          <Icon name="pages" size={20} />
        </button>
      </div>
      <ol ref={listRef} className="pages-panel-list">
        {pages.map((page, i) => (
          <li key={page.id} className={i === current ? 'active' : undefined}>
            <button className="pages-panel-go" onClick={() => onGo(i)} aria-current={i === current ? 'page' : undefined}
              aria-label={`Ir para a página ${i + 1}`}>
              <span className={`pages-panel-thumb${page.paper === 'grid' && page.pdfPageIndex === null ? ' grid' : ''}`}
                style={{ aspectRatio: `${page.width} / ${page.height}` }} />
              <span className="pages-panel-label">Página {i + 1}</span>
            </button>
            <button className="icon-btn pages-panel-del" onClick={() => onDelete(page, i)}
              aria-label={`Excluir página ${i + 1}`} title="Excluir página">
              <Icon name="trash" size={18} />
            </button>
          </li>
        ))}
      </ol>
      {onAdd && (
        <button className="btn pages-panel-add" onClick={onAdd}><Icon name="plus" size={18} /> Nova página</button>
      )}
    </aside>
  )
}
