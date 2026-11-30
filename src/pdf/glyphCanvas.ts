import type { GlyphRenderer } from './exportPdf'

/** Tamanho de referência do desenho; a imagem é reduzida no PDF (fica nítida ao dar zoom). */
const PX = 96
const FONT = `${PX}px -apple-system, BlinkMacSystemFont, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", "Helvetica Neue", Arial, sans-serif`

/** Desenha emoji/símbolos com a fonte do sistema (a mesma que aparece na tela) e devolve um PNG. */
export const canvasGlyphRenderer: GlyphRenderer = async (glyph, color) => {
  const canvas = document.createElement('canvas')
  let ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas indisponível')
  ctx.font = FONT
  const m = ctx.measureText(glyph)
  const pad = Math.ceil(PX * 0.04)
  const left = Math.ceil(Math.max(0, m.actualBoundingBoxLeft || 0))
  const right = Math.ceil(Math.max(m.width, m.actualBoundingBoxRight || 0))
  const ascent = Math.ceil(Math.max(m.actualBoundingBoxAscent || 0, PX * 0.8))
  const descent = Math.ceil(Math.max(m.actualBoundingBoxDescent || 0, PX * 0.2))
  canvas.width = Math.max(1, left + right + pad * 2)
  canvas.height = ascent + descent + pad * 2
  ctx = canvas.getContext('2d')!
  ctx.font = FONT // redimensionar o canvas zera o contexto
  ctx.fillStyle = color
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(glyph, pad + left, pad + ascent)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('Não foi possível desenhar o caractere')
  return {
    png: new Uint8Array(await blob.arrayBuffer()),
    advance: m.width / PX,
    width: canvas.width / PX,
    height: canvas.height / PX,
    baseline: (pad + ascent) / PX,
    left: (pad + left) / PX,
  }
}
