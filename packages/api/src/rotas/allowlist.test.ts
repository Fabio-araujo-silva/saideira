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
const admin = { 'X-Admin-Senha': 'senha-de-teste-123' };

describe('beta fechado (allowlist)', () => {
  it('sem conta a API fecha; saúde e Pix público continuam abertos', async () => {
    expect((await req('POST', '/api/grupos', { nome: 'X', voce: { nome: 'A' } })).json.erro).toBe('conta_necessaria');
    expect((await req('GET', '/api/saude')).status).toBe(200);
    expect((await req('GET', '/api/p/token-que-nao-existe')).status).toBe(404);
  });

  it('número fora da lista não entra', async () => {
    const r = await req('POST', '/api/conta/entrar', { telefone: '(16) 99123-4567' });
    expect(r.status).toBe(403);
    expect(r.json.erro).toBe('nao_liberado');
  });

  it('o admin libera, a pessoa entra e usa; quem ela cadastra também fica liberado', async () => {
    expect((await req('POST', '/api/admin/allowlist', { telefone: '16991234567' }, { 'X-Admin-Senha': 'errada' })).status).toBe(401);
    expect((await req('POST', '/api/admin/allowlist', { telefone: '(16) 99123-4567', nome: 'Fabio' }, admin)).status).toBe(201);

    const entrou = await req('POST', '/api/conta/entrar', { telefone: '16 99123 4567', pin: '2468' });
    expect(entrou.status).toBe(201);
    const conta = { 'X-Saideira-Conta': entrou.json.token };
    const grupo = await req('POST', '/api/grupos', { nome: 'Quinta', voce: { nome: 'Fabio', telefone: '16991234567' } }, conta);
    expect(grupo.status).toBe(201);

    // cadastrar a Maria com número libera a Maria, convidada pelo Fabio
    const sessao = { ...conta, Authorization: `Bearer ${grupo.json.token}` };
    const maria = await req('POST', `/api/grupos/${grupo.json.grupo.slug}/membros`, { nome: 'Maria', telefone: '(16) 98888-7777' }, sessao);
    expect(maria.status).toBe(201);
    const lista = (await req('GET', '/api/admin/allowlist', undefined, admin)).json.numeros;
    expect(lista.map((n: { telefone: string }) => n.telefone)).toEqual(['5516991234567', '5516988887777']);
    expect(lista[1].convidadoPor).toContain('99123-4567');

    const entrouMaria = await req('POST', '/api/conta/entrar', { telefone: '16988887777', pin: '1357' });
    expect(entrouMaria.status).toBe(201);

    // tirar da lista corta o acesso na hora
    await req('DELETE', '/api/admin/allowlist/5516988887777', undefined, admin);
    const depois = await req('GET', '/api/conta', undefined, { 'X-Saideira-Conta': entrouMaria.json.token });
    expect(depois.status).toBe(401);
    expect((await req('GET', '/api/conta', undefined, conta)).json.conta.telefone).toBe('5516991234567');
  });

  it('freia quem chuta a senha do painel', async () => {
    for (let i = 0; i < 10; i++) await req('GET', '/api/admin/allowlist', undefined, { 'X-Admin-Senha': `errada${i}` });
    expect((await req('GET', '/api/admin/allowlist', undefined, admin)).status).toBe(429);
  });

  it('freia quem sai chutando números', async () => {
    for (let i = 0; i < 12; i++) await req('POST', '/api/conta/entrar', { telefone: `169900000${String(i).padStart(2, '0')}` });
    expect((await req('POST', '/api/conta/entrar', { telefone: '16990000099' })).status).toBe(429);
  });
});
