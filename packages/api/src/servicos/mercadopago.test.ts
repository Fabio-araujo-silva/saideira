import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { criarServicoMercadoPago, dataMp, gerarPkce, verificarAssinaturaMp } from './mercadopago';

function respostaJson(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('criarPix', () => {
  it('manda valor em reais, idempotência e devolve o copia-e-cola', async () => {
    const fetchFalso = vi.fn().mockResolvedValue(
      respostaJson({
        id: 123456,
        status: 'pending',
        date_of_expiration: '2026-11-29T23:59:59.000-03:00',
        point_of_interaction: { transaction_data: { qr_code: '00020126PIX', qr_code_base64: 'iVBOR', ticket_url: 'https://mpago.la/abc' } },
      }),
    );
    const mp = criarServicoMercadoPago({ clientId: null, clientSecret: null, segredoWebhook: null, fetch: fetchFalso });
    const pix = await mp.criarPix({
      accessToken: 'APP_USR-x',
      valorCentavos: 4250,
      descricao: 'Quinta no Zé',
      idempotencia: 'cob-1',
      referenciaExterna: 'cob-1',
      urlNotificacao: 'https://saideira.app/api/mp/webhook',
      expiraEm: new Date('2026-11-30T02:59:59Z'),
      pagador: { email: 'joao@exemplo.com', nome: 'João Pedro' },
    });
    expect(pix).toMatchObject({ id: '123456', copiaECola: '00020126PIX', linkPagamento: 'https://mpago.la/abc' });
    const [url, init] = fetchFalso.mock.calls[0]!;
    expect(url).toBe('https://api.mercadopago.com/v1/payments');
    const headers = init.headers as Headers;
    expect(headers.get('X-Idempotency-Key')).toBe('cob-1');
    expect(headers.get('Authorization')).toBe('Bearer APP_USR-x');
    const corpo = JSON.parse(init.body);
    expect(corpo).toMatchObject({ transaction_amount: 42.5, payment_method_id: 'pix', external_reference: 'cob-1' });
    expect(corpo.payer.first_name).toBe('João');
  });

  it('401 vira pedido para reconectar', async () => {
    const mp = criarServicoMercadoPago({
      clientId: null,
      clientSecret: null,
      segredoWebhook: null,
      fetch: vi.fn().mockResolvedValue(respostaJson({ message: 'invalid token' }, 401)),
    });
    await expect(mp.consultarPagamento('x', '1')).rejects.toMatchObject({ codigo: 'mp_sem_acesso' });
  });
});

describe('verificarAssinaturaMp', () => {
  const segredo = 'segredo-do-webhook';
  const assinar = (manifesto: string) => createHmac('sha256', segredo).update(manifesto).digest('hex');

  it('aceita assinatura correta', () => {
    const v1 = assinar('id:123456;request-id:req-1;ts:1704908010;');
    expect(verificarAssinaturaMp({ segredo, xSignature: `ts=1704908010,v1=${v1}`, xRequestId: 'req-1', dataId: '123456' })).toBe(true);
  });

  it('recusa assinatura de outro corpo ou sem cabeçalho', () => {
    const v1 = assinar('id:999;request-id:req-1;ts:1704908010;');
    expect(verificarAssinaturaMp({ segredo, xSignature: `ts=1704908010,v1=${v1}`, xRequestId: 'req-1', dataId: '123456' })).toBe(false);
    expect(verificarAssinaturaMp({ segredo, xSignature: null, xRequestId: null, dataId: '1' })).toBe(false);
  });
});

describe('auxiliares', () => {
  it('PKCE gera desafio diferente do verificador', () => {
    const { verificador, desafio } = gerarPkce();
    expect(verificador).not.toBe(desafio);
    expect(desafio).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('data no fuso de Brasília', () => {
    expect(dataMp(new Date('2026-11-30T02:59:59.000Z'))).toBe('2026-11-29T23:59:59.000-03:00');
  });

  it('url de autorização com PKCE', () => {
    const mp = criarServicoMercadoPago({ clientId: '123', clientSecret: 's', segredoWebhook: null });
    const url = new URL(mp.urlAutorizacao({ estado: 'e', desafio: 'd', redirectUri: 'https://x/cb' }));
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('client_id')).toBe('123');
    expect(mp.oauthDisponivel).toBe(true);
  });
});
