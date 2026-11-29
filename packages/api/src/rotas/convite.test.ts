import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { criarAmbienteTeste, type AmbienteTeste } from '../testes/apoio';

let t: AmbienteTeste;
beforeEach(async () => {
  t = await criarAmbienteTeste();
});
afterEach(() => t.fechar());

async function roleComConvite(opcoes: { convidadosMarcam?: boolean } = {}) {
  const g = await t.grupoPronto();
  const r = await t.chamar('POST', `${g.base}/roles`, { pin: '4821', ...opcoes }, g.token);
  const rb = `${g.base}/roles/${r.json.role.id}`;
  await t.chamar('POST', `${rb}/itens`, { descricao: 'Chopp', quantidade: 4, totalCentavos: 4000 }, g.token);
  await t.chamar('POST', `${rb}/itens`, { descricao: 'Fritas', totalCentavos: 3000 }, g.token);
  const convite = await t.chamar('GET', `${rb}/convite`, undefined, g.token);
  return { ...g, rb, codigo: convite.json.codigo as string, convite: convite.json };
}

describe('link do rolê', () => {
  it('quem administra vê o código e a senha escolhida', async () => {
    const { convite } = await roleComConvite();
    expect(convite).toMatchObject({ pin: '4821', convidadosMarcam: true });
    expect(convite.codigo).toMatch(/^[A-Za-z0-9]{10}$/);
  });

  it('sem senha mostra só o nome do rolê; senha errada não entra', async () => {
    const { codigo } = await roleComConvite();
    const info = await t.chamar('GET', `/api/convite/${codigo}`);
    expect(info.json).toMatchObject({ nome: 'Rolê de quinta', grupo: 'Quinta do bar' });
    expect((await t.chamar('POST', `/api/convite/${codigo}`, { pin: '0000' })).status).toBe(401);
    expect((await t.chamar('GET', `/api/convite/${codigo}/conta`)).status).toBe(401);
  });

  it('com a senha vê a conta, sem telefone nem chave Pix de ninguém', async () => {
    const { codigo } = await roleComConvite();
    const { token } = (await t.chamar('POST', `/api/convite/${codigo}`, { pin: '4821' })).json;
    const conta = await t.chamar('GET', `/api/convite/${codigo}/conta`, undefined, token);
    expect(conta.status).toBe(200);
    expect(conta.json.itens).toHaveLength(2);
    expect(conta.json.pessoas).toHaveLength(4);
    expect(conta.json.role.podeMarcar).toBe(true);
    const texto = JSON.stringify(conta.json);
    expect(texto).not.toContain('16991230');
    expect(texto).not.toContain('fabio@exemplo.com');
  });

  it('a senha do rolê não abre o grupo nem outros rolês', async () => {
    const { codigo, slug, base, token: tokenAdmin } = await roleComConvite();
    const { token } = (await t.chamar('POST', `/api/convite/${codigo}`, { pin: '4821' })).json;
    expect((await t.chamar('GET', base, undefined, token)).status).toBe(403);
    expect((await t.chamar('GET', `${base}/saldos`, undefined, token)).status).toBe(403);
    // outro rolê do mesmo grupo
    const outro = await t.chamar('POST', `${base}/roles`, { pin: '4821' }, tokenAdmin);
    const codigoOutro = (await t.chamar('GET', `${base}/roles/${outro.json.role.id}/convite`, undefined, tokenAdmin)).json.codigo;
    expect((await t.chamar('GET', `/api/convite/${codigoOutro}/conta`, undefined, token)).status).toBe(401);
    void slug;
  });

  it('convidado diz quem é e marca o que consumiu', async () => {
    const { codigo, ids, rb, token: tokenAdmin } = await roleComConvite();
    const { token } = (await t.chamar('POST', `/api/convite/${codigo}`, { pin: '4821' })).json;
    const semEu = await t.chamar('POST', `/api/convite/${codigo}/marcar`, { itemId: '00000000-0000-0000-0000-000000000000' }, token);
    expect(semEu.status).toBe(400);
    const eu = await t.chamar('POST', `/api/convite/${codigo}/eu`, { membroId: ids.Maria }, token);
    expect(eu.json.eu).toBe(ids.Maria);
    const fritas = eu.json.itens.find((i: { descricao: string }) => i.descricao === 'Fritas');
    const marcou = await t.chamar('POST', `/api/convite/${codigo}/marcar`, { itemId: fritas.id }, token);
    const parteMaria = marcou.json.divisao.partes.find((p: { membroId: string }) => p.membroId === ids.Maria);
    expect(parteMaria.consumoCentavos).toBe(3000);
    // quem administra vê na hora
    const admin = await t.chamar('GET', rb, undefined, tokenAdmin);
    expect(admin.json.itens.find((i: { descricao: string }) => i.descricao === 'Fritas').porcoes[0].alvo.ids).toEqual([ids.Maria]);
    // tocar de novo desmarca
    const desmarcou = await t.chamar('POST', `/api/convite/${codigo}/marcar`, { itemId: fritas.id }, token);
    expect(desmarcou.json.itens.find((i: { descricao: string }) => i.descricao === 'Fritas').porcoes).toEqual([]);
  });

  it('quando o rolê é "só ver", convidado não marca', async () => {
    const { codigo, ids } = await roleComConvite({ convidadosMarcam: false });
    const { token } = (await t.chamar('POST', `/api/convite/${codigo}`, { pin: '4821' })).json;
    const eu = await t.chamar('POST', `/api/convite/${codigo}/eu`, { membroId: ids.Maria }, token);
    expect(eu.json.role.podeMarcar).toBe(false);
    const r = await t.chamar('POST', `/api/convite/${codigo}/marcar`, { itemId: eu.json.itens[0].id }, token);
    expect(r.status).toBe(403);
  });

  it('trocar a senha vale na hora e erro demais trava só aquele rolê', async () => {
    const { codigo, rb, token: tokenAdmin } = await roleComConvite();
    await t.chamar('PATCH', `${rb}/convite`, { pin: '7777' }, tokenAdmin);
    expect((await t.chamar('POST', `/api/convite/${codigo}`, { pin: '4821' })).status).toBe(401);
    expect((await t.chamar('POST', `/api/convite/${codigo}`, { pin: '7777' })).status).toBe(200);
    for (let i = 0; i < 5; i++) await t.chamar('POST', `/api/convite/${codigo}`, { pin: '0000' });
    expect((await t.chamar('POST', `/api/convite/${codigo}`, { pin: '7777' })).status).toBe(429);
  });

  it('quem já está no grupo abre o link sem senha', async () => {
    const { codigo, token } = await roleComConvite();
    const conta = await t.chamar('GET', `/api/convite/${codigo}/conta`, undefined, token);
    expect(conta.status).toBe(200);
    expect(conta.json.admin).toBe(true);
  });
});

describe('criar grupo sem PIN', () => {
  it('o servidor sorteia e quem está no grupo consegue ver', async () => {
    const r = await t.chamar('POST', '/api/grupos', { nome: 'Turma', voce: { nome: 'Fabio' } });
    expect(r.json.pin).toMatch(/^\d{4}$/);
    const g = await t.chamar('GET', `/api/grupos/${r.json.grupo.slug}`, undefined, r.json.token);
    expect(g.json.pin).toBe(r.json.pin);
  });
});
