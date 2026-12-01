import { describe, expect, it } from 'vitest'
import { hasPdfName, looksLikePdf } from './pdfFile'

const bytes = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer

describe('somente PDF', () => {
  it('reconhece PDF pelo conteúdo (assinatura %PDF-), mesmo com lixo antes', () => {
    expect(looksLikePdf(bytes('%PDF-1.7\n...'))).toBe(true)
    expect(looksLikePdf(bytes('\r\n  %PDF-1.4'))).toBe(true)
  })
  it('recusa outros arquivos, mesmo renomeados para .pdf', () => {
    expect(looksLikePdf(bytes('\x89PNG\r\n\x1a\n'))).toBe(false)
    expect(looksLikePdf(bytes('texto qualquer'))).toBe(false)
    expect(looksLikePdf(new ArrayBuffer(0))).toBe(false)
  })
  it('nome/tipo de PDF', () => {
    expect(hasPdfName({ name: 'Apostila.PDF', type: '' })).toBe(true)
    expect(hasPdfName({ name: 'arquivo', type: 'application/pdf' })).toBe(true)
    expect(hasPdfName({ name: 'foto.png', type: 'image/png' })).toBe(false)
  })
})
