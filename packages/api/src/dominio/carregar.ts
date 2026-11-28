import type { CobrancaAberta, ConfigDivisao, EntradaDivisao, ItemConta, Lancamento } from '@saideira/nucleo';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Executor } from '../db/cliente';
import { cobrancas, contasMercadoPago, grupos, itens, lancamentos, membros, roleParticipantes, roles } from '../db/schema';
import { naoEncontrado } from '../erros';

export type Role = typeof roles.$inferSelect;
export type Item = typeof itens.$inferSelect;
export type Cobranca = typeof cobrancas.$inferSelect;
export type Participante = typeof roleParticipantes.$inferSelect;

export async function grupoPorSlug(db: Executor, slug: string) {
  const [g] = await db.select().from(grupos).where(eq(grupos.slug, slug)).limit(1);
  if (!g) throw naoEncontrado('Grupo');
  return g;
}

export async function membrosDoGrupo(db: Executor, grupoId: string, incluirRemovidos = false) {
  const lista = await db.select().from(membros).where(eq(membros.grupoId, grupoId)).orderBy(asc(membros.criadoEm));
  return incluirRemovidos ? lista : lista.filter((m) => m.ativo);
}

export async function membroDoGrupo(db: Executor, grupoId: string, membroId: string) {
  const [m] = await db
    .select()
    .from(membros)
    .where(and(eq(membros.id, membroId), eq(membros.grupoId, grupoId)))
    .limit(1);
  if (!m) throw naoEncontrado('Pessoa');
  return m;
}

export async function roleDoGrupo(db: Executor, grupoId: string, roleId: string, opcoes: { travar?: boolean } = {}) {
  const consulta = db
    .select()
    .from(roles)
    .where(and(eq(roles.id, roleId), eq(roles.grupoId, grupoId)))
    .limit(1);
  const [r] = opcoes.travar ? await consulta.for('update') : await consulta;
  if (!r) throw naoEncontrado('Rolê');
  return r;
}

export async function participantesDoRole(db: Executor, roleId: string) {
  return db
    .select()
    .from(roleParticipantes)
    .where(eq(roleParticipantes.roleId, roleId))
    .orderBy(asc(roleParticipantes.ordem), asc(roleParticipantes.adicionadoEm));
}

export async function itensDoRole(db: Executor, roleId: string) {
  return db.select().from(itens).where(eq(itens.roleId, roleId)).orderBy(asc(itens.ordem), asc(itens.criadoEm));
}

/** Converte linhas do banco no formato do núcleo. */
export function paraItemConta(i: Item): ItemConta {
  return {
    id: i.id,
    descricao: i.descricao,
    quantidade: Number(i.quantidade),
    totalCentavos: i.totalCentavos,
    tipo: i.tipo,
    ...(i.incideServico != null ? { incideServico: i.incideServico } : {}),
    porcoes: i.porcoes,
  };
}

export function entradaDivisao(participantes: Participante[], lista: Item[], config: ConfigDivisao): EntradaDivisao {
  return { participantes: participantes.map((p) => p.membroId), itens: lista.map(paraItemConta), config };
}

/** Livro inteiro do grupo no formato do núcleo. */
export async function livroDoGrupo(db: Executor, grupoId: string): Promise<Lancamento[]> {
  const linhas = await db.select().from(lancamentos).where(eq(lancamentos.grupoId, grupoId)).orderBy(asc(lancamentos.criadoEm));
  return linhas.map((l) => ({
    id: l.id,
    tipo: l.tipo,
    devedorId: l.devedorId,
    credorId: l.credorId,
    valorCentavos: l.valorCentavos,
    criadoEm: l.criadoEm.toISOString(),
    roleId: l.roleId,
    cobrancaId: l.cobrancaId,
    estornaId: l.estornaId,
    descricao: l.descricao,
  }));
}

export async function cobrancasPendentes(db: Executor, grupoId: string): Promise<Cobranca[]> {
  return db
    .select()
    .from(cobrancas)
    .where(and(eq(cobrancas.grupoId, grupoId), eq(cobrancas.status, 'pendente')))
    .orderBy(asc(cobrancas.criadoEm));
}

/** Cobrança pendente vista pelo núcleo: o que falta pagar dela. */
export function paraCobrancaAberta(c: Cobranca): CobrancaAberta {
  return {
    id: c.id,
    devedorId: c.devedorId,
    credorId: c.credorId,
    valorCentavos: Math.max(0, c.valorCentavos - c.pagoCentavos),
    criadaEm: c.criadoEm.toISOString(),
  };
}

export async function membrosComMercadoPago(db: Executor, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const linhas = await db.select({ id: contasMercadoPago.membroId }).from(contasMercadoPago).where(inArray(contasMercadoPago.membroId, ids));
  return new Set(linhas.map((l) => l.id));
}
