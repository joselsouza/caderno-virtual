/**
 * Worker na frente só de /assets/* (veja run_worker_first no wrangler.jsonc).
 *
 * Os arquivos de /assets têm hash no nome e somem a cada deploy. Sem este worker, um pedido de
 * /assets/index-<hash-antigo>.js caía no fallback de SPA e voltava o index.html com status 200 e
 * "Cache-Control: immutable" de 1 ano: o navegador tentava rodar HTML como JavaScript (erro de MIME),
 * o app não montava (tela branca) e esse HTML ficava guardado no lugar do JS.
 * Agora asset inexistente = 404 sem cache.
 */
interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const res = await env.ASSETS.fetch(request)
    if (res.status === 200 && (res.headers.get('content-type') ?? '').includes('text/html')) {
      return new Response('Not found', {
        status: 404,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
      })
    }
    return res
  },
}
