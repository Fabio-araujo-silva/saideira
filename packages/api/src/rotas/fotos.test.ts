import type { ItemCardapio } from '@saideira/nucleo';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ComandaLida } from '../servicos/ia';
import { ehOpcaoDeRodizio } from '../servicos/ia';
import { criarAmbienteTeste, type AmbienteTeste } from '../testes/apoio';

let t: AmbienteTeste;
beforeEach(async () => {
  t = await criarAmbienteTeste();
});
afterEach(() => t.fechar());

const foto = { base64: Buffer.from('jpeg-falso-com-bytes-suficientes').toString('base64'), tipoMidia: 'image/jpeg' };
const comanda: ComandaLida = {
  legivel: true,
  estabelecimento: 'Bar do Zé',
  itens: [{ descricao: 'Chopp 300ml', quantidade: 2, valorUnitarioCentavos: 990, totalCentavos: 1980, tipo: 'consumo', incideServico: true }],
  subtotalCentavos: 1980,
  servicoPercentual: null,
  servicoCentavos: null,
  totalCentavos: 1980,
  observacoes: [],
  problemas: [],
  modelo: 'claude-opus-5-5',
  uso: { entrada: 1, saida: 1, tentativas: 1 },
};
const cardapio: ItemCardapio[] = [
  { id: 'esf', nome: 'Esfiha de carne', secao: 'Rodízio', precoCentavos: null, emoji: '🥟' },
  { id: 'coc', nome: 'Coca lata', secao: 'Bebidas', precoCentavos: 700, emoji: '🥤' },
];

async function mesa() {
  const g = await t.grupoPronto();
  const role = (await t.chamar('POST', `${g.base}/roles`, {}, g.token)).json;
  return { ...g, rb: `${g.base}/roles/${role.role.id}` };
}

async function mandarFoto(rb: string, token: string) {
  const r = await t.app.request(`${rb}/fotos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ imagens: [foto] }),
  });
  expect(r.headers.get('Content-Type')).toContain('ndjson');
  return (await r.text())
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));
}

describe('foto única (comanda ou cardápio)', () => {
  it('comanda vira itens da conta', async () => {
    const m = await mesa();
    t.ia.classificarFoto.mockResolvedValueOnce('comanda');
    t.ia.lerComanda.mockResolvedValueOnce(comanda);
    const eventos = await mandarFoto(m.rb, m.token);
    expect(eventos.map((e) => e.etapa)).toEqual(['recebido', 'vendo', 'tipo', 'lendo', 'pronto']);
    expect(eventos[2].tipo).toBe('comanda');
    expect(eventos.at(-1).tipo).toBe('comanda');
    expect(eventos.at(-1).role.itens).toHaveLength(1);
    expect(eventos.at(-1).role.leitura.itensLidos).toBe(1);
    expect(t.ia.lerCardapio).not.toHaveBeenCalled();
  });

  it('cardápio vira o cardápio do pedido da mesa, sem mexer na conta', async () => {
    const m = await mesa();
    t.ia.classificarFoto.mockResolvedValueOnce('cardapio');
    t.ia.lerCardapio.mockImplementationOnce(async (_imgs: unknown, aoItem: (i: ItemCardapio) => void) => {
      for (const i of cardapio) aoItem(i);
      return { legivel: true, itens: cardapio, modelo: 'claude-opus-5-5' };
    });
    const eventos = await mandarFoto(m.rb, m.token);
    expect(eventos.map((e) => e.etapa)).toEqual(['recebido', 'vendo', 'tipo', 'lendo', 'item', 'item', 'pronto']);
    expect(eventos.at(-1)).toMatchObject({ tipo: 'cardapio', novos: 2, total: 2 });
    expect((await t.chamar('GET', `${m.rb}/pedido`, undefined, m.token)).json.cardapio).toHaveLength(2);
    expect(t.ia.lerComanda).not.toHaveBeenCalled();
  });

  it('segunda foto de cardápio completa o que já tinha', async () => {
    const m = await mesa();
    t.ia.classificarFoto.mockResolvedValue('cardapio');
    t.ia.lerCardapio.mockResolvedValueOnce({ legivel: true, itens: [cardapio[0]], modelo: 'x' });
    await mandarFoto(m.rb, m.token);
    t.ia.lerCardapio.mockResolvedValueOnce({ legivel: true, itens: [cardapio[1]], modelo: 'x' });
    const eventos = await mandarFoto(m.rb, m.token);
    expect(eventos.at(-1)).toMatchObject({ novos: 1, total: 2 });
  });

  it('foto que não é nenhum dos dois avisa e não lê nada', async () => {
    const m = await mesa();
    t.ia.classificarFoto.mockResolvedValueOnce('outro');
    const eventos = await mandarFoto(m.rb, m.token);
    expect(eventos.at(-1).etapa).toBe('erro');
    expect(t.ia.lerComanda).not.toHaveBeenCalled();
    expect(t.ia.lerCardapio).not.toHaveBeenCalled();
  });

  it('comanda ilegível vira erro no fluxo', async () => {
    const m = await mesa();
    t.ia.classificarFoto.mockResolvedValueOnce('comanda');
    t.ia.lerComanda.mockResolvedValueOnce({ ...comanda, legivel: false, itens: [] });
    const eventos = await mandarFoto(m.rb, m.token);
    expect(eventos.at(-1)).toMatchObject({ etapa: 'erro' });
    expect(eventos.at(-1).mensagem).toMatch(/comanda/);
  });
});

describe('rodízio não vira opção de comida', () => {
  it('reconhece a linha do rodízio em si', () => {
    expect(ehOpcaoDeRodizio('Rodízio adulto')).toBe(true);
    expect(ehOpcaoDeRodizio('rodizio de pizza')).toBe(true);
    expect(ehOpcaoDeRodizio('Esfiha de carne')).toBe(false);
    expect(ehOpcaoDeRodizio('Pizza do rodízio')).toBe(false);
  });
});
