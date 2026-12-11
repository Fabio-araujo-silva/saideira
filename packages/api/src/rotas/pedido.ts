import {
  aplicarOperacoesCardapio,
  emojiDoItem,
  emojiValido,
  idItemCardapio,
  juntarCardapios,
  pedidoDaRodada,
  type ItemCardapio,
} from '@saideira/nucleo';
import { and, asc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { stream } from 'hono/streaming';
import { z } from 'zod';
import { lerCorpo, membroObrigatorio, type Ambiente, type Ctx } from '../ambiente';
import type { Executor } from '../db/cliente';
import { cardapios, rodadas } from '../db/schema';
import { gastarUsoIa } from '../dominio/allowlist';
import { participantesDoRole, roleDoGrupo } from '../dominio/carregar';
import { exigirAberto, exigirAdminDoRole, tocarRole } from '../dominio/roles';
import { ErroApi, invalido, naoEncontrado } from '../erros';
import type { ImagemComanda } from '../servicos/ia';

/**
 * Pedido da mesa: o cardápio (foto ou voz), as rodadas em que cada um
 * escolhe o seu passando o celular, e o pedido que vai pro garçom.
 * Montadas em /api/grupos/:slug/roles/:roleId.
 */
export const rotasPedido = new Hono<Ambiente>();

const EsquemaImagem = z.object({
  base64: z.string().min(16).max(11_000_000),
  tipoMidia: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
});

const EsquemaItemCardapio = z.object({
  id: z.string().min(1).max(20).optional(),
  nome: z.string().trim().min(1).max(80),
  secao: z.string().trim().max(60).nullish(),
  precoCentavos: z.number().int().min(0).max(10_000_000).nullish(),
  emoji: z.string().max(16).nullish(),
});

function iaObrigatoria(ia: Ambiente['Variables']['deps']['ia']) {
  if (!ia) throw new ErroApi(503, 'ia_desligada', 'A leitura automática está desligada neste servidor. Dá pra pôr os itens na mão.');
  return ia;
}

async function cardapioDo(db: Executor, roleId: string): Promise<ItemCardapio[] | null> {
  const [c] = await db.select().from(cardapios).where(eq(cardapios.roleId, roleId)).limit(1);
  return c ? c.itens : null;
}

async function salvarCardapio(db: Executor, roleId: string, itens: ItemCardapio[], momento: Date, modelo?: string) {
  await db
    .insert(cardapios)
    .values({ roleId, itens, modelo: modelo ?? null, atualizadoEm: momento })
    .onConflictDoUpdate({ target: cardapios.roleId, set: { itens, atualizadoEm: momento, ...(modelo ? { modelo } : {}) } });
}

/** Tudo que a tela do pedido precisa numa resposta só. */
async function estadoDoPedido(db: Executor, roleId: string) {
  const [itens, lista] = await Promise.all([
    cardapioDo(db, roleId),
    db.select().from(rodadas).where(eq(rodadas.roleId, roleId)).orderBy(asc(rodadas.numero)),
  ]);
  return {
    cardapio: itens,
    rodadas: lista.map((r) => ({
      id: r.id,
      numero: r.numero,
      status: r.status,
      escolhas: r.escolhas,
      pedido: r.pedido ?? pedidoDaRodada(itens ?? [], r.escolhas),
      fechadaEm: r.fechadaEm?.toISOString() ?? null,
    })),
  };
}

async function rodadaDoRole(db: Executor, roleId: string, rodadaId: string) {
  const [r] = await db
    .select()
    .from(rodadas)
    .where(and(eq(rodadas.id, rodadaId), eq(rodadas.roleId, roleId)))
    .limit(1);
  if (!r) throw naoEncontrado('Rodada');
  return r;
}

async function contexto(c: Ctx) {
  const { db } = c.get('deps');
  membroObrigatorio(c);
  const role = await roleDoGrupo(db, c.get('grupo').id, c.req.param('roleId')!);
  return role;
}

rotasPedido.get('/pedido', async (c) => {
  const role = await contexto(c);
  return c.json(await estadoDoPedido(c.get('deps').db, role.id));
});

/**
 * Foto(s) do cardápio → itens, AO VIVO: a resposta é NDJSON, uma linha por
 * acontecimento, pra tela mostrar cada etapa e cada item assim que sai.
 *   { etapa: 'recebido', fotos }  → { etapa: 'lendo' } → { etapa: 'item', item }…
 *   → { etapa: 'pronto', novos, total, estado } ou { etapa: 'erro', mensagem }
 * Com `juntar`, os itens novos entram no cardápio que já existe (mais fotos).
 */
rotasPedido.post('/pedido/cardapio/ler', async (c) => {
  const ia = iaObrigatoria(c.get('deps').ia);
  const role = await contexto(c);
  exigirAberto(role);
  const { imagens, juntar } = await lerCorpo(c, z.object({ imagens: z.array(EsquemaImagem).min(1).max(6), juntar: z.boolean().default(false) }));

  await gastarUsoIa(c);
  c.header('Content-Type', 'application/x-ndjson; charset=utf-8');
  c.header('Cache-Control', 'no-cache, no-transform');
  c.header('X-Accel-Buffering', 'no');
  return stream(c, async (s) => {
    const enviar = (evento: Record<string, unknown>) => s.write(`${JSON.stringify(evento)}\n`);
    await enviar({ etapa: 'recebido', fotos: imagens.length });
    await lerCardapioAoVivo(c, ia, role.id, imagens as ImagemComanda[], juntar, enviar);
  });
});

/**
 * Lê o cardápio mandando cada passo pra tela (quem chama já cobrou o uso de IA):
 * { etapa: 'lendo' } → { etapa: 'item', item }… → { etapa: 'pronto', … } ou { etapa: 'erro', … }.
 */
export async function lerCardapioAoVivo(
  c: Ctx,
  ia: NonNullable<Ambiente['Variables']['deps']['ia']>,
  roleId: string,
  imagens: ImagemComanda[],
  juntar: boolean,
  enviar: (evento: Record<string, unknown>) => Promise<unknown>,
) {
  const { db, agora } = c.get('deps');
  await enviar({ etapa: 'lendo' });
  try {
    const escritas: Promise<unknown>[] = [];
    const lido = await ia.lerCardapio(imagens, (item) => {
      escritas.push(enviar({ etapa: 'item', item }));
    });
    await Promise.all(escritas);
    if (!lido.legivel) {
      await enviar({ etapa: 'erro', mensagem: 'Não consegui ler um cardápio nessa foto. Tenta mais de perto, com luz, ou fala os itens.' });
      return;
    }
    const antes = juntar ? ((await cardapioDo(db, roleId)) ?? []) : [];
    const itens = juntar ? juntarCardapios(antes, lido.itens) : lido.itens;
    await salvarCardapio(db, roleId, itens, agora(), lido.modelo);
    await tocarRole(db, roleId);
    await enviar({ etapa: 'pronto', tipo: 'cardapio', novos: itens.length - antes.length, total: itens.length, estado: await estadoDoPedido(db, roleId) });
  } catch (erro) {
    await enviar({ etapa: 'erro', mensagem: erro instanceof Error ? erro.message : 'Não deu pra ler o cardápio agora.' });
  }
}

/** Já tem cardápio com item? Foto nova completa ele em vez de trocar. */
export async function temCardapio(db: Executor, roleId: string) {
  return Boolean((await cardapioDo(db, roleId))?.length);
}

/** Cardápio corrigido na mão (a lista inteira). */
rotasPedido.put('/pedido/cardapio', async (c) => {
  const { db, agora } = c.get('deps');
  const role = await contexto(c);
  exigirAberto(role);
  const { itens } = await lerCorpo(c, z.object({ itens: z.array(EsquemaItemCardapio).max(400) }));
  const limpos: ItemCardapio[] = itens.map((i) => ({
    id: i.id ?? idItemCardapio(),
    nome: i.nome,
    secao: i.secao || null,
    precoCentavos: i.precoCentavos ?? null,
    emoji: emojiValido(i.emoji) ?? emojiDoItem(i.nome),
  }));
  await salvarCardapio(db, role.id, limpos, agora());
  return c.json(await estadoDoPedido(db, role.id));
});

/** "Tira a coca, adiciona esfiha de frango 6,50" (falado ou escrito). */
rotasPedido.post('/pedido/cardapio/voz', async (c) => {
  const { db, agora } = c.get('deps');
  const ia = iaObrigatoria(c.get('deps').ia);
  const role = await contexto(c);
  exigirAberto(role);
  exigirAdminDoRole(role, membroObrigatorio(c).id);
  const { texto } = await lerCorpo(c, z.object({ texto: z.string().trim().min(2).max(2000) }));
  const atual = (await cardapioDo(db, role.id)) ?? [];
  await gastarUsoIa(c);
  const edicao = await ia.editarCardapio({ texto, itens: atual });
  const itens = aplicarOperacoesCardapio(atual, edicao.operacoes);
  if (edicao.operacoes.length > 0) await salvarCardapio(db, role.id, itens, agora());
  return c.json({ ...(await estadoDoPedido(db, role.id)), voz: { resumo: edicao.resumo, duvidas: edicao.duvidas, mudancas: edicao.operacoes.length } });
});

/** Começa a próxima rodada (só uma aberta por vez). */
rotasPedido.post('/pedido/rodadas', async (c) => {
  const { db } = c.get('deps');
  const role = await contexto(c);
  exigirAberto(role);
  if (!(await cardapioDo(db, role.id))?.length) throw invalido('Primeiro o cardápio: tira uma foto ou fala os itens.');
  const lista = await db.select().from(rodadas).where(eq(rodadas.roleId, role.id));
  if (!lista.some((r) => r.status === 'aberta')) {
    await db.insert(rodadas).values({ roleId: role.id, numero: Math.max(0, ...lista.map((r) => r.numero)) + 1 });
  }
  return c.json(await estadoDoPedido(db, role.id), 201);
});

/** O que uma pessoa escolheu nesta rodada (substitui o que ela tinha). */
rotasPedido.put('/pedido/rodadas/:rodadaId/pessoas/:membroId', async (c) => {
  const { db } = c.get('deps');
  const role = await contexto(c);
  const rodada = await rodadaDoRole(db, role.id, c.req.param('rodadaId'));
  if (rodada.status !== 'aberta') throw invalido('Essa rodada já foi fechada.');
  const membroId = c.req.param('membroId');
  if (!(await participantesDoRole(db, role.id)).some((p) => p.membroId === membroId)) throw invalido('Essa pessoa não está na mesa.');
  const { itens } = await lerCorpo(c, z.object({ itens: z.record(z.string().max(20), z.number().int().min(0).max(99)) }));
  const validos = new Set(((await cardapioDo(db, role.id)) ?? []).map((i) => i.id));
  const deles = Object.fromEntries(Object.entries(itens).filter(([id, q]) => q > 0 && validos.has(id)));
  const escolhas = { ...rodada.escolhas, [membroId]: deles };
  if (Object.keys(deles).length === 0) delete escolhas[membroId];
  await db.update(rodadas).set({ escolhas }).where(eq(rodadas.id, rodada.id));
  return c.json(await estadoDoPedido(db, role.id));
});

/** Fecha a rodada: o pedido da mesa fica congelado pro garçom. */
rotasPedido.post('/pedido/rodadas/:rodadaId/fechar', async (c) => {
  const { db, agora } = c.get('deps');
  const role = await contexto(c);
  const rodada = await rodadaDoRole(db, role.id, c.req.param('rodadaId'));
  if (rodada.status === 'aberta') {
    const pedido = pedidoDaRodada((await cardapioDo(db, role.id)) ?? [], rodada.escolhas);
    if (pedido.length === 0) throw invalido('Ninguém escolheu nada nessa rodada ainda.');
    await db.update(rodadas).set({ status: 'fechada', pedido, fechadaEm: agora() }).where(eq(rodadas.id, rodada.id));
    await tocarRole(db, role.id);
  }
  return c.json(await estadoDoPedido(db, role.id));
});

/** Pros palpites da divisão: o que cada um pediu (todas as rodadas). */
export async function pedidosDoRole(db: Executor, roleId: string) {
  const [itens, lista] = await Promise.all([cardapioDo(db, roleId), db.select().from(rodadas).where(eq(rodadas.roleId, roleId))]);
  const porPessoa = new Map<string, Map<string, number>>();
  for (const r of lista) {
    const linhas = r.pedido ?? pedidoDaRodada(itens ?? [], r.escolhas);
    for (const l of linhas) {
      for (const [membroId, q] of Object.entries(l.pessoas)) {
        const deles = porPessoa.get(membroId) ?? new Map<string, number>();
        deles.set(l.nome, (deles.get(l.nome) ?? 0) + q);
        porPessoa.set(membroId, deles);
      }
    }
  }
  return [...porPessoa].map(([pessoaId, m]) => ({ pessoaId, itens: [...m].map(([descricao, quantidade]) => ({ descricao, quantidade })) }));
}
