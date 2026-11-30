/** O Safari no iPad limita cada canvas a ~16,7 milhões de pixels. */
export const MAX_CANVAS_PIXELS = 16_000_000

/** Escala de pixels do canvas (zoom × densidade da tela), limitada ao máximo do Safari. */
export function renderScale(width: number, height: number, zoom: number, dpr: number): number {
  const wanted = zoom * dpr
  const limit = Math.sqrt(MAX_CANVAS_PIXELS / (width * height))
  return Math.min(wanted, limit)
}

export function sizeCanvas(canvas: HTMLCanvasElement, width: number, height: number, scale: number) {
  const w = Math.round(width * scale)
  const h = Math.round(height * scale)
  if (canvas.width !== w) canvas.width = w
  if (canvas.height !== h) canvas.height = h
  const ctx = canvas.getContext('2d')
  ctx?.setTransform(scale, 0, 0, scale, 0, 0)
  return ctx
}
