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

/** Um aparelho novo entrando com o número. */
async function entrar(telefone: string) {
  const r = await req('POST', '/api/conta/entrar', { telefone, pin: '2468' });
  expect(r.status).toBe(201);
  return { conta: r.json.token as string, nome: r.json.nome as string | null };
}

const comConta = (conta: string, sessao?: string) => ({ 'X-Saideira-Conta': conta, ...(sessao ? { Authorization: `Bearer ${sessao}` } : {}) });

async function sincronizar(conta: string, tenho: string[] = []) {
  const r = await req('POST', '/api/conta/grupos', { tenho }, comConta(conta));
  expect(r.status).toBe(200);
  return r.json.grupos as { slug: string; nomeGrupo: string; membroId: string | null; token: string | null }[];
}

/** Fabio (liberado pelo patrão) cria o grupo e cadastra a Ana com o número dela. */
async function cenario() {
  await req('POST', '/api/admin/allowlist', { telefone: '16991230000', nome: 'Fabio' }, { 'X-Admin-Senha': 'senha-de-teste-123' });
  const celular = await entrar('(16) 99123-0000');
  const criado = await req('POST', '/api/grupos', { nome: 'Quinta do bar', pin: '1234', voce: { nome: 'Fabio', telefone: '16991230000' } }, comConta(celular.conta));
  const { slug } = criado.json.grupo;
  const ana = await req('POST', `/api/grupos/${slug}/membros`, { nome: 'Ana', telefone: '16988887777' }, comConta(celular.conta, criado.json.token));
  expect(ana.status).toBe(201);
  return { slug, euId: criado.json.eu.id as string, celular, sessaoCelular: criado.json.token as string };
}

describe('o número é o login', () => {
  it('aparelho novo entra com o número e já recebe o grupo, como ele mesmo', async () => {
    const { slug, euId } = await cenario();
    const pc = await entrar('16991230000');
    expect(pc.nome).toBe('Fabio');

    const grupos = await sincronizar(pc.conta);
    expect(grupos).toHaveLength(1);
    expect(grupos[0]).toMatchObject({ slug, nomeGrupo: 'Quinta do bar', membroId: euId });
    expect(grupos[0]!.token).toBeTruthy();

    // A sessão aberta pelo número funciona sem PIN e já sabe quem é.
    const grupo = await req('GET', `/api/grupos/${slug}`, undefined, comConta(pc.conta, grupos[0]!.token!));
    expect(grupo.status).toBe(200);
    expect(grupo.json.eu.nome).toBe('Fabio');
  });

  it('quem foi cadastrado na galera recebe o grupo ao entrar com o número', async () => {
    const { slug } = await cenario();
    const ana = await entrar('16988887777');
    expect(ana.nome).toBe('Ana');
    const [grupo] = await sincronizar(ana.conta);
    const g = await req('GET', `/api/grupos/${slug}`, undefined, comConta(ana.conta, grupo!.token!));
    expect(g.json.eu.nome).toBe('Ana');
  });

  it('não abre sessão de novo para o grupo que o aparelho já tem', async () => {
    const { slug, celular } = await cenario();
    const grupos = await sincronizar(celular.conta, [slug]);
    expect(grupos).toEqual([expect.objectContaining({ slug, token: null })]);
  });

  it('quem sai do grupo não recebe ele de volta em outro aparelho; voltar pelo PIN religa', async () => {
    const { slug, euId, celular, sessaoCelular } = await cenario();
    expect((await req('POST', `/api/grupos/${slug}/sair`, {}, comConta(celular.conta, sessaoCelular))).status).toBe(200);

    const pc = await entrar('16991230000');
    expect(await sincronizar(pc.conta)).toEqual([]);

    const pin = await req('POST', `/api/acesso/${slug}`, { pin: '1234' }, comConta(pc.conta));
    await req('POST', `/api/grupos/${slug}/eu`, { membroId: euId }, comConta(pc.conta, pin.json.token));
    const tablet = await entrar('16991230000');
    expect((await sincronizar(tablet.conta)).map((g) => g.slug)).toEqual([slug]);
  });

  it('número sem grupo nenhum recebe lista vazia', async () => {
    await req('POST', '/api/admin/allowlist', { telefone: '16977776666' }, { 'X-Admin-Senha': 'senha-de-teste-123' });
    const sozinho = await entrar('16977776666');
    expect(await sincronizar(sozinho.conta)).toEqual([]);
  });
});
