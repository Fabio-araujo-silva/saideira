import { describe, expect, it } from 'vitest';
import { calcularDivisao } from './calcular';
import { CONFIG_DIVISAO_PADRAO, type ConfigDivisao, type ItemConta, type Porcao } from './tipos';

const todos = (quantidade = 1): Porcao => ({ quantidade, alvo: { tipo: 'todos' } });
const de = (quantidade: number, ...ids: string[]): Porcao => ({ quantidade, alvo: { tipo: 'pessoas', ids } });

let seq = 0;
function item(descricao: string, quantidade: number, totalCentavos: number, porcoes: Porcao[], extra: Partial<ItemConta> = {}): ItemConta {
  return { id: `i${++seq}`, descricao, quantidade, totalCentavos, tipo: 'consumo', porcoes, ...extra };
}

const semServico: ConfigDivisao = { ...CONFIG_DIVISAO_PADRAO, servico: { modo: 'nenhum', percentual: 0 } };
const comServico = CONFIG_DIVISAO_PADRAO;

function partesPorId(r: ReturnType<typeof calcularDivisao>) {
  return Object.fromEntries(r.partes.map((p) => [p.membroId, p]));
}

describe('calcularDivisao — básico', () => {
  it('item comum divide igual entre todos', () => {
    const r = calcularDivisao({
      participantes: ['ana', 'bia', 'caio'],
      itens: [item('Porção de fritas', 1, 3000, [todos()])],
      config: semServico,
    });
    const p = partesPorId(r);
    expect(p.ana!.totalCentavos).toBe(1000);
    expect(p.bia!.totalCentavos).toBe(1000);
    expect(p.caio!.totalCentavos).toBe(1000);
    expect(r.fechado).toBe(true);
  });

  it('item de algumas pessoas divide só entre elas', () => {
    const r = calcularDivisao({
      participantes: ['ana', 'bia', 'caio'],
      itens: [item('Pizza', 1, 6000, [de(1, 'ana', 'bia')])],
      config: semServico,
    });
    const p = partesPorId(r);
    expect(p.ana!.totalCentavos).toBe(3000);
    expect(p.bia!.totalCentavos).toBe(3000);
    expect(p.caio!.totalCentavos).toBe(0);
  });

  it('divisão por unidade: 6 chopes, 2 do João, 3 da Maria e 1 de todos', () => {
    const r = calcularDivisao({
      participantes: ['joao', 'maria', 'ze'],
      itens: [item('Chopp', 6, 6000, [de(2, 'joao'), de(3, 'maria'), todos(1)])],
      config: semServico,
    });
    const p = partesPorId(r);
    // 1 chope = R$ 10; o comum (R$ 10) divide em 3
    expect(p.joao!.totalExato.toString()).toBe('7000/3');
    expect(p.maria!.totalExato.toString()).toBe('10000/3');
    // restos empatados: o centavo que sobra vai para o primeiro da lista
    expect(p.joao!.totalCentavos).toBe(2334);
    expect(p.maria!.totalCentavos).toBe(3333);
    expect(p.ze!.totalCentavos).toBe(333);
  });

  it('a soma das partes sempre bate com o total, mesmo com dízimas', () => {
    const r = calcularDivisao({
      participantes: ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
      itens: [
        item('Cerveja', 13, 13 * 1290, [todos(13)]),
        item('Isca de peixe', 1, 5990, [de(1, 'a', 'b', 'c')]),
        item('Caipirinha', 3, 3 * 2200, [de(1, 'd'), de(2, 'e', 'f', 'g')]),
      ],
      config: comServico,
    });
    const soma = r.partes.reduce((s, p) => s + p.totalCentavos, 0);
    expect(soma).toBe(r.totalContaCentavos);
    expect(r.pendenteCentavos).toBe(0);
  });
});

describe('calcularDivisao — taxa de serviço', () => {
  it('10% proporcional ao consumo de cada um', () => {
    const r = calcularDivisao({
      participantes: ['ana', 'bia'],
      itens: [item('Vinho', 1, 10000, [de(1, 'ana')]), item('Água', 1, 1000, [de(1, 'bia')])],
      config: comServico,
    });
    const p = partesPorId(r);
    expect(r.servicoTotalCentavos).toBe(1100);
    expect(p.ana!.servicoCentavos).toBe(1000);
    expect(p.bia!.servicoCentavos).toBe(100);
    expect(p.ana!.totalCentavos).toBe(11000);
    expect(p.bia!.totalCentavos).toBe(1100);
  });

  it('serviço dividido igual quando configurado', () => {
    const r = calcularDivisao({
      participantes: ['ana', 'bia'],
      itens: [item('Vinho', 1, 10000, [de(1, 'ana')]), item('Água', 1, 1000, [de(1, 'bia')])],
      config: { ...comServico, servico: { modo: 'igual', percentual: 10 } },
    });
    const p = partesPorId(r);
    expect(p.ana!.servicoCentavos).toBe(550);
    expect(p.bia!.servicoCentavos).toBe(550);
  });

  it('quem não paga serviço tem a parte tirada da conta; os outros pagam o mesmo', () => {
    const r = calcularDivisao({
      participantes: ['ana', 'bia'],
      itens: [item('Vinho', 1, 10000, [de(1, 'ana')]), item('Água', 1, 1000, [de(1, 'bia')])],
      config: { ...comServico, servico: { modo: 'proporcional', percentual: 10, semServico: ['bia'] } },
    });
    const p = partesPorId(r);
    expect(p.ana!.servicoCentavos).toBe(1000);
    expect(p.bia!.servicoCentavos).toBe(0);
    expect(p.bia!.totalCentavos).toBe(1000);
    expect(r.servicoDispensadoCentavos).toBe(100);
    expect(r.servicoTotalCentavos).toBe(1000);
    expect(r.totalContaCentavos).toBe(12000);
    expect(r.fechado).toBe(true);
  });

  it('sem serviço também vale no serviço igual e no valor impresso', () => {
    const r = calcularDivisao({
      participantes: ['ana', 'bia', 'caio'],
      itens: [item('Petisco', 1, 9000, [todos()])],
      config: { ...comServico, servico: { modo: 'igual', percentual: 10, valorFixoCentavos: 1000, semServico: ['caio'] } },
    });
    const p = partesPorId(r);
    expect(p.caio!.servicoCentavos).toBe(0);
    expect(p.caio!.totalCentavos).toBe(3000);
    expect(r.servicoDispensadoCentavos).toBe(333);
    expect(r.totalContaCentavos).toBe(9000 + 1000 - 333);
    expect(p.ana!.totalCentavos + p.bia!.totalCentavos + p.caio!.totalCentavos).toBe(r.totalContaCentavos);
  });

  it('ignora quem está em semServico mas saiu do rolê', () => {
    const r = calcularDivisao({
      participantes: ['ana'],
      itens: [item('Petisco', 1, 1000, [todos()])],
      config: { ...comServico, servico: { modo: 'proporcional', percentual: 10, semServico: ['zeca'] } },
    });
    expect(r.servicoDispensadoCentavos).toBe(0);
    expect(r.totalContaCentavos).toBe(1100);
  });

  it('valor impresso na comanda tem prioridade sobre o percentual', () => {
    const r = calcularDivisao({
      participantes: ['ana', 'bia'],
      itens: [item('Petisco', 1, 10000, [todos()])],
      config: { ...comServico, servico: { modo: 'proporcional', percentual: 10, valorFixoCentavos: 1200 } },
    });
    expect(r.servicoTotalCentavos).toBe(1200);
    expect(r.totalContaCentavos).toBe(11200);
  });

  it('couvert não recebe serviço por padrão', () => {
    const r = calcularDivisao({
      participantes: ['ana', 'bia'],
      itens: [
        item('Couvert artístico', 2, 3000, [todos(2)], { tipo: 'couvert' }),
        item('Cerveja', 2, 2000, [todos(2)]),
      ],
      config: comServico,
    });
    expect(r.servicoTotalCentavos).toBe(200);
    expect(r.totalContaCentavos).toBe(5200);
  });

  it('item marcado sem serviço fica fora da base', () => {
    const r = calcularDivisao({
      participantes: ['ana'],
      itens: [item('Gelo', 1, 500, [todos()], { incideServico: false }), item('Chopp', 1, 1000, [todos()])],
      config: comServico,
    });
    expect(r.servicoTotalCentavos).toBe(100);
  });
});

describe('calcularDivisao — pendências', () => {
  it('unidades sem dono ficam pendentes e a conta não fecha', () => {
    const r = calcularDivisao({
      participantes: ['ana', 'bia'],
      itens: [item('Chopp', 4, 4000, [de(1, 'ana')])],
      config: comServico,
    });
    expect(r.fechado).toBe(false);
    expect(r.pendencias).toHaveLength(1);
    expect(r.pendencias[0]!.unidadesLivres.toString()).toBe('3');
    // R$ 30 de chope + R$ 3 de serviço sobre ele
    expect(r.pendenteCentavos).toBe(3300);
    expect(partesPorId(r).ana!.totalCentavos).toBe(1100);
    expect(r.totalDistribuidoCentavos + r.pendenteCentavos).toBe(r.totalContaCentavos);
  });

  it('com sobra = todos, o que ninguém assumiu vira comum', () => {
    const r = calcularDivisao({
      participantes: ['ana', 'bia'],
      itens: [item('Chopp', 4, 4000, [de(2, 'ana')])],
      config: { ...semServico, sobra: 'todos' },
    });
    const p = partesPorId(r);
    expect(r.fechado).toBe(true);
    expect(p.ana!.totalCentavos).toBe(3000);
    expect(p.bia!.totalCentavos).toBe(1000);
  });

  it('pessoa que saiu do rolê devolve a parte dela para o item', () => {
    const r = calcularDivisao({
      participantes: ['ana'],
      itens: [item('Pizza', 1, 6000, [de(1, 'bia')])],
      config: semServico,
    });
    expect(r.avisos.some((a) => a.codigo === 'pessoa_fora_do_role')).toBe(true);
    expect(r.pendenteCentavos).toBe(6000);
  });

  it('item comum se ajusta quando alguém sai do rolê', () => {
    const itens = [item('Porção', 1, 3000, [todos()])];
    const antes = calcularDivisao({ participantes: ['a', 'b', 'c'], itens, config: semServico });
    const depois = calcularDivisao({ participantes: ['a', 'b'], itens, config: semServico });
    expect(antes.partes[0]!.totalCentavos).toBe(1000);
    expect(depois.partes[0]!.totalCentavos).toBe(1500);
  });

  it('porções acima da quantidade são normalizadas com aviso', () => {
    const r = calcularDivisao({
      participantes: ['ana', 'bia'],
      itens: [item('Chopp', 2, 2000, [de(2, 'ana'), de(2, 'bia')])],
      config: semServico,
    });
    expect(r.avisos.some((a) => a.codigo === 'porcao_excedente')).toBe(true);
    expect(partesPorId(r).ana!.totalCentavos).toBe(1000);
    expect(r.fechado).toBe(true);
  });

  it('sem participantes tudo é pendente', () => {
    const r = calcularDivisao({ participantes: [], itens: [item('X', 1, 1000, [todos()])], config: comServico });
    expect(r.fechado).toBe(false);
    expect(r.pendenteCentavos).toBe(1100);
  });
});

describe('calcularDivisao — descontos', () => {
  it('desconto sem dono é proporcional ao consumo', () => {
    const r = calcularDivisao({
      participantes: ['ana', 'bia'],
      itens: [
        item('Picanha', 1, 9000, [de(1, 'ana')]),
        item('Salada', 1, 3000, [de(1, 'bia')]),
        item('Desconto aniversariante', 1, -1200, [], { tipo: 'desconto' }),
      ],
      config: semServico,
    });
    const p = partesPorId(r);
    expect(p.ana!.descontoCentavos).toBe(-900);
    expect(p.bia!.descontoCentavos).toBe(-300);
    expect(p.ana!.totalCentavos).toBe(8100);
    expect(r.totalContaCentavos).toBe(10800);
  });

  it('desconto direcionado a uma pessoa', () => {
    const r = calcularDivisao({
      participantes: ['ana', 'bia'],
      itens: [
        item('Chopp', 2, 2000, [todos(2)]),
        item('Cortesia', 1, -1000, [de(1, 'bia')], { tipo: 'desconto' }),
      ],
      config: semServico,
    });
    const p = partesPorId(r);
    expect(p.ana!.totalCentavos).toBe(1000);
    expect(p.bia!.totalCentavos).toBe(0);
  });
});

describe('calcularDivisao — taxas e cupons (ajustes)', () => {
  const pedido = () => [
    item('Pizza grande', 1, 6000, [de(1, 'ana')]),
    item('Refri', 1, 2000, [de(1, 'bia')]),
    item('Taxa de entrega', 1, 800, [], { tipo: 'taxa' }),
    item('Cupom PRIMEIRA', 1, -1600, [], { tipo: 'desconto' }),
  ];

  it('taxa e cupom vão proporcionais ao consumo, sem precisar de dono', () => {
    const r = calcularDivisao({ participantes: ['ana', 'bia'], itens: pedido(), config: semServico });
    const p = partesPorId(r);
    expect(p.ana!.taxaCentavos).toBe(600);
    expect(p.bia!.taxaCentavos).toBe(200);
    expect(p.ana!.descontoCentavos).toBe(-1200);
    expect(p.bia!.descontoCentavos).toBe(-400);
    expect(p.ana!.totalCentavos).toBe(5400);
    expect(p.bia!.totalCentavos).toBe(1800);
    expect(p.ana!.consumoCentavos).toBe(6000);
    expect(r.pendencias).toEqual([]);
    expect(r.fechado).toBe(true);
    expect(r.totalContaCentavos).toBe(7200);
  });

  it('taxa não entra na base do serviço', () => {
    const r = calcularDivisao({
      participantes: ['ana'],
      itens: [item('Prato', 1, 5000, [de(1, 'ana')]), item('Taxa de entrega', 1, 1000, [], { tipo: 'taxa', incideServico: true })],
      config: comServico,
    });
    expect(r.servicoTotalCentavos).toBe(500);
  });

  it('taxa ignora porções (ninguém consome taxa)', () => {
    const r = calcularDivisao({
      participantes: ['ana', 'bia'],
      itens: [item('Prato', 1, 4000, [de(1, 'ana'), ]), item('Prato 2', 1, 4000, [de(1, 'bia')]), item('Taxa', 1, 1000, [de(1, 'ana')], { tipo: 'taxa' })],
      config: semServico,
    });
    const p = partesPorId(r);
    expect(p.ana!.taxaCentavos).toBe(500);
    expect(p.bia!.taxaCentavos).toBe(500);
  });

  it('config igual divide a taxa igual e o cupom igual', () => {
    const r = calcularDivisao({ participantes: ['ana', 'bia'], itens: pedido(), config: { ...semServico, taxas: 'igual', descontos: 'igual' } });
    const p = partesPorId(r);
    expect(p.ana!.taxaCentavos).toBe(400);
    expect(p.bia!.taxaCentavos).toBe(400);
    expect(p.ana!.descontoCentavos).toBe(-800);
    expect(p.ana!.totalCentavos + p.bia!.totalCentavos).toBe(7200);
  });
});

describe('calcularDivisao — extrato por pessoa', () => {
  it('junta porções do mesmo item numa linha só', () => {
    const r = calcularDivisao({
      participantes: ['ana', 'bia'],
      itens: [item('Chopp', 3, 3000, [de(2, 'ana'), todos(1)])],
      config: semServico,
    });
    const ana = partesPorId(r).ana!;
    expect(ana.linhas).toHaveLength(1);
    expect(ana.linhas[0]!.unidades.toString()).toBe('5/2');
    expect(ana.linhas[0]!.dividiuCom).toBe(0); // misturou porções diferentes
  });

  it('registra com quantos dividiu', () => {
    const r = calcularDivisao({
      participantes: ['ana', 'bia', 'caio'],
      itens: [item('Pizza', 1, 6000, [de(1, 'ana', 'bia')])],
      config: semServico,
    });
    expect(partesPorId(r).ana!.linhas[0]!.dividiuCom).toBe(2);
  });
});
