import { formatarTelefone } from '@saideira/nucleo';
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { lerCorpo, type Ambiente } from '../ambiente';
import { allowlist, contas, tentativasConta } from '../db/schema';
import { numeroDaAllowlist } from '../dominio/allowlist';
import { abrirSessao, gruposDoNumero } from '../dominio/conta';
import { pessoaPeloNumero, pessoasDoNumero } from '../dominio/pessoas';
import { ErroApi, invalido } from '../erros';
import { calcularTrava, conferirPin, hashPin, pinValido } from '../seguranca/pin';
import { gerarToken, hashToken } from '../seguranca/tokens';

/** Entrar com o número (beta fechado). Montadas na raiz. */
export const rotasConta = new Hono<Ambiente>();

const JANELA_MS = 15 * 60_000;
const MAX_TENTATIVAS = 12;

/**
 * "Qual é o seu número?" e depois o PIN pessoal de 4 dígitos.
 * - número fora da lista → 403;
 * - sem PIN no corpo → { etapa: 'criar_pin' } (primeiro login) ou { etapa: 'pedir_pin' };
 * - com PIN → cria (primeiro login) ou confere, e o aparelho ganha o token.
 * Erros por IP freiam quem sai chutando números; erros de PIN travam o número.
 */
rotasConta.post('/api/conta/entrar', async (c) => {
  const { db, agora } = c.get('deps');
  const corpo = await lerCorpo(c, z.object({ telefone: z.string().trim().min(8).max(30), pin: z.string().trim().max(8).optional() }));
  const numero = numeroDaAllowlist(corpo.telefone);
  if (!numero) throw invalido('Esse número não parece um celular. Põe com DDD, tipo (16) 99123-4567.');

  const momento = agora();
  const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || c.req.header('x-real-ip') || 'local';
  const desde = new Date(momento.getTime() - JANELA_MS);
  const [{ erros } = { erros: 0 }] = await db
    .select({ erros: sql<number>`count(*)::int` })
    .from(tentativasConta)
    .where(and(eq(tentativasConta.ip, ip), eq(tentativasConta.sucesso, false), gte(tentativasConta.criadoEm, desde)));
  if (erros >= MAX_TENTATIVAS) throw new ErroApi(429, 'muitas_tentativas', 'Muitas tentativas. Espera uns minutos e tenta de novo.');

  const [liberado] = await db.select().from(allowlist).where(eq(allowlist.telefone, numero)).limit(1);
  if (!liberado) {
    await db.insert(tentativasConta).values({ ip, telefone: numero, sucesso: false, criadoEm: momento });
    throw new ErroApi(403, 'nao_liberado', 'Seu número ainda não está liberado. A Saideira está só pra galera por enquanto: pede pra um amigo que já usa te cadastrar.');
  }

  // Número liberado: agora é a vez do PIN pessoal.
  if (!corpo.pin) return c.json({ etapa: liberado.pinHash ? 'pedir_pin' : 'criar_pin' });
  if (!pinValido(corpo.pin)) throw invalido('O PIN tem 4 números.');

  if (!liberado.pinHash) {
    // Primeiro login: o PIN que ele escolher vira o dele.
    await db.update(allowlist).set({ pinHash: await hashPin(corpo.pin), pinTravadoAte: null }).where(eq(allowlist.telefone, numero));
  } else {
    if (liberado.pinTravadoAte && liberado.pinTravadoAte > momento) {
      throw new ErroApi(429, 'pin_travado', 'Muitas tentativas erradas. Espera um pouco e tenta de novo.', { travadoAte: liberado.pinTravadoAte.toISOString() });
    }
    const ok = await conferirPin(corpo.pin, liberado.pinHash);
    await db.insert(tentativasConta).values({ ip, telefone: numero, sucesso: ok, criadoEm: momento });
    if (!ok) {
      const recentes = await db
        .select({ sucesso: tentativasConta.sucesso, criadoEm: tentativasConta.criadoEm })
        .from(tentativasConta)
        .where(eq(tentativasConta.telefone, numero))
        .orderBy(desc(tentativasConta.criadoEm), desc(tentativasConta.id))
        .limit(100);
      const ate = calcularTrava(recentes, momento);
      if (ate) await db.update(allowlist).set({ pinTravadoAte: ate }).where(eq(allowlist.telefone, numero));
      throw new ErroApi(401, 'pin_errado', 'PIN errado.', { travadoAte: ate?.toISOString() ?? null });
    }
  }

  const token = gerarToken();
  await db.insert(contas).values({ telefone: numero, tokenHash: hashToken(token), userAgent: c.req.header('User-Agent')?.slice(0, 200) ?? null });
  const nome = liberado.nome ?? (await gruposDoNumero(db, numero)).find((g) => g.nomeMembro)?.nomeMembro ?? null;
  return c.json({ token, telefone: numero, telefoneExibicao: formatarTelefone(numero), nome }, 201);
});

/**
 * Quem já estava logado antes do PIN existir cria o dele aqui (só se ainda
 * não tem: assim ninguém cria o PIN no lugar do dono do número).
 */
rotasConta.post('/api/conta/pin', async (c) => {
  const conta = c.get('conta');
  if (!conta) throw new ErroApi(401, 'conta_necessaria', 'Entra com o seu número primeiro.');
  const { db } = c.get('deps');
  const { pin } = await lerCorpo(c, z.object({ pin: z.string().trim() }));
  if (!pinValido(pin)) throw invalido('O PIN tem 4 números.');
  const [l] = await db.select().from(allowlist).where(eq(allowlist.telefone, conta.telefone)).limit(1);
  if (l?.pinHash) throw new ErroApi(409, 'pin_ja_existe', 'Você já tem um PIN.');
  await db.update(allowlist).set({ pinHash: await hashPin(pin), pinTravadoAte: null }).where(eq(allowlist.telefone, conta.telefone));
  return c.json({ ok: true });
});

/** Quem é este aparelho (o middleware já validou a conta). */
rotasConta.get('/api/conta', async (c) => {
  const conta = c.get('conta');
  if (!conta) return c.json({ conta: null });
  const { db } = c.get('deps');
  const [l] = await db.select().from(allowlist).where(eq(allowlist.telefone, conta.telefone)).limit(1);
  return c.json({ conta: { telefone: conta.telefone, telefoneExibicao: formatarTelefone(conta.telefone), nome: l?.nome ?? null, temPin: Boolean(l?.pinHash) } });
});

/**
 * O número é o login: devolve os grupos do número e abre sessão (já como o
 * membro certo) nos que este aparelho ainda não tem. `tenho` = slugs que o
 * aparelho já guarda, para não abrir sessão repetida.
 */
rotasConta.post('/api/conta/grupos', async (c) => {
  const conta = c.get('conta');
  if (!conta) return c.json({ grupos: [] }); // allowlist desligada: não tem número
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

/** Gente de todos os grupos do número (pra chamar pra um rolê de outro grupo). */
rotasConta.get('/api/conta/pessoas', async (c) => {
  const conta = c.get('conta');
  if (!conta) return c.json({ pessoas: [] }); // allowlist desligada: não tem número
  return c.json({ pessoas: await pessoasDoNumero(c.get('deps').db, conta.telefone) });
});

/** Adicionar alguém começa pelo número: já existe? os dados vêm prontos. */
rotasConta.get('/api/conta/numero/:telefone', async (c) => {
  const numero = numeroDaAllowlist(c.req.param('telefone'));
  if (!numero) throw invalido('Esse número não parece um celular. Põe com DDD, tipo (16) 99123-4567.');
  return c.json({ pessoa: await pessoaPeloNumero(c.get('deps').db, numero) });
});

/** Sair: esquece o token deste aparelho. */
rotasConta.post('/api/conta/sair', async (c) => {
  const conta = c.get('conta');
  if (conta) await c.get('deps').db.delete(contas).where(eq(contas.id, conta.id));
  return c.json({ ok: true });
});
