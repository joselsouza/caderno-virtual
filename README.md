# meuCaderno

Caderno digital para escrever à mão no iPad com Apple Pencil, que também funciona no navegador do computador.

**Usar agora:** <https://meucaderno.joseluisneto.com.br>

| Editor | Biblioteca |
|---|---|
| ![Editor com o painel de páginas aberto, um título destacado com marca-texto, fórmulas digitadas e um gráfico desenhado à mão](docs/screenshot-editor.png) | ![Biblioteca com quatro cadernos de capas coloridas](docs/screenshot-biblioteca.png) |

## Como usar

- **Crie um caderno** em **+ Novo**, com folha lisa ou quadriculada e a cor de capa que quiser.
- **Escreva à mão** com a caneta, destaque com o marca-texto e apague com a borracha, que tem três tamanhos.
- **Digite** com a ferramenta de texto: toque na folha e escreva.
- **Selecione** um trecho arrastando um retângulo para mover, redimensionar ou apagar.
- **Navegue pelas páginas** pelo painel lateral, onde também dá para adicionar e excluir páginas.
- **Anote PDFs** abrindo o arquivo em **+ Novo**. O PDF original nunca é alterado.
- **Exporte** qualquer caderno ou PDF anotado como um novo PDF.
- **Organize** os cadernos em pastas e marque os favoritos com a estrela.

No iPad, a Apple Pencil escreve, um dedo rola a página e dois dedos dão zoom. O botão de mão liga o modo
de desenhar com o dedo.

Os cadernos funcionam sem internet. Ao entrar com a conta Google, eles sincronizam entre os seus aparelhos.

## Tecnologias

- **React** e **TypeScript**, com **Vite**
- **perfect-freehand** e Canvas para o traço com pressão
- **pdf.js** para abrir PDFs e **pdf-lib** para exportar
- **IndexedDB** (Dexie) para guardar tudo no aparelho
- **Supabase** para o login com Google e a sincronização
- **Cloudflare Workers** para a hospedagem, como app instalável (PWA)

## Licença

[MIT](LICENSE)
