import { formatarTelefone } from '@saideira/nucleo';
import { and, eq, gte, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { lerCorpo, type Ambiente } from '../ambiente';
import { allowlist, contas, tentativasConta } from '../db/schema';
import { numeroDaAllowlist } from '../dominio/allowlist';
import { abrirSessao, gruposDoNumero } from '../dominio/conta';
import { ErroApi, invalido } from '../erros';
import { gerarToken, hashToken } from '../seguranca/tokens';

/** Entrar com o número (beta fechado). Montadas na raiz. */
export const rotasConta = new Hono<Ambiente>();

const JANELA_MS = 15 * 60_000;
const MAX_TENTATIVAS = 12;

/**
 * "Qual é o seu número?" Se está na allowlist, o aparelho ganha um token de
 * conta. Tentativas erradas por IP são limitadas pra ninguém sair chutando
 * números até achar um liberado.
 */
rotasConta.post('/api/conta/entrar', async (c) => {
  const { db, agora } = c.get('deps');
  const { telefone } = await lerCorpo(c, z.object({ telefone: z.string().trim().min(8).max(30) }));
  const numero = numeroDaAllowlist(telefone);
  if (!numero) throw invalido('Esse número não parece um celular. Põe com DDD, tipo (16) 99123-4567.');

  const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || c.req.header('x-real-ip') || 'local';
  const desde = new Date(agora().getTime() - JANELA_MS);
  const [{ erros } = { erros: 0 }] = await db
    .select({ erros: sql<number>`count(*)::int` })
    .from(tentativasConta)
    .where(and(eq(tentativasConta.ip, ip), eq(tentativasConta.sucesso, false), gte(tentativasConta.criadoEm, desde)));
  if (erros >= MAX_TENTATIVAS) throw new ErroApi(429, 'muitas_tentativas', 'Muitas tentativas. Espera uns minutos e tenta de novo.');

  const [liberado] = await db.select().from(allowlist).where(eq(allowlist.telefone, numero)).limit(1);
  await db.insert(tentativasConta).values({ ip, sucesso: Boolean(liberado) });
  if (!liberado) {
    throw new ErroApi(403, 'nao_liberado', 'Seu número ainda não está liberado. A Saideira está só pra galera por enquanto: pede pra um amigo que já usa te cadastrar.');
  }

  const token = gerarToken();
  await db.insert(contas).values({ telefone: numero, tokenHash: hashToken(token), userAgent: c.req.header('User-Agent')?.slice(0, 200) ?? null });
  const nome = liberado.nome ?? (await gruposDoNumero(db, numero)).find((g) => g.nomeMembro)?.nomeMembro ?? null;
  return c.json({ token, telefone: numero, telefoneExibicao: formatarTelefone(numero), nome }, 201);
});

/** Quem é este aparelho (o middleware já validou a conta). */
rotasConta.get('/api/conta', async (c) => {
  const conta = c.get('conta');
  if (!conta) return c.json({ conta: null });
  const { db } = c.get('deps');
  const [l] = await db.select().from(allowlist).where(eq(allowlist.telefone, conta.telefone)).limit(1);
  return c.json({ conta: { telefone: conta.telefone, telefoneExibicao: formatarTelefone(conta.telefone), nome: l?.nome ?? null } });
});

/**
 * O número é o login: devolve os grupos do número e abre sessão (já como o
 * membro certo) nos que este aparelho ainda não tem. `tenho` = slugs que o
 * aparelho já guarda, para não abrir sessão repetida.
 */
rotasConta.post('/api/conta/grupos', async (c) => {
  const conta = c.get('conta');
  if (!conta) throw new ErroApi(401, 'conta_necessaria', 'Entra com o seu número primeiro.');
  const { db } = c.get('deps');
  const { tenho } = await lerCorpo(c, z.object({ tenho: z.array(z.string().max(40)).max(200).default([]) }));
  const jaTem = new Set(tenho);
  const userAgent = c.req.header('User-Agent')?.slice(0, 200) ?? null;
  const lista = await gruposDoNumero(db, conta.telefone);
  const saida = [];
  for (const g of lista) {
    const token = jaTem.has(g.slug) ? null : await abrirSessao(db, g.grupoId, g.membroId, userAgent);
    saida.push({ slug: g.slug, nomeGrupo: g.nome, membroId: g.membroId, token });
  }
  return c.json({ grupos: saida });
});

/** Sair: esquece o token deste aparelho. */
rotasConta.post('/api/conta/sair', async (c) => {
  const conta = c.get('conta');
  if (conta) await c.get('deps').db.delete(contas).where(eq(contas.id, conta.id));
  return c.json({ ok: true });
});
