import { useAuth } from '../auth/context'
import { useSyncStore } from '../sync/syncStore'
import { Icon } from './Icon'

const labels = { idle: 'Sincronizado', syncing: 'Sincronizando…', error: 'Erro ao sincronizar', offline: 'Offline' }

export function SyncBadge() {
  const { mode } = useAuth()
  const status = useSyncStore((s) => s.status)
  const error = useSyncStore((s) => s.error)
  if (mode !== 'supabase') return <span className="sync-badge local">Só neste aparelho</span>
  return (
    <span className={`sync-badge ${status}`} title={error ?? undefined}>
      <Icon name={status === 'idle' ? 'check' : 'cloud'} size={14} />
      {labels[status]}
    </span>
  )
}
