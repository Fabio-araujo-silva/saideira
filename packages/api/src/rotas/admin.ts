import { formatarTelefone } from '@saideira/nucleo';
import { asc, count, eq, max } from 'drizzle-orm';
import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';
import { lerCorpo, type Ambiente } from '../ambiente';
import { allowlist, contas } from '../db/schema';
import { numeroDaAllowlist } from '../dominio/allowlist';
import { ErroApi, invalido } from '../erros';
import { iguaisEmTempoConstante } from '../seguranca/tokens';

/** Painel do patrão (/administracaopatrao): quem pode usar a Saideira. */
export const rotasAdmin = new Hono<Ambiente>();

const exigirAdmin = createMiddleware<Ambiente>(async (c, next) => {
  const senha = c.get('deps').config.adminSenha;
  if (!senha) throw new ErroApi(503, 'admin_desligado', 'Painel desligado: falta SAIDEIRA_ADMIN_SENHA no servidor.');
  const enviada = c.req.header('X-Admin-Senha') ?? '';
  if (!enviada || !iguaisEmTempoConstante(enviada, senha)) throw new ErroApi(401, 'senha_admin', 'Senha do painel errada.');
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
    .values({ telefone: numero, nome: corpo.nome || null })
    .onConflictDoUpdate({ target: allowlist.telefone, set: { nome: corpo.nome || null } });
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
