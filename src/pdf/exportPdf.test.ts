// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { PDFDict, PDFDocument, PDFName, PDFRawStream, StandardFonts, decodePDFRawStream, degrees } from 'pdf-lib'
import type { Notebook, Page, PageElement, StrokeData, TextData } from '../db/types'
import { exportFileName, exportNotebookPdf, splitRuns, viewportToPdfMatrix, wrapText, type GlyphRenderer } from './exportPdf'

const base = { userId: 'u', createdAt: 0, updatedAt: 0, deleted: 0 as const, dirty: 0 as const }
const notebook = (patch: Partial<Notebook> = {}): Notebook => ({
  ...base, id: 'nb', title: 'Física', kind: 'notebook', paper: 'grid', cover: '#1c1c1c', pdfId: null, ...patch,
})
const page = (patch: Partial<Page> = {}): Page => ({
  ...base, id: 'p1', notebookId: 'nb', index: 0, width: 595.28, height: 841.89, paper: 'grid', pdfPageIndex: null, ...patch,
})
const el = (pageId: string, data: StrokeData | TextData, id: string): PageElement => ({
  ...base, id, pageId, notebookId: 'nb', z: 0, data,
})
const pen: StrokeData = { type: 'stroke', tool: 'pen', color: '#b91c1c', size: 3, pressure: false, points: [[50, 50, 0.5], [150, 80, 0.5], [250, 60, 0.5]] }
const marker: StrokeData = { ...pen, tool: 'highlighter', color: '#facc15', size: 16 }
const text = (t: string): TextData => ({ type: 'text', x: 60, y: 200, width: 220, text: t, fontSize: 18, color: '#111111' })

/** Lê o texto de cada página com o pdf.js (o mesmo leitor do app). */
async function extractText(bytes: Uint8Array): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const task = pdfjs.getDocument({ data: bytes.slice(), useWorkerFetch: false })
  const doc = await task.promise
  const out: string[] = []
  for (let i = 1; i <= doc.numPages; i++) {
    const content = await (await doc.getPage(i)).getTextContent()
    out.push(content.items.map((it) => ('str' in it ? it.str : '')).join(' '))
  }
  await task.destroy()
  return out
}

/** Nomes de recursos usados no conteúdo de uma página (fontes /Tf e estados gráficos /gs). */
function resourceCheck(doc: PDFDocument, index: number) {
  const pg = doc.getPage(index)
  const res = pg.node.Resources()!
  const fonts = res.lookupMaybe(PDFName.of('Font'), PDFDict)
  const states = res.lookupMaybe(PDFName.of('ExtGState'), PDFDict)
  const contents = pg.node.Contents()
  const streams = contents && 'asArray' in contents ? contents.asArray().map((r) => doc.context.lookup(r)) : [contents]
  const text = streams
    .filter((s): s is PDFRawStream => s instanceof PDFRawStream)
    .map((s) => new TextDecoder().decode(decodePDFRawStream(s).decode()))
    .join('\n')
  const used = (re: RegExp) => [...text.matchAll(re)].map((m) => m[1])
  return {
    fontsUsed: used(/\/(\S+) [\d.]+ Tf/g),
    fontsDeclared: fonts ? fonts.keys().map((k) => k.decodeText()) : [],
    statesUsed: used(/\/(\S+) gs/g),
    statesDeclared: states ? states.keys().map((k) => k.decodeText()) : [],
    imagesUsed: used(/\/(\S+) Do/g),
    imagesDeclared: (() => {
      const x = res.lookupMaybe(PDFName.of('XObject'), PDFDict)
      return x ? x.keys().map((k) => k.decodeText()) : []
    })(),
  }
}

const apply = ([a, b, c, d, e, f]: number[], x: number, y: number) => [a * x + c * y + e, b * x + d * y + f]

describe('coordenadas do app → PDF', () => {
  const box = { x: 0, y: 0, width: 600, height: 800 }
  it('página normal: canto superior esquerdo da tela vira topo do PDF', () => {
    expect(apply(viewportToPdfMatrix(box, 0), 0, 0)).toEqual([0, 800])
    expect(apply(viewportToPdfMatrix(box, 0), 600, 800)).toEqual([600, 0])
  })
  it('respeita a CropBox deslocada', () => {
    expect(apply(viewportToPdfMatrix({ x: 10, y: 20, width: 600, height: 800 }, 0), 0, 0)).toEqual([10, 820])
  })
  it('páginas giradas 90/180/270 mapeiam os cantos certos', () => {
    // em 90°, a tela mostra 800 × 600; o canto superior esquerdo da tela é a origem do PDF
    expect(apply(viewportToPdfMatrix(box, 90), 0, 0)).toEqual([0, 0])
    expect(apply(viewportToPdfMatrix(box, 90), 800, 600)).toEqual([600, 800])
    expect(apply(viewportToPdfMatrix(box, 180), 0, 0)).toEqual([600, 0])
    expect(apply(viewportToPdfMatrix(box, 270), 0, 0)).toEqual([600, 800])
  })
})

describe('trechos de texto x caracteres-imagem', () => {
  const ascii = (g: string) => /^[\x20-\x7e]$/.test(g)
  it('junta texto comum e separa cada emoji (inclusive com tom de pele)', () => {
    expect(splitRuns('ok 👍🏽!', ascii)).toEqual([
      { text: 'ok ', glyph: false }, { text: '👍🏽', glyph: true }, { text: '!', glyph: false },
    ])
  })
})

describe('quebra de linha do texto', () => {
  const measure = (s: string) => s.length
  it('quebra por palavra e respeita Enter', () => {
    expect(wrapText('um dois tres\nquatro', 8, measure)).toEqual(['um dois', 'tres', 'quatro'])
  })
  it('palavras que enchem a linha exata não geram linha vazia', () => {
    expect(wrapText('abcd efgh', 4, measure)).toEqual(['abcd', 'efgh'])
  })
  it('quebra palavra maior que a linha', () => {
    expect(wrapText('abcdefghij', 4, measure)).toEqual(['abcd', 'efgh', 'ij'])
  })
})

describe('exportar PDF', () => {
  it('caderno: uma página A4 por página, com o texto escrito', async () => {
    const pages = [page(), page({ id: 'p2', index: 1, paper: 'plain' })]
    const bytes = await exportNotebookPdf({
      notebook: notebook(),
      pages,
      elements: { p1: [el('p1', marker, 'h'), el('p1', pen, 's'), el('p1', text('Segunda lei: F = m · a'), 't')] },
    })
    const out = await PDFDocument.load(bytes)
    expect(out.getPageCount()).toBe(2)
    expect(out.getPage(0).getSize()).toEqual({ width: 595.28, height: 841.89 })
    expect(out.getTitle()).toBe('Física')
    const texts = await extractText(bytes)
    expect(texts[0]).toContain('Segunda lei: F = m · a')
    expect(texts[1]).toBe('')
    // toda fonte e transparência usadas no conteúdo existem nos recursos da página
    const r = resourceCheck(out, 0)
    expect(r.fontsUsed.length).toBeGreaterThan(0)
    for (const f of r.fontsUsed) expect(r.fontsDeclared).toContain(f)
    expect(r.statesUsed.length).toBeGreaterThan(0)
    for (const s of r.statesUsed) expect(r.statesDeclared).toContain(s)
  })

  it('PDF importado: mantém as páginas e o texto originais e grava as anotações por cima', async () => {
    const src = await PDFDocument.create()
    const font = await src.embedFont(StandardFonts.Helvetica)
    src.addPage([612, 792]).drawText('Original página um', { x: 72, y: 700, size: 14, font })
    const rotated = src.addPage([612, 792])
    rotated.setRotation(degrees(90))
    rotated.drawText('Original girada', { x: 72, y: 700, size: 14, font })
    const srcBytes = await src.save()

    const pages = [
      page({ id: 'a', width: 612, height: 792, pdfPageIndex: 0, paper: 'plain' }),
      page({ id: 'b', index: 1, width: 792, height: 612, pdfPageIndex: 1, paper: 'plain' }),
    ]
    const bytes = await exportNotebookPdf({
      notebook: notebook({ kind: 'pdf', title: 'Apostila', pdfId: 'x', cover: null }),
      pages,
      elements: { a: [el('a', marker, 'h'), el('a', text('Anotação minha'), 't')], b: [el('b', text('Na girada'), 't2')] },
      pdfBytes: srcBytes.buffer.slice(srcBytes.byteOffset, srcBytes.byteOffset + srcBytes.byteLength) as ArrayBuffer,
    })
    const out = await PDFDocument.load(bytes)
    expect(out.getPageCount()).toBe(2)
    expect(out.getPage(0).getSize()).toEqual({ width: 612, height: 792 })
    expect(out.getPage(1).getRotation().angle).toBe(90)
    const texts = await extractText(bytes)
    expect(texts[0]).toContain('Original página um')
    expect(texts[0]).toContain('Anotação minha')
    expect(texts[1]).toContain('Original girada')
    expect(texts[1]).toContain('Na girada')
  })

  it('emoji e símbolos (π, √) viram imagem; o resto continua texto selecionável', async () => {
    // PNG 1×1 válido; o desenho real vem do canvas do navegador
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))
    const pedidos: string[] = []
    const renderGlyph: GlyphRenderer = async (glyph) => {
      pedidos.push(glyph)
      return { png, advance: 1, width: 1.1, height: 1.2, baseline: 0.95, left: 0.05 }
    }
    const bytes = await exportNotebookPdf({
      notebook: notebook(), pages: [page()], renderGlyph,
      elements: { p1: [el('p1', text('Prova 📚 amanhã, π ≈ 3,14 📚 👍🏽'), 't')] },
    })
    // cada caractere é desenhado uma vez só, mesmo repetido; 👍🏽 é um caractere só
    expect(pedidos.sort()).toEqual(['≈', 'π', '👍🏽', '📚'].sort())
    const texto = (await extractText(bytes))[0]
    expect(texto).toContain('Prova')
    expect(texto).toContain('amanhã,')
    expect(texto).not.toContain('?')
    const r = resourceCheck(await PDFDocument.load(bytes), 0)
    expect(r.imagesUsed.length).toBe(5)
    for (const i of r.imagesUsed) expect(r.imagesDeclared).toContain(i)
  })

  it('caderno importado de PDF: mantém as páginas do PDF e inclui as páginas novas com a folha', async () => {
    const src = await PDFDocument.create()
    const font = await src.embedFont(StandardFonts.Helvetica)
    src.addPage([595.28, 841.89]).drawText('Pagina importada', { x: 72, y: 760, size: 14, font })
    const srcBytes = await src.save()
    const bytes = await exportNotebookPdf({
      notebook: notebook({ kind: 'notebook', title: 'Importado', pdfId: 'x', paper: 'grid' }),
      pages: [
        page({ id: 'a', pdfPageIndex: 0, paper: 'plain' }),
        page({ id: 'b', index: 1, pdfPageIndex: null, paper: 'grid' }),
      ],
      elements: { b: [el('b', text('Escrita na página nova'), 't')] },
      pdfBytes: srcBytes.buffer.slice(srcBytes.byteOffset, srcBytes.byteOffset + srcBytes.byteLength) as ArrayBuffer,
    })
    const out = await PDFDocument.load(bytes)
    expect(out.getPageCount()).toBe(2)
    const texts = await extractText(bytes)
    expect(texts[0]).toContain('Pagina importada')
    expect(texts[1]).toContain('Escrita na página nova')
    expect(exportFileName(notebook({ kind: 'notebook', title: 'Importado', pdfId: 'x' }))).toBe('Importado.pdf')
  })

  it('sem desenhador (fora do navegador), caracteres fora da fonte viram "?"', async () => {
    const bytes = await exportNotebookPdf({
      notebook: notebook(), pages: [page()], elements: { p1: [el('p1', text('Prova 📚 amanhã ✅'), 't')] },
    })
    expect((await extractText(bytes))[0]).toContain('Prova ? amanhã ?')
  })

  it('PDF sem o arquivo original avisa em vez de gerar vazio', async () => {
    await expect(exportNotebookPdf({ notebook: notebook({ kind: 'pdf', pdfId: 'x' }), pages: [], elements: {} }))
      .rejects.toThrow('não está neste aparelho')
  })

  it('nome do arquivo', () => {
    expect(exportFileName(notebook({ title: 'Aula 1/2: Física' }))).toBe('Aula 1-2- Física.pdf')
    expect(exportFileName(notebook({ kind: 'pdf', title: 'Apostila' }))).toBe('Apostila (anotado).pdf')
  })
})
