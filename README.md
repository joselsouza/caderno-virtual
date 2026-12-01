# meuCaderno

Caderno virtual para anotações no iPad com Apple Pencil: cadernos com folha lisa ou quadriculada,
caneta e marca-texto, caixas de texto, seleção por laço e PDFs anotáveis. Os dados ficam primeiro
no aparelho (offline) e são sincronizados com o Supabase quando você entra com a conta Google.

## Stack

| Camada | Tecnologia | Licença |
|---|---|---|
| Interface | React 19 + TypeScript + Vite | MIT |
| Rotas | React Router | MIT |
| Estado | Zustand | MIT |
| Traço com pressão | perfect-freehand + Canvas 2D | MIT |
| PDF | pdf.js (`pdfjs-dist`, build *legacy*) | Apache-2.0 |
| Banco local | IndexedDB via Dexie | Apache-2.0 |
| Login e nuvem | Supabase (Auth Google, Postgres, Storage) | MIT |
| Testes | Vitest + Testing Library | MIT |

Só bibliotecas com licença permissiva (MIT, Apache, BSD), nada GPL ou AGPL, para que o app possa ser publicado no futuro.

## Rodar localmente

```bash
npm install
cp .env.example .env.local   # depois preencha as chaves (veja abaixo)
npm run dev                  # http://localhost:5180
```

Sem o `.env.local` preenchido, a tela de login mostra o aviso "Supabase não configurado". Em
desenvolvimento aparece também **"Continuar sem conta (modo local)"**, que serve para testar o editor
sem login. Os dados desse modo ficam só no navegador e nunca são sincronizados.

| Comando | O que faz |
|---|---|
| `npm run dev` | servidor de desenvolvimento (também acessível na rede, para testar no iPad) |
| `npm test` | testes automatizados |
| `npm run build` | checagem de tipos + build de produção em `dist/` |
| `npm run lint` | oxlint |

## Configurar o login com Google

São três etapas: criar o projeto no Supabase, criar a credencial OAuth no Google Cloud e ligar uma à outra.

### 1. Supabase: projeto, tabelas e chaves

1. Em <https://supabase.com/dashboard>, crie um projeto.
2. **SQL Editor** → rode, nesta ordem, cada script de `supabase/migrations/` (cole → **Run** → *"Success. No rows returned"*):
   - [`0001_init.sql`](supabase/migrations/0001_init.sql): tabelas `notebooks`, `pages` e `elements` com RLS
     (cada usuário só vê os próprios dados) e o bucket privado `pdfs`;
   - [`0002_grants.sql`](supabase/migrations/0002_grants.sql): libera essas tabelas para usuários logados.
     Projetos novos do Supabase não fazem isso sozinhos; sem esse passo, a sincronização dá `permission denied`;
   - [`0003_cover.sql`](supabase/migrations/0003_cover.sql): coluna `cover_color` (cor da capa dos cadernos).
   - [`0004_folders.sql`](supabase/migrations/0004_folders.sql): tabela `folders` (pastas) e coluna `folder_id` nos cadernos.
   - [`0005_favorites.sql`](supabase/migrations/0005_favorites.sql): coluna `favorite` (estrela dos favoritos).
3. **Project Settings → API** (ou **API Keys**): copie a **Project URL** e a chave **anon / publishable**
   para o `.env.local`:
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

O secret do Google fica **só no painel do Supabase**: o app nunca o lê. O `.env.example` tem um espaço
comentado para você guardar esses valores localmente, sem o prefixo `VITE_` (tudo que tem `VITE_` vai
para o JavaScript público).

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

## Testar no iPad

1. Mac e iPad na mesma rede Wi-Fi.
2. `npm run dev` e abra, no Safari do iPad, o endereço **Network** que aparece no terminal (`http://192.168.x.x:5180`).
3. Para o login funcionar por esse endereço, ele precisa estar nas Redirect URLs do Supabase (passo 1.4).

A caneta desenha, um dedo rola e dois dedos dão zoom. O botão de mão na barra liga o modo
"desenhar com o dedo".

## Publicar (Cloudflare Workers)

O app é publicado no Worker **`meucaderno`** (arquivos estáticos de `dist/`, configurado em `wrangler.jsonc`),
ligado a este repositório: cada push no `main` dispara um build.

**Endereço:** https://meucaderno.joseluisneto.com.br (domínio próprio, `routes` no `wrangler.jsonc`).
O endereço `https://meucaderno.joselsouza2.workers.dev` continua ativo (`workers_dev: true`).

- **Variáveis:** `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` em **Settings → Build → Variables and secrets**.
  Elas são usadas *durante o build* (o Vite grava os valores no JavaScript); as variáveis da seção
  "Variables and Secrets" do topo só existem com o site no ar e **não** chegam ao build.
  Sem elas, o build para com a mensagem `[caderno] Faltam variáveis no BUILD`.
- **Publicar daqui:** `npm run build && wrangler deploy` (usa o `.env.local`).
- **Endereço:** cadastre a URL publicada no Supabase (Site URL e `https://…/**` em Redirect URLs) e no
  Google Cloud (Origens JavaScript autorizadas).

`public/_headers` deixa o `sw.js` sem cache (para as atualizações do PWA chegarem) e `/assets` em cache longo;
`not_found_handling: "single-page-application"` faz `/pasta/…` e `/caderno/…` abrirem o app.
O `worker/index.ts` atende só `/assets/*` (`run_worker_first`): arquivo de asset que não existe (ex.: hash de uma
versão antiga) volta **404 sem cache**, em vez do `index.html` com cache de 1 ano (isso deixava a tela branca).
O `index.html` traz um "Carregando…" estático e uma rede de segurança: se o JavaScript do app não carregar ou o
app não montar em 20 s, limpa o service worker/cache e recarrega uma vez; depois, mostra "Recarregar".

**Se a tela branca voltar:** DevTools (⌥⌘I) → Console e Network com "Preserve log" → reproduzir. As etapas do login
aparecem no Console como `[meuCaderno/login]` e as falhas de inicialização como `[meuCaderno]`.

## Como funciona

```
src/
  auth/      AuthProvider (sessão Supabase), rota protegida, modo local de dev
  db/        Dexie (IndexedDB): cadernos, páginas, elementos, PDFs; repo.ts = operações
  editor/    PageView (3 canvases: fundo, tinta, traço ao vivo), ferramentas, laço, texto, desfazer
  pdf/       pdf.js carregado sob demanda
  sync/      envio e recebimento com o Supabase (offline-first, last-write-wins por elemento)
  pages/     Login, Biblioteca (+ Novo), Caderno
supabase/migrations/   SQL das tabelas, RLS e bucket
```

- **Coordenadas em pontos tipográficos** (A4 = 595 × 842). O traço não depende do zoom nem da tela.
- **Cada traço é um registro** com id próprio. Duas edições em aparelhos diferentes se somam, em vez de
  uma sobrescrever a página inteira.
- **Exclusões são lógicas** (`deleted = true`), para que a exclusão também chegue aos outros aparelhos.
- **PDF original** fica no IndexedDB (como bytes) e no bucket `pdfs`. As anotações ficam numa camada
  separada e o arquivo nunca é alterado.

## Próximos passos

- Exportar o PDF com as anotações gravadas (`pdf-lib`, MIT)
- Marcar texto do PDF selecionando-o (camada de texto do pdf.js)
- Painel de miniaturas: reordenar, duplicar e excluir páginas
- PWA (manifest + service worker) e, depois, Capacitor para a App Store
- Antes de publicar na App Store: adicionar "Entrar com Apple" (exigência da Apple quando há login com Google)
