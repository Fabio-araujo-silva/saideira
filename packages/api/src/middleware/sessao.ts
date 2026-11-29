import { and, eq, isNull } from 'drizzle-orm';
import { createMiddleware } from 'hono/factory';
import type { Ambiente } from '../ambiente';
import { grupos, membros, sessoes } from '../db/schema';
import { naoAutenticado, proibido } from '../erros';
import { hashToken } from '../seguranca/tokens';

/** Só atualiza o "último uso" se passou disso (evita escrita a cada requisição). */
const INTERVALO_ULTIMO_USO_MS = 5 * 60_000;

/**
 * Exige `Authorization: Bearer <token>` de uma sessão válida do grupo do
 * `:slug`. Um token de um grupo não abre outro grupo.
 */
export const exigirSessao = createMiddleware<Ambiente>(async (c, next) => {
  const { db, agora } = c.get('deps');
  const slug = c.req.param('slug');
  const cabecalho = c.req.header('Authorization') ?? '';
  const token = cabecalho.startsWith('Bearer ') ? cabecalho.slice(7).trim() : '';
  if (!token || !slug) throw naoAutenticado();

  const [linha] = await db
    .select({ sessao: sessoes, grupo: grupos })
    .from(sessoes)
    .innerJoin(grupos, eq(grupos.id, sessoes.grupoId))
    .where(and(eq(sessoes.tokenHash, hashToken(token)), isNull(sessoes.revogadaEm), eq(grupos.slug, slug)))
    .limit(1);
  if (!linha) throw naoAutenticado();
  // Convidado de um rolê (entrou pelo link do rolê) não usa a API do grupo.
  if (linha.sessao.roleId) throw proibido('Esse acesso vale só para a conta do rolê.');

  let membro = null;
  if (linha.sessao.membroId) {
    const [m] = await db.select().from(membros).where(eq(membros.id, linha.sessao.membroId)).limit(1);
    membro = m && m.ativo ? m : null;
  }

  const momento = agora();
  if (momento.getTime() - linha.sessao.ultimoUsoEm.getTime() > INTERVALO_ULTIMO_USO_MS) {
    await db.update(sessoes).set({ ultimoUsoEm: momento }).where(eq(sessoes.id, linha.sessao.id));
  }

  c.set('grupo', linha.grupo);
  c.set('sessao', linha.sessao);
  c.set('membro', membro);
  await next();
});
