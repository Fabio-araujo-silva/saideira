import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { criarAmbienteTeste, type AmbienteTeste } from '../testes/apoio';

let t: AmbienteTeste;
beforeEach(async () => {
  t = await criarAmbienteTeste();
});
afterEach(() => t.fechar());

async function rolePronto() {
  const g = await t.grupoPronto();
  const r = (await t.chamar('POST', `${g.base}/roles`, {}, g.token)).json;
  const ids: string[] = r.participantes.map((p: { membroId: string }) => p.membroId);
  return { ...g, rb: `${g.base}/roles/${r.role.id}`, ids };
}

describe('taxa de entrega e cupom (ajustes da conta)', () => {
  it('não têm dono e entram proporcionais ao consumo de cada um', async () => {
    const m = await rolePronto();
    const [a, b] = m.ids;
    const pizza = (await t.chamar('POST', `${m.rb}/itens`, { descricao: 'Pizza', totalCentavos: 6000, tipo: 'consumo', porcoes: [{ quantidade: 1, alvo: { tipo: 'pessoas', ids: [a] } }] }, m.token)).json;
    expect(pizza.itens).toHaveLength(1);
    await t.chamar('POST', `${m.rb}/itens`, { descricao: 'Refri', totalCentavos: 2000, porcoes: [{ quantidade: 1, alvo: { tipo: 'pessoas', ids: [b] } }] }, m.token);
    // mesmo mandando porções, taxa e cupom ficam sem dono
    await t.chamar('POST', `${m.rb}/itens`, { descricao: 'Taxa de entrega', totalCentavos: -800, tipo: 'taxa', porcoes: [{ quantidade: 1, alvo: { tipo: 'pessoas', ids: [a] } }] }, m.token);
    const r = (await t.chamar('POST', `${m.rb}/itens`, { descricao: 'Cupom', totalCentavos: 1600, tipo: 'desconto' }, m.token)).json;

    const taxa = r.itens.find((i: { descricao: string }) => i.descricao === 'Taxa de entrega');
    expect(taxa.totalCentavos).toBe(800);
    expect(taxa.porcoes).toEqual([]);
    expect(taxa.emoji).toBe('🛵');
    const partes = Object.fromEntries(r.divisao.partes.map((p: { membroId: string }) => [p.membroId, p]));
    expect(partes[a!].taxaCentavos).toBe(600);
    expect(partes[b!].taxaCentavos).toBe(200);
    expect(partes[a!].descontoCentavos).toBe(-1200);
    expect(r.divisao.totalContaCentavos).toBe(7200 + r.divisao.servicoTotalCentavos);
  });

  it('atribuir uma taxa é ignorado; o rolê pode dividir a taxa igual', async () => {
    const m = await rolePronto();
    const [a, b] = m.ids;
    await t.chamar('POST', `${m.rb}/itens`, { descricao: 'Prato', totalCentavos: 9000, porcoes: [{ quantidade: 1, alvo: { tipo: 'pessoas', ids: [a] } }] }, m.token);
    const r1 = (await t.chamar('POST', `${m.rb}/itens`, { descricao: 'Embalagem', totalCentavos: 1000, tipo: 'taxa' }, m.token)).json;
    const taxaId = r1.itens.find((i: { tipo: string }) => i.tipo === 'taxa').id;
    const r2 = await t.chamar('POST', `${m.rb}/atribuir`, { operacoes: [{ itemId: taxaId, porcoes: [{ quantidade: 1, alvo: { tipo: 'pessoas', ids: [b] } }] }] }, m.token);
    expect(r2.json.itens.find((i: { id: string }) => i.id === taxaId).porcoes).toEqual([]);

    const r3 = (await t.chamar('PATCH', m.rb, { taxas: 'igual' }, m.token)).json;
    const n = r3.participantes.length;
    const parteB = r3.divisao.partes.find((p: { membroId: string }) => p.membroId === b);
    expect(parteB.taxaCentavos).toBe(Math.floor(1000 / n));
  });
});
