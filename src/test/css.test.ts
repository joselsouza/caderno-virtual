// @vitest-environment node
/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// lido do disco: no Vitest o CSS importado (até com ?raw) chega vazio, porque test.css = false
const rawCss = readFileSync(new URL('../index.css', import.meta.url), 'utf8')

/** Seletor sem "{" no fim da linha (nem vírgula de lista) se cola na regra seguinte e quebra as duas. */
describe('index.css', () => {
  const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, '')

  it('não tem seletor solto (ex.: ".sync-badge" sem chaves)', () => {
    let depth = 0
    const soltos: string[] = []
    css.split('\n').forEach((raw: string, i: number) => {
      const line = raw.trim()
      if (depth === 0 && line && !line.includes('{') && !line.endsWith(',') && !line.startsWith('}')) soltos.push(`${i + 1}: ${line}`)
      depth += (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length
    })
    expect(soltos).toEqual([])
  })

  it('o arquivo foi lido de verdade', () => {
    expect(css.length).toBeGreaterThan(5000)
    expect(css).toContain('.cover.notebook')
  })

  it('chaves balanceadas', () => {
    expect((css.match(/\{/g) ?? []).length).toBe((css.match(/\}/g) ?? []).length)
  })
})
