import { describe, expect, it } from 'vitest'
import type { PageElement, StrokeData, TextData } from '../db/types'
import {
  distanceToSegment, hitTestStroke, isElementInLasso, pointInPolygon, strokeBounds, textBounds,
  topElementAt, translateElement, unionRects, withFontSize, type Vec,
} from './geometry'

const stroke = (points: [number, number][], size = 2): StrokeData => ({
  type: 'stroke', tool: 'pen', color: '#000', size, pressure: false, points: points.map(([x, y]) => [x, y, 0.5]),
})
const text = (patch: Partial<TextData> = {}): TextData => ({
  type: 'text', x: 10, y: 10, width: 200, text: 'Olá', fontSize: 18, color: '#000', ...patch,
})
const el = (data: StrokeData | TextData, id = 'a'): PageElement => ({
  id, pageId: 'p', notebookId: 'n', userId: 'u', z: 0, data, createdAt: 0, updatedAt: 0, deleted: 0, dirty: 0,
})
const square: Vec[] = [[0, 0], [100, 0], [100, 100], [0, 100]]

describe('geometria', () => {
  it('calcula os limites do traço incluindo a espessura', () => {
    expect(strokeBounds(stroke([[10, 20], [30, 50]], 4))).toEqual({ x: 8, y: 18, width: 24, height: 34 })
  })

  it('estima a altura do texto pelas linhas', () => {
    const one = textBounds(text({ text: 'a' }))
    const three = textBounds(text({ text: 'a\nb\nc' }))
    expect(three.height).toBeGreaterThan(one.height * 2.5)
  })

  it('une retângulos', () => {
    expect(unionRects([{ x: 0, y: 0, width: 10, height: 10 }, { x: 20, y: 5, width: 5, height: 20 }]))
      .toEqual({ x: 0, y: 0, width: 25, height: 25 })
    expect(unionRects([])).toBeNull()
  })

  it('ponto dentro e fora do polígono', () => {
    expect(pointInPolygon([50, 50], square)).toBe(true)
    expect(pointInPolygon([150, 50], square)).toBe(false)
  })

  it('laço seleciona traço com a maior parte dos pontos dentro', () => {
    expect(isElementInLasso(el(stroke([[10, 10], [50, 50], [90, 90]])), square)).toBe(true)
    expect(isElementInLasso(el(stroke([[10, 10], [150, 150], [200, 200]])), square)).toBe(false)
  })

  it('laço seleciona texto pelo centro', () => {
    expect(isElementInLasso(el(text({ x: 10, y: 10, width: 60 })), square)).toBe(true)
    expect(isElementInLasso(el(text({ x: 300, y: 300 })), square)).toBe(false)
  })

  it('distância até segmento', () => {
    expect(distanceToSegment([5, 5], [0, 0], [10, 0])).toBe(5)
    expect(distanceToSegment([-3, 4], [0, 0], [10, 0])).toBe(5)
  })

  it('borracha acerta o traço perto da linha e erra longe', () => {
    const s = stroke([[0, 0], [100, 0]], 2)
    expect(hitTestStroke(s, 50, 3, 3)).toBe(true)
    expect(hitTestStroke(s, 50, 20, 3)).toBe(false)
  })

  it('topElementAt devolve o elemento mais acima', () => {
    const a = el(stroke([[0, 0], [100, 0]]), 'a')
    const b = el(stroke([[0, 0], [100, 0]]), 'b')
    expect(topElementAt([a, b], 50, 0, 2)?.id).toBe('b')
    expect(topElementAt([a, b], 50, 80, 2)).toBeUndefined()
  })

  it('move traços e textos sem alterar o original', () => {
    const s = el(stroke([[1, 2]]))
    const moved = translateElement(s, 10, 20)
    expect((moved.data as StrokeData).points[0]).toEqual([11, 22, 0.5])
    expect((s.data as StrokeData).points[0]).toEqual([1, 2, 0.5])
    expect((translateElement(el(text()), 5, 5).data as TextData).x).toBe(15)
  })

  it('ajusta o tamanho da fonte dentro dos limites', () => {
    expect((withFontSize(el(text({ fontSize: 18 })), 2).data as TextData).fontSize).toBe(20)
    expect((withFontSize(el(text({ fontSize: 9 })), -4).data as TextData).fontSize).toBe(8)
    expect((withFontSize(el(text({ fontSize: 95 })), 4).data as TextData).fontSize).toBe(96)
  })
})
