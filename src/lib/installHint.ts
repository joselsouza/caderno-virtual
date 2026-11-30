/** iPad/iPhone no Safari, ainda fora do app instalado. (O iPadOS se apresenta como "Macintosh" com toque.) */
export function shouldShowInstallHint(nav: Navigator = navigator, standalone?: boolean): boolean {
  const ua = nav.userAgent
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1)
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua)
  const installed =
    standalone ??
    ((typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches) ||
      (nav as Navigator & { standalone?: boolean }).standalone === true)
  return isIOS && isSafari && !installed
}
