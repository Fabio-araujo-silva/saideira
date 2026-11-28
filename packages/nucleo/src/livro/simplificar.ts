import type { Centavos } from '../dinheiro/centavos';
import type { IdMembro } from '../divisao/tipos';
import { posicoesLiquidas, saldosDirecionados } from './saldos';
import { separarPar, type Lancamento } from './tipos';

export interface Transferencia {
  devedorId: IdMembro;
  credorId: IdMembro;
  valorCentavos: Centavos;
}

export interface PlanoSimplificacao {
  /** Pares com saldo hoje (o que deixa de existir se aplicar). */
  antes: Transferencia[];
  /** Quem paga quem depois de simplificar. */
  depois: Transferencia[];
  /** Lançamentos de `simplificacao` que zeram o "antes" e criam o "depois". */
  lancamentos: Omit<Lancamento, 'id' | 'criadoEm'>[];
  economizaTransferencias: number;
}

/**
 * Simplificar dívidas do grupo: preserva a posição líquida de cada um e
 * reduz o número de Pix necessários (A deve B, B deve C ⇒ A paga C).
 *
 * Guloso maior-devedor × maior-credor: gera no máximo n−1 transferências.
 * Não é aplicado sozinho — o app propõe e alguém confirma.
 */
export function planejarSimplificacao(lancamentos: readonly Lancamento[]): PlanoSimplificacao {
  const antes: Transferencia[] = [];
  for (const [k, v] of saldosDirecionados(lancamentos)) {
    const { devedorId, credorId } = separarPar(k);
    if (v > 0) antes.push({ devedorId, credorId, valorCentavos: v });
    else antes.push({ devedorId: credorId, credorId: devedorId, valorCentavos: -v });
  }

  const posicoes = posicoesLiquidas(lancamentos);
  const devedores = [...posicoes].filter(([, v]) => v < 0).map(([id, v]) => ({ id, falta: -v }));
  const credores = [...posicoes].filter(([, v]) => v > 0).map(([id, v]) => ({ id, falta: v }));
  const ordenar = (lista: { id: string; falta: number }[]) =>
    lista.sort((a, b) => b.falta - a.falta || a.id.localeCompare(b.id));

  const depois: Transferencia[] = [];
  ordenar(devedores);
  ordenar(credores);
  while (devedores.length > 0 && credores.length > 0) {
    const d = devedores[0]!;
    const c = credores[0]!;
    const valor = Math.min(d.falta, c.falta);
    depois.push({ devedorId: d.id, credorId: c.id, valorCentavos: valor });
    d.falta -= valor;
    c.falta -= valor;
    if (d.falta === 0) devedores.shift();
    if (c.falta === 0) credores.shift();
    ordenar(devedores);
    ordenar(credores);
  }

  const lancs: PlanoSimplificacao['lancamentos'] = [];
  for (const [k, v] of saldosDirecionados(lancamentos)) {
    const { devedorId, credorId } = separarPar(k);
    lancs.push({
      tipo: 'simplificacao',
      devedorId,
      credorId,
      valorCentavos: -v,
      descricao: 'Simplificação de dívidas do grupo',
    });
  }
  for (const t of depois) {
    lancs.push({
      tipo: 'simplificacao',
      devedorId: t.devedorId,
      credorId: t.credorId,
      valorCentavos: t.valorCentavos,
      descricao: 'Simplificação de dívidas do grupo',
    });
  }

  return { antes, depois, lancamentos: lancs, economizaTransferencias: antes.length - depois.length };
}
