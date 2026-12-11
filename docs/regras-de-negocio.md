# Regras de negócio do DANFE

Este documento é a fonte da verdade sobre *como o dinheiro anda* no app.
Toda regra aqui tem teste em `packages/nucleo`.

## 1. Grupos e acesso

- Um **grupo** é a turma que sai junto (ex.: "Quinta do bar da esquina").
- Entrar no grupo = abrir o **link** (`/g/<código>`) e digitar o **PIN de 4 dígitos**.
- Todo mundo que entrou **administra** o grupo: cria rolê, cadastra gente,
  muda configuração. Não existe "dono". Em troca, **tudo fica registrado**
  na atividade do grupo (quem fez o quê e quando).
- Um **membro** é uma pessoa do grupo (nome + WhatsApp + chave Pix opcional).
  Membros podem ser cadastrados por qualquer um, mesmo que nunca abram o app.
  Quem abre o app diz "eu sou o João" e o aparelho fica vinculado a ele.
- Errar o PIN muitas vezes trava novas tentativas por um tempo crescente.

## 2. Rolê (a conta da noite)

- Ao abrir o app, a primeira opção é **Novo rolê**. No primeiro uso tudo vai
  numa tela só (nome do rolê, seu nome, quem foi, senha); a turma (grupo) é
  criada por trás.
- Dentro de uma turma: escolher quem foi (o app já sugere a galera de sempre),
  tirar quem não foi, e pronto.
- Dá para adicionar e **remover** pessoas do rolê a qualquer momento antes de
  fechar. Remover alguém do rolê não remove do grupo.

### Link do rolê e senha

- Cada rolê tem **link próprio** (`/c/<código>`) e **senha própria de 4
  dígitos**, escolhida por quem cria (vem uma sugerida). Quem cria nunca digita
  senha: o aparelho dele já tem acesso.
- Quem recebe o link digita a senha e vê **só a conta daquele rolê**: itens,
  quanto deu para cada um e o total. Não vê telefone, chave Pix, saldos nem
  outros rolês. A senha de um rolê não abre o grupo nem outro rolê.
- **Por padrão**, quem recebe o link toca no próprio nome e marca o que
  consumiu (quem criou vê ao vivo). Quem administra pode mudar para **só ver**.
- Errar a senha 5 vezes trava aquele rolê por alguns minutos (dobra a cada
  rodada), sem afetar os outros.

## 3. Comanda e itens

- O coração: tirar foto da comanda → a IA lê os itens → **eu atrelo cada
  consumo às pessoas**.
- **A conta é a que a IA leu**: o app não deixa editar nome, quantidade nem
  valor dos itens, e não tem digitação manual de itens.
- **Um jeito só de atribuir**: tocar no item e marcar quem consumiu (divide
  igual entre os marcados; "todo mundo" marca todos). Atalho: o **microfone**
  — falar "a pizza foi minha e da Ana, o chopp de todo mundo" e a IA distribui
  (dá para desfazer).
- Cada item pode ir para:
  - **todos** do rolê (comum ao grupo);
  - **algumas pessoas** (divide igual entre elas);
  - **por unidade** (das 6 cervejas, João tomou 2, Maria 3 e 1 foi de todos).
- O que ninguém assumiu fica **pendente**; um toque manda "o resto é comum".
- **Cupons/descontos e taxas (entrega, frete, embalagem, taxa do app) não são itens de ninguém**
  (decisão do Fabio, 10/12/2026): aparecem na lista, dá pra editar valor e nome, mas não têm
  "de quem é?" e ninguém marca. Entram sempre na conta de todo mundo, **proporcional ao consumo**
  de cada um; se a turma quiser diferente, escolhe "igual pra todos" nas Configurações (vale pros
  rolês novos) ou tocando no cupom/taxa do rolê aberto. Taxa não entra na base do serviço.
- Rodízio: a mesa sempre pegou o rodízio normal; o rodízio em si não vira opção de comida no cardápio.

## 4. Taxa de serviço e couvert

- **Padrão: proporcional.** Os 10% incidem sobre o que cada um consumiu.
- Couvert é um item como outro qualquer, sem serviço por cima, e por padrão
  vai dividido igual entre quem estava.
- Escondido nas configurações avançadas: serviço **dividido igual**.
- Dá para **tirar o serviço**: da conta inteira ou só de quem não quer
  pagar. Tirar de uma pessoa tira **só a parte dela** (a conta da casa
  diminui, vocês avisam o garçom); os outros continuam pagando o mesmo.

## 5. Modo de pagamento (por rolê)

Configurado no próprio rolê e alterável até apertar **Confirmar e enviar**:

1. **Alguém pagou a conta** (escolhe quem). Cada outro participante passa a
   dever a sua parte para essa pessoa. A cobrança vai no WhatsApp de cada um:
   - **Pix com QR via Mercado Pago** (conta do Mercado Pago de quem pagou;
     a confirmação do pagamento é automática), ou
   - **Chave Pix** de quem pagou + valor (com Pix copia-e-cola gerado na hora;
     a confirmação é manual).
   Participantes podem ser marcados como "pagou direto na maquininha":
   esses não ficam devendo nada.
2. **Cada um paga a sua na maquininha.** Ninguém deve ninguém; o app só manda
   o valor de cada um no WhatsApp.

## 6. Livro de dívidas

- Dívidas são sempre **de alguém para alguém** (devedor → credor). Qualquer
  membro pode ser credor (quem pagou a conta naquela noite).
- O livro é **só de inclusão** (nunca se apaga um lançamento). Corrigir é
  lançar o contrário (estorno). Tipos: consumo, pagamento, compensação,
  perdão, ajuste, estorno.
- Saldo de A com B = consumo − pagamentos − compensações − perdões ± ajustes.
- Pagamento a mais vira crédito do devedor com aquele credor.

## 7. Valor mínimo de cobrança

- Configurável por grupo (ex.: R$ 10). Se o que a pessoa deve para um credor
  é menor que o mínimo, **não se gera cobrança**: o valor fica acumulando e
  ela só é avisada.
- Para não ficar acumulando para sempre: depois de **N dias** (configurável,
  padrão 30; dá para desligar) o saldo é cobrado mesmo abaixo do mínimo.
- Na tela de fechamento, dá para forçar a cobrança de qualquer pessoa.

## 8. Fechamento: decisões na hora

Ao fechar um rolê, para cada devedor o app monta uma proposta e **eu decido**:

- **Já existe cobrança em aberto para o mesmo credor?**
  - *Juntar* (padrão): cancela a antiga e gera uma nova com tudo.
  - *Separar*: mantém a antiga e gera outra só com o valor novo.
- **O credor também deve para o devedor?** (ex.: hoje o João me deve R$ 40,
  mas da última vez fui eu que fiquei devendo R$ 15 para ele)
  - *Abater* (padrão): compensa os R$ 15 e cobra só R$ 25.
  - *Não abater*: as duas dívidas seguem separadas.
  - Ao abater, se havia cobrança aberta no sentido contrário (eu → João), ela
    é cancelada (o valor dela ficou errado) e o que eu ainda dever para ele
    volta a acumular no livro, para ser cobrado depois.
- **O devedor deve para outras pessoas do grupo?** O app mostra
  ("o João também deve R$ 20 para a Maria"), mas não mexe: cobranças
  só existem entre o par devedor → credor.
- **Abaixo do mínimo?** *Acumular* (padrão) ou *cobrar mesmo assim*.

Uma opção à parte, **Simplificar dívidas do grupo**, propõe redistribuir
quem paga quem com o mínimo de transferências (A deve B, B deve C ⇒ A paga C).
Só é aplicada se alguém confirmar.

## 9. Cobranças

- Estados: `pendente` → `paga` | `cancelada` | `substituida` | `expirada`.
- Pagamento confirmado (webhook do Mercado Pago ou marcação manual) vira
  lançamento de **pagamento** no livro.
- Se alguém pagar um Pix que já tinha sido substituído, o dinheiro é
  registrado mesmo assim (ele entrou de verdade) e a cobrança nova é
  marcada como desatualizada, para ser reemitida.
- Pagamento parcial é aceito: abate do saldo, e o resto continua devendo.

## 10. Arredondamento

- Todo cálculo é feito em frações exatas e só arredonda no fim, por
  **maiores restos**: a soma das partes é sempre igual ao total da conta,
  centavo por centavo.
