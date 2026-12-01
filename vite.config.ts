/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const REQUIRED_ENV = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'] as const

/**
 * No build do Cloudflare (Pages: CF_PAGES=1; Workers Builds: WORKERS_CI=1), mostra no log quais variáveis
 * chegaram (sem os valores) e interrompe o deploy se faltar alguma — em vez de publicar o app sem login.
 */
function checkDeployEnv(mode: string) {
  const onCloudflare = process.env.CF_PAGES === '1' || process.env.WORKERS_CI === '1'
  if (!onCloudflare) return
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const status = REQUIRED_ENV.map((k) => `${k}=${env[k]?.trim() ? 'ok' : 'FALTANDO'}`).join('  ')
  console.log(`[caderno] variáveis recebidas no build: ${status}`)
  const missing = REQUIRED_ENV.filter((k) => !env[k]?.trim())
  if (missing.length) {
    throw new Error(
      `[caderno] Faltam variáveis no BUILD: ${missing.join(', ')}. ` +
        'Elas precisam existir durante o build (não só com o site no ar). ' +
        'Pages: Settings → Variables and Secrets (Production). ' +
        'Workers: Settings → Build → Variables and secrets. Depois rode o deploy de novo.',
    )
  }
}

export default defineConfig(({ command, mode }) => {
  if (command === 'build') checkDeployEnv(mode)
  return {
  plugins: [
    react(),
    VitePWA({
      // o app avisa quando há versão nova e só atualiza quando você tocar em "Atualizar"
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'meuCaderno',
        short_name: 'meuCaderno',
        description: 'Cadernos e PDFs anotados com a Apple Pencil.',
        lang: 'pt-BR',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#f4f4f4',
        theme_color: '#ffffff',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // app inteiro guardado no aparelho (inclui o leitor de PDF e o exportador), para abrir sem internet
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,ico,woff2}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: '/index.html',
        // volta do login do Google (?code=…): busca o index.html na rede, nunca uma cópia velha do aparelho
        navigateFallbackDenylist: [/[?&]code=/],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  // Porta fixa: as URLs de retorno do login (Supabase/Google) apontam para ela.
  server: { host: true, port: 5180, strictPort: true },
  preview: { host: true, port: 5180, strictPort: true },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
}
})
