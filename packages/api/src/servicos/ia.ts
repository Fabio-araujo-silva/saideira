import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import {
  conferirComanda,
  emojiDoItem,
  emojiValido,
  lerLinhaCardapio,
  lerReais,
  type ItemCardapio,
  type OperacaoCardapio,
  type Centavos,
  type Porcao,
  type ProblemaComanda,
  type TipoItem,
} from '@saideira/nucleo';
import { z } from 'zod';
import { ErroApi } from '../erros';

// ---------------------------------------------------------------------------
// Contrato (o que o resto da API enxerga)
// ---------------------------------------------------------------------------

export interface ImagemComanda {
  base64: string;
  tipoMidia: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
}

export interface ItemLidoIa {
  descricao: string;
  /** Emoji escolhido pela IA (ou pelo nome, se ela mandar algo que não é emoji). */
  emoji?: string | null;
  quantidade: number;
  valorUnitarioCentavos: Centavos | null;
  totalCentavos: Centavos;
  tipo: TipoItem;
  incideServico: boolean;
}

export interface ComandaLida {
  legivel: boolean;
  estabelecimento: string | null;
  itens: ItemLidoIa[];
  subtotalCentavos: Centavos | null;
  servicoPercentual: number | null;
  servicoCentavos: Centavos | null;
  totalCentavos: Centavos | null;
  observacoes: string[];
  /** Problemas que sobraram depois da conferência (a tela pede para revisar). */
  problemas: ProblemaComanda[];
  modelo: string;
  uso: { entrada: number; saida: number; tentativas: number };
}

export interface ItemParaIa {
  id: string;
  descricao: string;
  quantidade: number;
  totalCentavos: Centavos;
  porcoes: Porcao[];
}

export interface PessoaParaIa {
  id: string;
  nome: string;
  /** "Eu" — quem está falando com o app. */
  souEu?: boolean;
}

export interface AtribuicaoIa {
  itemId: string;
  porcoes: Porcao[];
  confianca: 'alta' | 'media' | 'baixa';
  motivo: string | null;
}

export interface ResultadoAtribuicaoIa {
  atribuicoes: AtribuicaoIa[];
  /** O que a IA não entendeu e quer perguntar ("qual das duas cervejas?"). */
  duvidas: string[];
}

export interface HistoricoConsumo {
  pessoaId: string;
  /** Itens que a pessoa costuma pedir, com quantas vezes. */
  itens: { descricao: string; vezes: number }[];
}

/** O que cada pessoa pediu no app durante o rolê (pista fraca pro palpite). */
export interface PedidoAnotado {
  pessoaId: string;
  itens: { descricao: string; quantidade: number }[];
}

export interface CardapioLido {
  legivel: boolean;
  itens: ItemCardapio[];
  modelo: string;
}

export interface EdicaoCardapio {
  operacoes: OperacaoCardapio[];
  /** Uma frase do que foi feito ("adicionei 3 pizzas e tirei a coca"). */
  resumo: string;
  duvidas: string[];
}

/** O que tem na foto: a conta do bar ou o cardápio (pro pedido da mesa). */
export type TipoFoto = 'comanda' | 'cardapio' | 'outro';

export interface ServicoIA {
  /** Olha a foto e diz se é comanda, cardápio ou outra coisa (decide o que o app faz). */
  classificarFoto(imagens: ImagemComanda[]): Promise<TipoFoto>;
  lerComanda(imagens: ImagemComanda[]): Promise<ComandaLida>;
  interpretarAtribuicao(entrada: { texto: string; itens: ItemParaIa[]; pessoas: PessoaParaIa[] }): Promise<ResultadoAtribuicaoIa>;
  sugerirAtribuicao(entrada: { itens: ItemParaIa[]; pessoas: PessoaParaIa[]; historico: HistoricoConsumo[]; pedidos?: PedidoAnotado[] }): Promise<ResultadoAtribuicaoIa>;
  /** Lê o cardápio e avisa cada item assim que ele sai (pra aparecer ao vivo). */
  lerCardapio(imagens: ImagemComanda[], aoItem: (item: ItemCardapio) => void): Promise<CardapioLido>;
  /** "Tira a coca, adiciona esfiha de frango 6,50": vira operações no cardápio. */
  editarCardapio(entrada: { texto: string; itens: ItemCardapio[] }): Promise<EdicaoCardapio>;
}

// ---------------------------------------------------------------------------
// Esquemas de saída estruturada
// ---------------------------------------------------------------------------

const EsquemaComanda = z.object({
  legivel: z.boolean().describe('false se a foto não é uma comanda ou está ilegível'),
  estabelecimento: z.string().nullable(),
  itens: z.array(
    z.object({
      descricao: z.string().describe('nome do item como uma pessoa diria, sem códigos internos'),
      emoji: z.string().describe('UM emoji que represente o item, ex.: 💧 água, 🍺 chopp, 🍟 fritas'),
      quantidade: z.number(),
      valor_unitario: z.number().nullable().describe('em reais, ex.: 12.9'),
      valor_total: z.number().describe('em reais; negativo para desconto'),
      tipo: z.enum(['consumo', 'couvert', 'desconto', 'taxa']),
      incide_servico: z.boolean(),
    }),
  ),
  subtotal: z.number().nullable(),
  servico_percentual: z.number().nullable(),
  servico_valor: z.number().nullable(),
  total: z.number().nullable(),
  observacoes: z.array(z.string()),
});

const EsquemaTipoFoto = z.object({
  tipo: z.enum(['comanda', 'cardapio', 'outro']),
});

const EsquemaAtribuicao = z.object({
  atribuicoes: z.array(
    z.object({
      item_id: z.string(),
      porcoes: z.array(
        z.object({
          quantidade: z.number().describe('unidades do item nesta porção'),
          todos: z.boolean().describe('true = comum a todos do rolê'),
          pessoas: z.array(z.string()).describe('ids das pessoas; vazio quando todos=true'),
        }),
      ),
      confianca: z.enum(['alta', 'media', 'baixa']),
      motivo: z.string().nullable(),
    }),
  ),
  duvidas: z.array(z.string()),
});

const EsquemaEdicaoCardapio = z.object({
  operacoes: z.array(
    z.object({
      tipo: z.enum(['adicionar', 'remover', 'alterar']),
      id: z.string().nullable().describe('id do item existente (remover/alterar); null ao adicionar'),
      nome: z.string().nullable().describe('null se não mudou'),
      secao: z.string().nullable().describe('null se não mudou / sem seção'),
      preco: z.number().nullable().describe('em reais, ex.: 6.5; null se não mudou ou não tem'),
      emoji: z.string().nullable(),
    }),
  ),
  resumo: z.string().describe('uma frase curta, em português, do que foi feito'),
  duvidas: z.array(z.string()),
});

// ---------------------------------------------------------------------------
// Prompts
// ---------------------------------------------------------------------------

const SISTEMA_CARDAPIO = `Você lê fotos de cardápios de bares e restaurantes brasileiros para um app em que a mesa monta o pedido junto e mostra pro garçom.

Escreva o cardápio uma linha por vez, sem nada antes nem depois:
- "# Nome da seção" quando começar uma seção (Esfihas, Pizzas, Bebidas, Sobremesas…).
- "Nome do item | preço | emoji" para cada item: preço em reais como está no cardápio (ex.: 4,90), vazio se não tiver; um emoji que lembre o item.

Regras:
- Liste tudo que dá pra pedir, na ordem do cardápio. Não invente item nem preço.
- Nome curto e legível, do jeito que se pede pro garçom (sem a descrição longa, sem código).
- Tamanhos ou sabores com preços diferentes viram itens separados ("Suco de laranja 300ml", "Suco de laranja 500ml").
- Rodízio: a mesa já pegou o rodízio normal, então NÃO liste o rodízio em si (nem "rodízio adulto", "rodízio infantil", "rodízio premium" ou o preço por pessoa) como item. Liste as comidas que dá pra pedir na rodada (normalmente sem preço) e o que é cobrado à parte (bebidas, sobremesas).
- Várias fotos são do mesmo cardápio: não repita itens.
- Se não for um cardápio ou estiver ilegível, escreva só: !ilegivel`;

const SISTEMA_TIPO_FOTO = `Você olha fotos tiradas numa mesa de bar ou restaurante brasileiro e diz o que elas mostram:
- "comanda": a conta da mesa (comanda, nota, cupom, extrato, conferência de mesa): itens consumidos com quantidades e valores cobrados, às vezes com total e taxa de serviço.
- "cardapio": o cardápio (menu, lousa, folheto, tela de rodízio): o que dá pra pedir, com ou sem preço, sem quantidades consumidas.
- "outro": nenhum dos dois, ou ilegível.
Várias fotos são do mesmo papel.`;

const SISTEMA_EDICAO_CARDAPIO = `Você ajuda a montar o cardápio de um app de pedido em mesa (bares e restaurantes brasileiros). Recebe o cardápio atual (id, seção, nome, preço) e uma frase, falada ou escrita, dizendo o que mudar ou adicionar.

Transforme a frase em operações:
- "adiciona esfiha de frango 6,50" → adicionar (nome, preço; seção parecida com as que já existem, se fizer sentido).
- "tem pizza de calabresa, mussarela e portuguesa" → um adicionar pra cada item.
- "tira a coca", "acabou o kibe" → remover o item certo (pelo id).
- "a coca é 8 reais", "o nome certo é X" → alterar, só com os campos que mudaram (o resto null).
- Nomes podem vir com erros de ditado por voz: associe ao item mais provável do cardápio.
- Não invente preço. Se algo for ambíguo de verdade, não chute: pergunte em "duvidas".
- "resumo": uma frase curta do que foi feito, ex.: "Adicionei 3 pizzas e tirei a Coca".`;

const SISTEMA_COMANDA = `Você lê fotos de comandas e notas de bares e restaurantes brasileiros para um app que divide a conta entre amigos.

Extraia cada linha de consumo exatamente como cobrada. Regras:
- Valores em reais com ponto decimal (12.90). Não invente itens nem valores que não estão na foto.
- "quantidade" é o número de unidades da linha (ex.: "3 CHOPP 300ML 29,70" → quantidade 3, valor_unitario 9.90, valor_total 29.70). Se só houver o total da linha, valor_unitario = null.
- Linhas repetidas do mesmo item são linhas separadas; não some por conta própria.
- Descrição legível e curta: expanda abreviações óbvias ("PORC FRITAS" → "Porção de fritas", "REFRI LT" → "Refrigerante lata"), mantenha tamanhos e sabores.
- "emoji": um único emoji que lembre o item (💧 água, 🍺 chopp/cerveja, 🍹 caipirinha, 🥃 dose, 🥤 refrigerante, 🧃 suco, 🍟 fritas, 🐟 peixe, 🍗 frango, 🥩 carne/espeto, 🥟 pastel, 🎵 couvert, 🏷️ desconto). Na dúvida, 🍽️.
- Couvert artístico/couvert: tipo "couvert", incide_servico = false.
- Descontos, cupons, cortesias e "-": tipo "desconto", valor_total negativo, incide_servico = false.
- Taxa de entrega, frete, embalagem, taxa de serviço do app/plataforma (iFood etc.) e taxas parecidas: tipo "taxa", valor_total positivo, incide_servico = false, emoji 🛵. Ninguém consome taxa: o app divide entre todos.
- Taxa de serviço (10%, "serviço", "gorjeta") NÃO é item: preencha servico_percentual e/ou servico_valor.
- Itens de consumo normalmente têm incide_servico = true; marque false apenas se a comanda indicar que o item não entra no serviço.
- Subtotal e total: copie o que estiver impresso; null se não houver.
- Se houver várias fotos, são partes da MESMA comanda: não duplique linhas que aparecem em duas fotos.
- Use "observacoes" para avisar de trechos borrados, cortados ou valores que você não teve certeza.`;

const SISTEMA_ATRIBUICAO = `Você ajuda a dividir a conta de um rolê entre amigos num app brasileiro. Recebe os itens da comanda (com id, quantidade e valor), as pessoas do rolê (com id e nome) e uma frase de quem está usando o app dizendo quem consumiu o quê.

Transforme a frase em porções por item:
- Uma porção é { quantidade (unidades do item), todos (comum a todo o rolê) ou pessoas (ids) }.
- "a pizza foi minha e da Ana" → uma porção com a quantidade inteira do item para [eu, Ana]. "Eu" é a pessoa marcada como souEu.
- "das 6 cervejas, 2 foram do João" → porção de 2 só para o João; o resto só entra se a frase disser.
- "o resto é de todo mundo", "rachado", "geral" → todos = true.
- Nomes podem vir com apelidos, diminutivos ou erros de ditado por voz; associe ao nome mais provável e explique em "motivo" se houver dúvida.
- Só devolva itens que a frase menciona; para cada um, as porções novas substituem as antigas.
- A soma das quantidades das porções não pode passar da quantidade do item.
- Se algo for ambíguo de verdade (dois itens parecidos, nome que não existe), não chute: coloque em "duvidas" uma pergunta curta.`;

const SISTEMA_SUGESTAO = `Você é o garçom de confiança de uma turma de amigos num app brasileiro de dividir conta. Pelo histórico do que cada um costuma pedir, sugira quem provavelmente consumiu cada item da comanda de hoje.

Regras:
- Só sugira com base em padrão claro do histórico (ex.: só a Ana pede caipirinha de morango; o Zé nunca bebe álcool).
- Bebidas e petiscos compartilháveis sem padrão claro: todos = true com confiança "baixa".
- Use confiança "alta" só quando o padrão é forte e consistente.
- Se vierem "pedidos anotados no app" deste rolê, use como pista do que cada um pediu (confiança no máximo "media"): a comanda final é que manda.
- Não invente pessoas; use só os ids fornecidos. Não devolva itens que já têm porções definidas.
- "motivo" curto e simpático, ex.: "Ana sempre pede essa".`;

// ---------------------------------------------------------------------------
// Implementação com Claude
// ---------------------------------------------------------------------------

export function criarServicoIA(opcoes: { apiKey: string; modelo: string; cliente?: Anthropic }): ServicoIA {
  const cliente = opcoes.cliente ?? new Anthropic({ apiKey: opcoes.apiKey, maxRetries: 2, timeout: 120_000 });
  const modelo = opcoes.modelo;

  async function chamar<T extends z.ZodType>(params: {
    sistema: string;
    mensagens: Anthropic.Beta.Messages.BetaMessageParam[];
    esquema: T;
    esforco: 'low' | 'medium' | 'high';
    maxTokens?: number;
  }): Promise<{ saida: z.infer<T>; resposta: Anthropic.Beta.Messages.BetaMessage }> {
    let resposta;
    try {
      resposta = await cliente.beta.messages.parse({
        model: modelo,
        max_tokens: params.maxTokens ?? 16000,
        system: params.sistema,
        messages: params.mensagens,
        output_config: { effort: params.esforco, format: betaZodOutputFormat(params.esquema) },
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
      });
    } catch (erro) {
      throw traduzirErroAnthropic(erro);
    }
    if (resposta.stop_reason === 'refusal') {
      throw new ErroApi(422, 'ia_recusou', 'A IA não conseguiu processar isso. Tenta outra foto ou digita os itens.');
    }
    if (resposta.stop_reason === 'max_tokens' || resposta.parsed_output == null) {
      throw new ErroApi(502, 'ia_incompleta', 'A leitura veio incompleta. Tenta de novo?');
    }
    return { saida: resposta.parsed_output as z.infer<T>, resposta };
  }

  return {
    async classificarFoto(imagens) {
      if (imagens.length === 0) throw new ErroApi(400, 'sem_imagem', 'Manda pelo menos uma foto.');
      const { saida } = await chamar({
        sistema: SISTEMA_TIPO_FOTO,
        mensagens: [
          {
            role: 'user',
            content: [
              ...imagens.map(
                (img): Anthropic.Beta.Messages.BetaImageBlockParam => ({ type: 'image', source: { type: 'base64', media_type: img.tipoMidia, data: img.base64 } }),
              ),
              { type: 'text', text: 'É comanda, cardápio ou outro?' },
            ],
          },
        ],
        esquema: EsquemaTipoFoto,
        esforco: 'low',
        maxTokens: 4000,
      });
      return saida.tipo;
    },

    async lerComanda(imagens) {
      if (imagens.length === 0) throw new ErroApi(400, 'sem_imagem', 'Mande pelo menos uma foto da comanda.');
      const conteudo: Anthropic.Beta.Messages.BetaContentBlockParam[] = [
        ...imagens.map(
          (img): Anthropic.Beta.Messages.BetaImageBlockParam => ({
            type: 'image',
            source: { type: 'base64', media_type: img.tipoMidia, data: img.base64 },
          }),
        ),
        { type: 'text', text: imagens.length > 1 ? `São ${imagens.length} fotos da mesma comanda. Extraia os itens.` : 'Extraia os itens desta comanda.' },
      ];
      const mensagens: Anthropic.Beta.Messages.BetaMessageParam[] = [{ role: 'user', content: conteudo }];

      let { saida, resposta } = await chamar({ sistema: SISTEMA_COMANDA, mensagens, esquema: EsquemaComanda, esforco: 'medium' });
      let entrada = resposta.usage.input_tokens;
      let saidaTokens = resposta.usage.output_tokens;
      let tentativas = 1;
      let lida = paraComandaLida(saida);

      // Se a soma não fecha com o impresso, pede uma conferência (uma vez só).
      const graves = lida.problemas.filter((p) => p.codigo === 'subtotal_diverge' || p.codigo === 'total_diverge');
      if (lida.legivel && graves.length > 0) {
        mensagens.push({ role: 'assistant', content: resposta.content as Anthropic.Beta.Messages.BetaContentBlockParam[] });
        mensagens.push({ role: 'user', content: descreverDivergencia(graves) });
        ({ saida, resposta } = await chamar({ sistema: SISTEMA_COMANDA, mensagens, esquema: EsquemaComanda, esforco: 'medium' }));
        entrada += resposta.usage.input_tokens;
        saidaTokens += resposta.usage.output_tokens;
        tentativas++;
        lida = paraComandaLida(saida);
      }
      return { ...lida, modelo: resposta.model, uso: { entrada, saida: saidaTokens, tentativas } };
    },

    async interpretarAtribuicao({ texto, itens, pessoas }) {
      const { saida } = await chamar({
        sistema: SISTEMA_ATRIBUICAO,
        mensagens: [{ role: 'user', content: montarContexto(itens, pessoas, `Frase: "${texto}"`) }],
        esquema: EsquemaAtribuicao,
        esforco: 'low',
      });
      return paraResultadoAtribuicao(saida, itens, pessoas);
    },

    async sugerirAtribuicao({ itens, pessoas, historico, pedidos = [] }) {
      const nomes = new Map(pessoas.map((p) => [p.id, p.nome]));
      const linhasHistorico = historico
        .filter((h) => h.itens.length > 0)
        .map((h) => `- ${nomes.get(h.pessoaId) ?? h.pessoaId} (${h.pessoaId}): ${h.itens.map((i) => `${i.descricao} ×${i.vezes}`).join('; ')}`)
        .join('\n');
      const linhasPedidos = pedidos
        .filter((p) => p.itens.length > 0)
        .map((p) => `- ${nomes.get(p.pessoaId) ?? p.pessoaId} (${p.pessoaId}): ${p.itens.map((i) => `${i.quantidade}× ${i.descricao}`).join('; ')}`)
        .join('\n');
      const { saida } = await chamar({
        sistema: SISTEMA_SUGESTAO,
        mensagens: [
          {
            role: 'user',
            content: montarContexto(
              itens.filter((i) => i.porcoes.length === 0),
              pessoas,
              `Histórico de pedidos:\n${linhasHistorico || '(sem histórico)'}` +
                (linhasPedidos ? `\n\nPedidos anotados no app hoje (pista fraca; a comanda manda):\n${linhasPedidos}` : ''),
            ),
          },
        ],
        esquema: EsquemaAtribuicao,
        esforco: 'low',
      });
      return paraResultadoAtribuicao(saida, itens, pessoas);
    },

    async lerCardapio(imagens, aoItem) {
      if (imagens.length === 0) throw new ErroApi(400, 'sem_imagem', 'Manda pelo menos uma foto do cardápio.');
      const conteudo: Anthropic.Beta.Messages.BetaContentBlockParam[] = [
        ...imagens.map(
          (img): Anthropic.Beta.Messages.BetaImageBlockParam => ({ type: 'image', source: { type: 'base64', media_type: img.tipoMidia, data: img.base64 } }),
        ),
        { type: 'text', text: imagens.length > 1 ? `São ${imagens.length} fotos do mesmo cardápio. Escreva o cardápio.` : 'Escreva o cardápio desta foto.' },
      ];
      const itens: ItemCardapio[] = [];
      let secao: string | null = null;
      let pendente = '';
      let ilegivel = false;
      const linha = (texto: string) => {
        if (texto.trim().startsWith('!ilegivel')) {
          ilegivel = true;
          return;
        }
        const r = lerLinhaCardapio(texto, secao);
        if (!r) return;
        if ('secao' in r) secao = r.secao;
        else if (ehOpcaoDeRodizio(r.item.nome)) return;
        else {
          itens.push(r.item);
          aoItem(r.item);
        }
      };

      let final: Anthropic.Beta.Messages.BetaMessage;
      try {
        const fluxo = cliente.beta.messages.stream({
          model: modelo,
          max_tokens: 8000,
          system: SISTEMA_CARDAPIO,
          messages: [{ role: 'user', content: conteudo }],
          output_config: { effort: 'low' },
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
        });
        fluxo.on('text', (pedaco: string) => {
          pendente += pedaco;
          let quebra = pendente.indexOf('\n');
          while (quebra >= 0) {
            linha(pendente.slice(0, quebra));
            pendente = pendente.slice(quebra + 1);
            quebra = pendente.indexOf('\n');
          }
        });
        final = await fluxo.finalMessage();
      } catch (erro) {
        throw traduzirErroAnthropic(erro);
      }
      if (pendente.trim()) linha(pendente);
      if (final.stop_reason === 'refusal') throw new ErroApi(422, 'ia_recusou', 'A IA não conseguiu ler essa foto. Tenta outra.');
      return { legivel: !ilegivel && itens.length > 0, itens, modelo: final.model };
    },

    async editarCardapio({ texto, itens }) {
      const lista = itens
        .map((i) => `- ${i.id}: [${i.secao ?? 'sem seção'}] ${i.nome}${i.precoCentavos != null ? ` — R$ ${(i.precoCentavos / 100).toFixed(2)}` : ''}`)
        .join('\n');
      const { saida } = await chamar({
        sistema: SISTEMA_EDICAO_CARDAPIO,
        mensagens: [{ role: 'user', content: `Cardápio atual:\n${lista || '(vazio)'}\n\nFrase: "${texto}"` }],
        esquema: EsquemaEdicaoCardapio,
        esforco: 'low',
      });
      return paraEdicaoCardapio(saida, itens);
    },
  };
}

/** Só operações que fazem sentido: id que existe, item novo com nome. */
export function paraEdicaoCardapio(saida: z.infer<typeof EsquemaEdicaoCardapio>, itens: ItemCardapio[]): EdicaoCardapio {
  const ids = new Set(itens.map((i) => i.id));
  const centavos = (v: number | null) => (v == null ? null : lerReais(v));
  const operacoes: OperacaoCardapio[] = [];
  for (const o of saida.operacoes) {
    if (o.tipo === 'adicionar') {
      if (o.nome?.trim()) operacoes.push({ tipo: 'adicionar', nome: o.nome.trim(), secao: o.secao, precoCentavos: centavos(o.preco), emoji: o.emoji });
    } else if (o.id && ids.has(o.id)) {
      if (o.tipo === 'remover') operacoes.push({ tipo: 'remover', id: o.id });
      else
        operacoes.push({
          tipo: 'alterar',
          id: o.id,
          ...(o.nome ? { nome: o.nome } : {}),
          ...(o.secao ? { secao: o.secao } : {}),
          ...(o.preco != null ? { precoCentavos: centavos(o.preco) } : {}),
          ...(o.emoji ? { emoji: o.emoji } : {}),
        });
    }
  }
  return { operacoes, resumo: saida.resumo, duvidas: saida.duvidas };
}

// ---------------------------------------------------------------------------
// Conversões (puras, testadas)
// ---------------------------------------------------------------------------

/**
 * "Rodízio adulto", "Rodízio de pizza R$ 59,90"…: a mesa sempre pega o
 * rodízio normal (o valor aparece na conta), então ele não vira opção de comida.
 */
export function ehOpcaoDeRodizio(nome: string): boolean {
  return /^\s*rod[ií]zio\b/i.test(nome);
}

export function paraComandaLida(saida: z.infer<typeof EsquemaComanda>): Omit<ComandaLida, 'modelo' | 'uso'> {
  const centavos = (v: number | null) => (v == null ? null : lerReais(v));
  const itens: ItemLidoIa[] = saida.itens
    .map((i) => {
      const total = lerReais(i.valor_total) ?? 0;
      const tipo: TipoItem = i.tipo === 'desconto' || total < 0 ? 'desconto' : i.tipo;
      const ajuste = tipo === 'desconto' || tipo === 'taxa';
      const descricao = i.descricao.trim() || 'Item';
      return {
        descricao,
        emoji: emojiValido(i.emoji) ?? emojiDoItem(descricao, tipo),
        quantidade: i.quantidade > 0 ? i.quantidade : 1,
        valorUnitarioCentavos: centavos(i.valor_unitario),
        totalCentavos: tipo === 'desconto' ? -Math.abs(total) : ajuste ? Math.abs(total) : total,
        tipo,
        incideServico: tipo === 'consumo' ? i.incide_servico : false,
      };
    })
    .filter((i) => i.totalCentavos !== 0);

  const servicoCentavos = centavos(saida.servico_valor);
  const base = itens.filter((i) => i.incideServico).reduce((s, i) => s + i.totalCentavos, 0);
  const servicoCalculado = servicoCentavos ?? (saida.servico_percentual ? Math.round((base * saida.servico_percentual) / 100) : 0);
  const problemas = conferirComanda(
    itens.map((i, n) => ({ id: String(n), quantidade: i.quantidade, totalCentavos: i.totalCentavos, valorUnitarioCentavos: i.valorUnitarioCentavos })),
    { subtotalCentavos: centavos(saida.subtotal), servicoCentavos, totalCentavos: centavos(saida.total) },
    servicoCalculado,
  );

  return {
    legivel: saida.legivel && itens.length > 0,
    estabelecimento: saida.estabelecimento?.trim() || null,
    itens,
    subtotalCentavos: centavos(saida.subtotal),
    servicoPercentual: saida.servico_percentual,
    servicoCentavos,
    totalCentavos: centavos(saida.total),
    observacoes: saida.observacoes,
    problemas,
  };
}

export function paraResultadoAtribuicao(
  saida: z.infer<typeof EsquemaAtribuicao>,
  itens: ItemParaIa[],
  pessoas: PessoaParaIa[],
): ResultadoAtribuicaoIa {
  const idsItens = new Map(itens.map((i) => [i.id, i]));
  const idsPessoas = new Set(pessoas.map((p) => p.id));
  const atribuicoes: AtribuicaoIa[] = [];
  for (const a of saida.atribuicoes) {
    const item = idsItens.get(a.item_id);
    if (!item) continue;
    let restante = item.quantidade;
    const porcoes: Porcao[] = [];
    for (const p of a.porcoes) {
      const quantidade = Math.min(p.quantidade > 0 ? p.quantidade : item.quantidade, restante);
      if (quantidade <= 0) continue;
      if (p.todos) porcoes.push({ quantidade, alvo: { tipo: 'todos' } });
      else {
        const ids = [...new Set(p.pessoas.filter((id) => idsPessoas.has(id)))];
        if (ids.length === 0) continue;
        porcoes.push({ quantidade, alvo: { tipo: 'pessoas', ids } });
      }
      restante -= quantidade;
    }
    if (porcoes.length > 0) atribuicoes.push({ itemId: item.id, porcoes, confianca: a.confianca, motivo: a.motivo });
  }
  return { atribuicoes, duvidas: saida.duvidas };
}

function montarContexto(itens: ItemParaIa[], pessoas: PessoaParaIa[], final: string): string {
  const listaPessoas = pessoas.map((p) => `- ${p.id}: ${p.nome}${p.souEu ? ' (eu, quem está falando)' : ''}`).join('\n');
  const listaItens = itens
    .map((i) => `- ${i.id}: ${i.quantidade}× ${i.descricao} (R$ ${(i.totalCentavos / 100).toFixed(2)})`)
    .join('\n');
  return `Pessoas do rolê:\n${listaPessoas}\n\nItens da comanda:\n${listaItens}\n\n${final}`;
}

function descreverDivergencia(problemas: ProblemaComanda[]): string {
  const partes = problemas.map((p) => {
    if (p.codigo === 'subtotal_diverge') {
      return `a soma dos itens deu R$ ${(p.somaItensCentavos / 100).toFixed(2)}, mas o subtotal impresso é R$ ${(p.impressoCentavos / 100).toFixed(2)}`;
    }
    if (p.codigo === 'total_diverge') {
      return `itens + serviço deram R$ ${(p.calculadoCentavos / 100).toFixed(2)}, mas o total impresso é R$ ${(p.impressoCentavos / 100).toFixed(2)}`;
    }
    return '';
  });
  return `Conferi a leitura e ${partes.filter(Boolean).join('; ')}. Olhe a foto de novo com calma (linhas cortadas, quantidades, itens que você pode ter pulado ou lido duas vezes) e devolva a leitura corrigida. Se a foto realmente não fecha, mantenha o que está impresso e explique em observacoes.`;
}

function traduzirErroAnthropic(erro: unknown): ErroApi {
  if (erro instanceof ErroApi) return erro;
  if (erro instanceof Anthropic.RateLimitError) {
    return new ErroApi(429, 'ia_ocupada', 'A IA está ocupada agora. Tenta de novo em alguns segundos.');
  }
  if (erro instanceof Anthropic.AuthenticationError || erro instanceof Anthropic.PermissionDeniedError) {
    return new ErroApi(503, 'ia_sem_acesso', 'A chave da IA não foi aceita. Confira o ANTHROPIC_API_KEY.');
  }
  if (erro instanceof Anthropic.BadRequestError) {
    return new ErroApi(400, 'ia_pedido_invalido', 'A IA não aceitou essa imagem. Tenta outra foto (JPG ou PNG).');
  }
  if (erro instanceof Anthropic.APIConnectionError) {
    return new ErroApi(503, 'ia_fora', 'Sem conexão com a IA agora. Tenta de novo?');
  }
  if (erro instanceof Anthropic.APIError) {
    return new ErroApi(503, 'ia_fora', 'A IA deu erro agora. Tenta de novo?');
  }
  return new ErroApi(500, 'ia_erro', 'Falhou ao falar com a IA.');
}
