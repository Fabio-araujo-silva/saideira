import { vi } from 'vitest';
import type { Dependencias } from '../ambiente';
import { criarApp } from '../app';
import { lerConfiguracao } from '../config';
import { abrirBanco } from '../db/cliente';
import { criarCofre } from '../seguranca/cripto';
import type { ServicoIA } from '../servicos/ia';
import type { ServicoMercadoPago } from '../servicos/mercadopago';

/** IA falsa: cada teste programa o que ela devolve. */
export function iaFalsa(): ServicoIA & { [K in keyof ServicoIA]: ReturnType<typeof vi.fn> } {
  return {
    classificarFoto: vi.fn(),
    lerComanda: vi.fn(),
    interpretarAtribuicao: vi.fn(),
    sugerirAtribuicao: vi.fn(),
    lerCardapio: vi.fn(),
    editarCardapio: vi.fn(),
  } as never;
}

/** Mercado Pago falso que gera ids sequenciais e guarda o que foi pedido. */
export function mpFalso() {
  let seq = 1000;
  const pagamentos = new Map<string, { status: string; valorCentavos: number; referenciaExterna: string }>();
  const servico: ServicoMercadoPago = {
    oauthDisponivel: true,
    criarPix: vi.fn(async (p) => {
      const id = String(++seq);
      pagamentos.set(id, { status: 'pending', valorCentavos: p.valorCentavos, referenciaExterna: p.referenciaExterna });
      return {
        id,
        status: 'pending' as const,
        copiaECola: `00020126MP${id}`,
        qrBase64: 'iVBORw0KGgo=',
        linkPagamento: `https://mpago.la/${id}`,
        expiraEm: p.expiraEm,
      };
    }),
    consultarPagamento: vi.fn(async (_t, id) => {
      const p = pagamentos.get(id);
      if (!p) throw new Error('pagamento não existe');
      return { id, status: p.status as never, valorCentavos: p.valorCentavos, referenciaExterna: p.referenciaExterna, aprovadoEm: p.status === 'approved' ? new Date() : null };
    }),
    cancelarPagamento: vi.fn(async (_t, id) => {
      const p = pagamentos.get(id);
      if (p) p.status = 'cancelled';
    }),
    urlAutorizacao: vi.fn(({ estado }) => `https://auth.mercadopago.com/authorization?state=${estado}`),
    trocarCodigo: vi.fn(async () => ({ accessToken: 'APP_USR-oauth', refreshToken: 'TG-refresh', expiraEm: new Date(Date.now() + 1e10), userId: '42' })),
    renovar: vi.fn(async () => ({ accessToken: 'APP_USR-novo', refreshToken: 'TG-novo', expiraEm: new Date(Date.now() + 1e10), userId: '42' })),
    assinaturaValida: vi.fn(() => true),
  };
  return { servico, pagamentos, aprovar: (id: string) => (pagamentos.get(id)!.status = 'approved') };
}

/** App completo com PGlite em memória e serviços falsos. */
export async function criarAmbienteTeste(opcoes: { agora?: Date; env?: Record<string, string> } = {}) {
  const conexao = await abrirBanco({ databaseUrl: null, pastaDados: ':memory:' });
  const ia = iaFalsa();
  const mp = mpFalso();
  let agora = opcoes.agora ?? new Date('2026-11-27T01:30:00Z');
  const config = lerConfiguracao({ SAIDEIRA_URL: 'https://saideira.teste', SAIDEIRA_ALLOWLIST: 'desligada', SAIDEIRA_MERCADOPAGO: 'ligado', ...opcoes.env });
  const deps: Dependencias = {
    db: conexao.db,
    config,
    cofre: criarCofre(config.segredoCripto),
    ia,
    transcricao: { transcrever: vi.fn(async () => 'a pizza foi minha e da Ana') },
    mp: mp.servico,
    agora: () => agora,
  };
  const app = criarApp(deps);

  async function chamar<T = any>(metodo: string, caminho: string, corpo?: unknown, token?: string): Promise<{ status: number; json: T }> {
    const headers: Record<string, string> = {};
    if (corpo !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    const r = await app.request(caminho, { method: metodo, headers, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
    const texto = await r.text();
    return { status: r.status, json: (texto ? JSON.parse(texto) : null) as T };
  }

  /** Cria um grupo com o "eu" e mais pessoas; devolve ids e token. */
  async function grupoPronto(nomes: string[] = ['João', 'Maria', 'Zé']) {
    const criado = await chamar('POST', '/api/grupos', {
      nome: 'Quinta do bar',
      pin: '1234',
      voce: { nome: 'Fabio', telefone: '16991230000', chavePix: 'fabio@exemplo.com' },
    });
    const { token, grupo, eu } = criado.json;
    const ids: Record<string, string> = { Fabio: eu.id };
    let n = 1;
    for (const nome of nomes) {
      const r = await chamar('POST', `/api/grupos/${grupo.slug}/membros`, { nome, telefone: `1699123000${n++}` }, token);
      ids[nome] = r.json.membro.id;
    }
    return { token: token as string, slug: grupo.slug as string, ids, base: `/api/grupos/${grupo.slug}` };
  }

  return {
    app,
    deps,
    ia,
    mp,
    chamar,
    grupoPronto,
    avancar: (ms: number) => (agora = new Date(agora.getTime() + ms)),
    fechar: () => conexao.fechar(),
  };
}

export type AmbienteTeste = Awaited<ReturnType<typeof criarAmbienteTeste>>;
