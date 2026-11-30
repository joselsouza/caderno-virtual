import type { PageElement, Point, StrokeData, TextData } from '../db/types'

export interface Rect { x: number; y: number; width: number; height: number }
export type Vec = [number, number]

export const TEXT_LINE_HEIGHT = 1.35
export const TEXT_PADDING = 4

export function strokeBounds(data: StrokeData): Rect {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const [x, y] of data.points) {
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
  const r = data.size / 2
  return { x: minX - r, y: minY - r, width: maxX - minX + data.size, height: maxY - minY + data.size }
}

/** Estimativa do tamanho do texto (sem DOM), suficiente para laço e toque. */
export function textBounds(data: TextData): Rect {
  const charsPerLine = Math.max(1, Math.floor((data.width - TEXT_PADDING * 2) / (data.fontSize * 0.52)))
  const lines = data.text.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / charsPerLine)), 0)
  return {
    x: data.x,
    y: data.y,
    width: data.width,
    height: lines * data.fontSize * TEXT_LINE_HEIGHT + TEXT_PADDING * 2,
  }
}

export function elementBounds(el: PageElement): Rect {
  return el.data.type === 'stroke' ? strokeBounds(el.data) : textBounds(el.data)
}

export function unionRects(rects: Rect[]): Rect | null {
  if (rects.length === 0) return null
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const r of rects) {
    minX = Math.min(minX, r.x)
    minY = Math.min(minY, r.y)
    maxX = Math.max(maxX, r.x + r.width)
    maxY = Math.max(maxY, r.y + r.height)
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

export function rectContains(r: Rect, x: number, y: number, pad = 0): boolean {
  return x >= r.x - pad && x <= r.x + r.width + pad && y >= r.y - pad && y <= r.y + r.height + pad
}

/** Ray casting. */
export function pointInPolygon([x, y]: Vec, poly: Vec[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** Traço entra no laço com metade ou mais dos pontos dentro; texto, pelo centro. */
export function isElementInLasso(el: PageElement, poly: Vec[]): boolean {
  if (poly.length < 3) return false
  if (el.data.type === 'text') {
    const b = textBounds(el.data)
    return pointInPolygon([b.x + b.width / 2, b.y + b.height / 2], poly)
  }
  const pts = el.data.points
  const step = Math.max(1, Math.floor(pts.length / 40))
  let inside = 0, total = 0
  for (let i = 0; i < pts.length; i += step) {
    total++
    if (pointInPolygon([pts[i][0], pts[i][1]], poly)) inside++
  }
  return inside / total >= 0.5
}

export function distanceToSegment([px, py]: Vec, [ax, ay]: Vec, [bx, by]: Vec): number {
  const dx = bx - ax, dy = by - ay
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

export function hitTestStroke(data: StrokeData, x: number, y: number, tolerance: number): boolean {
  const reach = data.size / 2 + tolerance
  const pts = data.points
  if (!rectContains(strokeBounds(data), x, y, tolerance)) return false
  if (pts.length === 1) return Math.hypot(x - pts[0][0], y - pts[0][1]) <= reach
  for (let i = 1; i < pts.length; i++) {
    if (distanceToSegment([x, y], [pts[i - 1][0], pts[i - 1][1]], [pts[i][0], pts[i][1]]) <= reach) return true
  }
  return false
}

export function hitTestElement(el: PageElement, x: number, y: number, tolerance: number): boolean {
  return el.data.type === 'text'
    ? rectContains(textBounds(el.data), x, y, tolerance)
    : hitTestStroke(el.data, x, y, tolerance)
}

/** Elemento mais acima no ponto, ou undefined. */
export function topElementAt(elements: PageElement[], x: number, y: number, tolerance: number) {
  for (let i = elements.length - 1; i >= 0; i--) {
    if (hitTestElement(elements[i], x, y, tolerance)) return elements[i]
  }
  return undefined
}

export function translateElement(el: PageElement, dx: number, dy: number): PageElement {
  if (el.data.type === 'text') return { ...el, data: { ...el.data, x: el.data.x + dx, y: el.data.y + dy } }
  return { ...el, data: { ...el.data, points: el.data.points.map(([x, y, p]) => [x + dx, y + dy, p]) } }
}

export const MIN_FONT = 8
export const MAX_FONT = 96

export function withFontSize(el: PageElement, delta: number): PageElement {
  if (el.data.type !== 'text') return el
  const fontSize = Math.min(MAX_FONT, Math.max(MIN_FONT, el.data.fontSize + delta))
  return { ...el, data: { ...el.data, fontSize } }
}

export const MIN_TEXT_WIDTH = 40
const MIN_SCALE = 0.1
const MAX_SCALE = 8

export type Corner = 'nw' | 'ne' | 'sw' | 'se'
export const CORNERS: Corner[] = ['nw', 'ne', 'sw', 'se']

export function cornerPoint(b: Rect, c: Corner): Vec {
  return [c[1] === 'w' ? b.x : b.x + b.width, c[0] === 'n' ? b.y : b.y + b.height]
}

/** Ponto fixo ao arrastar um canto: o canto oposto. */
export function anchorFor(b: Rect, c: Corner): Vec {
  const opposite = `${c[0] === 'n' ? 's' : 'n'}${c[1] === 'w' ? 'e' : 'w'}` as Corner
  return cornerPoint(b, opposite)
}

/** Canto cuja alça está a até `radius` do ponto, ou undefined. */
export function cornerAt(b: Rect, x: number, y: number, radius: number): Corner | undefined {
  return CORNERS.find((c) => {
    const [cx, cy] = cornerPoint(b, c)
    return Math.hypot(x - cx, y - cy) <= radius
  })
}

/** Fator de escala proporcional ao arrastar o canto `corner` de `bounds` até (x, y). */
export function resizeFactor(bounds: Rect, corner: Corner, x: number, y: number): number {
  const [ax, ay] = anchorFor(bounds, corner)
  const [cx, cy] = cornerPoint(bounds, corner)
  // projeção na direção do canto: passar do canto oposto não inverte o desenho
  const rx = ((x - ax) * Math.sign(cx - ax)) / Math.max(bounds.width, 1)
  const ry = ((y - ay) * Math.sign(cy - ay)) / Math.max(bounds.height, 1)
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, (rx + ry) / 2))
}

/** Escala proporcional a partir de um ponto fixo (o canto oposto ao arrastado). */
export function scaleElement(el: PageElement, ax: number, ay: number, s: number): PageElement {
  const t = (v: number, a: number) => a + (v - a) * s
  if (el.data.type === 'text') {
    const d = el.data
    return {
      ...el,
      data: {
        ...d, x: t(d.x, ax), y: t(d.y, ay),
        width: Math.max(MIN_TEXT_WIDTH, d.width * s),
        fontSize: Math.min(MAX_FONT, Math.max(MIN_FONT, d.fontSize * s)),
      },
    }
  }
  const d = el.data
  return {
    ...el,
    data: { ...d, size: Math.max(0.5, d.size * s), points: d.points.map(([x, y, p]) => [t(x, ax), t(y, ay), p]) },
  }
}

/** Caixa de texto: muda só a largura (o texto quebra as linhas de novo); a fonte fica no A−/A+. */
export function resizeTextWidth(el: PageElement, bounds: Rect, corner: Corner, x: number): PageElement {
  if (el.data.type !== 'text') return el
  const [ax] = anchorFor(bounds, corner)
  const [cx] = cornerPoint(bounds, corner)
  const ratio = Math.max(MIN_SCALE, ((x - ax) * Math.sign(cx - ax)) / Math.max(bounds.width, 1))
  const width = Math.max(MIN_TEXT_WIDTH, el.data.width * ratio)
  // âncora à direita (alças da esquerda): a borda direita fica parada
  const nx = cx < ax ? ax - (ax - el.data.x - el.data.width) * ratio - width : ax + (el.data.x - ax) * ratio
  return { ...el, data: { ...el.data, x: nx, width } }
}

/** Retângulo normalizado entre dois pontos (o arraste pode ir em qualquer direção). */
export function rectFromPoints([x1, y1]: Vec, [x2, y2]: Vec): Rect {
  return { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) }
}

export function rectToPolygon(r: Rect): Vec[] {
  return [[r.x, r.y], [r.x + r.width, r.y], [r.x + r.width, r.y + r.height], [r.x, r.y + r.height]]
}

/** Seleção retangular: traço com metade ou mais dos pontos dentro; texto pelo centro. */
export function isElementInRect(el: PageElement, r: Rect): boolean {
  return isElementInLasso(el, rectToPolygon(r))
}

/** Insere pontos intermediários para que nenhum trecho tenha mais que `maxGap` de comprimento. */
export function densify(points: Point[], maxGap: number): Point[] {
  if (points.length < 2) return points.slice()
  const out: Point[] = [points[0]]
  for (let i = 1; i < points.length; i++) {
    const [x0, y0, p0] = points[i - 1]
    const [x1, y1, p1] = points[i]
    const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / maxGap)
    for (let s = 1; s < steps; s++) {
      const t = s / steps
      out.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, p0 + (p1 - p0) * t])
    }
    out.push(points[i])
  }
  return out
}

/**
 * Borracha de verdade: remove do traço só o trecho dentro do círculo (cx, cy, radius)
 * e devolve os pedaços que sobram. null = a borracha não encostou no traço.
 */
export function eraseFromStroke(data: StrokeData, cx: number, cy: number, radius: number): StrokeData[] | null {
  const reach = radius + data.size / 2
  if (!rectContains(strokeBounds(data), cx, cy, radius)) return null
  const pts = densify(data.points, Math.max(0.5, Math.min(radius, data.size) / 2))
  const pieces: Point[][] = []
  let current: Point[] = []
  let hit = false
  for (const p of pts) {
    if (Math.hypot(p[0] - cx, p[1] - cy) <= reach) {
      hit = true
      if (current.length) pieces.push(current)
      current = []
    } else {
      current.push(p)
    }
  }
  if (current.length) pieces.push(current)
  if (!hit) return null
  // sobras de um único ponto viram pontinhos soltos; descartamos
  return pieces.filter((p) => p.length >= 2).map((points) => ({ ...data, points }))
}
