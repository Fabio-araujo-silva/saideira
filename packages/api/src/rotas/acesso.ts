import { desc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { getConnInfo } from '@hono/node-server/conninfo';
import { z } from 'zod';
import { lerCorpo, type Ambiente, type Ctx } from '../ambiente';
import { CONFIG_GRUPO_PADRAO, grupos, membros, sessoes, tentativasPin } from '../db/schema';
import { apresentarGrupo, apresentarMembro, corDoNome } from '../dominio/apresentar';
import { registrarAtividade } from '../dominio/atividades';
import { grupoPorSlug, membrosDoGrupo } from '../dominio/carregar';
import { EsquemaDadosMembro, normalizarDadosMembro } from '../dominio/membros';
import { ErroApi } from '../erros';
import { calcularTrava, conferirPin, hashPin } from '../seguranca/pin';
import { gerarSlug, gerarToken, hashToken } from '../seguranca/tokens';

/**
 * Rotas sem sessão: criar grupo, ver o nome do grupo na tela do PIN e
 * entrar com o PIN.
 */
export const rotasAcesso = new Hono<Ambiente>();

const EsquemaCriarGrupo = z.object({
  nome: z.string().trim().min(1, 'Dê um nome pro grupo').max(60),
  pin: z.string().regex(/^\d{4}$/, 'O PIN tem 4 números'),
  voce: EsquemaDadosMembro,
});

rotasAcesso.post('/api/grupos', async (c) => {
  const { db } = c.get('deps');
  const corpo = await lerCorpo(c, EsquemaCriarGrupo);
  const dadosVoce = normalizarDadosMembro(corpo.voce);
  const pinHash = await hashPin(corpo.pin);
  const token = gerarToken();

  const resultado = await db.transaction(async (tx) => {
    const [grupo] = await tx
      .insert(grupos)
      .values({ slug: gerarSlug(), nome: corpo.nome, pinHash, config: CONFIG_GRUPO_PADRAO })
      .returning();
    const [eu] = await tx
      .insert(membros)
      .values({ grupoId: grupo!.id, nome: corpo.voce.nome, cor: corDoNome(corpo.voce.nome), ...dadosVoce })
      .returning();
    await tx.insert(sessoes).values({
      grupoId: grupo!.id,
      membroId: eu!.id,
      tokenHash: hashToken(token),
      userAgent: c.req.header('User-Agent')?.slice(0, 200) ?? null,
    });
    await registrarAtividade(tx, { grupoId: grupo!.id, membroId: eu!.id, tipo: 'grupo_criado', dados: { nome: corpo.nome } });
    return { grupo: grupo!, eu: eu! };
  });

  return c.json({ token, grupo: apresentarGrupo(resultado.grupo), eu: apresentarMembro(resultado.eu) }, 201);
});

/** Nome do grupo para a tela do PIN (sem mais nada). */
rotasAcesso.get('/api/acesso/:slug', async (c) => {
  const { db, agora } = c.get('deps');
  const grupo = await grupoPorSlug(db, c.req.param('slug'));
  const travadoAte = grupo.travadoAte && grupo.travadoAte > agora() ? grupo.travadoAte.toISOString() : null;
  return c.json({ nome: grupo.nome, travadoAte });
});

rotasAcesso.post('/api/acesso/:slug', async (c) => {
  const { db, agora } = c.get('deps');
  const { pin } = await lerCorpo(c, z.object({ pin: z.string() }));
  const grupo = await grupoPorSlug(db, c.req.param('slug'));
  const momento = agora();

  if (grupo.travadoAte && grupo.travadoAte > momento) {
    throw new ErroApi(429, 'pin_travado', 'Muitas tentativas erradas. Espera um pouco e tenta de novo.', {
      travadoAte: grupo.travadoAte.toISOString(),
    });
  }

  const ok = await conferirPin(pin, grupo.pinHash);
  await db.insert(tentativasPin).values({ grupoId: grupo.id, ip: ipDe(c), sucesso: ok });

  if (!ok) {
    const recentes = await db
      .select({ sucesso: tentativasPin.sucesso, criadoEm: tentativasPin.criadoEm })
      .from(tentativasPin)
      .where(eq(tentativasPin.grupoId, grupo.id))
      .orderBy(desc(tentativasPin.criadoEm), desc(tentativasPin.id))
      .limit(100);
    const travaAte = calcularTrava(recentes, momento);
    if (travaAte) await db.update(grupos).set({ travadoAte: travaAte }).where(eq(grupos.id, grupo.id));
    throw new ErroApi(401, 'pin_errado', 'PIN errado.', { travadoAte: travaAte?.toISOString() ?? null });
  }

  const token = gerarToken();
  await db.insert(sessoes).values({
    grupoId: grupo.id,
    tokenHash: hashToken(token),
    userAgent: c.req.header('User-Agent')?.slice(0, 200) ?? null,
  });
  const lista = await membrosDoGrupo(db, grupo.id);
  return c.json({ token, grupo: apresentarGrupo(grupo), membros: lista.map((m) => apresentarMembro(m)) });
});

function ipDe(c: Ctx): string | null {
  const encaminhado = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
  if (encaminhado) return encaminhado;
  try {
    return getConnInfo(c).remote.address ?? null;
  } catch {
    return null;
  }
}
