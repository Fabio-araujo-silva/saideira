import { describe, expect, it } from 'vitest';
import { dividasAbertas, idadeDaDividaMaisAntiga } from './idade';
import { posicoesLiquidas, resumoDoMembro, saldoDirecionado, saldoEntre, saldosDirecionados } from './saldos';
import type { Lancamento, TipoLancamento } from './tipos';

let n = 0;
function l(tipo: TipoLancamento, devedorId: string, credorId: string, valorCentavos: number, criadoEm = '2026-11-01T22:00:00Z', extra: Partial<Lancamento> = {}): Lancamento {
  return { id: `l${++n}`, tipo, devedorId, credorId, valorCentavos, criadoEm, ...extra };
}

describe('saldos', () => {
  it('consumo menos pagamento', () => {
    const livro = [l('consumo', 'joao', 'eu', 5000), l('pagamento', 'joao', 'eu', 2000)];
    expect(saldoDirecionado(livro, 'joao', 'eu')).toBe(3000);
  });

  it('estorno anula o lançamento original', () => {
    const consumo = l('consumo', 'joao', 'eu', 5000);
    const livro = [consumo, l('estorno', 'joao', 'eu', 5000, undefined, { estornaId: consumo.id })];
    expect(saldoDirecionado(livro, 'joao', 'eu')).toBe(0);
    expect(saldosDirecionados(livro).size).toBe(0);
  });

  it('ajuste leva sinal', () => {
    const livro = [l('consumo', 'joao', 'eu', 5000), l('ajuste', 'joao', 'eu', -500)];
    expect(saldoDirecionado(livro, 'joao', 'eu')).toBe(4500);
  });

  it('pagamento a mais vira crédito (saldo negativo)', () => {
    const livro = [l('consumo', 'joao', 'eu', 1000), l('pagamento', 'joao', 'eu', 1500)];
    expect(saldoDirecionado(livro, 'joao', 'eu')).toBe(-500);
  });

  it('direções são independentes até alguém compensar', () => {
    const livro = [l('consumo', 'joao', 'eu', 4000), l('consumo', 'eu', 'joao', 1500)];
    expect(saldoEntre(livro, 'joao', 'eu')).toEqual({ aDeveB: 4000, bDeveA: 1500, liquido: 2500 });
  });

  it('posições líquidas somam zero', () => {
    const livro = [
      l('consumo', 'a', 'b', 1000),
      l('consumo', 'b', 'c', 700),
      l('consumo', 'c', 'a', 300),
      l('pagamento', 'a', 'b', 200),
    ];
    const pos = posicoesLiquidas(livro);
    expect([...pos.values()].reduce((s, v) => s + v, 0)).toBe(0);
    expect(pos.get('b')).toBe(800 - 700);
  });

  it('resumo do membro separa devo e me devem', () => {
    const livro = [
      l('consumo', 'joao', 'eu', 4000),
      l('consumo', 'eu', 'maria', 1200),
      l('consumo', 'ana', 'eu', 1000),
      l('pagamento', 'ana', 'eu', 1300),
    ];
    const r = resumoDoMembro(livro, 'eu');
    expect(r.meDevem).toEqual([{ devedorId: 'joao', valorCentavos: 4000 }]);
    expect(r.devo).toEqual([
      { credorId: 'maria', valorCentavos: 1200 },
      { credorId: 'ana', valorCentavos: 300 },
    ]);
    expect(r.liquido).toBe(4000 - 1500);
  });
});

describe('dívidas abertas (PEPS)', () => {
  it('pagamento quita primeiro a mais antiga', () => {
    const livro = [
      l('consumo', 'joao', 'eu', 3000, '2026-10-01T22:00:00Z', { roleId: 'r1' }),
      l('consumo', 'joao', 'eu', 2000, '2026-10-15T22:00:00Z', { roleId: 'r2' }),
      l('pagamento', 'joao', 'eu', 3500, '2026-10-20T10:00:00Z'),
    ];
    const abertas = dividasAbertas(livro, 'joao', 'eu');
    expect(abertas).toHaveLength(1);
    expect(abertas[0]!.roleId).toBe('r2');
    expect(abertas[0]!.restanteCentavos).toBe(1500);
  });

  it('crédito anterior abate dívidas novas', () => {
    const livro = [
      l('pagamento', 'joao', 'eu', 1000, '2026-10-01T10:00:00Z'),
      l('consumo', 'joao', 'eu', 2500, '2026-10-02T22:00:00Z'),
    ];
    expect(dividasAbertas(livro, 'joao', 'eu')[0]!.restanteCentavos).toBe(1500);
  });

  it('idade em dias da mais antiga', () => {
    const livro = [l('consumo', 'joao', 'eu', 900, '2026-10-01T22:00:00Z'), l('consumo', 'joao', 'eu', 500, '2026-10-29T22:00:00Z')];
    expect(idadeDaDividaMaisAntiga(livro, 'joao', 'eu', new Date('2026-11-01T22:00:00Z'))).toBe(31);
    expect(idadeDaDividaMaisAntiga([], 'joao', 'eu', new Date())).toBeNull();
  });
});
