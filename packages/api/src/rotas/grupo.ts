import { and, desc, eq, lt, ne } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { lerCorpo, membroObrigatorio, type Ambiente } from '../ambiente';
import { atividades, grupos, membros, sessoes, type ConfigGrupo } from '../db/schema';
import { apresentarGrupo, apresentarMembro, corDoNome } from '../dominio/apresentar';
import { registrarAtividade } from '../dominio/atividades';
import { membroDoGrupo, membrosComMercadoPago, membrosDoGrupo } from '../dominio/carregar';
import { EsquemaDadosMembro, normalizarDadosMembro } from '../dominio/membros';
import { ErroApi } from '../erros';
import { liberarTelefone } from '../dominio/allowlist';
import { sairDoGrupo, vincularGrupo } from '../dominio/conta';
import { conferirPin, hashPin } from '../seguranca/pin';

/** Rotas do grupo em si. Montadas em /api/grupos/:slug com sessão exigida. */
export const rotasGrupo = new Hono<Ambiente>();

rotasGrupo.get('/', async (c) => {
  const { db, mp, ia, cofre } = c.get('deps');
  const grupo = c.get('grupo');
  const lista = await membrosDoGrupo(db, grupo.id);
  const comMp = await membrosComMercadoPago(
    db,
    lista.map((m) => m.id),
  );
  const eu = c.get('membro');
  return c.json({
    grupo: apresentarGrupo(grupo),
    /** Quem já está no grupo pode ver o PIN para chamar mais gente. */
    pin: grupo.pinCifrado ? cofre.decifrar(grupo.pinCifrado) : null,
    membros: lista.map((m) => apresentarMembro(m, comMp.has(m.id))),
    eu: eu ? apresentarMembro(eu, comMp.has(eu.id)) : null,
    recursos: {
      leituraComanda: ia != null,
      transcricao: c.get('deps').transcricao != null,
      mercadoPago: c.get('deps').config.mercadoPagoLigado,
      mercadoPagoOauth: c.get('deps').config.mercadoPagoLigado && mp.oauthDisponivel,
    },
  });
});

/**
 * "Quem é você?" — vincula o aparelho a um membro existente ou cria um novo.
 * Qualquer um pode dizer que é qualquer um (é um grupo de amigos), mas fica
 * registrado na atividade.
 */
rotasGrupo.post('/eu', async (c) => {
  const { db } = c.get('deps');
  const grupo = c.get('grupo');
  const sessao = c.get('sessao');
  const corpo = await lerCorpo(c, z.union([z.object({ membroId: z.uuid() }), z.object({ novo: EsquemaDadosMembro })]));

  let membro;
  if ('membroId' in corpo) {
    membro = await membroDoGrupo(db, grupo.id, corpo.membroId);
    if (!membro.ativo) throw new ErroApi(400, 'membro_removido', 'Essa pessoa foi removida do grupo.');
  } else {
    const dados = normalizarDadosMembro(corpo.novo);
    const cores = (await membrosDoGrupo(db, grupo.id)).map((m) => m.cor);
    [membro] = await db
      .insert(membros)
      .values({ grupoId: grupo.id, nome: corpo.novo.nome, cor: corDoNome(corpo.novo.nome, cores), ...dados })
      .returning();
    await registrarAtividade(db, { grupoId: grupo.id, membroId: membro!.id, tipo: 'membro_criado', dados: { nome: membro!.nome } });
    await liberarTelefone(db, membro!.telefone, { nome: membro!.nome, convidadoPor: c.get('conta')?.telefone });
  }
  await db.update(sessoes).set({ membroId: membro!.id }).where(eq(sessoes.id, sessao.id));
  const conta = c.get('conta');
  if (conta) await vincularGrupo(db, conta.telefone, grupo.id, membro!.id, c.get('deps').agora());
  await registrarAtividade(db, { grupoId: grupo.id, membroId: membro!.id, tipo: 'entrou_no_grupo' });
  return c.json({ eu: apresentarMembro(membro!) });
});

const EsquemaConfig = z
  .object({
    valorMinimoCentavos: z.number().int().min(0).max(1_000_000),
    cobrarAposDias: z.number().int().min(1).max(365).nullable(),
    lembrarAposDias: z.number().int().min(1).max(90).nullable(),
    servico: z.object({ modo: z.enum(['proporcional', 'igual', 'nenhum']), percentual: z.number().min(0).max(30) }),
    metodoPadrao: z.enum(['mercadopago', 'chave']),
    cidade: z.string().trim().max(40).nullable(),
    descontos: z.enum(['proporcional', 'igual']),
    taxas: z.enum(['proporcional', 'igual']),
  })
  .partial();

rotasGrupo.patch('/', async (c) => {
  const { db, agora } = c.get('deps');
  const grupo = c.get('grupo');
  const eu = membroObrigatorio(c);
  const corpo = await lerCorpo(c, z.object({ nome: z.string().trim().min(1).max(60).optional(), config: EsquemaConfig.optional() }));
  const config: ConfigGrupo = { ...grupo.config, ...(corpo.config ?? {}) } as ConfigGrupo;
  const [atualizado] = await db
    .update(grupos)
    .set({ nome: corpo.nome ?? grupo.nome, config, atualizadoEm: agora() })
    .where(eq(grupos.id, grupo.id))
    .returning();
  await registrarAtividade(db, { grupoId: grupo.id, membroId: eu.id, tipo: 'grupo_editado', dados: corpo });
  return c.json({ grupo: apresentarGrupo(atualizado!) });
});

rotasGrupo.post('/pin', async (c) => {
  const { db, cofre } = c.get('deps');
  const grupo = c.get('grupo');
  const eu = membroObrigatorio(c);
  const corpo = await lerCorpo(
    c,
    z.object({
      /** Obrigatório só em grupos antigos, cujo PIN não dá para mostrar. */
      pinAtual: z.string().optional(),
      pinNovo: z.string().regex(/^\d{4}$/, 'O PIN tem 4 números'),
      /** Derruba os outros aparelhos (útil se o PIN vazou). */
      desconectarOutros: z.boolean().default(false),
    }),
  );
  if (!grupo.pinCifrado && !(await conferirPin(corpo.pinAtual ?? '', grupo.pinHash))) {
    throw new ErroApi(401, 'pin_errado', 'O PIN atual não confere.');
  }
  await db
    .update(grupos)
    .set({ pinHash: await hashPin(corpo.pinNovo), pinCifrado: cofre.cifrar(corpo.pinNovo) })
    .where(eq(grupos.id, grupo.id));
  if (corpo.desconectarOutros) {
    await db
      .update(sessoes)
      .set({ revogadaEm: new Date() })
      .where(and(eq(sessoes.grupoId, grupo.id), ne(sessoes.id, c.get('sessao').id)));
  }
  await registrarAtividade(db, { grupoId: grupo.id, membroId: eu.id, tipo: 'pin_trocado', dados: { desconectarOutros: corpo.desconectarOutros } });
  return c.json({ ok: true });
});

rotasGrupo.post('/sair', async (c) => {
  const { db, agora } = c.get('deps');
  await db.update(sessoes).set({ revogadaEm: agora() }).where(eq(sessoes.id, c.get('sessao').id));
  // Saiu de verdade: o grupo não volta nos outros aparelhos do número.
  const conta = c.get('conta');
  if (conta) await sairDoGrupo(db, conta.telefone, c.get('grupo').id, agora());
  return c.json({ ok: true });
});

rotasGrupo.get('/atividades', async (c) => {
  const { db } = c.get('deps');
  const grupo = c.get('grupo');
  const antesDe = Number(c.req.query('antes') ?? 0);
  const linhas = await db
    .select()
    .from(atividades)
    .where(antesDe > 0 ? and(eq(atividades.grupoId, grupo.id), lt(atividades.id, antesDe)) : eq(atividades.grupoId, grupo.id))
    .orderBy(desc(atividades.id))
    .limit(50);
  return c.json({
    atividades: linhas.map((a) => ({ id: a.id, tipo: a.tipo, membroId: a.membroId, dados: a.dados, criadoEm: a.criadoEm.toISOString() })),
  });
});
