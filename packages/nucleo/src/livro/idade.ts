import type { Centavos } from '../dinheiro/centavos';
import type { IdMembro } from '../divisao/tipos';
import { efeito, lancamentosVigentes } from './saldos';
import type { Lancamento } from './tipos';

export interface DividaAberta {
  lancamentoId: string;
  criadoEm: string;
  roleId: string | null;
  /** Quanto desse lançamento ainda não foi pago. */
  restanteCentavos: Centavos;
}

/**
 * Quais dívidas de um par ainda estão em aberto, assumindo que pagamentos
 * quitam primeiro as mais antigas (PEPS/FIFO). É o que permite dizer
 * "isso é do rolê de 12/10" e aplicar a regra de cobrar após N dias.
 */
export function dividasAbertas(lancamentos: readonly Lancamento[], devedorId: IdMembro, credorId: IdMembro): DividaAberta[] {
  const doPar = lancamentosVigentes(lancamentos)
    .filter((l) => l.devedorId === devedorId && l.credorId === credorId)
    .sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));

  const fila: DividaAberta[] = [];
  let credito = 0;
  for (const l of doPar) {
    const e = efeito(l);
    if (e > 0) {
      let restante = e;
      if (credito > 0) {
        const usa = Math.min(credito, restante);
        credito -= usa;
        restante -= usa;
      }
      if (restante > 0) fila.push({ lancamentoId: l.id, criadoEm: l.criadoEm, roleId: l.roleId ?? null, restanteCentavos: restante });
    } else if (e < 0) {
      let abater = -e;
      while (abater > 0 && fila.length > 0) {
        const primeira = fila[0]!;
        const usa = Math.min(abater, primeira.restanteCentavos);
        primeira.restanteCentavos -= usa;
        abater -= usa;
        if (primeira.restanteCentavos === 0) fila.shift();
      }
      credito += abater;
    }
  }
  return fila;
}

/** Idade em dias da dívida aberta mais antiga do par (null se não há). */
export function idadeDaDividaMaisAntiga(
  lancamentos: readonly Lancamento[],
  devedorId: IdMembro,
  credorId: IdMembro,
  agora: Date,
): number | null {
  const abertas = dividasAbertas(lancamentos, devedorId, credorId);
  if (abertas.length === 0) return null;
  return diasEntre(new Date(abertas[0]!.criadoEm), agora);
}

export function diasEntre(de: Date, ate: Date): number {
  return Math.floor((ate.getTime() - de.getTime()) / 86_400_000);
}
