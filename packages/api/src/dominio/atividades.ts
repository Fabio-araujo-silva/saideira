import type { Executor } from '../db/cliente';
import { atividades } from '../db/schema';

/**
 * Tipos de atividade registrados. Todo mundo do grupo administra, então
 * cada mudança relevante deixa rastro de quem fez.
 */
export type TipoAtividade =
  | 'grupo_criado'
  | 'grupo_editado'
  | 'pin_trocado'
  | 'entrou_no_grupo'
  | 'membro_criado'
  | 'membro_editado'
  | 'membro_removido'
  | 'role_criado'
  | 'role_editado'
  | 'role_cancelado'
  | 'role_excluido'
  | 'role_fechado'
  | 'role_reaberto'
  | 'participante_adicionado'
  | 'participante_removido'
  | 'comanda_lida'
  | 'itens_editados'
  | 'cobranca_emitida'
  | 'cobranca_cancelada'
  | 'pagamento_registrado'
  | 'perdao_registrado'
  | 'dividas_simplificadas'
  | 'mp_conectado'
  | 'mp_desconectado';

export async function registrarAtividade(
  db: Executor,
  a: { grupoId: string; membroId: string | null; tipo: TipoAtividade; dados?: Record<string, unknown> },
): Promise<void> {
  await db.insert(atividades).values({ grupoId: a.grupoId, membroId: a.membroId, tipo: a.tipo, dados: a.dados ?? {} });
}
