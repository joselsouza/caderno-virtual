import { NavLink } from 'react-router-dom'
import { Icon, type IconName } from './Icon'

/** Rótulo curto na tela (cabe no iPhone); o nome completo vai para o leitor de tela. */
const LINKS: { to: string; label: string; name: string; icon: IconName }[] = [
  { to: '/', label: 'Início', name: 'Início', icon: 'book' },
  { to: '/pastas', label: 'Pastas', name: 'Minhas pastas', icon: 'folder' },
  { to: '/cadernos', label: 'Cadernos', name: 'Meus cadernos', icon: 'pen' },
  { to: '/favoritos', label: 'Favoritos', name: 'Favoritos', icon: 'star' },
  { to: '/pdfs', label: "PDF's", name: "PDF's", icon: 'file' },
]

/** Menu fixo no rodapé das telas da biblioteca. */
export function BottomNav() {
  return (
    <nav className="bottom-nav" aria-label="Navegação">
      {LINKS.map((l) => (
        <NavLink key={l.to} to={l.to} end aria-label={l.name}
          className={({ isActive }) => `bottom-link${isActive ? ' active' : ''}`}>
          {({ isActive }) => (
            <>
              <Icon name={l.icon} size={22} filled={isActive && l.icon === 'star'} />
              <span>{l.label}</span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  )
}
