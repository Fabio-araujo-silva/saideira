import { createHash, createHmac, randomBytes } from 'node:crypto';
import { centavosParaDecimal, lerReais, type Centavos } from '@saideira/nucleo';
import { ErroApi } from '../erros';
import { iguaisEmTempoConstante } from '../seguranca/tokens';

// ---------------------------------------------------------------------------
// Contrato
// ---------------------------------------------------------------------------

export interface PedidoPix {
  /** Token da conta de QUEM RECEBE (o credor). */
  accessToken: string;
  valorCentavos: Centavos;
  descricao: string;
  /** Mesma chave = mesmo pagamento; protege contra clique duplo e retentativa. */
  idempotencia: string;
  /** Nosso id da cobrança, volta no webhook. */
  referenciaExterna: string;
  urlNotificacao: string | null;
  expiraEm: Date;
  pagador: { email: string; nome: string };
}

export interface PixCriado {
  id: string;
  status: StatusPagamentoMp;
  copiaECola: string;
  qrBase64: string | null;
  linkPagamento: string | null;
  expiraEm: Date | null;
}

export type StatusPagamentoMp =
  | 'pending'
  | 'approved'
  | 'authorized'
  | 'in_process'
  | 'in_mediation'
  | 'rejected'
  | 'cancelled'
  | 'refunded'
  | 'charged_back'
  | 'expired';

export interface PagamentoMp {
  id: string;
  status: StatusPagamentoMp;
  valorCentavos: Centavos;
  referenciaExterna: string | null;
  aprovadoEm: Date | null;
}

export interface TokensMp {
  accessToken: string;
  refreshToken: string | null;
  expiraEm: Date | null;
  userId: string | null;
}

export interface ServicoMercadoPago {
  /** OAuth configurado (MP_CLIENT_ID/SECRET): cada um conecta a própria conta. */
  oauthDisponivel: boolean;
  criarPix(pedido: PedidoPix): Promise<PixCriado>;
  consultarPagamento(accessToken: string, id: string): Promise<PagamentoMp>;
  cancelarPagamento(accessToken: string, id: string): Promise<void>;
  urlAutorizacao(p: { estado: string; desafio: string; redirectUri: string }): string;
  trocarCodigo(p: { codigo: string; verificador: string; redirectUri: string }): Promise<TokensMp>;
  renovar(refreshToken: string): Promise<TokensMp>;
  /** Confere o cabeçalho x-signature do webhook. Sem segredo configurado, devolve null (não dá para saber). */
  assinaturaValida(p: { xSignature: string | null; xRequestId: string | null; dataId: string }): boolean | null;
}

// ---------------------------------------------------------------------------
// Implementação HTTP
// ---------------------------------------------------------------------------

const API = 'https://api.mercadopago.com';
const AUTH = 'https://auth.mercadopago.com/authorization';

export function criarServicoMercadoPago(opcoes: {
  clientId: string | null;
  clientSecret: string | null;
  segredoWebhook: string | null;
  fetch?: typeof fetch;
}): ServicoMercadoPago {
  const f = opcoes.fetch ?? fetch;

  async function chamar<T>(caminho: string, init: RequestInit & { accessToken?: string }): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set('Content-Type', 'application/json');
    if (init.accessToken) headers.set('Authorization', `Bearer ${init.accessToken}`);
    let resposta: Response;
    try {
      resposta = await f(`${API}${caminho}`, { ...init, headers, signal: AbortSignal.timeout(20_000) });
    } catch {
      throw new ErroApi(503, 'mp_fora', 'Não consegui falar com o Mercado Pago agora.');
    }
    const texto = await resposta.text();
    const corpo = texto ? (JSON.parse(texto) as Record<string, unknown>) : {};
    if (!resposta.ok) {
      if (resposta.status === 401 || resposta.status === 403) {
        throw new ErroApi(502, 'mp_sem_acesso', 'O Mercado Pago recusou a conta conectada. Conecte de novo.');
      }
      const mensagem = typeof corpo.message === 'string' ? corpo.message : `HTTP ${resposta.status}`;
      throw new ErroApi(502, 'mp_erro', `Mercado Pago: ${mensagem}`, { status: resposta.status, corpo });
    }
    return corpo as T;
  }

  function paraTokens(corpo: Record<string, unknown>): TokensMp {
    const expiraSeg = typeof corpo.expires_in === 'number' ? corpo.expires_in : null;
    return {
      accessToken: String(corpo.access_token),
      refreshToken: typeof corpo.refresh_token === 'string' ? corpo.refresh_token : null,
      expiraEm: expiraSeg ? new Date(Date.now() + expiraSeg * 1000) : null,
      userId: corpo.user_id != null ? String(corpo.user_id) : null,
    };
  }

  return {
    oauthDisponivel: Boolean(opcoes.clientId && opcoes.clientSecret),

    async criarPix(p) {
      const corpo = await chamar<Record<string, any>>('/v1/payments', {
        method: 'POST',
        accessToken: p.accessToken,
        headers: { 'X-Idempotency-Key': p.idempotencia },
        body: JSON.stringify({
          transaction_amount: centavosParaDecimal(p.valorCentavos),
          description: p.descricao.slice(0, 250),
          payment_method_id: 'pix',
          external_reference: p.referenciaExterna,
          date_of_expiration: dataMp(p.expiraEm),
          ...(p.urlNotificacao ? { notification_url: p.urlNotificacao } : {}),
          payer: { email: p.pagador.email, first_name: p.pagador.nome.split(' ')[0] },
        }),
      });
      const dados = corpo.point_of_interaction?.transaction_data ?? {};
      if (!dados.qr_code) throw new ErroApi(502, 'mp_sem_qr', 'O Mercado Pago não devolveu o código Pix.');
      return {
        id: String(corpo.id),
        status: corpo.status as StatusPagamentoMp,
        copiaECola: String(dados.qr_code),
        qrBase64: dados.qr_code_base64 ? String(dados.qr_code_base64) : null,
        linkPagamento: dados.ticket_url ? String(dados.ticket_url) : null,
        expiraEm: corpo.date_of_expiration ? new Date(corpo.date_of_expiration) : null,
      };
    },

    async consultarPagamento(accessToken, id) {
      const corpo = await chamar<Record<string, any>>(`/v1/payments/${encodeURIComponent(id)}`, { method: 'GET', accessToken });
      return {
        id: String(corpo.id),
        status: corpo.status as StatusPagamentoMp,
        valorCentavos: lerReais(Number(corpo.transaction_amount)) ?? 0,
        referenciaExterna: corpo.external_reference ? String(corpo.external_reference) : null,
        aprovadoEm: corpo.date_approved ? new Date(corpo.date_approved) : null,
      };
    },

    async cancelarPagamento(accessToken, id) {
      await chamar(`/v1/payments/${encodeURIComponent(id)}`, {
        method: 'PUT',
        accessToken,
        body: JSON.stringify({ status: 'cancelled' }),
      });
    },

    urlAutorizacao({ estado, desafio, redirectUri }) {
      if (!opcoes.clientId) throw new ErroApi(503, 'mp_sem_oauth', 'Conexão com o Mercado Pago não configurada neste servidor.');
      const q = new URLSearchParams({
        client_id: opcoes.clientId,
        response_type: 'code',
        platform_id: 'mp',
        state: estado,
        redirect_uri: redirectUri,
        code_challenge: desafio,
        code_challenge_method: 'S256',
      });
      return `${AUTH}?${q}`;
    },

    async trocarCodigo({ codigo, verificador, redirectUri }) {
      const corpo = await chamar<Record<string, unknown>>('/oauth/token', {
        method: 'POST',
        body: JSON.stringify({
          client_id: opcoes.clientId,
          client_secret: opcoes.clientSecret,
          grant_type: 'authorization_code',
          code: codigo,
          redirect_uri: redirectUri,
          code_verifier: verificador,
        }),
      });
      return paraTokens(corpo);
    },

    async renovar(refreshToken) {
      const corpo = await chamar<Record<string, unknown>>('/oauth/token', {
        method: 'POST',
        body: JSON.stringify({
          client_id: opcoes.clientId,
          client_secret: opcoes.clientSecret,
          grant_type: 'refresh_token',
          refresh_token: refreshToken,
        }),
      });
      return paraTokens(corpo);
    },

    assinaturaValida({ xSignature, xRequestId, dataId }) {
      if (!opcoes.segredoWebhook) return null;
      return verificarAssinaturaMp({ segredo: opcoes.segredoWebhook, xSignature, xRequestId, dataId });
    },
  };
}

/**
 * Assinatura dos webhooks do Mercado Pago: x-signature = "ts=<ts>,v1=<hmac>",
 * HMAC-SHA256 (hex) do manifesto "id:<data.id>;request-id:<x-request-id>;ts:<ts>;".
 */
export function verificarAssinaturaMp(p: {
  segredo: string;
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string;
}): boolean {
  if (!p.xSignature) return false;
  const partes = Object.fromEntries(
    p.xSignature.split(',').map((pedaco) => {
      const [k, ...v] = pedaco.split('=');
      return [k?.trim() ?? '', v.join('=').trim()];
    }),
  );
  const ts = partes.ts;
  const v1 = partes.v1;
  if (!ts || !v1) return false;
  const id = /^[a-z0-9]+$/i.test(p.dataId) ? p.dataId.toLowerCase() : p.dataId;
  let manifesto = `id:${id};`;
  if (p.xRequestId) manifesto += `request-id:${p.xRequestId};`;
  manifesto += `ts:${ts};`;
  const esperado = createHmac('sha256', p.segredo).update(manifesto).digest('hex');
  return iguaisEmTempoConstante(esperado, v1.toLowerCase());
}

/** Par verificador/desafio do PKCE (S256). */
export function gerarPkce(): { verificador: string; desafio: string } {
  const verificador = randomBytes(48).toString('base64url');
  const desafio = createHash('sha256').update(verificador).digest('base64url');
  return { verificador, desafio };
}

/** "2026-11-29T23:59:59.000-03:00" — formato aceito pelo date_of_expiration. */
export function dataMp(data: Date): string {
  const sp = new Date(data.getTime() - 3 * 3600_000);
  return `${sp.toISOString().slice(0, 23)}-03:00`;
}

export const STATUS_PAGO: ReadonlySet<StatusPagamentoMp> = new Set(['approved']);
export const STATUS_ENCERRADO_SEM_PAGAR: ReadonlySet<StatusPagamentoMp> = new Set(['cancelled', 'rejected', 'expired']);
export const STATUS_DEVOLVIDO: ReadonlySet<StatusPagamentoMp> = new Set(['refunded', 'charged_back']);
