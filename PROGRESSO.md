# Progresso da Saideira

Arquivo vivo para retomar o trabalho de onde parou. Atualizado em 28/11/2026.

## Como retomar

```bash
cd saideira
npm install
npm test --workspace @saideira/nucleo   # 144 testes
npm test --workspace @saideira/api      # banco (PGlite em memória) + segurança
```

Regras de commit: commits pequenos e frequentes (meta: mais de 100), em
português no estilo `feat(escopo): …`, **sem co-autoria de IA**, direto na `main`.
Dúvidas sobre **regras de negócio** → perguntar ao Fabio antes de decidir.

## Decisões de negócio já tomadas (com o Fabio)

Detalhes em [docs/regras-de-negocio.md](docs/regras-de-negocio.md).

- **Grupos por link + PIN de 4 dígitos.** Todo mundo do grupo administra (sem dono);
  tudo vai para a atividade/auditoria.
- **Rolê rápido**: escolhe quem foi (o app sugere), tira quem não foi. Link do rolê
  é opcional (todo mundo recebe no WhatsApp de qualquer jeito).
- **Modo de pagamento por rolê**, mutável até "Confirmar e enviar":
  1. *Alguém pagou* → cobrança Mercado Pago (Pix com QR, na conta do pagador) ou
     chave Pix do pagador + copia-e-cola gerado localmente;
  2. *Cada um na maquininha* → só informa o valor de cada um.
- **Serviço 10% proporcional** por padrão; "dividir igual" escondido no avançado.
- **Cobrança aberta + rolê novo**: o usuário escolhe na hora (juntar/separar),
  atenção ao credor: só se junta com o MESMO credor; se o credor também deve ao
  devedor, sugere abater; dívidas com outras pessoas só aparecem como aviso.
- **Valor mínimo** configurável (padrão R$ 10) + cobrar mesmo assim após N dias (padrão 30).
- Visual: **liquid glass, 60 fps, com cara de boteco brasileiro** (copo americano,
  azulejo, âmbar de cerveja, lousa de giz, letreiro pintado à mão).
- Repo **público** no GitHub (`Fabio-araujo-silva/saideira`).

## Arquitetura

Monorepo npm workspaces, TypeScript:

| Pacote | O que é | Estado |
|---|---|---|
| `packages/nucleo` | Regras puras: divisão, livro, cobranças, Pix, mensagens | ✅ pronto, 144 testes |
| `packages/api` | Hono + Drizzle (Postgres em prod, PGlite local) + Claude + Mercado Pago | 🚧 banco e segurança prontos |
| `packages/web` | React + Vite PWA, liquid glass boteco | ⏳ não começou |

### Núcleo (pronto)
- `dinheiro/` — `Fracao` (BigInt exato), `formatarReais`/`lerReais`, rateio por maiores restos.
- `divisao/` — `calcularDivisao` (porções por unidade, `todos`/`pessoas`, serviço
  proporcional/igual/fixo, couvert sem serviço, descontos proporcionais, pendências)
  e `edicao.ts` (toque com "pincel", stepper por unidade, resto comum, tirar pessoa).
- `livro/` — lançamentos só de inclusão (consumo, pagamento, compensação, perdão,
  ajuste, simplificação, estorno), saldos por par direcionado, PEPS/idade, simplificar dívidas.
- `cobranca/planejar.ts` — `proporFechamento` (proposta + sugestão por devedor) e
  `resolverDecisao` (juntar/separar, compensar, acumular, quitado, crédito).
- `pix/` — CRC16, chave Pix (CPF/CNPJ/celular/e-mail/aleatória), BR Code estático com valor
  (bate com o exemplo do manual do BCB).
- `whatsapp/` — telefone → wa.me, mensagens (cobrança, acumulado, maquininha, quitado,
  lembrete, resumo do grupo).
- `sugestoes/participantes.ts` — quem provavelmente foi (frequência × recência × dia da semana).
- `comanda/conferir.ts` — confere leitura da IA contra subtotal/serviço/total impressos.

### API (em andamento)
Pronto: `config.ts`, `db/schema.ts` (15 tabelas), migração `migracoes/0000_inicial.sql`,
`db/cliente.ts` (Postgres/PGlite + migração automática), `seguranca/` (slug, tokens com
hash, PIN scrypt + trava progressiva, cofre AES-GCM).

**Próximos passos da API (nesta ordem):**
1. `erros.ts` + `app.ts` (`criarApp(deps)` com `{ db, ia, mp, cofre, config, agora }` injetados) e `servidor.ts` (node).
2. Middleware de sessão: `Authorization: Bearer <token>` por grupo; `c.var.sessao`, `c.var.membro`.
3. `dominio/atividades.ts` (registrar quem fez o quê).
4. Rotas de grupo: `POST /api/grupos` (cria + criador), `POST /api/grupos/:slug/entrar {pin}` (trava),
   `POST /api/grupos/:slug/eu` (vincular aparelho a membro ou criar), `GET /api/grupos/:slug`, `PATCH config`, trocar PIN.
5. Membros CRUD (soft delete), telefone normalizado, chave Pix normalizada.
6. Rolês: criar com sugestão de participantes, adicionar/remover participante, `pagouDireto`, config de pagamento.
7. Itens: CRUD, `PUT porcoes`, operações em lote (pincel), `versao` do rolê.
8. `GET /roles/:id` com `calcularDivisao` + conferência.
9. IA (`servicos/ia.ts`, SDK `@anthropic-ai/sdk`, modelo `claude-opus-5-5`, `client.beta.messages`
   com `betas: ['server-side-fallback-2026-07-01']`, `fallbacks: 'default'`, structured outputs
   `output_config.format` via zod, checar `stop_reason === 'refusal'`):
   - `lerComanda(imagens)` → itens/subtotal/serviço/couvert/total (e 1 nova tentativa se a soma não fecha);
   - `interpretarAtribuicao(texto, itens, participantes)` ("a pizza foi minha e da Ana");
   - `sugerirAtribuicao(itens, participantes, histórico)` (persona "o garçom").
10. Fechamento: `GET /roles/:id/plano` (propostas) e `POST /roles/:id/fechar {decisoes}` em transação
    (lock do rolê, lançamentos de consumo, compensações, cobranças, substituições, envios com token público).
    `POST /roles/:id/reabrir` (estornos).
11. Mercado Pago (`servicos/mercadopago.ts`): `POST /v1/payments` com `payment_method_id: 'pix'`,
    `X-Idempotency-Key`, `notification_url`; cancelar `PUT /v1/payments/:id {status:'cancelled'}`;
    webhook com verificação `x-signature` (HMAC `id:..;request-id:..;ts:..;`); OAuth
    (`auth.mercadopago.com/authorization` → `/oauth/token`, PKCE, refresh). Fallback: token manual.
    Pagamento de Pix já substituído é registrado mesmo assim e marca a cobrança nova como desatualizada.
12. Saldos/extrato, cobranças (cancelar, marcar paga manual/parcial, lembrete, avulsa), simplificar dívidas.
13. Público: `GET /api/p/:token` (página pessoal com QR, copia-e-cola, status ao vivo).
14. Testes de integração com `app.request()` + PGlite em memória + IA/MP falsos.

### Web (a fazer)
- Telas: entrar (PIN pad de vidro), "quem é você", início (te devem / você deve, rolês, novo rolê),
  novo rolê (chips da galera), foto da comanda (câmera, redimensiona no cliente para ~1600 px JPEG,
  animação do copo americano enchendo), **atribuir** (pincel de pessoas no topo, toque no item,
  chip "Comum", stepper por unidade, "o resto é comum", campo/voz para o garçom IA, barra fixa
  com o total de cada um e o pendente), **fechar** (modo de pagamento, quem pagou, por pessoa:
  pagou direto, juntar/separar, abater, acumular/cobrar; avançado escondido: serviço igual),
  **envio** (fila de botões wa.me um a um + resumo para o grupo), saldos, galera, cobranças,
  config do grupo, página pública `/p/:token`.
- Visual: fundo âmbar escuro com bolhas subindo (só transform/opacity), azulejo sutil, vidro com
  `backdrop-filter` só em superfícies pequenas (o Chrome do PC do Fabio renderiza em software);
  fontes: Alfa Slab One (letreiro), Inter (texto), Caveat (lousa). `prefers-reduced-motion`.

### Depois
- Deploy (sugestão: Vercel + Neon Postgres; webhook do MP precisa de URL pública) — perguntar ao Fabio.
- README com prints, `.env.example` já existe.

## Pendências anotadas às pressas (28/11, PC ia desligar)
- Arquivos novos da API ainda sem teste: `dominio/{atividades,carregar,apresentar,membros}.ts`, `middleware/sessao.ts`, `rotas/acesso.ts`. Falta `app.ts`/`servidor.ts` e as demais rotas (ver lista acima).
- Pedido do Fabio: atualizar a tabela "Featured projects" do README do perfil (repo `Fabio-araujo-silva/Fabio-araujo-silva`, em inglês) com os públicos que faltam: saideira, maestro, ofensiva, gpt-ponte, kinect-2-dance, resumo.com (D420 deixado de fora de propósito: é descompilação de software proprietário, perguntar antes).
- Pedido do Fabio: pôr no TOPO do header desse README a foto que ele mandou (senhor de boné com cigarro e copo americano na mesa verde do boteco, músicos atrás). A imagem veio colada no chat, não está em disco: pedir o arquivo de novo.
