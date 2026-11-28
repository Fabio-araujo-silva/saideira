import { eq } from 'drizzle-orm';
import type { Dependencias } from '../ambiente';
import { contasMercadoPago } from '../db/schema';

/** Renova o token se faltar menos que isso para expirar. */
const MARGEM_RENOVACAO_MS = 7 * 86_400_000;

/**
 * Token de acesso do Mercado Pago de um membro (o credor que vai receber),
 * decifrado e renovado se estiver perto de vencer. null = não conectou.
 */
export async function tokenMercadoPago(deps: Dependencias, membroId: string): Promise<string | null> {
  const [conta] = await deps.db.select().from(contasMercadoPago).where(eq(contasMercadoPago.membroId, membroId)).limit(1);
  if (!conta) return null;
  const token = deps.cofre.decifrar(conta.accessTokenCifrado);
  const venceLogo = conta.expiraEm && conta.expiraEm.getTime() - deps.agora().getTime() < MARGEM_RENOVACAO_MS;
  if (!venceLogo || !conta.refreshTokenCifrado || conta.origem !== 'oauth') return token;
  try {
    const novos = await deps.mp.renovar(deps.cofre.decifrar(conta.refreshTokenCifrado));
    await salvarContaMercadoPago(deps, membroId, { ...novos, origem: 'oauth' });
    return novos.accessToken;
  } catch (erro) {
    console.warn('[saideira] não renovou o token do Mercado Pago', membroId, erro);
    return token;
  }
}

export async function salvarContaMercadoPago(
  deps: Dependencias,
  membroId: string,
  t: { accessToken: string; refreshToken: string | null; expiraEm: Date | null; userId: string | null; origem: 'oauth' | 'manual' },
) {
  const valores = {
    accessTokenCifrado: deps.cofre.cifrar(t.accessToken),
    refreshTokenCifrado: t.refreshToken ? deps.cofre.cifrar(t.refreshToken) : null,
    expiraEm: t.expiraEm,
    mpUserId: t.userId,
    origem: t.origem,
    atualizadoEm: deps.agora(),
  };
  await deps.db
    .insert(contasMercadoPago)
    .values({ membroId, ...valores })
    .onConflictDoUpdate({ target: contasMercadoPago.membroId, set: valores });
}
