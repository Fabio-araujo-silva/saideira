import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { criarAmbienteTeste, type AmbienteTeste } from '../testes/apoio';

let t: AmbienteTeste;
beforeEach(async () => {
  t = await criarAmbienteTeste();
});
afterEach(() => t.fechar());

describe('criar grupo e entrar', () => {
  it('cria o grupo, já entra como criador e vê o grupo', async () => {
    const r = await t.chamar('POST', '/api/grupos', { nome: 'Quinta', pin: '4821', voce: { nome: 'Fabio', telefone: '(16) 99123-4567' } });
    expect(r.status).toBe(201);
    expect(r.json.grupo.slug).toMatch(/^[A-Za-z0-9]{10}$/);
    expect(r.json.eu.telefone).toBe('5516991234567');

    const g = await t.chamar('GET', `/api/grupos/${r.json.grupo.slug}`, undefined, r.json.token);
    expect(g.status).toBe(200);
    expect(g.json.eu.nome).toBe('Fabio');
    expect(g.json.membros).toHaveLength(1);
  });

  it('sem token ou com token de outro grupo não entra', async () => {
    const a = await t.chamar('POST', '/api/grupos', { nome: 'A', pin: '1111', voce: { nome: 'Ana' } });
    const b = await t.chamar('POST', '/api/grupos', { nome: 'B', pin: '2222', voce: { nome: 'Bia' } });
    expect((await t.chamar('GET', `/api/grupos/${a.json.grupo.slug}`)).status).toBe(401);
    expect((await t.chamar('GET', `/api/grupos/${a.json.grupo.slug}`, undefined, b.json.token)).status).toBe(401);
  });

  it('PIN certo dá sessão sem membro; depois escolhe quem é', async () => {
    const { slug } = await t.grupoPronto();
    const publico = await t.chamar('GET', `/api/acesso/${slug}`);
    expect(publico.json.nome).toBe('Quinta do bar');

    const entrou = await t.chamar('POST', `/api/acesso/${slug}`, { pin: '1234' });
    expect(entrou.status).toBe(200);
    expect(entrou.json.membros.map((m: { nome: string }) => m.nome)).toContain('Maria');

    const semEu = await t.chamar('POST', `/api/grupos/${slug}/membros`, { nome: 'X' }, entrou.json.token);
    expect(semEu.status).toBe(400);

    const maria = entrou.json.membros.find((m: { nome: string }) => m.nome === 'Maria');
    const eu = await t.chamar('POST', `/api/grupos/${slug}/eu`, { membroId: maria.id }, entrou.json.token);
    expect(eu.json.eu.nome).toBe('Maria');
    const g = await t.chamar('GET', `/api/grupos/${slug}`, undefined, entrou.json.token);
    expect(g.json.eu.id).toBe(maria.id);
  });

  it('erra o PIN 5 vezes e o grupo trava, mesmo com o PIN certo', async () => {
    const { slug } = await t.grupoPronto();
    for (let i = 0; i < 5; i++) {
      const r = await t.chamar('POST', `/api/acesso/${slug}`, { pin: '0000' });
      expect(r.status).toBe(401);
    }
    const travado = await t.chamar('POST', `/api/acesso/${slug}`, { pin: '1234' });
    expect(travado.status).toBe(429);
    expect(travado.json.erro).toBe('pin_travado');

    t.avancar(6 * 60_000);
    expect((await t.chamar('POST', `/api/acesso/${slug}`, { pin: '1234' })).status).toBe(200);
  });

  it('valida o corpo com mensagem amigável', async () => {
    const r = await t.chamar('POST', '/api/grupos', { nome: '', pin: '12', voce: { nome: 'A' } });
    expect(r.status).toBe(400);
    expect(r.json.detalhes.map((d: { campo: string }) => d.campo)).toEqual(expect.arrayContaining(['nome', 'pin']));
  });
});

describe('galera', () => {
  it('cadastra, edita e normaliza WhatsApp e chave Pix', async () => {
    const { base, token, ids } = await t.grupoPronto();
    const r = await t.chamar('PATCH', `${base}/membros/${ids.João}`, { chavePix: '529.982.247-25', nomePix: 'João P' }, token);
    expect(r.json.membro).toMatchObject({ chavePix: '52998224725', tipoChavePix: 'cpf', chavePixExibicao: '529.982.247-25' });

    const ruim = await t.chamar('PATCH', `${base}/membros/${ids.João}`, { telefone: '123' }, token);
    expect(ruim.status).toBe(400);
  });

  it('não deixa dois membros com o mesmo WhatsApp', async () => {
    const { base, token } = await t.grupoPronto();
    const r = await t.chamar('POST', `${base}/membros`, { nome: 'Clone', telefone: '16991230001' }, token);
    expect(r.status).toBe(409);
    expect(r.json.erro).toBe('telefone_repetido');
  });

  it('remove quem não tem saldo e some da lista', async () => {
    const { base, token, ids } = await t.grupoPronto();
    expect((await t.chamar('DELETE', `${base}/membros/${ids.Zé}`, undefined, token)).status).toBe(200);
    const g = await t.chamar('GET', base, undefined, token);
    expect(g.json.membros.map((m: { nome: string }) => m.nome)).not.toContain('Zé');
  });

  it('registra a atividade de quem fez', async () => {
    const { base, token } = await t.grupoPronto();
    const r = await t.chamar('GET', `${base}/atividades`, undefined, token);
    expect(r.json.atividades.map((a: { tipo: string }) => a.tipo)).toEqual(expect.arrayContaining(['grupo_criado', 'membro_criado']));
  });

  it('troca o PIN e pode derrubar os outros aparelhos', async () => {
    const { slug, base, token } = await t.grupoPronto();
    const outro = await t.chamar('POST', `/api/acesso/${slug}`, { pin: '1234' });
    const r = await t.chamar('POST', `${base}/pin`, { pinAtual: '1234', pinNovo: '9876', desconectarOutros: true }, token);
    expect(r.status).toBe(200);
    expect((await t.chamar('GET', base, undefined, outro.json.token)).status).toBe(401);
    expect((await t.chamar('GET', base, undefined, token)).status).toBe(200);
    expect((await t.chamar('POST', `/api/acesso/${slug}`, { pin: '9876' })).status).toBe(200);
  });
});
