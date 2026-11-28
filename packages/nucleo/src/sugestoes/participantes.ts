import type { IdMembro } from '../divisao/tipos';

export interface RoleHistorico {
  /** ISO 8601. */
  data: string;
  participantes: IdMembro[];
}

export interface SugestaoParticipante {
  membroId: IdMembro;
  /** 0..1 — chance estimada de estar no rolê. */
  pontuacao: number;
  /** Já vem marcado na tela de novo rolê. */
  marcado: boolean;
}

/**
 * Quem provavelmente está no rolê de hoje. Cada rolê passado "vota" nos
 * participantes com um peso que decai com o tempo (meia-vida de 30 dias) e
 * dobra quando foi no mesmo dia da semana — a quinta do bar é sempre a
 * mesma galera. Quem criou o rolê sempre vem marcado.
 */
export function sugerirParticipantes(entrada: {
  membros: IdMembro[];
  historico: RoleHistorico[];
  agora: Date;
  criadorId?: IdMembro | null;
  /** A partir de que pontuação já vem marcado. */
  limiar?: number;
}): SugestaoParticipante[] {
  const { membros, historico, agora, criadorId } = entrada;
  const limiar = entrada.limiar ?? 0.5;
  const diaHoje = diaSemanaSP(agora);
  const votos = new Map<IdMembro, number>(membros.map((m) => [m, 0]));
  let pesoTotal = 0;

  for (const role of historico) {
    const data = new Date(role.data);
    const dias = Math.max(0, (agora.getTime() - data.getTime()) / 86_400_000);
    let peso = Math.pow(0.5, dias / 30);
    if (diaSemanaSP(data) === diaHoje) peso *= 2;
    pesoTotal += peso;
    for (const id of new Set(role.participantes)) {
      if (votos.has(id)) votos.set(id, votos.get(id)! + peso);
    }
  }

  const sugestoes = membros.map((membroId) => {
    const pontuacao = membroId === criadorId ? 1 : pesoTotal > 0 ? votos.get(membroId)! / pesoTotal : 0;
    return { membroId, pontuacao, marcado: membroId === criadorId || pontuacao >= limiar };
  });

  // Sem histórico nenhum: grupo novo, marca todo mundo (é mais rápido tirar do que pôr).
  if (historico.length === 0) for (const s of sugestoes) s.marcado = true;

  return sugestoes.sort((a, b) => b.pontuacao - a.pontuacao);
}

function diaSemanaSP(data: Date): number {
  const nome = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', weekday: 'short' }).format(data);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(nome);
}
