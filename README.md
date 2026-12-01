# Diário de Obra M2D

PWA offline para o supervisor de obras registrar o diário de campo pelo celular e emitir o PDF no padrão oficial da Construtora M2D.

Todos os dados — inclusive as fotos — ficam no aparelho, em IndexedDB. Não existe backend, conta ou envio de dados para servidores. O PDF é gerado no próprio navegador com jsPDF.

## Recursos

- Diários por data e obra, com rascunho, finalização e reabertura.
- Cabeçalho com clima de manhã/tarde, incluindo **Impraticável**.
- Efetivo com previsto/presente, steppers, faltas em vermelho e total automático.
- Serviços por etapa, regime Diária/Empreita, tempos estimado e real, status e casa de 1 a 7.
- Materiais, recebimentos e pedidos com a regra de alçada de R$ 1.000,00.
- Pendências automáticas ligadas à ficha de presença do almoxarifado e ocorrências com ditado por voz.
- Fotos comprimidas no aparelho (máx. 1600 px, JPEG 0,7), orientação corrigida, títulos, legendas, exclusão e reordenação.
- Assinaturas na tela, três responsáveis predefinidos e linhas para assinatura em papel.
- PDF A4 profissional: cabeçalho repetido, rodapé com emissão e paginação, fotos em duas colunas, pré-visualização, download e compartilhamento pelo WhatsApp/e-mail.
- Backup completo em JSON (diários, configurações, logo e fotos em base64).
- Produtividade: comparação entre tempo estimado e tempo real por etapa.
- PWA instalável, service worker e uso offline; pedido de armazenamento persistente.

## Rodar localmente

Requisitos: Node.js 20+ e npm, ou [Bun](https://bun.sh).

```sh
bun install
bun run dev
```

Abra o endereço exibido no terminal. Para testar no celular na mesma rede Wi-Fi, o servidor de desenvolvimento deste projeto escuta em `127.0.0.1`; execute com a opção de rede do seu ambiente se precisar acessar por outro dispositivo. Em celular real, recursos como câmera exigem **HTTPS** ou `localhost`.

Para conferir a versão de produção localmente:

```sh
bun run build
bun run preview
```

O build gera `dist/` com `manifest.webmanifest` e `sw.js`.

## Publicar grátis na Vercel

1. Envie o projeto para um repositório no GitHub.
2. Em [vercel.com](https://vercel.com), escolha **Add New → Project** e importe o repositório.
3. Framework: **Vite**. Build Command: `npm run build`. Output Directory: `dist`.
4. Publique. A Vercel fornece HTTPS, necessário para instalar o PWA e acessar a câmera.

O `vercel.json` incluído já encaminha rotas do app para `index.html`. Como este app usa navegação interna por estado, ele abre em `/`.

## Publicar grátis no Netlify

1. Envie o projeto para o GitHub.
2. Em [netlify.com](https://app.netlify.com), escolha **Add new site → Import an existing project**.
3. Build command: `npm run build`. Publish directory: `dist`.
4. Publique. O HTTPS é automático.

O arquivo `public/_redirects` mantém as rotas do app funcionando.

Não é necessário configurar variáveis de ambiente nem banco remoto.

## Instalar no celular

- **Android/Chrome:** abra o site em HTTPS, toque no menu (⋮) e em **Instalar aplicativo** ou **Adicionar à tela inicial**.
- **iPhone/Safari:** abra em HTTPS, toque em **Compartilhar** e em **Adicionar à Tela de Início**.

Depois da primeira carga, aguarde o service worker concluir o cache. O app funciona offline nas próximas aberturas. A câmera e o compartilhamento de arquivos dependem do suporte do navegador; sem ele, o PDF é baixado normalmente.

## Dados e backup

Os dados ficam somente no navegador deste aparelho. Limpar os dados do site, usar navegação privada ou trocar de aparelho sem backup pode perder tudo.

Em **Configurações → Backup completo**, exporte o JSON e guarde-o em local seguro. Para migrar, abra o app no novo aparelho e use **Restaurar backup de arquivo**. A restauração substitui os dados atuais.

Para reduzir o risco de limpeza automática pelo navegador, use **Solicitar armazenamento persistente** em Configurações.

## Organização do código

- `src/App.tsx` — telas, editor, acordeões, fotos, assinaturas e ações.
- `src/db.ts` — Dexie/IndexedDB, dados iniciais, duplicação e backup.
- `src/pdf.ts` — diagramação do padrão oficial e geração do PDF.
- `src/types.ts` — modelos e dados padrão da M2D.
- `src/style.css` — layout mobile-first em azul-escuro e laranja.
- `public/` — ícones, telas de splash e regra de redirecionamento do Netlify.
- `worker/` — pequeno servidor de assets para publicação no Freebuff Sites.

O diário de exemplo de **30/11/2026** é criado automaticamente na primeira abertura, com os serviços **Laje treliçada** e **Reboco** preenchidos conforme o registro de campo.

## Observações técnicas

- As fotos são reduzidas com Canvas e gravadas como `Blob` no IndexedDB.
- A orientação EXIF é respeitada via `createImageBitmap(..., { imageOrientation: 'from-image' })` quando o navegador oferece suporte.
- O campo de voz usa a Web Speech API quando disponível; nos demais navegadores, use o microfone do teclado nativo.
- O PDF de fotos usa as imagens já comprimidas; a quebra de página evita cortar fotos.
- O botão **Compartilhar** usa a Web Share API com arquivo; se indisponível, faz o download.
