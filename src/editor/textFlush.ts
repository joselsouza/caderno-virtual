let activeFinish: (() => void) | null = null

export function registerTextEditor(finish: (() => void) | null) {
  activeFinish = finish
}

export function flushTextEditor() {
  const finish = activeFinish
  activeFinish = null
  finish?.()
}
