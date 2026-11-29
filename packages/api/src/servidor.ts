import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { getConnInfo } from '@hono/node-server/conninfo';
import { serveStatic } from '@hono/node-server/serve-static';
import { criarApp } from './app';
import { lerConfiguracao } from './config';
import { abrirBanco } from './db/cliente';
import { criarCofre } from './seguranca/cripto';
import { criarServicoIA } from './servicos/ia';
import { criarServicoMercadoPago } from './servicos/mercadopago';
import { criarServicoTranscricao } from './servicos/transcricao';

/**
 * Servidor Node: API em /api e, se o app web estiver compilado
 * (packages/web/dist), serve os arquivos dele com fallback de SPA.
 */
const config = lerConfiguracao();
const conexao = await abrirBanco({ databaseUrl: config.databaseUrl, pastaDados: config.pastaDados });

const app = criarApp({
  db: conexao.db,
  config,
  cofre: criarCofre(config.segredoCripto),
  ia: config.anthropicApiKey ? criarServicoIA({ apiKey: config.anthropicApiKey, modelo: config.modeloIa }) : null,
  transcricao: config.elevenLabsApiKey ? criarServicoTranscricao({ apiKey: config.elevenLabsApiKey, modelo: config.modeloTranscricao }) : null,
  mp: criarServicoMercadoPago(config.mercadoPago),
  agora: () => new Date(),
});

async function desligar() {
  await conexao.fechar();
  process.exit(0);
}

/**
 * Só em desenvolvimento e só do próprio computador: desliga fechando o
 * banco direito. No Windows não dá para mandar SIGTERM, e matar o processo
 * à força corrompe a pasta do PGlite.
 */
if (!config.producao) {
  app.post('/api/dev/desligar', (c) => {
    const ip = getConnInfo(c).remote.address ?? '';
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ip)) return c.json({ erro: 'proibido' }, 403);
    setTimeout(() => void desligar(), 50);
    return c.json({ ok: true, mensagem: 'Desligando com o banco fechado.' });
  });
}

const pastaWeb = resolve(dirname(fileURLToPath(import.meta.url)), '../../web/dist');
if (existsSync(pastaWeb)) {
  app.use('/assets/*', serveStatic({ root: pastaWeb, onFound: (_p, c) => c.header('Cache-Control', 'public, max-age=31536000, immutable') }));
  app.use('*', serveStatic({ root: pastaWeb }));
  app.get('*', serveStatic({ root: pastaWeb, path: 'index.html' }));
}

serve({ fetch: app.fetch, port: config.porta }, (info) => {
  console.log(`🍺 Saideira na porta ${info.port} (${conexao.tipo}${config.anthropicApiKey ? ', IA ligada' : ', IA desligada'}${config.elevenLabsApiKey ? ', ouvido ElevenLabs' : ''})`);
});

for (const sinal of ['SIGINT', 'SIGTERM', 'SIGBREAK'] as const) {
  process.on(sinal, () => void desligar());
}
