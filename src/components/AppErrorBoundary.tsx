import { Component, type ReactNode } from 'react'

/** Erro ao desenhar a tela: mostra uma mensagem com "Recarregar" em vez de deixar a página em branco. */
export class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    console.error('[meuCaderno] erro ao desenhar a tela', error)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="splash" role="alert" style={{ height: '100vh', textAlign: 'center', padding: 24 }}>
        <div>
          <p style={{ marginBottom: 16, color: 'var(--text)' }}>Algo deu errado ao abrir esta tela.</p>
          <button className="btn primary" onClick={() => window.location.reload()}>Recarregar</button>
        </div>
      </div>
    )
  }
}
