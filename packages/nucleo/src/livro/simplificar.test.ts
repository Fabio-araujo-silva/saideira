import { describe, expect, it } from 'vitest';
import { posicoesLiquidas, saldosDirecionados } from './saldos';
import { planejarSimplificacao } from './simplificar';
import type { Lancamento } from './tipos';

let n = 0;
const consumo = (devedorId: string, credorId: string, valorCentavos: number): Lancamento => ({
  id: `l${++n}`,
  tipo: 'consumo',
  devedorId,
  credorId,
  valorCentavos,
  criadoEm: '2026-11-01T00:00:00Z',
});

describe('planejarSimplificacao', () => {
  it('A→B e B→C vira A→C', () => {
    const plano = planejarSimplificacao([consumo('a', 'b', 1000), consumo('b', 'c', 1000)]);
    expect(plano.depois).toEqual([{ devedorId: 'a', credorId: 'c', valorCentavos: 1000 }]);
    expect(plano.economizaTransferencias).toBe(1);
  });

  it('aplicar os lançamentos preserva as posições e deixa só o "depois"', () => {
    const livro = [
      consumo('a', 'b', 1200),
      consumo('b', 'c', 800),
      consumo('c', 'a', 300),
      consumo('d', 'b', 500),
      consumo('a', 'd', 100),
    ];
    const plano = planejarSimplificacao(livro);
    const aplicado = [
      ...livro,
      ...plano.lancamentos.map((l, i) => ({ ...l, id: `s${i}`, criadoEm: '2026-11-02T00:00:00Z' })),
    ];
    expect(posicoesLiquidas(aplicado)).toEqual(posicoesLiquidas(livro));
    const saldos = [...saldosDirecionados(aplicado).values()].filter((v) => v !== 0);
    expect(saldos).toHaveLength(plano.depois.length);
    expect(plano.depois.length).toBeLessThanOrEqual(3);
  });

  it('grupo quitado não tem nada a simplificar', () => {
    const plano = planejarSimplificacao([]);
    expect(plano.depois).toEqual([]);
    expect(plano.lancamentos).toEqual([]);
  });
});
