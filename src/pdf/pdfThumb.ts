/** Largura da miniatura da capa, em px (≈2× o card, nítida em telas retina). */
const THUMB_WIDTH = 360

/** Uma geração por PDF por sessão: a mesma promessa serve a todos os cards. */
const cache = new Map<string, Promise<string | null>>()

/**
 * URL (blob:) de uma imagem da 1ª página do PDF, para usar como capa.
 * `load` traz os bytes (local ou baixado); null quando não há bytes ou o PDF não abre.
 */
export function pdfCoverUrl(pdfId: string, load: () => Promise<ArrayBuffer | undefined>): Promise<string | null> {
  let p = cache.get(pdfId)
  if (!p) {
    p = render(load).catch((e) => {
      console.warn('Não foi possível gerar a capa do PDF:', e)
      return null
    })
    // falhou (ex.: offline): tenta de novo na próxima vez que o card aparecer
    p.then((url) => { if (!url) cache.delete(pdfId) })
    cache.set(pdfId, p)
  }
  return p
}

async function render(load: () => Promise<ArrayBuffer | undefined>): Promise<string | null> {
  const bytes = await load()
  if (!bytes) return null
  const { openPdf, closePdf } = await import('./pdf')
  const doc = await openPdf(bytes)
  try {
    const page = await doc.getPage(1)
    const base = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: THUMB_WIDTH / base.width })
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(viewport.width)
    canvas.height = Math.round(viewport.height)
    await page.render({ canvas, viewport, background: '#ffffff' }).promise
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.85))
    return blob ? URL.createObjectURL(blob) : null
  } finally {
    await closePdf(doc)
  }
}
