import { describe, expect, it } from 'vitest';
import { conferirComanda } from './conferir';

describe('conferirComanda', () => {
  const itens = [
    { id: 'a', quantidade: 3, totalCentavos: 2970, valorUnitarioCentavos: 990 },
    { id: 'b', quantidade: 1, totalCentavos: 4500, valorUnitarioCentavos: 4500 },
  ];

  it('comanda que fecha não tem problema', () => {
    expect(conferirComanda(itens, { subtotalCentavos: 7470, servicoCentavos: 747, totalCentavos: 8217 }, 747)).toEqual([]);
  });

  it('aponta linha com quantidade × unitário errado', () => {
    const p = conferirComanda([{ id: 'a', quantidade: 3, totalCentavos: 1980, valorUnitarioCentavos: 990 }], {}, 0);
    expect(p).toEqual([{ codigo: 'linha_inconsistente', itemId: 'a', esperadoCentavos: 2970, lidoCentavos: 1980 }]);
  });

  it('aponta subtotal e total divergentes', () => {
    const p = conferirComanda(itens, { subtotalCentavos: 9000, totalCentavos: 9900 }, 747);
    expect(p.map((x) => x.codigo)).toEqual(['subtotal_diverge', 'total_diverge']);
  });

  it('tolera centavos de arredondamento', () => {
    expect(conferirComanda(itens, { totalCentavos: 8218 }, 747)).toEqual([]);
  });

  it('serviço fora do comum', () => {
    const p = conferirComanda(itens, { servicoCentavos: 3000 }, 3000);
    expect(p).toContainEqual({ codigo: 'servico_atipico', percentual: 40.2 });
  });
});
