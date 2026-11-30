import { and, desc, eq, inArray } from 'drizzle-orm';
import type { Executor } from '../db/cliente';
import type { Membro } from '../ambiente';
import { allowlist, membros } from '../db/schema';
import { ErroApi } from '../erros';
import { corDoNome } from './apresentar';
import { gruposDoNumero } from './conta';

/**
 * Gente de todos os grupos de um número: dá pra chamar qualquer uma pra um
 * rolê de outro grupo (vira "só do rolê" lá, sem entrar na galera).
 */
export async function pessoasDoNumero(db: Executor, telefone: string) {
  const grupos = await gruposDoNumero(db, telefone);
  if (grupos.length === 0) return [];
  const meus = new Set(grupos.map((g) => g.membroId).filter(Boolean));
  const nomeDoGrupo = new Map(grupos.map((g) => [g.grupoId, g.nome]));
  const lista = await db
    .select()
    .from(membros)
    .where(and(inArray(membros.grupoId, [...nomeDoGrupo.keys()]), eq(membros.ativo, true), eq(membros.soDoRole, false)));
  const vistos = new Set<string>();
  const saida = [];
  for (const m of lista) {
    if (meus.has(m.id) || m.telefone === telefone) continue;
    const chave = m.telefone ?? m.id;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    saida.push({ id: m.id, nome: m.nome, emoji: m.emoji, cor: m.cor, telefone: m.telefone, grupo: nomeDoGrupo.get(m.grupoId) ?? '' });
  }
  return saida.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

/**
 * Traz alguém de outro grupo (do mesmo número) pra este grupo, só pros
 * rolês. Se já tem alguém aqui com o mesmo WhatsApp, usa essa pessoa.
 */
export async function trazerPessoa(db: Executor, p: { telefoneConta: string; grupoId: string; origemId: string; criadoPor: string }): Promise<string> {
  const [origem] = await db.select().from(membros).where(eq(membros.id, p.origemId)).limit(1);
  if (!origem || !origem.ativo) throw new ErroApi(404, 'nao_encontrado', 'Essa pessoa não existe mais.');
  if (origem.grupoId === p.grupoId) return origem.id;
  const meusGrupos = new Set((await gruposDoNumero(db, p.telefoneConta)).map((g) => g.grupoId));
  if (!meusGrupos.has(origem.grupoId)) throw new ErroApi(403, 'proibido', 'Essa pessoa não é de nenhum grupo seu.');

  if (origem.telefone) {
    const [aqui] = await db
      .select()
      .from(membros)
      .where(and(eq(membros.grupoId, p.grupoId), eq(membros.telefone, origem.telefone), eq(membros.ativo, true)))
      .limit(1);
    if (aqui) return aqui.id;
  }
  const cores = (await db.select({ cor: membros.cor }).from(membros).where(eq(membros.grupoId, p.grupoId))).map((m) => m.cor);
  const [novo] = await db
    .insert(membros)
    .values({
      grupoId: p.grupoId,
      nome: origem.nome,
      telefone: origem.telefone,
      chavePix: origem.chavePix,
      tipoChavePix: origem.tipoChavePix,
      nomePix: origem.nomePix,
      email: origem.email,
      emoji: origem.emoji,
      cor: cores.includes(origem.cor) ? corDoNome(origem.nome, cores) : origem.cor,
      soDoRole: true,
      criadoPor: p.criadoPor,
    })
    .returning();
  return novo!.id;
}

/**
 * "Adicionar pessoa" começa pelo número: se alguém já usa ou já foi
 * cadastrado com ele (em qualquer grupo), os dados vêm prontos.
 */
export async function pessoaPeloNumero(db: Executor, numero: string) {
  const [[conta], cadastros] = await Promise.all([
    db.select({ nome: allowlist.nome }).from(allowlist).where(eq(allowlist.telefone, numero)).limit(1),
    db.select().from(membros).where(and(eq(membros.telefone, numero), eq(membros.ativo, true))).orderBy(desc(membros.criadoEm)).limit(5),
  ]);
  // Prefere o cadastro mais completo (com Pix), depois o mais recente.
  const melhor: Membro | undefined = [...cadastros].sort((a, b) => Number(Boolean(b.chavePix)) - Number(Boolean(a.chavePix)))[0];
  const nome = melhor?.nome ?? conta?.nome ?? null;
  if (!nome) return null;
  return {
    nome,
    emoji: melhor?.emoji ?? null,
    chavePix: melhor?.chavePix ?? null,
    tipoChavePix: melhor?.tipoChavePix ?? null,
    nomePix: melhor?.nomePix ?? null,
  };
}
