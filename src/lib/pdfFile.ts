/** Assinatura de todo arquivo PDF ("%PDF-"); a especificação admite lixo antes dela no primeiro 1 KB. */
const SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d]

/** Confere o CONTEÚDO (não só a extensão): só aceita arquivos que são PDF de verdade. */
export function looksLikePdf(bytes: ArrayBuffer): boolean {
  const view = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 1024))
  for (let i = 0; i + SIGNATURE.length <= view.length; i++) {
    if (SIGNATURE.every((b, j) => view[i + j] === b)) return true
  }
  return false
}

/** Primeira checagem, antes de ler o arquivo: tipo ou extensão de PDF. */
export function hasPdfName(file: { name: string; type: string }): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
}
