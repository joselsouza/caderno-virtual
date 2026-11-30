import { useState } from 'react'
import { shouldShowInstallHint } from '../lib/installHint'

const KEY = 'caderno.installHintDismissed'

function dismissed(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export function InstallHint() {
  const [hidden, setHidden] = useState(() => dismissed() || !shouldShowInstallHint())
  if (hidden) return null
  return (
    <div className="install-hint" role="note">
      <span>
        <strong>Instale no iPad:</strong> toque em <span aria-label="Compartilhar">Compartilhar ⬆︎</span> e depois em{' '}
        <strong>Adicionar à Tela de Início</strong>.
      </span>
      <button
        className="btn"
        onClick={() => {
          try {
            localStorage.setItem(KEY, '1')
          } catch {
            /* sem armazenamento: some só nesta sessão */
          }
          setHidden(true)
        }}
      >
        Entendi
      </button>
    </div>
  )
}
