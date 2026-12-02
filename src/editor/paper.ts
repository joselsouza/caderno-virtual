import type { PaperType } from '../db/types'

export const PAPER_COLOR = '#FBF5E1'
export const GRID_COLOR = 'rgba(92, 122, 160, 0.30)'
export const GRID_SPACING = (5 / 25.4) * 72

export function gridLines(width: number, height: number, spacing = GRID_SPACING) {
  const xs: number[] = []
  const ys: number[] = []
  for (let x = spacing; x < width; x += spacing) xs.push(x)
  for (let y = spacing; y < height; y += spacing) ys.push(y)
  return { xs, ys }
}

export function drawPaper(ctx: CanvasRenderingContext2D, width: number, height: number, paper: PaperType, scale: number) {
  ctx.fillStyle = PAPER_COLOR
  ctx.fillRect(0, 0, width, height)
  if (paper !== 'grid') return
  const { xs, ys } = gridLines(width, height)
  ctx.beginPath()
  for (const x of xs) {
    ctx.moveTo(x, 0)
    ctx.lineTo(x, height)
  }
  for (const y of ys) {
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
  }
  ctx.strokeStyle = GRID_COLOR
  ctx.lineWidth = Math.max(0.4, 1 / scale)
  ctx.stroke()
}
