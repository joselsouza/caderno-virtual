import { getStroke, type StrokeOptions } from 'perfect-freehand'
import type { StrokeData } from '../db/types'

export const HIGHLIGHTER_ALPHA = 0.45

export function strokeOptions(data: StrokeData, complete: boolean): StrokeOptions {
  if (data.tool === 'highlighter') {
    return {
      size: data.size,
      thinning: 0,
      smoothing: 0.6,
      streamline: 0.5,
      simulatePressure: false,
      start: { cap: false },
      end: { cap: false },
      last: complete,
    }
  }
  return {
    size: data.size,
    // pouca variação de espessura: a pressão do Pencil oscila e fazia a letra "tremer"
    thinning: data.pressure ? 0.3 : 0.2,
    smoothing: 0.75,
    streamline: 0.6,
    simulatePressure: !data.pressure,
    easing: (t) => Math.sin((t * Math.PI) / 2),
    start: { taper: 0, cap: true },
    end: { taper: 0, cap: true },
    last: complete,
  }
}

/** Filtro passa-baixa na pressão: tira o ruído ponto a ponto sem perder a intenção do traço. */
export function smoothPressure(points: number[][], alpha = 0.2): number[][] {
  if (points.length < 2) return points
  let p = points[0][2] ?? 0.5
  return points.map((pt) => {
    p += ((pt[2] ?? 0.5) - p) * alpha
    return [pt[0], pt[1], p]
  })
}

export function strokeOutline(data: StrokeData, complete = true): number[][] {
  const points = data.tool === 'pen' && data.pressure ? smoothPressure(data.points) : data.points
  return getStroke(points, strokeOptions(data, complete))
}

const avg = (a: number, b: number) => (a + b) / 2

/** Converte o contorno do perfect-freehand num path SVG suavizado com curvas quadráticas. */
export function outlineToSvgPath(points: number[][]): string {
  const len = points.length
  if (len < 4) return ''
  let a = points[0]
  let b = points[1]
  const c = points[2]
  let d = `M${a[0].toFixed(2)},${a[1].toFixed(2)} Q${b[0].toFixed(2)},${b[1].toFixed(2)} ${avg(b[0], c[0]).toFixed(2)},${avg(b[1], c[1]).toFixed(2)} T`
  for (let i = 2, max = len - 1; i < max; i++) {
    a = points[i]
    b = points[i + 1]
    d += `${avg(a[0], b[0]).toFixed(2)},${avg(a[1], b[1]).toFixed(2)} `
  }
  return d + 'Z'
}

const pathCache = new WeakMap<StrokeData, Path2D>()

function pathFor(data: StrokeData, complete: boolean): Path2D {
  if (complete) {
    const cached = pathCache.get(data)
    if (cached) return cached
  }
  const path = new Path2D(outlineToSvgPath(strokeOutline(data, complete)))
  if (complete) pathCache.set(data, path)
  return path
}

export function drawStroke(ctx: CanvasRenderingContext2D, data: StrokeData, complete = true) {
  ctx.save()
  ctx.fillStyle = data.color
  if (data.tool === 'highlighter') ctx.globalAlpha = HIGHLIGHTER_ALPHA
  ctx.fill(pathFor(data, complete))
  ctx.restore()
}

/** Marca-texto por baixo da tinta, como num caderno de verdade. */
export function paintOrder<T extends { data: { type: string; tool?: string } }>(items: T[]): T[] {
  const hl = items.filter((i) => i.data.type === 'stroke' && i.data.tool === 'highlighter')
  const rest = items.filter((i) => !(i.data.type === 'stroke' && i.data.tool === 'highlighter'))
  return [...hl, ...rest]
}
