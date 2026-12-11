import type { Centavos } from '../dinheiro/centavos';
import type { Fracao } from '../dinheiro/fracao';

export type IdMembro = string;

/**
 * Para quem vai uma porção de um item.
 * - `todos`: todos os participantes do rolê (comum ao grupo). Se alguém é
 *   removido do rolê depois, a porção se ajusta sozinha.
 * - `pessoas`: divide igual entre essas pessoas.
 */
export type Alvo = { tipo: 'todos' } | { tipo: 'pessoas'; ids: IdMembro[] };

/**
 * Uma fatia de um item, medida em unidades do item.
 * "6 chopes: 2 do João, 3 da Maria e 1 de todos" = três porções.
 * "1 pizza dividida entre Ana e Bia" = uma porção de 1 unidade para as duas.
 */
export interface Porcao {
  quantidade: number;
  alvo: Alvo;
}

/**
 * - `consumo`/`couvert`: entram na lista e cada um diz de quem é.
 * - `desconto` (cupom, cortesia) e `taxa` (entrega, embalagem, taxa do app):
 *   são AJUSTES da conta. Dá pra editar, mas ninguém "consome": vão sempre
 *   divididos no proporcional ao consumo (ou igual, se o rolê pedir).
 */
export type TipoItem = 'consumo' | 'couvert' | 'desconto' | 'taxa';

/** Desconto e taxa não são de ninguém: entram na conta de todos pela regra do rolê. */
export function ehAjuste(tipo: TipoItem): boolean {
  return tipo === 'desconto' || tipo === 'taxa';
}

export interface ItemConta {
  id: string;
  descricao: string;
  /** Unidades na comanda (pode ser decimal: 0,5 kg). */
  quantidade: number;
  /** Valor total da linha, em centavos. Negativo para descontos. */
  totalCentavos: Centavos;
  tipo: TipoItem;
  /** Se a taxa de serviço incide sobre o item. Padrão: só em `consumo`. */
  incideServico?: boolean;
  porcoes: Porcao[];
}

export type ModoServico = 'proporcional' | 'igual' | 'nenhum';

export interface ConfigServico {
  modo: ModoServico;
  /** Percentual sobre a base (10 = 10%). Ignorado se houver valor fixo. */
  percentual: number;
  /**
   * Valor impresso na comanda, quando a casa cobra algo diferente do
   * percentual exato. Tem prioridade sobre o percentual.
   */
  valorFixoCentavos?: Centavos | null;
  /**
   * Quem não quer pagar serviço. A parte dessas pessoas sai da conta (a casa
   * cobra menos serviço); os outros continuam pagando o mesmo de antes.
   */
  semServico?: IdMembro[];
}

export interface ConfigDivisao {
  servico: ConfigServico;
  /**
   * O que fazer com unidades que ninguém assumiu:
   * - `pendente`: ficam fora da conta de todo mundo e aparecem como pendência
   *   (o fechamento exige resolver);
   * - `todos`: viram comuns automaticamente.
   */
  sobra: 'pendente' | 'todos';
  /** Como descontos e cupons são divididos (proporcional ao consumo é o padrão). */
  descontos: 'proporcional' | 'igual';
  /** Como taxas (entrega, embalagem, taxa do app) são divididas. Padrão: proporcional. */
  taxas?: 'proporcional' | 'igual';
}

export const CONFIG_DIVISAO_PADRAO: ConfigDivisao = {
  servico: { modo: 'proporcional', percentual: 10, valorFixoCentavos: null },
  sobra: 'pendente',
  descontos: 'proporcional',
  taxas: 'proporcional',
};

export interface EntradaDivisao {
  /** Participantes do rolê, na ordem de desempate do arredondamento. */
  participantes: IdMembro[];
  itens: ItemConta[];
  config: ConfigDivisao;
}

/** Uma linha do extrato de alguém: "1/3 de Porção de fritas". */
export interface LinhaParte {
  itemId: string;
  descricao: string;
  tipo: TipoItem;
  /** Unidades do item atribuídas a esta pessoa (ex.: 2/3 de 1 pizza). */
  unidades: Fracao;
  /** Fração do item inteiro que coube à pessoa (0..1). */
  fracaoDoItem: Fracao;
  valorExato: Fracao;
  /** Com quantas pessoas a porção foi dividida (1 = só dela). */
  dividiuCom: number;
}

export interface ParteMembro {
  membroId: IdMembro;
  linhas: LinhaParte[];
  /** Consumo + couvert, sem serviço, descontos nem taxas. */
  consumoCentavos: Centavos;
  servicoCentavos: Centavos;
  descontoCentavos: Centavos;
  /** Taxa de entrega, embalagem… (positiva). */
  taxaCentavos: Centavos;
  totalCentavos: Centavos;
  /** Valores exatos antes de arredondar (para auditoria e testes). */
  totalExato: Fracao;
}

export type CodigoAviso =
  | 'porcao_excedente'
  | 'pessoa_fora_do_role'
  | 'quantidade_invalida'
  | 'item_sem_valor'
  | 'sem_participantes';

export interface Aviso {
  codigo: CodigoAviso;
  itemId?: string;
  mensagem: string;
}

export interface PendenciaItem {
  itemId: string;
  descricao: string;
  /** Unidades ainda sem dono. */
  unidadesLivres: Fracao;
  valorExato: Fracao;
}

export interface ResultadoDivisao {
  partes: ParteMembro[];
  /** Soma de todos os itens + serviço (o que a casa cobra). */
  totalContaCentavos: Centavos;
  /** Soma do que foi distribuído entre as pessoas. */
  totalDistribuidoCentavos: Centavos;
  /** Serviço que entra na conta (já sem a parte de quem não paga serviço). */
  servicoTotalCentavos: Centavos;
  /** Parte do serviço que saiu da conta porque alguém não quis pagar. */
  servicoDispensadoCentavos: Centavos;
  pendenteCentavos: Centavos;
  pendencias: PendenciaItem[];
  avisos: Aviso[];
  /** True quando não há pendência: dá para fechar a conta. */
  fechado: boolean;
}
