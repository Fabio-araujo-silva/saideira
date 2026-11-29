/**
 * Configuração lida do ambiente. Tudo opcional para rodar local: sem
 * DATABASE_URL usa PGlite em ./dados; sem chave da Anthropic a leitura da
 * comanda fica desligada; sem Mercado Pago as cobranças saem por chave Pix.
 */
export interface Configuracao {
  porta: number;
  /** URL pública do app (links que vão no WhatsApp e retorno do Mercado Pago). */
  urlPublica: string;
  /** postgres://… ou vazio para PGlite local. */
  databaseUrl: string | null;
  /** Pasta do PGlite quando não há DATABASE_URL (":memory:" nos testes). */
  pastaDados: string;
  /** Segredo para cifrar tokens do Mercado Pago no banco (32+ caracteres). */
  segredoCripto: string;
  anthropicApiKey: string | null;
  modeloIa: string;
  /** Transcrição do microfone (ElevenLabs Scribe); sem chave usa o ditado do navegador. */
  elevenLabsApiKey: string | null;
  modeloTranscricao: string;
  mercadoPago: {
    clientId: string | null;
    clientSecret: string | null;
    /** Segredo da assinatura dos webhooks (painel do MP → Webhooks). */
    segredoWebhook: string | null;
  };
  /** Beta fechado: só números da allowlist usam a API (SAIDEIRA_ALLOWLIST=desligada desliga). */
  allowlistLigada: boolean;
  /** Senha do painel /administracaopatrao; sem ela o painel fica desligado. */
  adminSenha: string | null;
  /** Mercado Pago fica escondido até SAIDEIRA_MERCADOPAGO=ligado. */
  mercadoPagoLigado: boolean;
  /** Cidade padrão no BR Code quando o grupo não informa. */
  cidadePadrao: string;
  producao: boolean;
}

export function lerConfiguracao(env: Record<string, string | undefined> = process.env): Configuracao {
  const producao = env.NODE_ENV === 'production';
  const segredo = env.SAIDEIRA_SEGREDO ?? '';
  if (producao && segredo.length < 32) {
    throw new Error('SAIDEIRA_SEGREDO precisa ter pelo menos 32 caracteres em produção');
  }
  return {
    porta: Number(env.PORT ?? 8790),
    urlPublica: (env.SAIDEIRA_URL ?? 'http://localhost:5190').replace(/\/$/, ''),
    databaseUrl: env.DATABASE_URL || null,
    pastaDados: env.SAIDEIRA_DADOS ?? './dados/pglite',
    segredoCripto: segredo || 'dev-inseguro-troque-em-producao-0000000000',
    anthropicApiKey: env.ANTHROPIC_API_KEY || null,
    modeloIa: env.SAIDEIRA_MODELO_IA || 'claude-opus-5-5',
    elevenLabsApiKey: env.ELEVENLABS_API_KEY || null,
    modeloTranscricao: env.SAIDEIRA_MODELO_TRANSCRICAO || 'scribe_v1',
    mercadoPago: {
      clientId: env.MP_CLIENT_ID || null,
      clientSecret: env.MP_CLIENT_SECRET || null,
      segredoWebhook: env.MP_WEBHOOK_SECRET || null,
    },
    allowlistLigada: env.SAIDEIRA_ALLOWLIST !== 'desligada',
    adminSenha: env.SAIDEIRA_ADMIN_SENHA || null,
    mercadoPagoLigado: env.SAIDEIRA_MERCADOPAGO === 'ligado',
    cidadePadrao: env.SAIDEIRA_CIDADE ?? 'SAO PAULO',
    producao,
  };
}
