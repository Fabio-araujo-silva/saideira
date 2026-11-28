import { describe, expect, it } from 'vitest';
import { sugerirParticipantes } from './participantes';

// 26/11/2026 é quinta-feira
const quinta = (dia: number) => `2026-11-${String(dia).padStart(2, '0')}T23:00:00-03:00`;

describe('sugerirParticipantes', () => {
  const membros = ['eu', 'joao', 'maria', 'ze', 'tia'];

  it('grupo sem histórico marca todo mundo', () => {
    const s = sugerirParticipantes({ membros, historico: [], agora: new Date(quinta(26)) });
    expect(s.every((x) => x.marcado)).toBe(true);
  });

  it('a galera de sempre vem marcada e quem nunca vai não', () => {
    const historico = [
      { data: quinta(19), participantes: ['eu', 'joao', 'maria'] },
      { data: quinta(12), participantes: ['eu', 'joao', 'maria', 'ze'] },
      { data: quinta(5), participantes: ['eu', 'joao'] },
    ];
    const s = sugerirParticipantes({ membros, historico, agora: new Date(quinta(26)), criadorId: 'eu' });
    const marcados = s.filter((x) => x.marcado).map((x) => x.membroId);
    expect(marcados).toEqual(['eu', 'joao', 'maria']);
    expect(s.find((x) => x.membroId === 'tia')!.pontuacao).toBe(0);
  });

  it('o mesmo dia da semana pesa mais', () => {
    const historico = [
      { data: quinta(19), participantes: ['eu', 'ze'] }, // quinta
      { data: '2026-11-21T23:00:00-03:00', participantes: ['eu', 'tia'] }, // sábado, mais recente
    ];
    const s = sugerirParticipantes({ membros, historico, agora: new Date(quinta(26)) });
    const ze = s.find((x) => x.membroId === 'ze')!.pontuacao;
    const tia = s.find((x) => x.membroId === 'tia')!.pontuacao;
    expect(ze).toBeGreaterThan(tia);
  });

  it('o criador sempre vem marcado', () => {
    const s = sugerirParticipantes({ membros, historico: [{ data: quinta(19), participantes: ['joao'] }], agora: new Date(quinta(26)), criadorId: 'tia' });
    expect(s.find((x) => x.membroId === 'tia')!.marcado).toBe(true);
  });
});
