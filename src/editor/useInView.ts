import { useEffect, useState, type RefObject } from 'react'

/** Só renderiza canvases das páginas perto da área visível (PDFs longos ficam leves). */
export function useInView(ref: RefObject<Element | null>, rootMargin = '1000px 0px') {
  const [visible, setVisible] = useState(typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin })
    io.observe(el)
    return () => io.disconnect()
  }, [ref, rootMargin])
  return visible
}
