import { emojiDoItem, emojiValido } from '../comanda/emoji';
import { lerReais, type Centavos } from '../dinheiro/centavos';

/**
 * Fazer o pedido da mesa: o cardápio lido da foto (ou falado), as rodadas
 * e o pedido que vai pro garçom. Tudo puro aqui; a API só guarda.
 */

export interface ItemCardapio {
  id: string;
  nome: string;
  secao: string | null;
  precoCentavos: Centavos | null;
  emoji: string;
}

/** O que cada pessoa escolheu numa rodada: itemId → quantidade. */
export type EscolhasRodada = Record<string, Record<string, number>>;

export interface LinhaPedido {
  itemId: string;
  nome: string;
  secao: string | null;
  emoji: string;
  quantidade: number;
  precoCentavos: Centavos | null;
  /** membroId → quantidade */
  pessoas: Record<string, number>;
}

/** Id curto e estável o bastante pra um cardápio (não precisa ser global). */
export function idItemCardapio(): string {
  return Math.random().toString(36).slice(2, 10);
}

const chave = (nome: string) =>
  nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/**
 * A IA escreve o cardápio uma linha por vez (pra aparecer ao vivo na tela):
 *   "# Esfihas"                     → muda a seção
 *   "Esfiha de carne | 4,90 | 🥟"   → um item (preço e emoji opcionais)
 * Devolve o item, a nova seção, ou null pra linha que não serve.
 */
export function lerLinhaCardapio(linha: string, secaoAtual: string | null): { secao: string } | { item: ItemCardapio } | null {
  const t = linha.trim().replace(/^[-*•]\s*/, '');
  if (!t) return null;
  if (t.startsWith('#')) {
    const secao = t.replace(/^#+\s*/, '').trim();
    return secao ? { secao } : null;
  }
  const [nomeBruto = '', precoBruto = '', emojiBruto = ''] = t.split('|').map((p) => p.trim());
  const nome = nomeBruto.replace(/\s+/g, ' ').slice(0, 80);
  if (nome.length < 2) return null;
  const preco = precoBruto ? lerReais(precoBruto) : null;
  return {
    item: {
      id: idItemCardapio(),
      nome,
      secao: secaoAtual,
      precoCentavos: preco != null && preco > 0 ? preco : null,
      emoji: emojiValido(emojiBruto) ?? emojiDoItem(nome),
    },
  };
}

/** Mais fotos do mesmo cardápio: junta sem repetir o que já tem (pelo nome). */
export function juntarCardapios(atual: ItemCardapio[], novos: ItemCardapio[]): ItemCardapio[] {
  const vistos = new Set(atual.map((i) => chave(i.nome)));
  const saida = [...atual];
  for (const i of novos) {
    const k = chave(i.nome);
    if (vistos.has(k)) continue;
    vistos.add(k);
    saida.push(i);
  }
  return saida;
}

export type OperacaoCardapio =
  | { tipo: 'adicionar'; nome: string; secao?: string | null; precoCentavos?: Centavos | null; emoji?: string | null }
  | { tipo: 'remover'; id: string }
  | { tipo: 'alterar'; id: string; nome?: string; secao?: string | null; precoCentavos?: Centavos | null; emoji?: string | null };

/** Aplica o que a pessoa pediu (por voz ou na mão) ao cardápio. */
export function aplicarOperacoesCardapio(itens: ItemCardapio[], ops: OperacaoCardapio[]): ItemCardapio[] {
  let lista = [...itens];
  for (const op of ops) {
    if (op.tipo === 'remover') {
      lista = lista.filter((i) => i.id !== op.id);
    } else if (op.tipo === 'alterar') {
      lista = lista.map((i) => {
        if (i.id !== op.id) return i;
        const nome = op.nome?.trim() || i.nome;
        return {
          ...i,
          nome,
          secao: op.secao !== undefined ? op.secao : i.secao,
          precoCentavos: op.precoCentavos !== undefined ? op.precoCentavos : i.precoCentavos,
          emoji: emojiValido(op.emoji) ?? (op.nome ? emojiDoItem(nome) : i.emoji),
        };
      });
    } else {
      const nome = op.nome.trim();
      if (!nome) continue;
      lista = juntarCardapios(lista, [
        { id: idItemCardapio(), nome, secao: op.secao ?? null, precoCentavos: op.precoCentavos ?? null, emoji: emojiValido(op.emoji) ?? emojiDoItem(nome) },
      ]);
    }
  }
  return lista;
}

/** Seções na ordem em que aparecem no cardápio ("" = sem seção). */
export function secoesDoCardapio(itens: ItemCardapio[]): { secao: string | null; itens: ItemCardapio[] }[] {
  const grupos = new Map<string, { secao: string | null; itens: ItemCardapio[] }>();
  for (const i of itens) {
    const k = i.secao ?? '';
    if (!grupos.has(k)) grupos.set(k, { secao: i.secao, itens: [] });
    grupos.get(k)!.itens.push(i);
  }
  return [...grupos.values()];
}

/**
 * O pedido da mesa numa rodada: soma o que cada um escolheu, na ordem do
 * cardápio (o garçom acha mais fácil). Item que saiu do cardápio vira "?".
 */
export function pedidoDaRodada(itens: ItemCardapio[], escolhas: EscolhasRodada): LinhaPedido[] {
  const porId = new Map(itens.map((i, n) => [i.id, { item: i, ordem: n }]));
  const linhas = new Map<string, LinhaPedido & { ordem: number }>();
  for (const [membroId, deles] of Object.entries(escolhas)) {
    for (const [itemId, qtd] of Object.entries(deles)) {
      if (!(qtd > 0)) continue;
      const achado = porId.get(itemId);
      const linha =
        linhas.get(itemId) ??
        ({
          itemId,
          nome: achado?.item.nome ?? '?',
          secao: achado?.item.secao ?? null,
          emoji: achado?.item.emoji ?? '🍽️',
          precoCentavos: achado?.item.precoCentavos ?? null,
          quantidade: 0,
          pessoas: {},
          ordem: achado?.ordem ?? Number.MAX_SAFE_INTEGER,
        } satisfies LinhaPedido & { ordem: number });
      linha.quantidade += qtd;
      linha.pessoas[membroId] = (linha.pessoas[membroId] ?? 0) + qtd;
      linhas.set(itemId, linha);
    }
  }
  return [...linhas.values()].sort((a, b) => a.ordem - b.ordem).map(({ ordem: _ordem, ...l }) => l);
}

/** Total em dinheiro da rodada, só se todo item pedido tem preço (rodízio costuma não ter). */
export function totalDoPedido(linhas: LinhaPedido[]): Centavos | null {
  if (linhas.length === 0 || linhas.some((l) => l.precoCentavos == null)) return null;
  return linhas.reduce((s, l) => s + l.precoCentavos! * l.quantidade, 0);
}
