import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { criarAmbienteTeste, type AmbienteTeste } from '../testes/apoio';

let t: AmbienteTeste;
beforeEach(async () => {
  t = await criarAmbienteTeste();
});
afterEach(() => t.fechar());

/** Fabio cria o rolê; João entra no grupo com o PIN e abre o mesmo rolê. */
async function cenario() {
  const g = await t.grupoPronto();
  const role = (await t.chamar('POST', `${g.base}/roles`, {}, g.token)).json.role;
  await t.chamar('POST', `${g.base}/roles/${role.id}/itens`, { descricao: 'Chopp', quantidade: 2, totalCentavos: 2000 }, g.token);
  const pin = await t.chamar('POST', `/api/acesso/${g.slug}`, { pin: '1234' });
  await t.chamar('POST', `${g.base}/eu`, { membroId: g.ids['João'] }, pin.json.token);
  return { ...g, rb: `${g.base}/roles/${role.id}`, tokenJoao: pin.json.token as string };
}

describe('áudio e sugestão são de quem criou o rolê', () => {
  it('quem não criou leva 403 na frase, na sugestão e na voz do cardápio', async () => {
    const { rb, tokenJoao } = await cenario();
    for (const [caminho, corpo] of [
      ['/ia/atribuir', { texto: 'o chopp foi meu' }],
      ['/ia/sugerir', {}],
      ['/pedido/cardapio/voz', { texto: 'põe coca 7 reais' }],
    ] as const) {
      const r = await t.chamar('POST', `${rb}${caminho}`, corpo, tokenJoao);
      expect(r.status, caminho).toBe(403);
      expect(r.json.erro).toBe('so_admin_do_role');
    }
    expect(t.ia.interpretarAtribuicao).not.toHaveBeenCalled();
    expect(t.ia.sugerirAtribuicao).not.toHaveBeenCalled();
    expect(t.ia.editarCardapio).not.toHaveBeenCalled();
  });

  it('quem não criou continua marcando os itens tocando', async () => {
    const { rb, tokenJoao, token, ids } = await cenario();
    const item = (await t.chamar('GET', rb, undefined, token)).json.itens[0];
    const r = await t.chamar('POST', `${rb}/atribuir`, { operacoes: [{ itemId: item.id, porcoes: [{ quantidade: 2, alvo: { tipo: 'pessoas', ids: [ids['João']] } }] }] }, tokenJoao);
    expect(r.status).toBe(200);
  });

  it('quem criou usa a frase normalmente', async () => {
    const { rb, token } = await cenario();
    t.ia.interpretarAtribuicao.mockResolvedValueOnce({ atribuicoes: [], duvidas: ['de quem?'] });
    expect((await t.chamar('POST', `${rb}/ia/atribuir`, { texto: 'o chopp foi meu' }, token)).status).toBe(200);
  });
});

describe('excluir rolê', () => {
  it('só quem criou exclui, e o rolê some com itens e tudo', async () => {
    const { rb, token, tokenJoao, base } = await cenario();
    const negado = await t.chamar('DELETE', rb, undefined, tokenJoao);
    expect(negado.status).toBe(403);
    expect((await t.chamar('DELETE', rb, undefined, token)).status).toBe(200);
    expect((await t.chamar('GET', rb, undefined, token)).status).toBe(404);
    expect((await t.chamar('GET', `${base}/roles`, undefined, token)).json.roles).toHaveLength(0);
  });

  it('rolê que já gerou cobrança não sai (mexeria nos saldos)', async () => {
    const g = await t.grupoPronto();
    const role = (await t.chamar('POST', `${g.base}/roles`, {}, g.token)).json.role;
    const rb = `${g.base}/roles/${role.id}`;
    await t.chamar('PATCH', rb, { servico: { modo: 'nenhum' } }, g.token);
    await t.chamar('POST', `${rb}/itens`, { descricao: 'Rodada', totalCentavos: 12000 }, g.token);
    await t.chamar('POST', `${rb}/resto-comum`, {}, g.token);
    expect((await t.chamar('POST', `${rb}/fechar`, { decisoes: [] }, g.token)).status).toBe(200);
    const r = await t.chamar('DELETE', rb, undefined, g.token);
    expect(r.status).toBe(409);
    expect(r.json.erro).toBe('role_com_cobranca');
  });

  it('rolê cancelado também pode ser excluído', async () => {
    const { rb, token } = await cenario();
    await t.chamar('POST', `${rb}/cancelar`, {}, token);
    expect((await t.chamar('DELETE', rb, undefined, token)).status).toBe(200);
  });
});
