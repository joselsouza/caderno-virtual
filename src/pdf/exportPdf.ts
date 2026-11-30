import {
  PDFDocument, StandardFonts, beginText, closePath, concatTransformationMatrix, endText, fill, lineTo, moveTo,
  popGraphicsState, pushGraphicsState, rectangle, rgb, setFillingColor, setFontAndSize, setGraphicsState,
  setLineWidth, setStrokingColor, showText, stroke, type PDFFont, type PDFName, type PDFOperator, type PDFPage,
} from 'pdf-lib'
import type { Notebook, Page, PageElement, StrokeData, TextData } from '../db/types'
import { GRID_SPACING, PAPER_COLOR, gridLines } from '../editor/paper'
import { HIGHLIGHTER_ALPHA, paintOrder, strokeOutline } from '../editor/strokes'
import { TEXT_LINE_HEIGHT, TEXT_PADDING } from '../editor/geometry'

type Matrix = [number, number, number, number, number, number]

export function hexToRgb(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  const n = m ? parseInt(m[1], 16) : 0
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

/**
 * Matriz que leva coordenadas do app (origem no canto superior esquerdo da página como ela aparece na tela,
 * y para baixo, igual ao viewport do pdf.js) para o espaço do PDF (y para cima), considerando CropBox e /Rotate.
 */
export function viewportToPdfMatrix(box: { x: number; y: number; width: number; height: number }, rotation: number): Matrix {
  const { x: x0, y: y0, width: w, height: h } = box
  switch (((rotation % 360) + 360) % 360) {
    case 90: return [0, 1, 1, 0, x0, y0]
    case 180: return [-1, 0, 0, 1, x0 + w, y0]
    case 270: return [0, -1, -1, 0, x0 + w, y0 + h]
    default: return [1, 0, 0, -1, x0, y0 + h]
  }
}

/** Quebra o texto em linhas que cabem em `maxWidth`, respeitando as quebras de linha digitadas. */
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (const word of paragraph.split(/(\s+)/)) {
      if (!word) continue
      const candidate = line + word
      // espaço no fim da linha não conta para a largura
      if (!line || measure(candidate.trimEnd()) <= maxWidth) {
        line = candidate
      } else {
        lines.push(line.trimEnd())
        line = word.trimStart()
      }
      // palavra maior que a linha inteira: quebra por caractere
      while (line.trimEnd().length > 1 && measure(line.trimEnd()) > maxWidth) {
        let cut = line.length - 1
        while (cut > 1 && measure(line.slice(0, cut)) > maxWidth) cut--
        lines.push(line.slice(0, cut))
        line = line.slice(cut)
      }
    }
    lines.push(line.trimEnd())
  }
  return lines
}

/** Troca caracteres que a fonte padrão do PDF não tem (emoji etc.) por "?". */
function makeSanitizer(font: PDFFont) {
  const cache = new Map<string, boolean>()
  return (s: string) =>
    Array.from(s)
      .map((ch) => {
        if (!cache.has(ch)) {
          try {
            font.encodeText(ch)
            cache.set(ch, true)
          } catch {
            cache.set(ch, false)
          }
        }
        return cache.get(ch) ? ch : '?'
      })
      .join('')
}

interface Ctx {
  page: PDFPage
  font: PDFFont
  // PDFName direto: `.asString()` inclui a barra ("/Nome") e gravaria "//Nome" no conteúdo
  fontKey: PDFName
  sanitize: (s: string) => string
  gs: (opacity: number, multiply: boolean) => PDFName
}

function strokeOps(data: StrokeData, ctx: Ctx): PDFOperator[] {
  const outline = strokeOutline(data)
  if (outline.length < 3) return []
  const ops: PDFOperator[] = [pushGraphicsState(), setFillingColor(hexToRgb(data.color))]
  if (data.tool === 'highlighter') ops.push(setGraphicsState(ctx.gs(HIGHLIGHTER_ALPHA, true)))
  ops.push(moveTo(outline[0][0], outline[0][1]))
  for (let i = 1; i < outline.length; i++) ops.push(lineTo(outline[i][0], outline[i][1]))
  ops.push(closePath(), fill(), popGraphicsState())
  return ops
}

function textOps(data: TextData, ctx: Ctx): PDFOperator[] {
  const size = data.fontSize
  const measure = (s: string) => ctx.font.widthOfTextAtSize(ctx.sanitize(s), size)
  const lines = wrapText(data.text, data.width - TEXT_PADDING * 2, measure)
  const lineHeight = size * TEXT_LINE_HEIGHT
  const ops: PDFOperator[] = [pushGraphicsState(), setFillingColor(hexToRgb(data.color))]
  lines.forEach((line, i) => {
    if (!line) return
    const baseline = data.y + TEXT_PADDING + i * lineHeight + (lineHeight - size) / 2 + size * 0.8
    // o sistema de coordenadas do app tem y para baixo: desvira só o texto
    ops.push(
      pushGraphicsState(),
      concatTransformationMatrix(1, 0, 0, -1, data.x + TEXT_PADDING, baseline),
      beginText(),
      setFontAndSize(ctx.fontKey, size),
      showText(ctx.font.encodeText(ctx.sanitize(line))),
      endText(),
      popGraphicsState(),
    )
  })
  ops.push(popGraphicsState())
  return ops
}

function paperOps(page: Page, ctx: Ctx): PDFOperator[] {
  const ops: PDFOperator[] = [
    pushGraphicsState(), setFillingColor(hexToRgb(PAPER_COLOR)), rectangle(0, 0, page.width, page.height), fill(),
  ]
  if (page.paper === 'grid') {
    const { xs, ys } = gridLines(page.width, page.height, GRID_SPACING)
    ops.push(setGraphicsState(ctx.gs(0.3, false)), setStrokingColor(rgb(92 / 255, 122 / 255, 160 / 255)), setLineWidth(0.5))
    for (const x of xs) ops.push(moveTo(x, 0), lineTo(x, page.height))
    for (const y of ys) ops.push(moveTo(0, y), lineTo(page.width, y))
    ops.push(stroke())
  }
  ops.push(popGraphicsState())
  return ops
}

export interface ExportInput {
  notebook: Notebook
  pages: Page[]
  elements: Record<string, PageElement[]>
  /** Bytes do PDF original (cadernos do tipo PDF). */
  pdfBytes?: ArrayBuffer
}

/** Gera o PDF com as anotações gravadas. Em PDFs importados, o conteúdo original é preservado. */
export async function exportNotebookPdf({ notebook, pages, elements, pdfBytes }: ExportInput): Promise<Uint8Array> {
  const isPdf = notebook.kind === 'pdf'
  if (isPdf && !pdfBytes) throw new Error('O arquivo PDF original não está neste aparelho.')
  const doc = isPdf ? await PDFDocument.load(pdfBytes!, { ignoreEncryption: true }) : await PDFDocument.create()
  doc.setTitle(notebook.title)
  doc.setProducer('Caderno')
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const sanitize = makeSanitizer(font)
  const source = isPdf ? doc.getPages() : []

  for (const page of pages) {
    const pdfPage = isPdf && page.pdfPageIndex !== null ? source[page.pdfPageIndex] : doc.addPage([page.width, page.height])
    if (!pdfPage) continue
    const matrix = isPdf && page.pdfPageIndex !== null
      ? viewportToPdfMatrix(pdfPage.getCropBox(), pdfPage.getRotation().angle)
      : viewportToPdfMatrix({ x: 0, y: 0, width: page.width, height: page.height }, 0)

    const states = new Map<string, PDFName>()
    const ctx: Ctx = {
      page: pdfPage,
      font,
      fontKey: pdfPage.node.newFontDictionary(font.name, font.ref),
      sanitize,
      gs: (opacity, multiply) => {
        const key = `${opacity}-${multiply}`
        if (!states.has(key)) {
          const dict = doc.context.obj({ Type: 'ExtGState', ca: opacity, CA: opacity, ...(multiply ? { BM: 'Multiply' } : {}) })
          states.set(key, pdfPage.node.newExtGState('GS', dict))
        }
        return states.get(key)!
      },
    }

    const ops: PDFOperator[] = [pushGraphicsState(), concatTransformationMatrix(...matrix)]
    if (!isPdf || page.pdfPageIndex === null) ops.push(...paperOps(page, ctx))
    for (const el of paintOrder(elements[page.id] ?? [])) {
      ops.push(...(el.data.type === 'stroke' ? strokeOps(el.data, ctx) : textOps(el.data, ctx)))
    }
    ops.push(popGraphicsState())
    pdfPage.pushOperators(...ops)
  }
  return doc.save()
}

export function exportFileName(notebook: Notebook): string {
  const base = notebook.title.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'caderno'
  return notebook.kind === 'pdf' ? `${base} (anotado).pdf` : `${base}.pdf`
}

/** Baixa o arquivo (no iPad, o Safari pergunta onde salvar / abre em Arquivos). */
export function downloadPdf(bytes: Uint8Array, fileName: string) {
  const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
