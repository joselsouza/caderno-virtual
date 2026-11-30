import { describe, expect, it } from 'vitest'
import type { PageElement, StrokeData, TextData } from '../db/types'
import {
  anchorFor, cornerAt, densify, distanceToSegment, eraseFromStroke, isElementInRect, rectFromPoints, hitTestStroke, resizeFactor, resizeTextWidth, scaleElement, isElementInLasso, pointInPolygon, strokeBounds, textBounds,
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

describe('seleção retangular', () => {
  it('monta o retângulo em qualquer direção do arraste', () => {
    expect(rectFromPoints([100, 200], [40, 50])).toEqual({ x: 40, y: 50, width: 60, height: 150 })
  })
  it('seleciona traços e textos dentro do retângulo', () => {
    const r = rectFromPoints([0, 0], [100, 100])
    expect(isElementInRect(el(stroke([[10, 10], [50, 50], [90, 90]])), r)).toBe(true)
    expect(isElementInRect(el(stroke([[10, 10], [150, 150], [200, 200]])), r)).toBe(false)
    expect(isElementInRect(el(text({ x: 10, y: 10, width: 60 })), r)).toBe(true)
  })
})

describe('redimensionar seleção', () => {
  const box = { x: 100, y: 100, width: 200, height: 100 }

  it('acha a alça de cada canto e o canto oposto fixo', () => {
    expect(cornerAt(box, 101, 99, 5)).toBe('nw')
    expect(cornerAt(box, 300, 200, 5)).toBe('se')
    expect(cornerAt(box, 200, 150, 5)).toBeUndefined()
    expect(anchorFor(box, 'se')).toEqual([100, 100])
    expect(anchorFor(box, 'nw')).toEqual([300, 200])
    expect(anchorFor(box, 'ne')).toEqual([100, 200])
  })

  it('fator proporcional por qualquer canto, com limites', () => {
    expect(resizeFactor(box, 'se', 500, 300)).toBe(2)
    expect(resizeFactor(box, 'nw', -100, 0)).toBe(2)
    expect(resizeFactor(box, 'ne', 200, 150)).toBe(0.5)
    expect(resizeFactor(box, 'se', 0, 0)).toBe(0.1)
  })

  it('escala traço a partir do canto fixo, incluindo a espessura', () => {
    const s = scaleElement(el(stroke([[100, 100], [300, 200]], 4)), 100, 100, 2)
    expect((s.data as StrokeData).points.map(([x, y]) => [x, y])).toEqual([[100, 100], [500, 300]])
    expect((s.data as StrokeData).size).toBe(8)
    const fromNw = scaleElement(el(stroke([[100, 100], [300, 200]])), 300, 200, 0.5)
    expect((fromNw.data as StrokeData).points.map(([x, y]) => [x, y])).toEqual([[200, 150], [300, 200]])
  })

  it('texto junto com traços: posição, largura e fonte acompanham a proporção', () => {
    const t = scaleElement(el(text({ x: 150, y: 120, width: 100, fontSize: 18 })), 100, 100, 2)
    expect(t.data).toMatchObject({ x: 200, y: 140, width: 200, fontSize: 36 })
  })

  it('caixa só de texto muda a largura e mantém a fonte', () => {
    const t = resizeTextWidth(el(text({ x: 100, width: 200, fontSize: 18 })), box, 'se', 400)
    expect(t.data).toMatchObject({ x: 100, width: 300, fontSize: 18 })
    expect((resizeTextWidth(el(text({ x: 100, width: 200 })), box, 'se', 101).data as TextData).width).toBe(40)
  })

  it('alça da esquerda estreita a caixa mantendo a borda direita', () => {
    const t = resizeTextWidth(el(text({ x: 100, width: 200 })), box, 'nw', 200)
    expect(t.data).toMatchObject({ x: 200, width: 100 })
  })
})

describe('borracha parcial', () => {
  const line = stroke([[0, 0], [100, 0]], 2)

  it('densifica trechos longos sem perder as pontas', () => {
    const pts = densify(line.points, 10)
    expect(pts.length).toBe(11)
    expect(pts[0]).toEqual([0, 0, 0.5])
    expect(pts[10]).toEqual([100, 0, 0.5])
  })

  it('apagar o meio divide o traço em dois pedaços', () => {
    const pieces = eraseFromStroke(line, 50, 0, 5)!
    expect(pieces).toHaveLength(2)
    const [left, right] = pieces.map((p) => p.points)
    expect(left[0][0]).toBe(0)
    expect(left[left.length - 1][0]).toBeLessThan(50 - 5)
    expect(right[0][0]).toBeGreaterThan(50 + 5)
    expect(right[right.length - 1][0]).toBe(100)
    expect(pieces[0]).toMatchObject({ color: '#000', size: 2, tool: 'pen' })
  })

  it('apagar a ponta só encurta o traço', () => {
    const pieces = eraseFromStroke(line, 100, 0, 10)!
    expect(pieces).toHaveLength(1)
    expect(pieces[0].points[pieces[0].points.length - 1][0]).toBeLessThan(90)
  })

  it('borracha longe não mexe no traço', () => {
    expect(eraseFromStroke(line, 50, 40, 5)).toBeNull()
  })

  it('borracha grande sobre o traço inteiro apaga tudo', () => {
    expect(eraseFromStroke(stroke([[0, 0], [10, 0]], 2), 5, 0, 20)).toEqual([])
  })
})
