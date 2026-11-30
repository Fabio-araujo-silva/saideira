<p align="center">
  <img src="packages/web/public/icone.svg" width="96" alt="Copo americano de chope" />
</p>

<h1 align="center">Saideira</h1>

<p align="center"><b>Racha a conta do boteco sem esforço.</b><br/>
Tira a foto da comanda, toca em quem consumiu o quê, e cada um recebe no WhatsApp o Pix com o valor certo.</p>

<p align="center"><a href="https://saideira-chi.vercel.app"><b>🍻 Abrir o app: saideira-chi.vercel.app</b></a></p>

<p align="center">
  <a href="docs/demo.mp4"><img src="docs/demo-capa.png" width="300" alt="Demo da Saideira em 30 segundos: comanda, de quem é, microfone, serviço, extrato por pessoa e Pix no zap" /></a><br/>
  <sub>▶ <a href="docs/demo.mp4">Assistir a demo (30 s)</a></sub>
</p>

---

## Como funciona

1. **Grupo da galera** — um link + PIN de 4 dígitos. Todo mundo do grupo administra; tudo fica registrado em "quem fez o quê".
2. **Novo rolê** — a galera de sempre já vem marcada (pela frequência e pelo dia da semana). Tira quem não foi.
3. **Foto da comanda** — o Claude lê os itens, o serviço e os totais impressos; se a soma não fecha, ele confere de novo sozinho.
4. **Atribuir** — escolhe pessoas no "pincel" e toca nos itens. Item comum, só de alguns, ou por unidade ("das 8 cervejas, 2 foram do João"). Ou fala pro garçom: *"a pizza foi minha e da Ana, o chopp foi geral"*. Os totais de cada um mudam na hora.
5. **Fechar** — escolhe como foi o pagamento daquela noite:
   - **alguém pagou a conta** → cobrança Pix (QR do Mercado Pago na conta de quem pagou, com baixa automática; ou a chave Pix dele com copia-e-cola já com o valor);
   - **cada um na maquininha** → só avisa quanto cada um passa.
6. **Mandar no zap** — um botão por pessoa abre a conversa dela com a mensagem pronta (valor, extrato, Pix e link da página de pagamento).

### A parte inteligente: o fechamento

Para cada pessoa o app monta uma proposta e já sugere o que fazer:

| Situação | Sugestão padrão |
|---|---|
| Deu menos que o **valor mínimo** do grupo (ex.: R$ 10) | fica anotado pra próxima (só avisa) |
| Anotado há mais de **N dias** | cobra mesmo abaixo do mínimo |
| Já tem **Pix aberto com quem pagou hoje** | junta tudo numa cobrança só (cancela o antigo) |
| Quem pagou hoje **também devia** a essa pessoa | abate e cobra só a diferença |
| A pessoa deve **para outra pessoa** do grupo | só mostra; é cobrado à parte |

Tudo pode ser mudado com um toque antes de confirmar. As regras completas estão em [docs/regras-de-negocio.md](docs/regras-de-negocio.md).

Ainda: pagamento parcial, "deixa pra lá" (perdão), lembretes, reabrir rolê (estorna tudo), **simplificar dívidas** do grupo (A deve B, B deve C ⇒ A paga C) e serviço proporcional ao consumo (ou igual, escondido no avançado).

## Por dentro

Monorepo TypeScript (npm workspaces):

| Pacote | O que tem |
|---|---|
| [`packages/nucleo`](packages/nucleo) | Regras puras e testadas: divisão em **frações exatas** (BigInt) com arredondamento por maiores restos — a soma das partes sempre bate com a conta, centavo por centavo —, livro de dívidas só de inclusão, planejador de cobranças, Pix copia-e-cola (BR Code com CRC16), mensagens do WhatsApp. |
| [`packages/api`](packages/api) | Hono + Drizzle. **Postgres** em produção, **PGlite** (Postgres em WebAssembly) local e nos testes. Claude (`claude-opus-5-5`, saída estruturada) para ler a comanda e entender frases. Mercado Pago: Pix, OAuth com PKCE, webhook com assinatura verificada e idempotente. |
| [`packages/web`](packages/web) | React + Vite, PWA. Visual de **lousa de boteco desenhada a giz**: a comanda vira cardápio com pontilhado até o preço, caixas e ícones rabiscados à mão, gizes coloridos. Atribuição otimista, calculada no aparelho com o mesmo núcleo do servidor. Sem desfoque nem efeitos pesados: leve em qualquer celular. |

O banco foi feito para não perder dinheiro de vista: o livro nunca apaga linha (corrige com estorno), cada cobrança tem chave de idempotência, o mesmo pagamento do Mercado Pago nunca entra duas vezes, e se alguém paga um Pix que já tinha sido substituído o dinheiro é registrado e a cobrança nova fica marcada para reemitir.

## Rodando

```bash
npm install
cp .env.example .env          # opcional: ANTHROPIC_API_KEY, Mercado Pago
npm run dev --workspace @saideira/api   # API em :8790 (PGlite em ./dados)
npm run dev --workspace @saideira/web   # app em :5190
npm run demo --workspace @saideira/api  # cria um grupo de exemplo (PIN 1234)
```

Testes: `npm test` (núcleo + API com PGlite em memória, IA e Mercado Pago falsos).

Produção: `npm run build --workspace @saideira/web` e `npm start --workspace @saideira/api` — o servidor serve a API e o app compilado. Use um Postgres (`DATABASE_URL`), um `SAIDEIRA_SEGREDO` forte e uma URL pública com HTTPS (`SAIDEIRA_URL`) para o webhook do Mercado Pago.

### Mercado Pago

- **Com OAuth** (`MP_CLIENT_ID`/`MP_CLIENT_SECRET` de uma aplicação do Mercado Pago, com redirect `https://SEU_DOMINIO/api/mp/retorno`): cada pessoa toca em "Conectar Mercado Pago" e as cobranças caem na conta dela.
- **Sem OAuth**: cada pessoa pode colar o próprio Access Token de produção no perfil.
- **Sem nada**: tudo funciona com a chave Pix de quem pagou (Pix copia-e-cola gerado pelo app, baixa manual).
- Webhook: configure `https://SEU_DOMINIO/api/mp/webhook` (evento *Pagamentos*) e o segredo em `MP_WEBHOOK_SECRET`.

## Licença

MIT
