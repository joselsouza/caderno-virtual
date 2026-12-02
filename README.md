# meuCaderno

Caderno digital para escrever à mão no iPad com Apple Pencil, que também funciona no navegador do computador.
Crie cadernos com folha lisa ou quadriculada, anote em cima de PDFs e exporte tudo em PDF.
Funciona sem internet e sincroniza entre aparelhos quando você entra com a conta Google.

**Usar agora:** <https://meucaderno.joseluisneto.com.br>

| Editor | Biblioteca |
|---|---|
| ![Editor com o painel de páginas aberto, um título destacado com marca-texto, fórmulas digitadas e um gráfico desenhado à mão](docs/screenshot-editor.png) | ![Biblioteca com quatro cadernos de capas coloridas](docs/screenshot-biblioteca.png) |

## O que dá para fazer

- **Escrever à mão** com caneta sensível à pressão do Apple Pencil, marca-texto e borracha de três tamanhos.
  A caneta desenha, um dedo rola a página e dois dedos dão zoom. Há também um modo para desenhar com o dedo.
- **Digitar** em caixas de texto soltas na folha.
- **Selecionar** um trecho com um retângulo para mover, redimensionar ou apagar.
- **Desfazer e refazer**, inclusive com ⌘Z e ⇧⌘Z no teclado.
- **Organizar** os cadernos em pastas, marcar favoritos e escolher a cor da capa.
- **Navegar pelas páginas** num painel lateral, adicionar novas e excluir as que não quer mais.
- **Anotar PDFs**: o arquivo original nunca é alterado e as anotações ficam numa camada própria.
  Um PDF também pode ser importado como caderno.
- **Exportar** qualquer caderno ou PDF anotado como um novo PDF.
- **Usar sem internet**: os dados ficam primeiro no aparelho. O app pode ser instalado na tela inicial (PWA)
  e sincroniza com a nuvem quando a conexão volta.

## Experimentar em um minuto

Precisa só do Node.js 22.12 ou mais recente. Não é preciso criar conta nem configurar nada:

```bash
git clone https://github.com/joselsouza/caderno-virtual.git
cd caderno-virtual
npm install
npm run dev        # abre em http://localhost:5180
```

Na tela de login, clique em **"Continuar sem conta (modo local de desenvolvimento)"**. Nesse modo, os
dados ficam só no navegador e nunca são enviados para lugar nenhum. Para ter login com Google e
sincronização, siga [Configurar login e sincronização](#configurar-login-e-sincronização).

| Comando | O que faz |
|---|---|
| `npm run dev` | servidor de desenvolvimento, também acessível pela rede para testar no iPad |
| `npm test` | testes automatizados (Vitest) |
| `npm run build` | checagem de tipos e build de produção em `dist/` |
| `npm run lint` | análise estática (oxlint) |

### Testar no iPad

1. Deixe o computador e o iPad na mesma rede Wi-Fi.
2. Rode `npm run dev` e abra no Safari do iPad o endereço **Network** que aparece no terminal (`http://192.168.x.x:5180`).
3. Para o login com Google funcionar por esse endereço, ele precisa estar nas Redirect URLs do Supabase (passo 1.4 abaixo).

## Tecnologias

| Camada | Tecnologia | Licença |
|---|---|---|
| Interface | React 19 + TypeScript + Vite | MIT |
| Rotas | React Router | MIT |
| Estado | Zustand | MIT |
| Traço com pressão | perfect-freehand + Canvas 2D | MIT |
| Leitura de PDF | pdf.js (`pdfjs-dist`) | Apache-2.0 |
| Exportação de PDF | pdf-lib | MIT |
| Banco local | IndexedDB via Dexie | Apache-2.0 |
| Login e nuvem | Supabase (Auth Google, Postgres, Storage) | MIT |
| App instalável | vite-plugin-pwa (Workbox) | MIT |
| Hospedagem | Cloudflare Workers (arquivos estáticos) | — |
| Testes | Vitest + Testing Library | MIT |

Só bibliotecas com licença permissiva (MIT, Apache, BSD), nada GPL ou AGPL.

## Como funciona

```
src/
  auth/      sessão do Supabase, rota protegida e modo local de desenvolvimento
  db/        IndexedDB (Dexie): pastas, cadernos, páginas, elementos e PDFs; repo.ts reúne as operações
  editor/    PageView (3 canvas: fundo, tinta e traço ao vivo), barra de ferramentas, texto, seleção,
             painel de páginas, desfazer/refazer
  pdf/       pdf.js carregado sob demanda, miniaturas e exportação com pdf-lib
  sync/      envio e recebimento com o Supabase (offline-first)
  pages/     Login, Biblioteca e Caderno
supabase/migrations/   SQL das tabelas, das regras de acesso (RLS) e do bucket de PDFs
worker/                Worker do Cloudflare que atende os arquivos de /assets
```

- **Primeiro no aparelho.** Tudo é gravado no IndexedDB na hora. A sincronização roda em segundo plano e
  marca o que ainda não foi enviado (`dirty`).
- **Cada traço é um registro** com id próprio. Edições feitas em aparelhos diferentes se somam, em vez de uma
  sobrescrever a página inteira; em conflito no mesmo traço, vale a alteração mais recente.
- **Exclusões são lógicas** (`deleted = 1`), para que apagar um caderno, uma página ou um traço também chegue
  aos outros aparelhos.
- **Coordenadas em pontos tipográficos** (A4 = 595 × 842). O traço não depende do zoom nem do tamanho da tela.
- **O PDF original** fica no IndexedDB e no bucket privado `pdfs`, sem nunca ser alterado.
- **Cada usuário só acessa os próprios dados.** As tabelas e o bucket têm Row Level Security no Supabase;
  a chave usada pelo app é a pública (`anon`), e visitantes sem login não têm acesso.

## Configurar login e sincronização

São três etapas: criar o projeto no Supabase, criar a credencial OAuth no Google Cloud e ligar uma à outra.

### 1. Supabase: projeto, tabelas e chaves

1. Em <https://supabase.com/dashboard>, crie um projeto.
2. **SQL Editor** → rode, nesta ordem, cada script de `supabase/migrations/` (cole → **Run** → *"Success. No rows returned"*):
   - [`0001_init.sql`](supabase/migrations/0001_init.sql): tabelas `notebooks`, `pages` e `elements` com RLS
     (cada usuário só vê os próprios dados) e o bucket privado `pdfs`;
   - [`0002_grants.sql`](supabase/migrations/0002_grants.sql): libera essas tabelas para usuários logados.
     Projetos novos do Supabase não fazem isso sozinhos; sem esse passo, a sincronização dá `permission denied`;
   - [`0003_cover.sql`](supabase/migrations/0003_cover.sql): coluna `cover_color` (cor da capa dos cadernos);
   - [`0004_folders.sql`](supabase/migrations/0004_folders.sql): tabela `folders` (pastas) e coluna `folder_id` nos cadernos;
   - [`0005_favorites.sql`](supabase/migrations/0005_favorites.sql): coluna `favorite` (estrela dos favoritos).
3. **Project Settings → API** (ou **API Keys**): copie a **Project URL** e a chave **anon / publishable**
   para um arquivo `.env.local` (use o `.env.example` como modelo):
   ```
   VITE_SUPABASE_URL=https://xxxxxxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJ... (ou sb_publishable_...)
   ```
   Essa chave é pública por definição: quem protege os dados é a RLS. **Nunca** coloque a `service_role`
   ou a `secret` no app.
4. **Authentication → URL Configuration**:
   - **Site URL**: `http://localhost:5180`
   - **Redirect URLs**: adicione `http://localhost:5180/**`. Para testar no iPad, adicione também
     `http://SEU-IP-NA-REDE:5180/**` (o IP aparece no terminal quando você roda `npm run dev`).

### 2. Google Cloud: credencial OAuth

1. Em <https://console.cloud.google.com>, crie (ou escolha) um projeto.
2. **APIs e serviços → Tela de consentimento OAuth** (ou **Google Auth Platform**):
   - tipo **Externo**, nome do app e e-mail de suporte;
   - escopos: `openid`, `email` e `profile`;
   - enquanto o app estiver em **Teste**, adicione seu e-mail em **Usuários de teste**.
3. **Credenciais → Criar credenciais → ID do cliente OAuth → Aplicativo da Web**:
   - **Origens JavaScript autorizadas**: `http://localhost:5180`
   - **URIs de redirecionamento autorizados**: `https://SEU-PROJETO.supabase.co/auth/v1/callback`
     (o endereço exato aparece no Supabase, na página do provedor Google).
4. Copie o **Client ID** e o **Client Secret**.

### 3. Ligar o Google ao Supabase

**Supabase → Authentication → Sign In / Providers → Google** → ative, cole o Client ID e o Client Secret → **Save**.

O secret do Google fica **só no painel do Supabase**: o app nunca o lê. Nunca use o prefixo `VITE_` em
segredos, porque tudo que tem `VITE_` vai parar no JavaScript público.

Reinicie o `npm run dev`, abra `http://localhost:5180` e clique em **Entrar com Google**.

### Problemas comuns

| Mensagem | Causa provável |
|---|---|
| `Unsupported provider: provider is not enabled` | provedor Google desligado no Supabase |
| `redirect_uri_mismatch` (tela do Google) | o URI de callback do Supabase não está no cliente OAuth do Google |
| Volta para `localhost:3000` ou para a URL errada | Site URL ou Redirect URLs do Supabase não incluem `http://localhost:5180/**` |
| `Access blocked: app not verified` | seu e-mail não está em "Usuários de teste" |
| "Erro ao sincronizar" com `permission denied` / `42501` | falta rodar `0002_grants.sql` |
| "Erro ao sincronizar" com `cover_color` | falta rodar `0003_cover.sql` |
| "Erro ao sincronizar" com `folders` ou `folder_id` | falta rodar `0004_folders.sql` |
| "Erro ao sincronizar" com `favorite` | falta rodar `0005_favorites.sql` |
| A URL termina em `/rest/v1/` | use só `https://SEU-PROJETO.supabase.co` no `.env.local` |

## Publicar (Cloudflare Workers)

O app é publicado como arquivos estáticos num Worker do Cloudflare, configurado em `wrangler.jsonc`.
Com o Worker ligado ao repositório, cada push no `main` dispara um build e uma publicação.

- **Variáveis de build:** `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` em
  **Settings → Build → Variables and secrets**. Elas são usadas *durante o build* (o Vite grava os valores no
  JavaScript); as variáveis da seção "Variables and Secrets" do topo só existem com o site no ar e **não**
  chegam ao build. Sem elas, o build para com a mensagem `[caderno] Faltam variáveis no BUILD`.
- **Publicar do seu computador:** `npm run build && npx wrangler deploy` (usa o `.env.local`).
- **Endereço:** cadastre a URL publicada no Supabase (Site URL e `https://…/**` em Redirect URLs) e no
  Google Cloud (Origens JavaScript autorizadas). O domínio próprio fica em `routes`, no `wrangler.jsonc`.

<details>
<summary>Detalhes do cache e da recuperação de tela branca</summary>

`public/_headers` deixa o `sw.js` sem cache (para as atualizações do PWA chegarem) e `/assets` em cache longo;
`not_found_handling: "single-page-application"` faz `/pasta/…` e `/caderno/…` abrirem o app.
O `worker/index.ts` atende só `/assets/*` (`run_worker_first`): um arquivo de asset que não existe (por exemplo,
o hash de uma versão antiga) volta **404 sem cache**, em vez do `index.html` com cache de 1 ano, que deixava a
tela branca. O `index.html` traz um "Carregando…" estático e uma rede de segurança: se o JavaScript do app não
carregar ou o app não montar em 20 s, limpa o service worker e o cache e recarrega uma vez; depois, mostra
"Recarregar".

**Se a tela branca voltar:** DevTools (⌥⌘I) → Console e Network com "Preserve log" → reproduzir. As etapas do
login aparecem no Console como `[meuCaderno/login]` e as falhas de inicialização como `[meuCaderno]`.

</details>

## Próximos passos

- Marcar texto do PDF selecionando-o (camada de texto do pdf.js)
- Reordenar e duplicar páginas pelo painel lateral
- Versão para a App Store com Capacitor, incluindo "Entrar com Apple" (exigência da Apple quando há login com Google)

## Licença

[MIT](LICENSE)
