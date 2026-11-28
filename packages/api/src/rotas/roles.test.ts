import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { criarAmbienteTeste, type AmbienteTeste } from '../testes/apoio';

let t: AmbienteTeste;
beforeEach(async () => {
  t = await criarAmbienteTeste();
});
afterEach(() => t.fechar());

describe('rolês', () => {
  it('grupo novo: cria o rolê com todo mundo e nome do dia', async () => {
    const { base, token } = await t.grupoPronto();
    const r = await t.chamar('POST', `${base}/roles`, {}, token);
    expect(r.status).toBe(201);
    // 01:30 UTC de sexta = 22:30 de quinta em São Paulo
    expect(r.json.role.nome).toBe('Rolê de quinta');
    expect(r.json.participantes).toHaveLength(4);
    expect(r.json.divisao.totalContaCentavos).toBe(0);
  });

  it('segundo rolê sugere quem costuma ir', async () => {
    const { base, token, ids } = await t.grupoPronto(['João', 'Maria', 'Zé', 'Tia']);
    await t.chamar('POST', `${base}/roles`, { participantes: [ids.Fabio, ids.João, ids.Maria] }, token);
    t.avancar(7 * 86_400_000);
    const sug = await t.chamar('GET', `${base}/roles/sugestao-participantes`, undefined, token);
    const marcados = sug.json.sugestoes.filter((s: { marcado: boolean }) => s.marcado).map((s: { membroId: string }) => s.membroId);
    expect(new Set(marcados)).toEqual(new Set([ids.Fabio, ids.João, ids.Maria]));
    const r = await t.chamar('POST', `${base}/roles`, {}, token);
    expect(r.json.participantes).toHaveLength(3);
  });

  it('itens, pincel em lote, serviço e divisão ao vivo', async () => {
    const { base, token, ids } = await t.grupoPronto();
    const role = (await t.chamar('POST', `${base}/roles`, {}, token)).json.role;
    const rb = `${base}/roles/${role.id}`;
    await t.chamar('POST', `${rb}/itens`, { descricao: 'Chopp', quantidade: 4, valorUnitarioCentavos: '9,90' }, token);
    const r = await t.chamar('POST', `${rb}/itens`, { descricao: 'Pizza', totalCentavos: 6000 }, token);
    const [chopp, pizza] = r.json.itens;
    expect(chopp.totalCentavos).toBe(3960);

    const lote = await t.chamar(
      'POST',
      `${rb}/atribuir`,
      {
        operacoes: [
          { itemId: chopp.id, porcoes: [{ quantidade: 4, alvo: { tipo: 'todos' } }] },
          { itemId: pizza.id, porcoes: [{ quantidade: 1, alvo: { tipo: 'pessoas', ids: [ids.Fabio, ids.Maria] } }] },
        ],
      },
      token,
    );
    expect(lote.status).toBe(200);
    const d = lote.json.divisao;
    expect(d.fechado).toBe(true);
    expect(d.servicoTotalCentavos).toBe(996);
    expect(d.totalContaCentavos).toBe(10956);
    const soma = d.partes.reduce((s: number, p: { totalCentavos: number }) => s + p.totalCentavos, 0);
    expect(soma).toBe(10956);
    const maria = d.partes.find((p: { membroId: string }) => p.membroId === ids.Maria);
    // 4 chopes entre 4 = 1 cada; a pizza dividida em 2 = ½
    expect(maria.linhas.map((l: { unidadesTexto: string }) => l.unidadesTexto)).toEqual(['1', '½']);
  });

  it('recusa atribuir para quem não está no rolê ou além da quantidade', async () => {
    const { base, token, ids } = await t.grupoPronto();
    const role = (await t.chamar('POST', `${base}/roles`, { participantes: [ids.Fabio, ids.João] }, token)).json.role;
    const rb = `${base}/roles/${role.id}`;
    const item = (await t.chamar('POST', `${rb}/itens`, { descricao: 'Chopp', quantidade: 2, totalCentavos: 2000 }, token)).json.itens[0];
    const fora = await t.chamar('POST', `${rb}/atribuir`, { operacoes: [{ itemId: item.id, porcoes: [{ quantidade: 1, alvo: { tipo: 'pessoas', ids: [ids.Maria] } }] }] }, token);
    expect(fora.status).toBe(400);
    const demais = await t.chamar('POST', `${rb}/atribuir`, { operacoes: [{ itemId: item.id, porcoes: [{ quantidade: 3, alvo: { tipo: 'todos' } }] }] }, token);
    expect(demais.status).toBe(400);
  });

  it('o resto vira comum com um toque', async () => {
    const { base, token, ids } = await t.grupoPronto();
    const role = (await t.chamar('POST', `${base}/roles`, {}, token)).json.role;
    const rb = `${base}/roles/${role.id}`;
    const item = (await t.chamar('POST', `${rb}/itens`, { descricao: 'Chopp', quantidade: 6, totalCentavos: 6000 }, token)).json.itens[0];
    await t.chamar('POST', `${rb}/atribuir`, { operacoes: [{ itemId: item.id, porcoes: [{ quantidade: 2, alvo: { tipo: 'pessoas', ids: [ids.João] } }] }] }, token);
    const r = await t.chamar('POST', `${rb}/resto-comum`, {}, token);
    expect(r.json.divisao.fechado).toBe(true);
    expect(r.json.itens[0].porcoes).toEqual([
      { quantidade: 2, alvo: { tipo: 'pessoas', ids: [ids.João] } },
      { quantidade: 4, alvo: { tipo: 'todos' } },
    ]);
  });

  it('tirar alguém do rolê limpa as porções dela', async () => {
    const { base, token, ids } = await t.grupoPronto();
    const role = (await t.chamar('POST', `${base}/roles`, {}, token)).json.role;
    const rb = `${base}/roles/${role.id}`;
    const item = (await t.chamar('POST', `${rb}/itens`, { descricao: 'Pizza', totalCentavos: 6000 }, token)).json.itens[0];
    await t.chamar('POST', `${rb}/atribuir`, { operacoes: [{ itemId: item.id, porcoes: [{ quantidade: 1, alvo: { tipo: 'pessoas', ids: [ids.Zé, ids.Maria] } }] }] }, token);
    const r = await t.chamar('DELETE', `${rb}/participantes/${ids.Zé}`, undefined, token);
    expect(r.json.participantes.map((p: { membroId: string }) => p.membroId)).not.toContain(ids.Zé);
    expect(r.json.itens[0].porcoes[0].alvo.ids).toEqual([ids.Maria]);
  });

  it('editar quantidade recalcula pelo unitário e o polling por versão economiza', async () => {
    const { base, token } = await t.grupoPronto();
    const role = (await t.chamar('POST', `${base}/roles`, {}, token)).json.role;
    const rb = `${base}/roles/${role.id}`;
    const r1 = await t.chamar('POST', `${rb}/itens`, { descricao: 'Chopp', quantidade: 2, valorUnitarioCentavos: 1000 }, token);
    const r2 = await t.chamar('PATCH', `${rb}/itens/${r1.json.itens[0].id}`, { quantidade: 5 }, token);
    expect(r2.json.itens[0].totalCentavos).toBe(5000);
    const igual = await t.chamar('GET', `${rb}?seMudouDe=${r2.json.role.versao}`, undefined, token);
    expect(igual.json).toEqual({ mudou: false, versao: r2.json.role.versao });
  });

  it('serviço igual escondido nas configurações do rolê', async () => {
    const { base, token, ids } = await t.grupoPronto();
    const role = (await t.chamar('POST', `${base}/roles`, { participantes: [ids.Fabio, ids.João] }, token)).json.role;
    const rb = `${base}/roles/${role.id}`;
    const it1 = (await t.chamar('POST', `${rb}/itens`, { descricao: 'Vinho', totalCentavos: 10000 }, token)).json.itens[0];
    const it2 = (await t.chamar('POST', `${rb}/itens`, { descricao: 'Água', totalCentavos: 1000 }, token)).json.itens[1];
    await t.chamar(
      'POST',
      `${rb}/atribuir`,
      {
        operacoes: [
          { itemId: it1.id, porcoes: [{ quantidade: 1, alvo: { tipo: 'pessoas', ids: [ids.Fabio] } }] },
          { itemId: it2.id, porcoes: [{ quantidade: 1, alvo: { tipo: 'pessoas', ids: [ids.João] } }] },
        ],
      },
      token,
    );
    const r = await t.chamar('PATCH', rb, { servico: { modo: 'igual' } }, token);
    expect(r.json.divisao.partes.map((p: { servicoCentavos: number }) => p.servicoCentavos)).toEqual([550, 550]);
  });

  it('rolê cancelado não aceita mais mudanças', async () => {
    const { base, token } = await t.grupoPronto();
    const role = (await t.chamar('POST', `${base}/roles`, {}, token)).json.role;
    await t.chamar('POST', `${base}/roles/${role.id}/cancelar`, {}, token);
    const r = await t.chamar('POST', `${base}/roles/${role.id}/itens`, { descricao: 'X', totalCentavos: 100 }, token);
    expect(r.status).toBe(409);
  });
});
