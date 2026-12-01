import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ComandaLida } from '../servicos/ia';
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

const leitura: ComandaLida = {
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
const foto = { base64: Buffer.from('jpeg-falso-com-bytes-suficientes').toString('base64'), tipoMidia: 'image/jpeg' };

/** Entra com o número (criando o PIN se precisar) e devolve o cabeçalho da conta. */
async function entrar(telefone: string, ip = '10.0.0.1') {
  const r = await req('POST', '/api/conta/entrar', { telefone, pin: '2468' }, { 'X-Forwarded-For': ip });
  return { ...r, conta: { 'X-Saideira-Conta': r.json.token as string } };
}

/** Cria um grupo com um rolê aberto e devolve os cabeçalhos pra mandar foto. */
async function grupoComRole(conta: Record<string, string>, telefone: string) {
  const g = await req('POST', '/api/grupos', { nome: 'Quinta', voce: { nome: 'Eu', telefone } }, conta);
  const h = { ...conta, Authorization: `Bearer ${g.json.token}` };
  const base = `/api/grupos/${g.json.grupo.slug}`;
  const role = (await req('POST', `${base}/roles`, {}, h)).json.role;
  return { h, base, rb: `${base}/roles/${role.id}` };
}

describe('visitante (número que ninguém cadastrou)', () => {
  it('entra sozinho, cria o PIN e sabe que tem 2 testes com IA', async () => {
    const pergunta = await req('POST', '/api/conta/entrar', { telefone: '(16) 99123-4567' });
    expect(pergunta.status).toBe(200);
    expect(pergunta.json).toEqual({ etapa: 'criar_pin', visitante: true });

    const v = await entrar('16991234567');
    expect(v.status).toBe(201);
    expect(v.json.visitante).toBe(true);
    expect(v.json.testesIaRestantes).toBe(2);
    expect((await req('GET', '/api/conta', undefined, v.conta)).json.conta).toMatchObject({ visitante: true, testesIaRestantes: 2, temPin: true });

    // depois do PIN criado, o próximo login pede o PIN (e continua visitante)
    expect((await req('POST', '/api/conta/entrar', { telefone: '16991234567' })).json).toEqual({ etapa: 'pedir_pin', visitante: true });
  });

  it('gasta só 2 chamadas de IA; a terceira não sai', async () => {
    const v = await entrar('16991234567');
    const { h, rb } = await grupoComRole(v.conta, '16991234567');
    t.ia.lerComanda.mockResolvedValue(leitura);

    expect((await req('POST', `${rb}/comandas`, { imagens: [foto] }, h)).status).toBe(200);
    expect((await req('GET', '/api/conta', undefined, v.conta)).json.conta.testesIaRestantes).toBe(1);
    expect((await req('POST', `${rb}/comandas`, { imagens: [foto] }, h)).status).toBe(200);

    const terceira = await req('POST', `${rb}/ia/atribuir`, { texto: 'o chopp foi meu' }, h);
    expect(terceira.status).toBe(403);
    expect(terceira.json.erro).toBe('limite_visitante');
    expect(t.ia.lerComanda).toHaveBeenCalledTimes(2);
    expect(t.ia.interpretarAtribuicao).not.toHaveBeenCalled();
    expect((await req('GET', '/api/conta', undefined, v.conta)).json.conta.testesIaRestantes).toBe(0);

    // o resto do app continua funcionando (só a IA acabou)
    expect((await req('POST', `${rb}/itens`, { descricao: 'Coca', totalCentavos: 700 }, h)).status).toBe(201);
  });

  it('autorizado não tem limite de IA', async () => {
    await req('POST', '/api/admin/allowlist', { telefone: '16991234567', nome: 'Fabio' }, admin);
    const a = await entrar('16991234567');
    expect(a.json.visitante).toBe(false);
    const { h, rb } = await grupoComRole(a.conta, '16991234567');
    t.ia.lerComanda.mockResolvedValue(leitura);
    for (let i = 0; i < 4; i++) expect((await req('POST', `${rb}/comandas`, { imagens: [foto] }, h)).status).toBe(200);
  });

  it('quem o visitante cadastra não entra, até alguém autorizado cadastrar também', async () => {
    const v = await entrar('16991234567');
    const { h, base } = await grupoComRole(v.conta, '16991234567');
    expect((await req('POST', `${base}/membros`, { nome: 'Maria', telefone: '(16) 98888-7777' }, h)).status).toBe(201);

    const barrada = await req('POST', '/api/conta/entrar', { telefone: '16988887777' });
    expect(barrada.status).toBe(403);
    expect(barrada.json.erro).toBe('nao_liberado');
    expect((await req('POST', '/api/conta/entrar', { telefone: '16988887777', pin: '1357' })).status).toBe(403);

    // um autorizado cadastra a Maria também: ela entra, já autorizada
    await req('POST', '/api/admin/allowlist', { telefone: '16977776666', nome: 'Fabio' }, admin);
    const a = await entrar('16977776666');
    const outro = await grupoComRole(a.conta, '16977776666');
    expect((await req('POST', `${outro.base}/membros`, { nome: 'Maria', telefone: '16988887777' }, outro.h)).status).toBe(201);
    const maria = await entrar('16988887777');
    expect(maria.status).toBe(201);
    expect(maria.json.visitante).toBe(false);
  });

  it('visitante cadastrado por um autorizado vira autorizado', async () => {
    const v = await entrar('16991234567');
    await req('POST', '/api/admin/allowlist', { telefone: '16977776666' }, admin);
    const a = await entrar('16977776666');
    const g = await grupoComRole(a.conta, '16977776666');
    await req('POST', `${g.base}/membros`, { nome: 'Visitante', telefone: '16991234567' }, g.h);
    expect((await req('GET', '/api/conta', undefined, v.conta)).json.conta).toMatchObject({ visitante: false, testesIaRestantes: null });
  });

  it('o patrão vê quem é visitante e autoriza pelo painel', async () => {
    await entrar('16991234567');
    let lista = (await req('GET', '/api/admin/allowlist', undefined, admin)).json.numeros;
    expect(lista[0]).toMatchObject({ telefone: '5516991234567', acesso: 'visitante', usosIa: 0 });
    await req('POST', '/api/admin/allowlist', { telefone: '16991234567' }, admin);
    lista = (await req('GET', '/api/admin/allowlist', undefined, admin)).json.numeros;
    expect(lista[0].acesso).toBe('autorizado');
  });

  it('freia quem cria número novo atrás de número novo do mesmo lugar', async () => {
    for (let i = 0; i < 3; i++) expect((await entrar(`169900000${i}0`)).status).toBe(201);
    const quarto = await entrar('16990000099');
    expect(quarto.status).toBe(429);
    expect(quarto.json.erro).toBe('muitos_visitantes');
    // de outro lugar ainda entra
    expect((await entrar('16990000099', '10.0.0.2')).status).toBe(201);
  });
});
