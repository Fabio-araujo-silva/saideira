import type { Centavos } from '../dinheiro/centavos';
import type { IdMembro } from '../divisao/tipos';
import { chavePar, separarPar, type ChavePar, type Lancamento } from './tipos';

/** Ids estornados + os próprios estornos: ambos somem das contas. */
export function lancamentosVigentes(lancamentos: readonly Lancamento[]): Lancamento[] {
  const anulados = new Set<string>();
  for (const l of lancamentos) {
    if (l.tipo === 'estorno' && l.estornaId) {
      anulados.add(l.estornaId);
      anulados.add(l.id);
    }
  }
  return lancamentos.filter((l) => !anulados.has(l.id) && l.tipo !== 'estorno');
}

/** Quanto o lançamento soma no saldo "devedor deve ao credor". */
export function efeito(l: Lancamento): Centavos {
  switch (l.tipo) {
    case 'consumo':
      return l.valorCentavos;
    case 'pagamento':
    case 'compensacao':
    case 'perdao':
      return -l.valorCentavos;
    case 'ajuste':
    case 'simplificacao':
      return l.valorCentavos;
    case 'estorno':
      return 0;
  }
}

/**
 * Saldo de cada par direcionado (devedor → credor). Pode ficar negativo:
 * pagou a mais, e o excedente é crédito do devedor com aquele credor.
 * Pares zerados são omitidos.
 */
export function saldosDirecionados(lancamentos: readonly Lancamento[]): Map<ChavePar, Centavos> {
  const saldos = new Map<ChavePar, Centavos>();
  for (const l of lancamentosVigentes(lancamentos)) {
    if (l.devedorId === l.credorId) continue;
    const k = chavePar(l.devedorId, l.credorId);
    saldos.set(k, (saldos.get(k) ?? 0) + efeito(l));
  }
  for (const [k, v] of saldos) if (v === 0) saldos.delete(k);
  return saldos;
}

/** Quanto `devedor` deve a `credor` (só nessa direção). */
export function saldoDirecionado(lancamentos: readonly Lancamento[], devedorId: IdMembro, credorId: IdMembro): Centavos {
  let s = 0;
  for (const l of lancamentosVigentes(lancamentos)) {
    if (l.devedorId === devedorId && l.credorId === credorId) s += efeito(l);
  }
  return s;
}

export interface SaldoEntreDois {
  /** a deve a b (direção a→b, pode ser negativo = crédito). */
  aDeveB: Centavos;
  bDeveA: Centavos;
  /** Positivo: a deve a b no líquido. Negativo: b deve a a. */
  liquido: Centavos;
}

export function saldoEntre(lancamentos: readonly Lancamento[], a: IdMembro, b: IdMembro): SaldoEntreDois {
  const aDeveB = saldoDirecionado(lancamentos, a, b);
  const bDeveA = saldoDirecionado(lancamentos, b, a);
  return { aDeveB, bDeveA, liquido: aDeveB - bDeveA };
}

/**
 * Posição líquida de cada membro no grupo: positivo = tem a receber,
 * negativo = tem a pagar. A soma de todas as posições é sempre zero.
 */
export function posicoesLiquidas(lancamentos: readonly Lancamento[]): Map<IdMembro, Centavos> {
  const pos = new Map<IdMembro, Centavos>();
  for (const [k, v] of saldosDirecionados(lancamentos)) {
    const { devedorId, credorId } = separarPar(k);
    pos.set(devedorId, (pos.get(devedorId) ?? 0) - v);
    pos.set(credorId, (pos.get(credorId) ?? 0) + v);
  }
  return pos;
}

export interface ResumoMembro {
  membroId: IdMembro;
  /** Para quem eu devo (só valores positivos, direção eu → ele). */
  devo: { credorId: IdMembro; valorCentavos: Centavos }[];
  /** Quem me deve (direção ele → eu). */
  meDevem: { devedorId: IdMembro; valorCentavos: Centavos }[];
  totalDevo: Centavos;
  totalMeDevem: Centavos;
  liquido: Centavos;
}

/**
 * Visão "do meu ponto de vista". Por padrão mostra as direções separadas
 * (sem compensar automaticamente), porque compensar é decisão do usuário.
 */
export function resumoDoMembro(lancamentos: readonly Lancamento[], membroId: IdMembro): ResumoMembro {
  const devo: ResumoMembro['devo'] = [];
  const meDevem: ResumoMembro['meDevem'] = [];
  for (const [k, v] of saldosDirecionados(lancamentos)) {
    const { devedorId, credorId } = separarPar(k);
    if (devedorId === membroId) {
      if (v > 0) devo.push({ credorId, valorCentavos: v });
      else meDevem.push({ devedorId: credorId, valorCentavos: -v });
    } else if (credorId === membroId) {
      if (v > 0) meDevem.push({ devedorId, valorCentavos: v });
      else devo.push({ credorId: devedorId, valorCentavos: -v });
    }
  }
  devo.sort((a, b) => b.valorCentavos - a.valorCentavos);
  meDevem.sort((a, b) => b.valorCentavos - a.valorCentavos);
  const totalDevo = devo.reduce((s, d) => s + d.valorCentavos, 0);
  const totalMeDevem = meDevem.reduce((s, d) => s + d.valorCentavos, 0);
  return { membroId, devo, meDevem, totalDevo, totalMeDevem, liquido: totalMeDevem - totalDevo };
}
