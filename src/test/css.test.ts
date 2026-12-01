// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/** Seletor sem "{" no fim da linha (nem vírgula de lista) se cola na regra seguinte e quebra as duas. */
describe('index.css', () => {
  const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

  it('não tem seletor solto (ex.: ".sync-badge" sem chaves)', () => {
    let depth = 0
    const soltos: string[] = []
    css.split('\n').forEach((raw, i) => {
      const line = raw.trim()
      if (depth === 0 && line && !line.includes('{') && !line.endsWith(',') && !line.startsWith('}')) soltos.push(`${i + 1}: ${line}`)
      depth += (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length
    })
    expect(soltos).toEqual([])
  })

  it('chaves balanceadas', () => {
    expect((css.match(/\{/g) ?? []).length).toBe((css.match(/\}/g) ?? []).length)
  })
})
