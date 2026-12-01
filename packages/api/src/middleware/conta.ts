import { eq } from 'drizzle-orm';
import { createMiddleware } from 'hono/factory';
import type { Ambiente } from '../ambiente';
import { allowlist, contas } from '../db/schema';
import { ErroApi } from '../erros';
import { hashToken } from '../seguranca/tokens';

/** Rotas que não pedem conta: a página do Pix de quem recebe, o Mercado Pago, o próprio login e o admin. */
const LIVRES = [/^\/api\/saude$/, /^\/api\/p\/[^/]+$/, /^\/api\/mp\/(retorno|webhook)$/, /^\/api\/conta\/entrar$/, /^\/api\/admin(\/|$)/, /^\/api\/dev\/desligar$/];

const INTERVALO_ULTIMO_USO_MS = 10 * 60_000;

/**
 * Toda a API exige o cabeçalho `X-Saideira-Conta` de um aparelho que entrou
 * com um número (autorizado ou visitante; o limite do visitante é cobrado
 * nas rotas de IA). Tirar o número da allowlist corta o acesso na hora
 * (a consulta junta as duas tabelas).
 */
export const exigirConta = createMiddleware<Ambiente>(async (c, next) => {
  const { db, config, agora } = c.get('deps');
  if (!config.allowlistLigada || LIVRES.some((r) => r.test(c.req.path))) return next();

  const token = c.req.header('X-Saideira-Conta')?.trim() ?? '';
  if (!token) throw new ErroApi(401, 'conta_necessaria', 'Entra com o seu número primeiro.');
  const [linha] = await db
    .select({ conta: contas, liberado: allowlist.telefone, acesso: allowlist.acesso })
    .from(contas)
    .leftJoin(allowlist, eq(allowlist.telefone, contas.telefone))
    .where(eq(contas.tokenHash, hashToken(token)))
    .limit(1);
  if (!linha) throw new ErroApi(401, 'conta_necessaria', 'Entra com o seu número de novo.');
  if (!linha.liberado || linha.acesso === 'barrado') throw new ErroApi(403, 'nao_liberado', 'Seu número não está mais liberado no DANFE.');

  const momento = agora();
  if (momento.getTime() - linha.conta.ultimoUsoEm.getTime() > INTERVALO_ULTIMO_USO_MS) {
    await db.update(contas).set({ ultimoUsoEm: momento }).where(eq(contas.id, linha.conta.id));
  }
  c.set('conta', { id: linha.conta.id, telefone: linha.conta.telefone, acesso: linha.acesso ?? 'autorizado' });
  await next();
});
