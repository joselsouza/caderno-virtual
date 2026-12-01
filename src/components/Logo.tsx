/** Logo do meuCaderno: caderno espiral branco sobre quadrado preto. */
export function Logo({ size = 64, title }: { size?: number; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role={title ? 'img' : undefined}
      aria-label={title} aria-hidden={title ? undefined : true}>
      <rect width="64" height="64" rx="15" fill="#111111" />
      <rect x="21" y="13" width="27" height="38" rx="4" fill="none" stroke="#ffffff" strokeWidth="3" />
      <path d="M16 20h9M16 28h9M16 36h9M16 44h9" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" />
      <path d="M30 24h11M30 31h11M30 38h7" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  )
}
