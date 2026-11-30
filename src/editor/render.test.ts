import { describe, expect, it } from 'vitest'
import type { StrokeData } from '../db/types'
import { MAX_CANVAS_PIXELS, renderScale } from './canvasSize'
import { GRID_SPACING, PAPER_COLOR, gridLines } from './paper'
import { outlineToSvgPath, paintOrder, strokeOptions, strokeOutline } from './strokes'

const data = (patch: Partial<StrokeData> = {}): StrokeData => ({
  type: 'stroke', tool: 'pen', color: '#000', size: 3, pressure: true,
  points: [[0, 0, 0.3], [10, 5, 0.6], [20, 10, 0.8], [30, 12, 0.5]], ...patch,
})

describe('folha', () => {
  it('é amarelada', () => {
    expect(PAPER_COLOR.toLowerCase()).toBe('#fbf5e1')
  })
  it('quadriculado de 5 mm cobre a página A4', () => {
    const { xs, ys } = gridLines(595.28, 841.89)
    expect(GRID_SPACING).toBeCloseTo(14.17, 2)
    expect(xs.length).toBe(42)
    expect(ys.length).toBe(59)
    expect(xs.every((x) => x > 0 && x < 595.28)).toBe(true)
  })
})

describe('traços', () => {
  it('caneta usa a pressão real da Apple Pencil', () => {
    expect(strokeOptions(data(), true).simulatePressure).toBe(false)
    expect(strokeOptions(data({ pressure: false }), true).simulatePressure).toBe(true)
  })
  it('marca-texto tem ponta reta e espessura constante', () => {
    const o = strokeOptions(data({ tool: 'highlighter', size: 16 }), true)
    expect(o.thinning).toBe(0)
    expect(o.start?.cap).toBe(false)
  })
  it('gera um path SVG fechado', () => {
    const path = outlineToSvgPath(strokeOutline(data()))
    expect(path.startsWith('M')).toBe(true)
    expect(path.endsWith('Z')).toBe(true)
  })
  it('marca-texto é pintado antes da caneta', () => {
    const items = [
      { id: 1, data: { type: 'stroke', tool: 'pen' } },
      { id: 2, data: { type: 'stroke', tool: 'highlighter' } },
      { id: 3, data: { type: 'text' } },
    ]
    expect(paintOrder(items).map((i) => i.id)).toEqual([2, 1, 3])
  })
})

describe('tamanho do canvas', () => {
  it('usa zoom × densidade da tela', () => {
    expect(renderScale(595, 842, 1, 2)).toBe(2)
  })
  it('respeita o limite de pixels do Safari', () => {
    const s = renderScale(595, 842, 3, 2)
    expect(595 * s * 842 * s).toBeLessThanOrEqual(MAX_CANVAS_PIXELS + 1)
  })
})
