import { and, eq, inArray } from 'drizzle-orm';
import type { Executor } from '../db/cliente';
import { grupos, gruposDaConta, membros, sessoes } from '../db/schema';
import { gerarToken, hashToken } from '../seguranca/tokens';

/**
 * O número como login. Os grupos de um número vêm de dois lugares:
 * 1. o que ele fez com o número (criou o grupo, disse "sou eu" num membro);
 * 2. ter o número cadastrado como membro de algum grupo (a galera cadastrou);
 *    quem só foi trazido pra um rolê (soDoRole) não ganha o grupo inteiro.
 * Se ele saiu de um grupo, aquele grupo não volta sozinho por nenhum dos dois.
 */

/** Guarda (ou reativa) "este número é este membro neste grupo". */
export async function vincularGrupo(db: Executor, telefone: string, grupoId: string, membroId: string | null, momento = new Date()) {
  await db
    .insert(gruposDaConta)
    .values({ telefone, grupoId, membroId, atualizadoEm: momento })
    .onConflictDoUpdate({
      target: [gruposDaConta.telefone, gruposDaConta.grupoId],
      set: { membroId, saiuEm: null, atualizadoEm: momento },
    });
}

/** Saiu do grupo: some de todos os aparelhos do número. */
export async function sairDoGrupo(db: Executor, telefone: string, grupoId: string, momento = new Date()) {
  await db
    .insert(gruposDaConta)
    .values({ telefone, grupoId, membroId: null, saiuEm: momento, atualizadoEm: momento })
    .onConflictDoUpdate({
      target: [gruposDaConta.telefone, gruposDaConta.grupoId],
      set: { saiuEm: momento, atualizadoEm: momento },
    });
}

export interface GrupoDaConta {
  grupoId: string;
  slug: string;
  nome: string;
  membroId: string | null;
  nomeMembro: string | null;
}

/** Todos os grupos do número, com quem ele é em cada um. */
export async function gruposDoNumero(db: Executor, telefone: string): Promise<GrupoDaConta[]> {
  const [vinculos, cadastros] = await Promise.all([
    db.select().from(gruposDaConta).where(eq(gruposDaConta.telefone, telefone)),
    db
      .select({ id: membros.id, grupoId: membros.grupoId, criadoEm: membros.criadoEm })
      .from(membros)
      .where(and(eq(membros.telefone, telefone), eq(membros.ativo, true), eq(membros.soDoRole, false))),
  ]);
  const porGrupo = new Map<string, string | null>();
  // Cadastrado pela galera (o mais antigo, se aparecer duas vezes no mesmo grupo).
  for (const m of [...cadastros].sort((a, b) => a.criadoEm.getTime() - b.criadoEm.getTime())) {
    if (!porGrupo.has(m.grupoId)) porGrupo.set(m.grupoId, m.id);
  }
  // O que ele mesmo escolheu vale mais; e quem saiu não volta.
  for (const v of vinculos) {
    if (v.saiuEm) porGrupo.delete(v.grupoId);
    else porGrupo.set(v.grupoId, v.membroId ?? porGrupo.get(v.grupoId) ?? null);
  }
  if (porGrupo.size === 0) return [];

  const ids = [...porGrupo.keys()];
  const idsMembros = [...porGrupo.values()].filter((id): id is string => Boolean(id));
  const [listaGrupos, listaMembros] = await Promise.all([
    db.select({ id: grupos.id, slug: grupos.slug, nome: grupos.nome }).from(grupos).where(inArray(grupos.id, ids)),
    idsMembros.length
      ? db.select({ id: membros.id, nome: membros.nome, ativo: membros.ativo }).from(membros).where(inArray(membros.id, idsMembros))
      : Promise.resolve([]),
  ]);
  const membroPorId = new Map(listaMembros.map((m) => [m.id, m]));
  return listaGrupos.map((g) => {
    const m = membroPorId.get(porGrupo.get(g.id) ?? '');
    const ativo = m?.ativo ? m : null;
    return { grupoId: g.id, slug: g.slug, nome: g.nome, membroId: ativo?.id ?? null, nomeMembro: ativo?.nome ?? null };
  });
}

/** Abre uma sessão do grupo para este aparelho, já como o membro certo. */
export async function abrirSessao(db: Executor, grupoId: string, membroId: string | null, userAgent: string | null): Promise<string> {
  const token = gerarToken();
  await db.insert(sessoes).values({ grupoId, membroId, tokenHash: hashToken(token), userAgent });
  return token;
}
