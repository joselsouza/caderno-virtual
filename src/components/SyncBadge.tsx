import { useRef, useState } from 'react'
import { useAuth } from '../auth/context'
import { describeSyncError } from '../sync/errors'
import { useSyncStore } from '../sync/syncStore'
import { Icon } from './Icon'
import { useClickOutside } from './useClickOutside'

const labels = { idle: 'Sincronizado', syncing: 'Sincronizando…', error: 'Erro ao sincronizar', offline: 'Sem conexão' }
const timeFmt = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' })

/** Selo de sincronização. Tocar mostra o detalhe (no iPad não existe "passar o mouse"). */
export function SyncBadge() {
  const { mode } = useAuth()
  const status = useSyncStore((s) => s.status)
  const error = useSyncStore((s) => s.error)
  const lastSyncedAt = useSyncStore((s) => s.lastSyncedAt)
  const retry = useSyncStore((s) => s.retry)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useClickOutside(ref, open, () => setOpen(false))

  if (mode !== 'supabase') return <span className="sync-badge local">Só neste aparelho</span>
  const problem = (status === 'error' || status === 'offline') && error ? describeSyncError(error) : null

  return (
    <div className="sync-wrap" ref={ref}>
      <button className={`sync-badge ${status}`} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <Icon name={status === 'idle' ? 'check' : 'cloud'} size={14} />
        {labels[status]}
      </button>
      {open && (
        <div className="sync-pop" role="dialog" aria-label="Detalhes da sincronização">
          {problem ? (
            <>
              <strong>{problem.title}</strong>
              <p>{problem.hint}</p>
              <code className="sync-error">{error}</code>
            </>
          ) : status === 'offline' ? (
            <>
              <strong>Sem conexão</strong>
              <p>Suas anotações estão salvas no aparelho e serão enviadas quando a internet voltar.</p>
            </>
          ) : (
            <>
              <strong>{status === 'syncing' ? 'Sincronizando…' : 'Tudo sincronizado'}</strong>
              <p>{lastSyncedAt ? `Última sincronização às ${timeFmt.format(lastSyncedAt)}.` : 'Ainda não sincronizou nesta sessão.'}</p>
            </>
          )}
          <button className="btn" onClick={() => retry()} disabled={status === 'syncing'}>
            {status === 'syncing' ? 'Sincronizando…' : problem || status === 'offline' ? 'Tentar de novo' : 'Sincronizar agora'}
          </button>
        </div>
      )}
    </div>
  )
}
