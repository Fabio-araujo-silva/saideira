import { normalizarWhatsapp } from '@saideira/nucleo';
import { and, eq, lt, ne, sql } from 'drizzle-orm';
import type { Ctx } from '../ambiente';
import type { Executor } from '../db/cliente';
import { allowlist } from '../db/schema';
import { ErroApi } from '../erros';

export type Acesso = 'autorizado' | 'visitante' | 'barrado';

/** Quantas chamadas de IA (foto, áudio, cardápio…) um visitante pode fazer, no total. */
export const LIMITE_IA_VISITANTE = 2;

/**
 * Quem já usa convida os amigos: cadastrar o número de alguém (na galera ou
 * no rolê) guarda quem convidou. Só convite de AUTORIZADO libera: quem um
 * visitante cadastra fica barrado até alguém autorizado cadastrar também
 * (aí sobe pra autorizado, mesmo que já estivesse testando como visitante).
 */
export async function liberarTelefone(
  db: Executor,
  telefone: string | null | undefined,
  origem: { nome?: string | null; convidadoPor?: string | null },
): Promise<void> {
  const numero = normalizarWhatsapp(telefone ?? null);
  if (!numero) return;
  const convidadoPor = origem.convidadoPor ?? null;
  if (convidadoPor === numero) return; // a pessoa se cadastrando: não muda o acesso dela

  // Sem conta (admin ou allowlist desligada) vale como autorizado.
  let acesso: Acesso = 'autorizado';
  if (convidadoPor) {
    const [quem] = await db.select({ acesso: allowlist.acesso }).from(allowlist).where(eq(allowlist.telefone, convidadoPor)).limit(1);
    acesso = quem?.acesso === 'autorizado' ? 'autorizado' : 'barrado';
  }

  await db
    .insert(allowlist)
    .values({ telefone: numero, nome: origem.nome ?? null, convidadoPor, acesso })
    .onConflictDoNothing({ target: allowlist.telefone });
  if (acesso === 'autorizado') {
    await db
      .update(allowlist)
      .set({ acesso: 'autorizado', convidadoPor })
      .where(and(eq(allowlist.telefone, numero), ne(allowlist.acesso, 'autorizado')));
  }
}

/** Número no formato da allowlist (o mesmo do WhatsApp), ou null se não parece telefone. */
export function numeroDaAllowlist(entrada: string): string | null {
  return normalizarWhatsapp(entrada);
}

/**
 * Antes de cada chamada à IA: visitante gasta uma das poucas que tem; acabou,
 * a chamada não sai. Autorizado (ou sem conta, com a allowlist desligada) passa direto.
 * O gasto é atômico (update com o limite no where), então duas abas juntas não furam.
 */
export async function gastarUsoIa(c: Ctx): Promise<void> {
  const conta = c.get('conta');
  if (!conta || conta.acesso !== 'visitante') return;
  const [ok] = await c
    .get('deps')
    .db.update(allowlist)
    .set({ usosIa: sql`${allowlist.usosIa} + 1` })
    .where(and(eq(allowlist.telefone, conta.telefone), eq(allowlist.acesso, 'visitante'), lt(allowlist.usosIa, LIMITE_IA_VISITANTE)))
    .returning({ usosIa: allowlist.usosIa });
  if (!ok) {
    throw new ErroApi(
      403,
      'limite_visitante',
      `Você já usou os ${LIMITE_IA_VISITANTE} testes com IA do DANFE. Pra continuar, pede pra um amigo que já usa cadastrar seu número.`,
    );
  }
}
