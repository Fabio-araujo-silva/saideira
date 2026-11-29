import { getRequestListener } from '@hono/node-server';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { criarApp } from './app';
import { lerConfiguracao } from './config';
import { abrirBanco } from './db/cliente';
import { criarCofre } from './seguranca/cripto';
import { criarServicoIA } from './servicos/ia';
import { criarServicoMercadoPago } from './servicos/mercadopago';
import { criarServicoTranscricao } from './servicos/transcricao';

/**
 * Função da Vercel: a mesma API do servidor Node, montada uma vez por
 * instância (banco + migrações) e reaproveitada entre as chamadas.
 * Em produção o banco é Postgres (DATABASE_URL); não há disco permanente.
 */
type Ouvinte = (req: IncomingMessage, res: ServerResponse) => Promise<void> | void;
let pronto: Promise<Ouvinte> | null = null;

async function montar(): Promise<Ouvinte> {
  // o build copia as migrações pra junto do index.mjs da função
  process.env.SAIDEIRA_MIGRACOES ??= join(dirname(fileURLToPath(import.meta.url)), 'migracoes');
  const config = lerConfiguracao();
  if (!config.databaseUrl) throw new Error('DATABASE_URL não configurada: na Vercel não há disco para o PGlite.');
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
  return getRequestListener(app.fetch) as Ouvinte;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  pronto ??= montar();
  let ouvinte: Ouvinte;
  try {
    ouvinte = await pronto;
  } catch (e) {
    pronto = null; // tenta de novo na próxima chamada
    console.error('[saideira] não subiu', e);
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ erro: 'indisponivel', mensagem: 'O servidor está acordando. Tenta de novo em instantes.' }));
    return;
  }
  await ouvinte(req, res);
}
