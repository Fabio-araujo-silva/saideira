# Progresso do DANFE

Arquivo vivo para retomar o trabalho. Atualizado em 28/11/2026 (noite).

## Estado

**Funciona de ponta a ponta** (testado no Chrome em tamanho de celular, com IA desligada):
criar grupo → PIN → "quem sou eu" → novo rolê com a galera sugerida → itens → pincel /
"resto é comum" → fechar (alguém pagou, chave Pix, "pagou direto na maquininha") →
fila de envio no zap → página pública com QR → saldos → "já pagou".

- `packages/nucleo`: 146 testes. `packages/api`: 91 testes de integração (PGlite em memória,
  IA e Mercado Pago falsos). Typecheck limpo nos 3 pacotes; `vite build` ok.
- Repo público: https://github.com/Fabio-araujo-silva/saideira (140+ commits, só em nome do Fabio).

## Link do rolê (29/11/2026)

Pedido do Fabio: abrir o app → **Novo rolê** antes de tudo; link do rolê com **senha por rolê**;
quem recebe vê **só aquela conta** e, por padrão, **marca o que consumiu** (admin pode trocar para
"só ver"). Feito e testado no Chrome: `/novo` (rolê rápido, turma criada por trás), folha "Chamar a
galera pra conta" no rolê (senha, link, zap, só ver), `/c/<codigo>` (senha → quem sou eu → marcar).
API em `rotas/convite.ts`, sessão de convidado com `sessoes.role_id` bloqueada no resto da API.

## Tela de atribuir minimalista (29/11/2026)

Pedido do Fabio: **um jeito só** de atribuir (tocar no item → "De quem é?" com as pessoas), confiar
na conta da IA (sem editar itens nem digitar), sem os recados da IA em cima, **dedinho animado** no
primeiro item até a pessoa aprender, **microfone grande** em destaque e botões no mínimo. Saíram
`ItemEditor.tsx` e `Garcom.tsx`; entraram `QuemConsumiu.tsx` e `Microfone.tsx`. As rotas da API de
editar/criar item continuam existindo (não usadas pela tela).

## Cupom e taxa de entrega não são de ninguém (10/12/2026)

Novo tipo de item `taxa` (entrega, frete, embalagem, taxa do app) junto do `desconto`: são
**ajustes** (`ehAjuste` no núcleo). Editáveis, mas sem "de quem é?", sem pincel, sem IA e sem
marcação do convidado; a API grava sempre sem porções. Divisão: proporcional ao consumo por
padrão (`configDivisao.descontos` / `taxas`), "igual pra todos" nas Configurações (padrão do
grupo pros rolês novos) ou tocando no cupom/taxa do rolê. Taxa fora da base do serviço, linha
própria no extrato e no zap (`taxaCentavos`). Migração 0009 (check do tipo). A IA lê taxa de
entrega como `taxa`. Testado no Chromium headless (Playwright) com conta de teste local.

## Uma foto só, galeria e foto da comanda (10/12/2026)

Pedidos do Fabio, testados no Chrome com a IA de verdade:
- **Um botão de foto só** no rolê: `POST /roles/:id/fotos` (NDJSON) primeiro pergunta à IA se é
  comanda, cardápio ou outro (`classificarFoto`, gasta UM uso de IA do visitante) e segue: cardápio
  vira o pedido da mesa (abre já conferindo os itens); comanda vira a conta. Saiu o link
  "ainda vão pedir?"; com cardápio lido, o rolê mostra o cartão "Pedido da mesa".
- **Galeria**: `capture` fazia o Safari do iPhone abrir só a câmera. Agora "Tirar foto" (câmera)
  + "ou pega da galeria" (`componentes/EscolherFoto.tsx`); "mais fotos" do cardápio usa a galeria.
- **Ver a foto da comanda inteira** (rolê aberto e fechado): `paginas/role/FotosComanda.tsx`,
  toca pra ampliar e arrastar.
- **Rodízio não vira opção de comida**: a mesa sempre pega o rodízio normal (o valor aparece na
  conta). O prompt manda listar só as comidas e `ehOpcaoDeRodizio` descarta "Rodízio adulto" etc.

## Visual

Em 29/11/2026 o Fabio achou o vidro líquido péssimo e pediu **desenho de giz, sem liquid glass**.
Agora é lousa de boteco: fundo verde-escuro com poeira de giz, títulos em Cabin Sketch, texto em
Patrick Hand, caixas com cantos tortos, ícones desenhados à mão (`componentes/Icone.tsx`), itens
como linhas de cardápio com pontilhado até o preço. Nada de backdrop-filter.

## Como retomar

```bash
npm install
npm test --workspace @saideira/nucleo
npm test --workspace @saideira/api
npm run dev --workspace @saideira/api    # :8790, lê o .env da raiz (sem watch: reiniciar à força corrompe o PGlite)
npm run parar --workspace @saideira/api  # desliga fechando o banco direito
npm run dev --workspace @saideira/web    # :5190
npm run demo --workspace @saideira/api   # grupo de exemplo, PIN 1234
```

Regras: commits pequenos em português (`feat(escopo): …`), **sem co-autoria de IA**, direto na `main`,
push no GitHub. Dúvida de **regra de negócio** → perguntar ao Fabio.

Vitest no Windows: `pool: 'threads'` e redirecionar a saída para arquivo (pipe direto no grep travava).

## Ainda NÃO testado de verdade

- ✅ **Leitura da comanda pelo Claude** testada com chave real em 29/11/2026 (chave do Fabio no `.env`,
  fora do git): comanda fictícia lida perfeita em 8 s (itens, abreviações, couvert, serviço sem couvert,
  totais batendo). Falta testar com fotos reais de comanda (papel amassado, luz ruim).
- **Mercado Pago real**: Pix, OAuth e webhook só com servidor falso. Precisa de credenciais dele e de URL
  pública HTTPS para o webhook.
- Ditado por voz (Web Speech API) não testado no celular.

## Próximos passos sugeridos

1. Testar leitura de comanda com chave real e fotos de comandas de verdade (ajustar o prompt se precisar).
2. Deploy (perguntar ao Fabio): sugestão Fly.io/Railway com Postgres (Neon) — o servidor Node já serve
   API + app. Vercel exigiria adaptar para funções.
3. Lembretes automáticos (hoje é por botão): job que lista cobranças pendentes há N dias.
4. Prints no README.

## Pendências fora do DANFE

- ✅ Tabela "Featured projects" do README do perfil atualizada (saideira, gpt-ponte, kinect-2-dance,
  resumo.com, ofensiva, maestro). D420 ficou de fora de propósito (descompilação de software
  proprietário): aguardando o Fabio dizer se entra.
- Foto pro topo do README do perfil (senhor de boné com cigarro e copo americano na mesa verde do
  boteco): a imagem só veio colada no chat, não está em disco — pedir o arquivo.

## Cuidado no desenvolvimento

- O PGlite (banco embutido de dev) corrompe se o processo for morto à força (aconteceu em 29/11 ao
  matar o servidor com taskkill /F). Pastas quebradas ficam em `packages/api/dados/*.corrompido-*`.
  No Windows o TaskStop não mata o node filho: a porta fica presa. Em produção use Postgres.
