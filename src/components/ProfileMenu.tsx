import { useRef, useState } from 'react'
import { useAuth } from '../auth/context'
import { Icon } from './Icon'
import { useClickOutside } from './useClickOutside'

function Avatar({ url, name, size }: { url: string | null; name: string; size: number }) {
  const [broken, setBroken] = useState(false)
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?'
  if (url && !broken) {
    return <img className="avatar" src={url} alt="" width={size} height={size} referrerPolicy="no-referrer" onError={() => setBroken(true)} />
  }
  return <span className="avatar initials" style={{ width: size, height: size, fontSize: size * 0.4 }} aria-hidden="true">{initials}</span>
}

/** Foto e nome do usuário; o submenu mostra a conta e o Sair. A navegação fica no rodapé (BottomNav). */
export function ProfileMenu() {
  const { user, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useClickOutside(ref, open, () => setOpen(false))
  const name = user?.name ?? user?.email ?? 'Você'

  return (
    <div className="profile" ref={ref}>
      <button className="profile-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu" aria-label={`Menu de ${name}`}>
        <Avatar url={user?.avatarUrl ?? null} name={name} size={32} />
        <span className="profile-name">{name}</span>
        <Icon name="chevron" size={16} />
      </button>
      {open && (
        <div className="menu profile-menu" role="menu">
          <div className="profile-head">
            <Avatar url={user?.avatarUrl ?? null} name={name} size={44} />
            <div>
              <strong>{name}</strong>
              {user?.email && <span className="muted small">{user.email}</span>}
            </div>
          </div>
          <hr />
          <button role="menuitem" onClick={() => { setOpen(false); signOut().catch((e) => console.error('Não foi possível sair:', e)) }}>
            <Icon name="logout" size={18} /> Sair
          </button>
        </div>
      )}
    </div>
  )
}
