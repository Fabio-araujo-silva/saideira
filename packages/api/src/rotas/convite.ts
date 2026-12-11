import { ehAjuste, emojiDoItem, normalizarPorcoes, tocarComPincel } from '@saideira/nucleo';
import { and, eq, isNull } from 'drizzle-orm';
import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';
import { lerCorpo, type Ambiente, type Ctx } from '../ambiente';
import type { Executor } from '../db/cliente';
import { grupos, itens, roles, sessoes } from '../db/schema';
import { itensDoRole, membrosDoGrupo, paraItemConta, participantesDoRole, type Role } from '../dominio/carregar';
import { apresentarDivisao, divisaoDoRole, exigirAberto, tocarRole } from '../dominio/roles';
import { conferirComTrava } from '../dominio/senhas';
import { invalido, naoAutenticado, naoEncontrado, proibido } from '../erros';
import { gerarToken, hashToken } from '../seguranca/tokens';
import { ipDe } from './acesso';

/**
 * Link do rolê (/c/<codigo>): quem recebe digita a senha do rolê e vê só
 * aquela conta. Se o rolê deixar, toca no próprio nome e marca o que
 * consumiu. Nada do resto do grupo aparece aqui (nem telefone, nem Pix,
 * nem outros rolês).
 */
interface AmbienteConvite {
  Variables: Ambiente['Variables'] & { role: Role; euConvidado: string | null; sessaoId: string; admin: boolean };
}

export const rotasConvite = new Hono<AmbienteConvite>();

async function rolePorCodigo(db: Executor, codigo: string) {
  const [r] = await db.select().from(roles).where(eq(roles.codigo, codigo)).limit(1);
  if (!r || r.status === 'cancelado') throw naoEncontrado('Rolê');
  return r;
}

/** Nome do rolê e do grupo, para a tela da senha. */
rotasConvite.get('/api/convite/:codigo', async (c) => {
  const { db, agora } = c.get('deps');
  const role = await rolePorCodigo(db, c.req.param('codigo'));
  const [grupo] = await db.select({ nome: grupos.nome }).from(grupos).where(eq(grupos.id, role.grupoId));
  return c.json({
    nome: role.nome,
    grupo: grupo?.nome ?? '',
    travadoAte: role.travadoAte && role.travadoAte > agora() ? role.travadoAte.toISOString() : null,
  });
});

rotasConvite.post('/api/convite/:codigo', async (c) => {
  const { db, agora } = c.get('deps');
  const { pin } = await lerCorpo(c as unknown as Ctx, z.object({ pin: z.string() }));
  const role = await rolePorCodigo(db, c.req.param('codigo'));
  if (!role.pinHash) throw proibido('Esse rolê ainda não tem senha. Peça o link de novo.');
  await conferirComTrava(db, {
    grupoId: role.grupoId,
    roleId: role.id,
    pin,
    hash: role.pinHash,
    travadoAte: role.travadoAte,
    ip: ipDe(c as unknown as Ctx),
    agora: agora(),
    travar: async (ate) => {
      await db.update(roles).set({ travadoAte: ate }).where(eq(roles.id, role.id));
    },
  });
  const token = gerarToken();
  await db.insert(sessoes).values({
    grupoId: role.grupoId,
    roleId: role.id,
    tokenHash: hashToken(token),
    userAgent: c.req.header('User-Agent')?.slice(0, 200) ?? null,
  });
  return c.json({ token });
});

/**
 * Aceita o token do convidado daquele rolê, ou o token de quem está no
 * grupo (quem administra também pode abrir o link).
 */
const exigirConvidado = createMiddleware<AmbienteConvite>(async (c, next) => {
  const { db } = c.get('deps');
  const cabecalho = c.req.header('Authorization') ?? '';
  const token = cabecalho.startsWith('Bearer ') ? cabecalho.slice(7).trim() : '';
  if (!token) throw naoAutenticado();
  const role = await rolePorCodigo(db, c.req.param('codigo')!);
  const [sessao] = await db
    .select()
    .from(sessoes)
    .where(and(eq(sessoes.tokenHash, hashToken(token)), isNull(sessoes.revogadaEm), eq(sessoes.grupoId, role.grupoId)))
    .limit(1);
  if (!sessao || (sessao.roleId && sessao.roleId !== role.id)) throw naoAutenticado();
  c.set('role', role);
  c.set('sessaoId', sessao.id);
  c.set('admin', sessao.roleId == null);
  c.set('euConvidado', sessao.membroId);
  await next();
});

rotasConvite.use('/api/convite/:codigo/*', exigirConvidado);

async function conta(db: Executor, role: Role, eu: string | null, admin: boolean) {
  const [participantes, lista, todos, [grupo]] = await Promise.all([
    participantesDoRole(db, role.id),
    itensDoRole(db, role.id),
    membrosDoGrupo(db, role.grupoId, true),
    db.select({ nome: grupos.nome }).from(grupos).where(eq(grupos.id, role.grupoId)),
  ]);
  const porId = new Map(todos.map((m) => [m.id, m]));
  return {
    grupo: grupo?.nome ?? '',
    role: {
      nome: role.nome,
      local: role.local,
      data: role.data.toISOString(),
      status: role.status,
      versao: role.versao,
      podeMarcar: role.convidadosMarcam && role.status === 'aberto',
    },
    // Só nome e cor: telefone e chave Pix não saem daqui.
    pessoas: participantes.map((p) => {
      const m = porId.get(p.membroId);
      return { id: p.membroId, nome: m?.nome ?? '?', cor: m?.cor ?? 30, emoji: m?.emoji ?? null };
    }),
    itens: lista.map((i) => ({
      id: i.id,
      descricao: i.descricao,
      emoji: i.emoji ?? emojiDoItem(i.descricao, i.tipo),
      quantidade: Number(i.quantidade),
      totalCentavos: i.totalCentavos,
      tipo: i.tipo,
      porcoes: i.porcoes,
    })),
    divisao: apresentarDivisao(divisaoDoRole(role, participantes, lista)),
    eu,
    admin,
  };
}

rotasConvite.get('/api/convite/:codigo/conta', async (c) => {
  const { db } = c.get('deps');
  return c.json(await conta(db, c.get('role'), c.get('euConvidado'), c.get('admin')));
});

/** "Eu sou o João": vincula o aparelho a um dos participantes do rolê. */
rotasConvite.post('/api/convite/:codigo/eu', async (c) => {
  const { db } = c.get('deps');
  const role = c.get('role');
  const { membroId } = await lerCorpo(c as unknown as Ctx, z.object({ membroId: z.uuid() }));
  const participantes = await participantesDoRole(db, role.id);
  if (!participantes.some((p) => p.membroId === membroId)) throw invalido('Essa pessoa não está neste rolê.');
  if (!c.get('admin')) await db.update(sessoes).set({ membroId }).where(eq(sessoes.id, c.get('sessaoId')));
  return c.json(await conta(db, role, membroId, c.get('admin')));
});

/**
 * Toque num item: entra/sai dele (mesma regra do pincel do app, com uma
 * pessoa só). Só se o rolê deixar convidados marcarem e ainda estiver aberto.
 */
rotasConvite.post('/api/convite/:codigo/marcar', async (c) => {
  const { db, agora } = c.get('deps');
  const role = c.get('role');
  const corpo = await lerCorpo(c as unknown as Ctx, z.object({ itemId: z.uuid(), membroId: z.uuid().optional() }));
  const eu = c.get('admin') ? (corpo.membroId ?? null) : c.get('euConvidado');
  if (!eu) throw invalido('Toca no seu nome primeiro.');
  if (!c.get('admin') && !role.convidadosMarcam) throw proibido('Neste rolê só dá pra ver a conta.');
  exigirAberto(role);
  const participantes = (await participantesDoRole(db, role.id)).map((p) => p.membroId);
  if (!participantes.includes(eu)) throw invalido('Você não está neste rolê.');
  const [item] = await db
    .select()
    .from(itens)
    .where(and(eq(itens.id, corpo.itemId), eq(itens.roleId, role.id)))
    .limit(1);
  if (!item) throw naoEncontrado('Item');
  if (ehAjuste(item.tipo)) throw invalido('Cupom e taxa não são de ninguém: já entram na conta de todo mundo.');
  const porcoes = normalizarPorcoes(tocarComPincel(paraItemConta(item), [eu], participantes));
  await db.update(itens).set({ porcoes, sugeridoPorIa: false, atualizadoEm: agora() }).where(eq(itens.id, item.id));
  await tocarRole(db, role.id);
  const [atual] = await db.select().from(roles).where(eq(roles.id, role.id));
  return c.json(await conta(db, atual!, eu, c.get('admin')));
});
