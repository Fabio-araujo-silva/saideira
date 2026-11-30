import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { getConnInfo } from '@hono/node-server/conninfo';
import { z } from 'zod';
import { lerCorpo, type Ambiente, type Ctx } from '../ambiente';
import { CONFIG_GRUPO_PADRAO, grupos, membros, sessoes } from '../db/schema';
import { apresentarGrupo, apresentarMembro, corDoNome } from '../dominio/apresentar';
import { registrarAtividade } from '../dominio/atividades';
import { grupoPorSlug, membrosDoGrupo } from '../dominio/carregar';
import { EsquemaDadosMembro, normalizarDadosMembro } from '../dominio/membros';
import { conferirComTrava, sortearPin } from '../dominio/senhas';
import { hashPin } from '../seguranca/pin';
import { liberarTelefone } from '../dominio/allowlist';
import { vincularGrupo } from '../dominio/conta';
import { gerarSlug, gerarToken, hashToken } from '../seguranca/tokens';

/**
 * Rotas sem sessão: criar grupo, ver o nome do grupo na tela do PIN e
 * entrar com o PIN.
 */
export const rotasAcesso = new Hono<Ambiente>();

const EsquemaCriarGrupo = z.object({
  nome: z.string().trim().min(1, 'Dê um nome pro grupo').max(60),
  /** Opcional: sem PIN, o servidor sorteia um (dá para ver e trocar nas configurações). */
  pin: z
    .string()
    .regex(/^\d{4}$/, 'O PIN tem 4 números')
    .optional(),
  voce: EsquemaDadosMembro,
});

rotasAcesso.post('/api/grupos', async (c) => {
  const { db, cofre } = c.get('deps');
  const corpo = await lerCorpo(c, EsquemaCriarGrupo);
  const dadosVoce = normalizarDadosMembro(corpo.voce);
  const pin = corpo.pin ?? sortearPin();
  const pinHash = await hashPin(pin);
  const token = gerarToken();

  const resultado = await db.transaction(async (tx) => {
    const [grupo] = await tx
      .insert(grupos)
      .values({ slug: gerarSlug(), nome: corpo.nome, pinHash, pinCifrado: cofre.cifrar(pin), config: CONFIG_GRUPO_PADRAO })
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
    await liberarTelefone(tx, eu!.telefone, { nome: eu!.nome, convidadoPor: c.get('conta')?.telefone });
    const conta = c.get('conta');
    if (conta) await vincularGrupo(tx, conta.telefone, grupo!.id, eu!.id);
    return { grupo: grupo!, eu: eu! };
  });

  return c.json({ token, pin, grupo: apresentarGrupo(resultado.grupo), eu: apresentarMembro(resultado.eu) }, 201);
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

  await conferirComTrava(db, {
    grupoId: grupo.id,
    roleId: null,
    pin,
    hash: grupo.pinHash,
    travadoAte: grupo.travadoAte,
    ip: ipDe(c),
    agora: momento,
    travar: async (ate) => {
      await db.update(grupos).set({ travadoAte: ate }).where(eq(grupos.id, grupo.id));
    },
  });

  const token = gerarToken();
  await db.insert(sessoes).values({
    grupoId: grupo.id,
    tokenHash: hashToken(token),
    userAgent: c.req.header('User-Agent')?.slice(0, 200) ?? null,
  });
  const lista = await membrosDoGrupo(db, grupo.id);
  return c.json({ token, grupo: apresentarGrupo(grupo), membros: lista.map((m) => apresentarMembro(m)) });
});

export function ipDe(c: Ctx): string | null {
  const encaminhado = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
  if (encaminhado) return encaminhado;
  try {
    return getConnInfo(c).remote.address ?? null;
  } catch {
    return null;
  }
}
