/** Guarda o "salvar" do editor de texto aberto, para não perder o texto ao trocar de ferramenta ou abrir outra caixa. */
let activeFinish: (() => void) | null = null

export function registerTextEditor(finish: (() => void) | null) {
  activeFinish = finish
}

export function flushTextEditor() {
  const finish = activeFinish
  activeFinish = null
  finish?.()
}
