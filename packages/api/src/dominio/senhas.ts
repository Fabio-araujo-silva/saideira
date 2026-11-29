import { randomInt } from 'node:crypto';
import { and, desc, eq, isNull } from 'drizzle-orm';
import type { Executor } from '../db/cliente';
import { tentativasPin } from '../db/schema';
import { ErroApi } from '../erros';
import { calcularTrava, conferirPin } from '../seguranca/pin';

/** 4 dígitos aleatórios, sem sequências óbvias (1234, 0000…). */
export function sortearPin(): string {
  const obvios = new Set(['0000', '1111', '2222', '3333', '4444', '5555', '6666', '7777', '8888', '9999', '1234', '4321', '0123', '9876']);
  let pin: string;
  do pin = String(randomInt(10_000)).padStart(4, '0');
  while (obvios.has(pin));
  return pin;
}

/**
 * Confere uma senha de 4 dígitos com trava progressiva. Serve para o PIN
 * do grupo (roleId null) e para a senha de cada rolê. Lança erro amigável
 * quando erra ou está travado; devolve normalmente quando acerta.
 */
export async function conferirComTrava(
  db: Executor,
  p: {
    grupoId: string;
    roleId: string | null;
    pin: string;
    hash: string;
    travadoAte: Date | null;
    ip: string | null;
    agora: Date;
    travar: (ate: Date) => Promise<void>;
  },
): Promise<void> {
  if (p.travadoAte && p.travadoAte > p.agora) {
    throw new ErroApi(429, 'pin_travado', 'Muitas tentativas erradas. Espera um pouco e tenta de novo.', { travadoAte: p.travadoAte.toISOString() });
  }
  const ok = await conferirPin(p.pin, p.hash);
  await db.insert(tentativasPin).values({ grupoId: p.grupoId, roleId: p.roleId, ip: p.ip, sucesso: ok, criadoEm: p.agora });
  if (ok) return;

  const recentes = await db
    .select({ sucesso: tentativasPin.sucesso, criadoEm: tentativasPin.criadoEm })
    .from(tentativasPin)
    .where(and(eq(tentativasPin.grupoId, p.grupoId), p.roleId ? eq(tentativasPin.roleId, p.roleId) : isNull(tentativasPin.roleId)))
    .orderBy(desc(tentativasPin.criadoEm), desc(tentativasPin.id))
    .limit(100);
  const ate = calcularTrava(recentes, p.agora);
  if (ate) await p.travar(ate);
  throw new ErroApi(401, 'pin_errado', 'Senha errada.', { travadoAte: ate?.toISOString() ?? null });
}
