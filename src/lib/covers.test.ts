import { describe, expect, it } from 'vitest'
import { COVER_COLORS, DEFAULT_COVER, coverName, isLightColor, normalizeCover } from './covers'

describe('capas', () => {
  it('paleta tem cores únicas e válidas', () => {
    const colors = COVER_COLORS.map((c) => c.color)
    expect(new Set(colors).size).toBe(colors.length)
    for (const c of colors) expect(c).toMatch(/^#[0-9a-f]{6}$/)
  })
  it('normaliza e rejeita valores inválidos', () => {
    expect(normalizeCover('#7A1F2B')).toBe('#7a1f2b')
    expect(normalizeCover('vermelho')).toBe(DEFAULT_COVER)
    expect(normalizeCover(undefined)).toBe(DEFAULT_COVER)
    expect(normalizeCover(null)).toBe(DEFAULT_COVER)
  })
  it('nomeia cores da paleta e personalizadas', () => {
    expect(coverName('#7a1f2b')).toBe('Vinho')
    expect(coverName('#123456')).toBe('Cor personalizada')
  })
  it('distingue capas claras e escuras', () => {
    expect(isLightColor('#e7ddc8')).toBe(true)
    expect(isLightColor('#1c1c1c')).toBe(false)
    expect(isLightColor('#1f3a5f')).toBe(false)
  })
})
