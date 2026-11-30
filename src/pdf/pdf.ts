// Build "legacy": inclui polyfills para Safari/iPadOS mais antigos (o build moderno usa APIs JS muito recentes).
import {
  GlobalWorkerOptions, getDocument, type PDFDocumentLoadingTask, type PDFDocumentProxy, type RenderTask,
} from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

export type PdfDoc = PDFDocumentProxy

const tasks = new WeakMap<PdfDoc, PDFDocumentLoadingTask>()

export async function openPdf(data: ArrayBuffer): Promise<PdfDoc> {
  // O pdf.js transfere o buffer ao worker; passamos uma cópia para o original continuar utilizável.
  const task = getDocument({ data: new Uint8Array(data.slice(0)) })
  const doc = await task.promise
  tasks.set(doc, task)
  return doc
}

/** Libera o documento e o worker do pdf.js. */
export async function closePdf(doc: PdfDoc): Promise<void> {
  await tasks.get(doc)?.destroy()
}

export async function readPageSizes(doc: PdfDoc): Promise<{ width: number; height: number }[]> {
  const sizes: { width: number; height: number }[] = []
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const vp = page.getViewport({ scale: 1 })
    sizes.push({ width: vp.width, height: vp.height })
  }
  return sizes
}

/** Renderiza a página (0-based) no canvas, já dimensionado para `scale`. Devolve a tarefa para cancelar. */
export async function renderPdfPage(doc: PdfDoc, pageIndex: number, canvas: HTMLCanvasElement, scale: number): Promise<RenderTask> {
  const page = await doc.getPage(pageIndex + 1)
  const viewport = page.getViewport({ scale })
  return page.render({ canvas, viewport, background: '#ffffff' })
}
