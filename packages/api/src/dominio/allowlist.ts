import { normalizarWhatsapp } from '@saideira/nucleo';
import type { Executor } from '../db/cliente';
import { allowlist } from '../db/schema';

/**
 * Beta fechado: só números da allowlist usam o app. Quem já está liberado
 * convida os amigos: cadastrar o número de alguém (na galera ou no rolê)
 * libera esse número também, guardando quem convidou.
 */
export async function liberarTelefone(
  db: Executor,
  telefone: string | null | undefined,
  origem: { nome?: string | null; convidadoPor?: string | null },
): Promise<void> {
  const numero = normalizarWhatsapp(telefone ?? null);
  if (!numero) return;
  await db
    .insert(allowlist)
    .values({ telefone: numero, nome: origem.nome ?? null, convidadoPor: origem.convidadoPor ?? null })
    .onConflictDoNothing({ target: allowlist.telefone });
}

/** Número no formato da allowlist (o mesmo do WhatsApp), ou null se não parece telefone. */
export function numeroDaAllowlist(entrada: string): string | null {
  return normalizarWhatsapp(entrada);
}
