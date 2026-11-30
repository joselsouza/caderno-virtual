/** Cores de capa disponíveis ao criar ou editar um caderno. */
export const COVER_COLORS: { color: string; name: string }[] = [
  { color: '#1c1c1c', name: 'Preto' },
  { color: '#5b5f66', name: 'Grafite' },
  { color: '#1f3a5f', name: 'Azul-marinho' },
  { color: '#3f7cac', name: 'Azul' },
  { color: '#2f5d50', name: 'Verde-musgo' },
  { color: '#7a1f2b', name: 'Vinho' },
  { color: '#c0583a', name: 'Terracota' },
  { color: '#d9a42b', name: 'Mostarda' },
  { color: '#8c7bb5', name: 'Lavanda' },
  { color: '#e7ddc8', name: 'Kraft' },
]

export const DEFAULT_COVER = COVER_COLORS[0].color

export function coverName(color: string): string {
  return COVER_COLORS.find((c) => c.color === color)?.name ?? 'Cor personalizada'
}

/** Aceita só #rrggbb; qualquer outra coisa vira a capa padrão. */
export function normalizeCover(color: string | null | undefined): string {
  return color && /^#[0-9a-fA-F]{6}$/.test(color) ? color.toLowerCase() : DEFAULT_COVER
}

/** Luminância relativa (WCAG) para decidir se o detalhe da capa fica claro ou escuro. */
export function isLightColor(hex: string): boolean {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(normalizeCover(hex).slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4
}
