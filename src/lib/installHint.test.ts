import { describe, expect, it } from 'vitest'
import { shouldShowInstallHint } from '../lib/installHint'

const nav = (userAgent: string, maxTouchPoints = 0, standalone = false) =>
  ({ userAgent, maxTouchPoints, standalone }) as unknown as Navigator

const IPADOS = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const CHROME_IOS = 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0 Mobile/15E148 Safari/604.1'

describe('dica de instalação', () => {
  it('aparece no Safari do iPad (que se apresenta como Mac com toque) e do iPhone', () => {
    expect(shouldShowInstallHint(nav(IPADOS, 5), false)).toBe(true)
    expect(shouldShowInstallHint(nav(IPHONE, 5), false)).toBe(true)
  })
  it('some quando o app já está instalado (aberto pela Tela de Início)', () => {
    expect(shouldShowInstallHint(nav(IPADOS, 5), true)).toBe(false)
  })
  it('não aparece no Mac de verdade nem no Chrome do iPad (que não instala PWA)', () => {
    expect(shouldShowInstallHint(nav(IPADOS, 0), false)).toBe(false)
    expect(shouldShowInstallHint(nav(CHROME_IOS, 5), false)).toBe(false)
  })
})
