import type { Centavos } from '../dinheiro/centavos';
import type { IdMembro } from '../divisao/tipos';

/**
 * Tipos de lançamento no livro de dívidas. O livro é só de inclusão:
 * nada se apaga, corrige-se com um estorno.
 *
 * Efeito no saldo "devedor deve ao credor":
 * - consumo       +valor  (parte do rolê que alguém pagou por você)
 * - pagamento     −valor  (Pix, dinheiro, transferência…)
 * - compensacao   −valor  (abatido porque o credor também devia ao devedor)
 * - perdao        −valor  ("deixa, essa é por minha conta")
 * - ajuste        ±valor  (correção manual com motivo; o sinal vai no valor)
 * - simplificacao ±valor  (redistribuição aceita em "simplificar dívidas")
 * - estorno       anula por completo o lançamento indicado em `estornaId`
 */
export type TipoLancamento =
  | 'consumo'
  | 'pagamento'
  | 'compensacao'
  | 'perdao'
  | 'ajuste'
  | 'simplificacao'
  | 'estorno';

export interface Lancamento {
  id: string;
  tipo: TipoLancamento;
  devedorId: IdMembro;
  credorId: IdMembro;
  /** Sempre positivo, exceto em `ajuste` e `simplificacao`, que levam sinal. */
  valorCentavos: Centavos;
  /** ISO 8601. */
  criadoEm: string;
  roleId?: string | null;
  cobrancaId?: string | null;
  estornaId?: string | null;
  descricao?: string | null;
}

export type ChavePar = `${IdMembro}→${IdMembro}`;

export function chavePar(devedorId: IdMembro, credorId: IdMembro): ChavePar {
  return `${devedorId}→${credorId}`;
}

export function separarPar(chave: ChavePar): { devedorId: IdMembro; credorId: IdMembro } {
  const [devedorId, credorId] = chave.split('→') as [string, string];
  return { devedorId, credorId };
}
