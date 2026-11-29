# Progresso da Saideira

Arquivo vivo para retomar o trabalho. Atualizado em 28/11/2026 (noite).

## Estado

**Funciona de ponta a ponta** (testado no Chrome em tamanho de celular, com IA desligada):
criar grupo → PIN → "quem sou eu" → novo rolê com a galera sugerida → itens → pincel /
"resto é comum" → fechar (alguém pagou, chave Pix, "pagou direto na maquininha") →
fila de envio no zap → página pública com QR → saldos → "já pagou".

- `packages/nucleo`: 146 testes. `packages/api`: 82 testes de integração (PGlite em memória,
  IA e Mercado Pago falsos). Typecheck limpo nos 3 pacotes; `vite build` ok.
- Repo público: https://github.com/Fabio-araujo-silva/saideira (110+ commits, só em nome do Fabio).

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
npm run dev --workspace @saideira/api    # :8790, PGlite em packages/api/dados
npm run dev --workspace @saideira/web    # :5190
npm run demo --workspace @saideira/api   # grupo de exemplo, PIN 1234
```

Regras: commits pequenos em português (`feat(escopo): …`), **sem co-autoria de IA**, direto na `main`,
push no GitHub. Dúvida de **regra de negócio** → perguntar ao Fabio.

Vitest no Windows: `pool: 'threads'` e redirecionar a saída para arquivo (pipe direto no grep travava).

## Ainda NÃO testado de verdade

- **Leitura da comanda pelo Claude**: o código segue o SDK oficial (saída estruturada, `claude-opus-5-5`,
  fallback do servidor) e tem testes com cliente falso, mas nunca rodou com chave real. Falta o Fabio pôr
  `ANTHROPIC_API_KEY` no `.env` da saideira (não reaproveitar chave de outro projeto sem ele pedir).
- **Mercado Pago real**: Pix, OAuth e webhook só com servidor falso. Precisa de credenciais dele e de URL
  pública HTTPS para o webhook.
- Ditado por voz (Web Speech API) não testado no celular.

## Próximos passos sugeridos

1. Testar leitura de comanda com chave real e fotos de comandas de verdade (ajustar o prompt se precisar).
2. Deploy (perguntar ao Fabio): sugestão Fly.io/Railway com Postgres (Neon) — o servidor Node já serve
   API + app. Vercel exigiria adaptar para funções.
3. Lembretes automáticos (hoje é por botão): job que lista cobranças pendentes há N dias.
4. Prints no README.

## Pendências fora da Saideira

- ✅ Tabela "Featured projects" do README do perfil atualizada (saideira, gpt-ponte, kinect-2-dance,
  resumo.com, ofensiva, maestro). D420 ficou de fora de propósito (descompilação de software
  proprietário): aguardando o Fabio dizer se entra.
- Foto pro topo do README do perfil (senhor de boné com cigarro e copo americano na mesa verde do
  boteco): a imagem só veio colada no chat, não está em disco — pedir o arquivo.
