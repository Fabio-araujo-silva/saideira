import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { criarAmbienteTeste, type AmbienteTeste } from '../testes/apoio';

let t: AmbienteTeste;
beforeEach(async () => {
  t = await criarAmbienteTeste({ env: { SAIDEIRA_ALLOWLIST: 'ligada', SAIDEIRA_ADMIN_SENHA: 'senha-de-teste-123' } });
});
afterEach(() => t.fechar());

async function req(metodo: string, caminho: string, corpo?: unknown, headers: Record<string, string> = {}) {
  const r = await t.app.request(caminho, {
    method: metodo,
    headers: { ...(corpo !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  return { status: r.status, json: (await r.json()) as any };
}
const h = (conta: string, sessao?: string) => ({ 'X-Saideira-Conta': conta, ...(sessao ? { Authorization: `Bearer ${sessao}` } : {}) });

async function entrar(telefone: string) {
  return (await req('POST', '/api/conta/entrar', { telefone, pin: '2468' })).json.token as string;
}

/** Fabio tem dois grupos: Faculdade (com a Ana) e Trampo (com a Bia). */
async function cenario() {
  await req('POST', '/api/admin/allowlist', { telefone: '16991230000', nome: 'Fabio' }, { 'X-Admin-Senha': 'senha-de-teste-123' });
  const conta = await entrar('16991230000');
  const facul = (await req('POST', '/api/grupos', { nome: 'Faculdade', pin: '1111', voce: { nome: 'Fabio', telefone: '16991230000' } }, h(conta))).json;
  const ana = (await req('POST', `/api/grupos/${facul.grupo.slug}/membros`, { nome: 'Ana', telefone: '16988887777', chavePix: 'ana@exemplo.com' }, h(conta, facul.token))).json.membro;
  const trampo = (await req('POST', '/api/grupos', { nome: 'Trampo', pin: '2222', voce: { nome: 'Fabio', telefone: '16991230000' } }, h(conta))).json;
  await req('POST', `/api/grupos/${trampo.grupo.slug}/membros`, { nome: 'Bia', telefone: '16977776666' }, h(conta, trampo.token));
  const role = (await req('POST', `/api/grupos/${trampo.grupo.slug}/roles`, { pin: '3333' }, h(conta, trampo.token))).json.role;
  return { conta, facul, trampo, ana, rb: `/api/grupos/${trampo.grupo.slug}/roles/${role.id}` };
}

describe('gente de outros grupos num rolê', () => {
  it('lista a galera de todos os grupos do número, sem a própria pessoa', async () => {
    const { conta } = await cenario();
    const r = await req('GET', '/api/conta/pessoas', undefined, h(conta));
    expect(r.json.pessoas.map((p: { nome: string; grupo: string }) => `${p.nome}/${p.grupo}`)).toEqual(['Ana/Faculdade', 'Bia/Trampo']);
  });

  it('chamar a Ana (da Faculdade) pro rolê do Trampo: entra só no rolê, não na galera', async () => {
    const { conta, trampo, ana, rb } = await cenario();
    const r = await req('POST', `${rb}/participantes`, { pessoas: [ana.id] }, h(conta, trampo.token));
    expect(r.status).toBe(200);
    const grupo = (await req('GET', `/api/grupos/${trampo.grupo.slug}`, undefined, h(conta, trampo.token))).json;
    const anaAqui = grupo.membros.find((m: { nome: string }) => m.nome === 'Ana');
    expect(anaAqui).toMatchObject({ soDoRole: true, chavePix: 'ana@exemplo.com' });
    expect(r.json.participantes.map((p: { membroId: string }) => p.membroId)).toContain(anaAqui.id);

    // não vira sugestão de rolê novo no Trampo
    const sug = (await req('GET', `/api/grupos/${trampo.grupo.slug}/roles/sugestao-participantes`, undefined, h(conta, trampo.token))).json;
    expect(sug.sugestoes.map((s: { membroId: string }) => s.membroId)).not.toContain(anaAqui.id);

    // chamar de novo reaproveita a mesma Ana
    await req('POST', `${rb}/participantes`, { pessoas: [ana.id] }, h(conta, trampo.token));
    const de_novo = (await req('GET', `/api/grupos/${trampo.grupo.slug}`, undefined, h(conta, trampo.token))).json;
    expect(de_novo.membros.filter((m: { nome: string }) => m.nome === 'Ana')).toHaveLength(1);

    // e a Ana, entrando com o número dela, não ganha o grupo Trampo
    const contaAna = await entrar('16988887777');
    const grupos = (await req('POST', '/api/conta/grupos', { tenho: [] }, h(contaAna))).json.grupos;
    expect(grupos.map((g: { nomeGrupo: string }) => g.nomeGrupo)).toEqual(['Faculdade']);
  });

  it('não dá pra trazer gente de um grupo que não é seu', async () => {
    const { trampo, rb, conta } = await cenario();
    await req('POST', '/api/admin/allowlist', { telefone: '16955554444' }, { 'X-Admin-Senha': 'senha-de-teste-123' });
    const outro = await entrar('16955554444');
    const alheio = (await req('POST', '/api/grupos', { nome: 'Alheio', pin: '4444', voce: { nome: 'Zé', telefone: '16955554444' } }, h(outro))).json;
    const r = await req('POST', `${rb}/participantes`, { pessoas: [alheio.eu.id] }, h(conta, trampo.token));
    expect(r.status).toBe(403);
  });

  it('cadastrar na galera quem era só do rolê promove a pessoa', async () => {
    const { conta, trampo, ana, rb } = await cenario();
    await req('POST', `${rb}/participantes`, { pessoas: [ana.id] }, h(conta, trampo.token));
    const r = await req('POST', `/api/grupos/${trampo.grupo.slug}/membros`, { nome: 'Ana Clara', telefone: '(16) 98888-7777' }, h(conta, trampo.token));
    expect(r.status).toBe(201);
    expect(r.json.membro).toMatchObject({ nome: 'Ana Clara', soDoRole: false });
  });
});

describe('adicionar pessoa começa pelo número', () => {
  it('número conhecido traz os dados; desconhecido não traz nada', async () => {
    const { conta } = await cenario();
    const ana = await req('GET', '/api/conta/numero/(16)%2098888-7777', undefined, h(conta));
    expect(ana.json.pessoa).toMatchObject({ nome: 'Ana', chavePix: 'ana@exemplo.com' });
    expect((await req('GET', '/api/conta/numero/16911112222', undefined, h(conta))).json.pessoa).toBeNull();
    expect((await req('GET', '/api/conta/numero/123', undefined, h(conta))).status).toBe(400);
  });
});
