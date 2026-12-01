import { formatarTelefone } from '@saideira/nucleo';
import { and, asc, count, eq, gte, max, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';
import { lerCorpo, type Ambiente } from '../ambiente';
import { allowlist, contas, tentativasConta } from '../db/schema';
import { numeroDaAllowlist } from '../dominio/allowlist';
import { ErroApi, invalido } from '../erros';
import { iguaisEmTempoConstante } from '../seguranca/tokens';

/** Painel do patrão (/administracaopatrao): quem pode usar o DANFE. */
export const rotasAdmin = new Hono<Ambiente>();

const JANELA_ADMIN_MS = 15 * 60_000;
const MAX_ERROS_ADMIN = 10;

/** Senha do painel, com freio: 10 erros em 15 min travam aquele IP (a senha é curta). */
const exigirAdmin = createMiddleware<Ambiente>(async (c, next) => {
  const { db, config, agora } = c.get('deps');
  const senha = config.adminSenha;
  if (!senha) throw new ErroApi(503, 'admin_desligado', 'Painel desligado: falta SAIDEIRA_ADMIN_SENHA no servidor.');
  const ip = `admin:${c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || c.req.header('x-real-ip') || 'local'}`;
  const desde = new Date(agora().getTime() - JANELA_ADMIN_MS);
  const [{ erros } = { erros: 0 }] = await db
    .select({ erros: sql<number>`count(*)::int` })
    .from(tentativasConta)
    .where(and(eq(tentativasConta.ip, ip), eq(tentativasConta.sucesso, false), gte(tentativasConta.criadoEm, desde)));
  if (erros >= MAX_ERROS_ADMIN) throw new ErroApi(429, 'muitas_tentativas', 'Muitas senhas erradas. Espera uns minutos.');
  const enviada = c.req.header('X-Admin-Senha') ?? '';
  if (!enviada || !iguaisEmTempoConstante(enviada, senha)) {
    await db.insert(tentativasConta).values({ ip, sucesso: false });
    throw new ErroApi(401, 'senha_admin', 'Senha do painel errada.');
  }
  await next();
});
rotasAdmin.use('/api/admin/*', exigirAdmin);

rotasAdmin.get('/api/admin/allowlist', async (c) => {
  const { db } = c.get('deps');
  const [lista, usos] = await Promise.all([
    db.select().from(allowlist).orderBy(asc(allowlist.criadoEm)),
    db.select({ telefone: contas.telefone, aparelhos: count(), ultimoUso: max(contas.ultimoUsoEm) }).from(contas).groupBy(contas.telefone),
  ]);
  const usoPor = new Map(usos.map((u) => [u.telefone, u]));
  return c.json({
    numeros: lista.map((l) => ({
      telefone: l.telefone,
      telefoneExibicao: formatarTelefone(l.telefone),
      nome: l.nome,
      convidadoPor: l.convidadoPor ? formatarTelefone(l.convidadoPor) : null,
      criadoEm: l.criadoEm.toISOString(),
      aparelhos: usoPor.get(l.telefone)?.aparelhos ?? 0,
      ultimoUso: usoPor.get(l.telefone)?.ultimoUso?.toISOString() ?? null,
      temPin: Boolean(l.pinHash),
      acesso: l.acesso,
      usosIa: l.usosIa,
    })),
  });
});

rotasAdmin.post('/api/admin/allowlist', async (c) => {
  const { db } = c.get('deps');
  const corpo = await lerCorpo(c, z.object({ telefone: z.string().trim().min(8).max(30), nome: z.string().trim().max(60).nullish() }));
  const numero = numeroDaAllowlist(corpo.telefone);
  if (!numero) throw invalido('Esse número não parece um celular.');
  await db
    .insert(allowlist)
    .values({ telefone: numero, nome: corpo.nome || null, acesso: 'autorizado' })
    // Pôr pelo painel autoriza de vez (visitante ou barrado vira autorizado).
    .onConflictDoUpdate({ target: allowlist.telefone, set: { nome: corpo.nome || sql`${allowlist.nome}`, acesso: 'autorizado' } });
  return c.json({ ok: true, telefone: numero }, 201);
});

/** Tira da allowlist e derruba os aparelhos dessa pessoa. */
rotasAdmin.delete('/api/admin/allowlist/:telefone', async (c) => {
  const { db } = c.get('deps');
  const numero = c.req.param('telefone');
  await db.delete(allowlist).where(eq(allowlist.telefone, numero));
  await db.delete(contas).where(eq(contas.telefone, numero));
  return c.json({ ok: true });
});

/** Esqueceu o PIN: zera (e destrava). No próximo login a pessoa cria outro. */
rotasAdmin.delete('/api/admin/allowlist/:telefone/pin', async (c) => {
  const { db } = c.get('deps');
  await db.update(allowlist).set({ pinHash: null, pinTravadoAte: null }).where(eq(allowlist.telefone, c.req.param('telefone')));
  return c.json({ ok: true });
});
