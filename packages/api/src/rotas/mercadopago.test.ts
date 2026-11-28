import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { contasMercadoPago, eventosMercadoPago } from '../db/schema';
import { salvarContaMercadoPago } from '../dominio/contaMp';
import { criarAmbienteTeste, type AmbienteTeste } from '../testes/apoio';

let t: AmbienteTeste;
beforeEach(async () => {
  t = await criarAmbienteTeste();
});
afterEach(() => t.fechar());

type Grupo = Awaited<ReturnType<AmbienteTeste['grupoPronto']>>;

async function fecharComMp(g: Grupo) {
  await salvarContaMercadoPago(t.deps, g.ids.Fabio!, { accessToken: 'APP_USR-fabio', refreshToken: null, expiraEm: null, userId: '1', origem: 'manual' });
  const role = (await t.chamar('POST', `${g.base}/roles`, {}, g.token)).json.role;
  const rb = `${g.base}/roles/${role.id}`;
  await t.chamar('PATCH', rb, { servico: { modo: 'nenhum' } }, g.token);
  await t.chamar('POST', `${rb}/itens`, { descricao: 'Rodada', totalCentavos: 6000 }, g.token);
  await t.chamar('POST', `${rb}/resto-comum`, {}, g.token);
  return (await t.chamar('POST', `${rb}/fechar`, {}, g.token)).json;
}

async function webhook(id: string) {
  return t.app.request('/api/mp/webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-signature': 'ts=1,v1=abc', 'x-request-id': 'r1' },
    body: JSON.stringify({ type: 'payment', action: 'payment.updated', data: { id } }),
  });
}

describe('webhook do Mercado Pago', () => {
  it('pagamento aprovado quita a cobrança uma vez só, mesmo com aviso repetido', async () => {
    const g = await t.grupoPronto(['João']);
    await fecharComMp(g);
    const cob = (await t.chamar('GET', `${g.base}/cobrancas`, undefined, g.token)).json.cobrancas[0];
    const idMp = [...t.mp.pagamentos.keys()][0]!;
    t.mp.aprovar(idMp);
    expect((await webhook(idMp)).status).toBe(200);
    expect((await webhook(idMp)).status).toBe(200);
    const depois = (await t.chamar('GET', `${g.base}/cobrancas`, undefined, g.token)).json.cobrancas[0];
    expect(depois).toMatchObject({ id: cob.id, status: 'paga', pagoCentavos: 3000 });
    const s = await t.chamar('GET', `${g.base}/saldos`, undefined, g.token);
    expect(s.json.meu.totalMeDevem).toBe(0);
  });

  it('assinatura inválida é guardada e recusada', async () => {
    const g = await t.grupoPronto(['João']);
    await fecharComMp(g);
    (t.mp.servico.assinaturaValida as unknown as { mockReturnValueOnce: (v: boolean) => void }).mockReturnValueOnce(false);
    const r = await webhook([...t.mp.pagamentos.keys()][0]!);
    expect(r.status).toBe(401);
    const eventos = await t.deps.db.select().from(eventosMercadoPago);
    expect(eventos[0]!.assinaturaOk).toBe(false);
  });

  it('aviso de pagamento desconhecido é ignorado sem erro', async () => {
    expect((await webhook('999999')).status).toBe(200);
  });

  it('sincronizar manualmente também quita', async () => {
    const g = await t.grupoPronto(['João']);
    await fecharComMp(g);
    const cob = (await t.chamar('GET', `${g.base}/cobrancas`, undefined, g.token)).json.cobrancas[0];
    t.mp.aprovar([...t.mp.pagamentos.keys()][0]!);
    const r = await t.chamar('POST', `${g.base}/cobrancas/${cob.id}/sincronizar`, {}, g.token);
    expect(r.json.cobranca.status).toBe('paga');
  });
});

describe('conectar conta', () => {
  it('OAuth: gera a URL, troca o código e guarda o token cifrado', async () => {
    const g = await t.grupoPronto();
    const r = await t.chamar('GET', `${g.base}/mp/conectar`, undefined, g.token);
    const estado = new URL(r.json.url).searchParams.get('state')!;
    const volta = await t.app.request(`/api/mp/retorno?code=TG-abc&state=${estado}`);
    expect(volta.status).toBe(302);
    expect(volta.headers.get('location')).toBe(`https://saideira.teste/g/${g.slug}/eu?mp=ok`);
    const [conta] = await t.deps.db.select().from(contasMercadoPago);
    expect(conta!.accessTokenCifrado).not.toContain('APP_USR');
    expect(conta!.origem).toBe('oauth');
    // estado é de uso único
    expect((await t.app.request(`/api/mp/retorno?code=TG-abc&state=${estado}`)).headers.get('location')).toContain('mp=expirou');
    const grupo = await t.chamar('GET', g.base, undefined, g.token);
    expect(grupo.json.eu.mercadoPagoConectado).toBe(true);
  });

  it('token manual precisa ter cara de token do Mercado Pago', async () => {
    const g = await t.grupoPronto();
    expect((await t.chamar('POST', `${g.base}/mp/token`, { accessToken: 'qualquer-coisa-com-mais-de-vinte' }, g.token)).status).toBe(400);
    expect((await t.chamar('POST', `${g.base}/mp/token`, { accessToken: 'APP_USR-1234567890-abcdefghij' }, g.token)).status).toBe(200);
    expect((await t.chamar('DELETE', `${g.base}/mp`, undefined, g.token)).status).toBe(200);
  });
});

describe('página pública', () => {
  it('mostra só a parte da pessoa, o Pix e o status ao vivo', async () => {
    const g = await t.grupoPronto(['João']);
    const f = await fecharComMp(g);
    const token = f.envios[0].linkPagina.split('/p/')[1];
    const r = await t.chamar('GET', `/api/p/${token}`);
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ tipo: 'cobranca', nome: 'João', grupo: 'Quinta do bar' });
    expect(r.json.cobranca).toMatchObject({ status: 'pendente', valorCentavos: 3000, metodo: 'mercadopago' });
    expect(r.json.cobranca.pixCopiaECola).toContain('00020126MP');
    expect(r.json.detalhe.parte.totalCentavos).toBe(3000);
    expect(JSON.stringify(r.json)).not.toContain('Fabio@'); // nada de dados de outros

    t.mp.aprovar([...t.mp.pagamentos.keys()][0]!);
    await webhook([...t.mp.pagamentos.keys()][0]!);
    const paga = await t.chamar('GET', `/api/p/${token}`);
    expect(paga.json.cobranca.status).toBe('paga');
    expect(paga.json.cobranca.pixCopiaECola).toBeNull();
  });

  it('link de cobrança substituída mostra a cobrança que vale agora', async () => {
    const g = await t.grupoPronto(['João']);
    const f1 = await fecharComMp(g);
    await fecharComMp(g);
    const token = f1.envios[0].linkPagina.split('/p/')[1];
    const r = await t.chamar('GET', `/api/p/${token}`);
    expect(r.json.cobranca).toMatchObject({ substituida: true, valorCentavos: 6000, status: 'pendente' });
  });

  it('token inexistente dá 404', async () => {
    expect((await t.chamar('GET', '/api/p/nao-existe')).status).toBe(404);
  });
});
