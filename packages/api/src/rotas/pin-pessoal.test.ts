import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { criarAmbienteTeste, type AmbienteTeste } from '../testes/apoio';

let t: AmbienteTeste;
beforeEach(async () => {
  t = await criarAmbienteTeste({ env: { SAIDEIRA_ALLOWLIST: 'ligada', SAIDEIRA_ADMIN_SENHA: 'senha-de-teste-123' } });
  await req('POST', '/api/admin/allowlist', { telefone: '16991230000', nome: 'Fabio' }, admin);
});
afterEach(() => t.fechar());

const admin = { 'X-Admin-Senha': 'senha-de-teste-123' };
async function req(metodo: string, caminho: string, corpo?: unknown, headers: Record<string, string> = {}) {
  const r = await t.app.request(caminho, {
    method: metodo,
    headers: { ...(corpo !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  return { status: r.status, json: (await r.json()) as any };
}
const entrar = (pin?: string) => req('POST', '/api/conta/entrar', { telefone: '(16) 99123-0000', ...(pin ? { pin } : {}) });

describe('PIN pessoal', () => {
  it('primeiro login pede pra criar o PIN; os outros pedem o PIN', async () => {
    expect((await entrar()).json).toEqual({ etapa: 'criar_pin', visitante: false });
    const criou = await entrar('4821');
    expect(criou.status).toBe(201);
    expect(criou.json.token).toBeTruthy();

    expect((await entrar()).json).toEqual({ etapa: 'pedir_pin', visitante: false });
    expect((await entrar('4821')).status).toBe(201);
  });

  it('PIN errado não entra e, errando demais, trava o número', async () => {
    await entrar('4821');
    const errado = await entrar('0000');
    expect(errado.status).toBe(401);
    expect(errado.json.erro).toBe('pin_errado');
    for (let i = 0; i < 4; i++) await entrar('0000');
    const travado = await entrar('4821');
    expect(travado.status).toBe(429);
    expect(travado.json.erro).toBe('pin_travado');
    t.avancar(6 * 60_000);
    expect((await entrar('4821')).status).toBe(201);
  });

  it('PIN tem que ter 4 números', async () => {
    expect((await entrar('12')).status).toBe(400);
    expect((await entrar('abcd')).status).toBe(400);
  });

  it('quem já estava logado sem PIN cria o dele; depois disso não dá pra trocar por ali', async () => {
    // aparelho logado de antes do PIN existir
    await entrar('4821');
    await req('DELETE', '/api/admin/allowlist/5516991230000/pin', undefined, admin);
    const token = (await req('POST', '/api/conta/entrar', { telefone: '16991230000', pin: '1111' })).json.token;
    await req('DELETE', '/api/admin/allowlist/5516991230000/pin', undefined, admin);
    const conta = { 'X-Saideira-Conta': token };

    expect((await req('GET', '/api/conta', undefined, conta)).json.conta.temPin).toBe(false);
    expect((await req('POST', '/api/conta/pin', { pin: '7392' }, conta)).status).toBe(200);
    expect((await req('GET', '/api/conta', undefined, conta)).json.conta.temPin).toBe(true);
    expect((await req('POST', '/api/conta/pin', { pin: '0000' }, conta)).status).toBe(409);
    expect((await entrar('7392')).status).toBe(201);
  });

  it('o patrão zera o PIN de quem esqueceu', async () => {
    await entrar('4821');
    expect((await req('GET', '/api/admin/allowlist', undefined, admin)).json.numeros[0].temPin).toBe(true);
    await req('DELETE', '/api/admin/allowlist/5516991230000/pin', undefined, admin);
    expect((await entrar()).json).toEqual({ etapa: 'criar_pin', visitante: false });
  });
});
