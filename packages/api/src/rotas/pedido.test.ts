import type { ItemCardapio } from '@saideira/nucleo';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { criarAmbienteTeste, type AmbienteTeste } from '../testes/apoio';

let t: AmbienteTeste;
beforeEach(async () => {
  t = await criarAmbienteTeste();
});
afterEach(() => t.fechar());

const foto = { base64: Buffer.from('jpeg-falso-com-bytes-suficientes').toString('base64'), tipoMidia: 'image/jpeg' };
const lidos: ItemCardapio[] = [
  { id: 'esf', nome: 'Esfiha de carne', secao: 'Esfihas', precoCentavos: 490, emoji: '🥟' },
  { id: 'kib', nome: 'Kibe', secao: 'Esfihas', precoCentavos: 550, emoji: '🧆' },
  { id: 'coc', nome: 'Coca lata', secao: 'Bebidas', precoCentavos: 700, emoji: '🥤' },
];

async function mesa() {
  const g = await t.grupoPronto();
  const role = (await t.chamar('POST', `${g.base}/roles`, {}, g.token)).json;
  return { ...g, rb: `${g.base}/roles/${role.role.id}`, participantes: role.participantes.map((p: { membroId: string }) => p.membroId) as string[] };
}

/** Lê o NDJSON do streaming, linha por linha. */
async function lerAoVivo(caminho: string, corpo: unknown, token: string) {
  const r = await t.app.request(caminho, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(corpo),
  });
  expect(r.headers.get('Content-Type')).toContain('ndjson');
  return (await r.text())
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));
}

async function comCardapio() {
  const m = await mesa();
  t.ia.lerCardapio.mockImplementationOnce(async (_imgs: unknown, aoItem: (i: ItemCardapio) => void) => {
    for (const i of lidos) aoItem(i);
    return { legivel: true, itens: lidos, modelo: 'claude-opus-5-5' };
  });
  const eventos = await lerAoVivo(`${m.rb}/pedido/cardapio/ler`, { imagens: [foto] }, m.token);
  return { ...m, eventos };
}

describe('cardápio', () => {
  it('a leitura vem ao vivo: recebido, lendo, cada item, pronto', async () => {
    const { eventos, rb, token } = await comCardapio();
    expect(eventos.map((e) => e.etapa)).toEqual(['recebido', 'lendo', 'item', 'item', 'item', 'pronto']);
    expect(eventos[2].item.nome).toBe('Esfiha de carne');
    expect(eventos.at(-1)).toMatchObject({ novos: 3, total: 3 });
    expect((await t.chamar('GET', `${rb}/pedido`, undefined, token)).json.cardapio).toHaveLength(3);
  });

  it('foto ilegível avisa no fim, sem estragar o cardápio', async () => {
    const m = await mesa();
    t.ia.lerCardapio.mockResolvedValueOnce({ legivel: false, itens: [], modelo: 'x' });
    const eventos = await lerAoVivo(`${m.rb}/pedido/cardapio/ler`, { imagens: [foto] }, m.token);
    expect(eventos.at(-1).etapa).toBe('erro');
    expect((await t.chamar('GET', `${m.rb}/pedido`, undefined, m.token)).json.cardapio).toBeNull();
  });

  it('mais fotos juntam sem repetir', async () => {
    const { rb, token } = await comCardapio();
    t.ia.lerCardapio.mockResolvedValueOnce({
      legivel: true,
      itens: [{ ...lidos[0]!, id: 'x' }, { id: 'pud', nome: 'Pudim', secao: 'Sobremesas', precoCentavos: 900, emoji: '🍮' }],
      modelo: 'x',
    });
    const eventos = await lerAoVivo(`${rb}/pedido/cardapio/ler`, { imagens: [foto], juntar: true }, token);
    expect(eventos.at(-1)).toMatchObject({ etapa: 'pronto', novos: 1, total: 4 });
  });

  it('corrigir por voz aplica as operações da IA', async () => {
    const { rb, token } = await comCardapio();
    t.ia.editarCardapio.mockResolvedValueOnce({
      operacoes: [
        { tipo: 'remover', id: 'coc' },
        { tipo: 'adicionar', nome: 'Esfiha de frango', precoCentavos: 650 },
      ],
      resumo: 'Tirei a Coca e pus a esfiha de frango',
      duvidas: [],
    });
    const r = await t.chamar('POST', `${rb}/pedido/cardapio/voz`, { texto: 'tira a coca e põe esfiha de frango 6,50' }, token);
    expect(r.json.cardapio.map((i: ItemCardapio) => i.nome)).toEqual(['Esfiha de carne', 'Kibe', 'Esfiha de frango']);
    expect(r.json.voz).toMatchObject({ mudancas: 2, resumo: 'Tirei a Coca e pus a esfiha de frango' });
  });

  it('corrigir na mão troca a lista inteira', async () => {
    const { rb, token } = await comCardapio();
    const r = await t.chamar('PUT', `${rb}/pedido/cardapio`, { itens: [{ id: 'esf', nome: 'Esfiha', precoCentavos: 500 }, { nome: 'Água' }] }, token);
    expect(r.json.cardapio.map((i: ItemCardapio) => [i.nome, i.precoCentavos, i.emoji])).toEqual([
      ['Esfiha', 500, '🍕'],
      ['Água', null, '💧'],
    ]);
  });
});

describe('rodadas', () => {
  it('cada um escolhe, fecha a rodada e sai o pedido da mesa; dá pra fazer outra', async () => {
    const { rb, token, participantes } = await comCardapio();
    const [fabio, joao] = participantes as [string, string];
    const aberta = (await t.chamar('POST', `${rb}/pedido/rodadas`, {}, token)).json.rodadas[0];
    expect(aberta).toMatchObject({ numero: 1, status: 'aberta' });

    await t.chamar('PUT', `${rb}/pedido/rodadas/${aberta.id}/pessoas/${fabio}`, { itens: { esf: 2, coc: 1 } }, token);
    await t.chamar('PUT', `${rb}/pedido/rodadas/${aberta.id}/pessoas/${joao}`, { itens: { esf: 3, kib: 0, fantasma: 4 } }, token);
    const fechada = (await t.chamar('POST', `${rb}/pedido/rodadas/${aberta.id}/fechar`, {}, token)).json.rodadas[0];
    expect(fechada.status).toBe('fechada');
    expect(fechada.pedido.map((l: { nome: string; quantidade: number }) => `${l.quantidade}× ${l.nome}`)).toEqual(['5× Esfiha de carne', '1× Coca lata']);

    // fechada não muda mais, e o pedido fica igual mesmo mexendo no cardápio
    expect((await t.chamar('PUT', `${rb}/pedido/rodadas/${aberta.id}/pessoas/${fabio}`, { itens: { kib: 1 } }, token)).status).toBe(400);
    await t.chamar('PUT', `${rb}/pedido/cardapio`, { itens: [{ id: 'esf', nome: 'Esfiha nova' }] }, token);
    const depois = (await t.chamar('GET', `${rb}/pedido`, undefined, token)).json;
    expect(depois.rodadas[0].pedido[0].nome).toBe('Esfiha de carne');

    const segunda = (await t.chamar('POST', `${rb}/pedido/rodadas`, {}, token)).json.rodadas;
    expect(segunda.map((r: { numero: number; status: string }) => `${r.numero}:${r.status}`)).toEqual(['1:fechada', '2:aberta']);
  });

  it('não começa rodada sem cardápio, nem fecha rodada vazia, nem aceita quem não está na mesa', async () => {
    const m = await mesa();
    expect((await t.chamar('POST', `${m.rb}/pedido/rodadas`, {}, m.token)).status).toBe(400);
    const { rb, token } = await comCardapio();
    const rodada = (await t.chamar('POST', `${rb}/pedido/rodadas`, {}, token)).json.rodadas[0];
    expect((await t.chamar('POST', `${rb}/pedido/rodadas/${rodada.id}/fechar`, {}, token)).status).toBe(400);
    expect((await t.chamar('PUT', `${rb}/pedido/rodadas/${rodada.id}/pessoas/00000000-0000-4000-8000-000000000000`, { itens: { esf: 1 } }, token)).status).toBe(400);
  });

  it('os pedidos viram pista fraca pro palpite da divisão', async () => {
    const { rb, token, participantes } = await comCardapio();
    const rodada = (await t.chamar('POST', `${rb}/pedido/rodadas`, {}, token)).json.rodadas[0];
    await t.chamar('PUT', `${rb}/pedido/rodadas/${rodada.id}/pessoas/${participantes[1]}`, { itens: { kib: 2 } }, token);
    await t.chamar('POST', `${rb}/pedido/rodadas/${rodada.id}/fechar`, {}, token);
    await t.chamar('POST', `${rb}/itens`, { descricao: 'Kibe', quantidade: 2, totalCentavos: 1100 }, token);

    t.ia.sugerirAtribuicao.mockResolvedValueOnce({ atribuicoes: [], duvidas: [] });
    await t.chamar('POST', `${rb}/ia/sugerir`, {}, token);
    const entrada = t.ia.sugerirAtribuicao.mock.calls[0]![0];
    expect(entrada.pedidos).toEqual([{ pessoaId: participantes[1], itens: [{ descricao: 'Kibe', quantidade: 2 }] }]);
  });
});
