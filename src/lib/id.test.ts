import { afterEach, describe, expect, it, vi } from 'vitest'
import { newId } from './id'

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

afterEach(() => vi.restoreAllMocks())

describe('newId', () => {
  it('gera UUID v4', () => {
    expect(newId()).toMatch(UUID_V4)
  })
  it('funciona sem crypto.randomUUID (http pelo IP da rede no iPad)', () => {
    const original = Object.getOwnPropertyDescriptor(crypto, 'randomUUID')
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true })
    const spy = vi.spyOn(crypto, 'getRandomValues')
    try {
      const ids = new Set(Array.from({ length: 50 }, newId))
      expect(spy).toHaveBeenCalledTimes(50)
      expect(ids.size).toBe(50)
      for (const id of ids) expect(id).toMatch(UUID_V4)
    } finally {
      if (original) Object.defineProperty(crypto, 'randomUUID', original)
      else delete (crypto as { randomUUID?: unknown }).randomUUID
    }
  })
})
