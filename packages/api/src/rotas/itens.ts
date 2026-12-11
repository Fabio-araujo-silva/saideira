import { ehAjuste, emojiDoItem, Fracao, lerReais, normalizarPorcoes, restoParaTodos, type Porcao } from '@saideira/nucleo';
import { and, eq, inArray } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { lerCorpo, membroObrigatorio, type Ambiente } from '../ambiente';
import { itens } from '../db/schema';
import { registrarAtividade } from '../dominio/atividades';
import { itensDoRole, paraItemConta, participantesDoRole, roleDoGrupo } from '../dominio/carregar';
import { exigirAberto, roleCompleto, tocarRole } from '../dominio/roles';
import { invalido, naoEncontrado } from '../erros';

/** Itens da comanda e quem consumiu o quê. Montadas em /api/grupos/:slug/roles/:roleId. */
export const rotasItens = new Hono<Ambiente>();

const EsquemaPorcao = z.object({
  quantidade: z.number().positive().max(100_000),
  alvo: z.union([z.object({ tipo: z.literal('todos') }), z.object({ tipo: z.literal('pessoas'), ids: z.array(z.uuid()).min(1) })]),
});

/** Aceita "12,90" ou centavos inteiros. */
const Valor = z.union([z.number().int(), z.string()]).transform((v, ctx) => {
  const c = typeof v === 'number' ? v : lerReais(v);
  if (c == null) {
    ctx.addIssue({ code: 'custom', message: 'Valor inválido' });
    return z.NEVER;
  }
  return c;
});

const EsquemaItem = z.object({
  descricao: z.string().trim().min(1).max(80),
  quantidade: z.number().positive().max(10_000).default(1),
  /** Total da linha; se faltar, usa unitário × quantidade. */
  totalCentavos: Valor.optional(),
  valorUnitarioCentavos: Valor.nullish(),
  tipo: z.enum(['consumo', 'couvert', 'desconto', 'taxa']).default('consumo'),
  incideServico: z.boolean().nullish(),
  porcoes: z.array(EsquemaPorcao).optional(),
});

function totalDaLinha(d: { totalCentavos?: number; valorUnitarioCentavos?: number | null; quantidade: number; tipo: string }) {
  let total = d.totalCentavos ?? (d.valorUnitarioCentavos != null ? Math.round(d.valorUnitarioCentavos * d.quantidade) : null);
  if (total == null) throw invalido('Informe o valor do item.');
  if (d.tipo === 'desconto') total = -Math.abs(total);
  if (d.tipo === 'taxa') total = Math.abs(total);
  return total;
}

/** Garante porções válidas: só gente do rolê e sem passar da quantidade. */
function validarPorcoes(porcoes: Porcao[], quantidade: number, participantes: Set<string>): Porcao[] {
  const normais = normalizarPorcoes(porcoes);
  for (const p of normais) {
    if (p.alvo.tipo === 'pessoas' && p.alvo.ids.some((id) => !participantes.has(id))) {
      throw invalido('Só dá para atribuir para quem está no rolê.');
    }
  }
  const soma = Fracao.somar(normais.map((p) => Fracao.deDecimal(p.quantidade)));
  if (soma.comparar(Fracao.deDecimal(quantidade)) > 0) {
    throw invalido('Atribuiu mais unidades do que tem na comanda.');
  }
  return normais;
}

rotasItens.post('/itens', async (c) => {
  const { db } = c.get('deps');
  const grupo = c.get('grupo');
  membroObrigatorio(c);
  const role = await roleDoGrupo(db, grupo.id, c.req.param('roleId')!);
  exigirAberto(role);
  const corpo = await lerCorpo(c, EsquemaItem);
  const participantes = new Set((await participantesDoRole(db, role.id)).map((p) => p.membroId));
  const ordem = (await itensDoRole(db, role.id)).length;
  await db.insert(itens).values({
    roleId: role.id,
    descricao: corpo.descricao,
    emoji: emojiDoItem(corpo.descricao, corpo.tipo),
    quantidade: corpo.quantidade,
    totalCentavos: totalDaLinha(corpo),
    valorUnitarioCentavos: corpo.valorUnitarioCentavos ?? null,
    tipo: corpo.tipo,
    incideServico: corpo.incideServico ?? null,
    // desconto e taxa não têm dono: entram na conta de todos pela regra do rolê
    porcoes: corpo.porcoes && !ehAjuste(corpo.tipo) ? validarPorcoes(corpo.porcoes as Porcao[], corpo.quantidade, participantes) : [],
    ordem,
  });
  await tocarRole(db, role.id);
  return c.json(await roleCompleto(db, await roleDoGrupo(db, grupo.id, role.id)), 201);
});

rotasItens.patch('/itens/:itemId', async (c) => {
  const { db, agora } = c.get('deps');
  const grupo = c.get('grupo');
  membroObrigatorio(c);
  const role = await roleDoGrupo(db, grupo.id, c.req.param('roleId')!);
  exigirAberto(role);
  const [item] = await db
    .select()
    .from(itens)
    .where(and(eq(itens.id, c.req.param('itemId')), eq(itens.roleId, role.id)))
    .limit(1);
  if (!item) throw naoEncontrado('Item');
  const corpo = await lerCorpo(c, EsquemaItem.partial());
  const quantidade = corpo.quantidade ?? Number(item.quantidade);
  const tipo = corpo.tipo ?? item.tipo;
  // Prioridade: total informado > unitário × quantidade > total que já estava.
  const unitario = corpo.valorUnitarioCentavos !== undefined ? corpo.valorUnitarioCentavos : item.valorUnitarioCentavos;
  const recalcularPeloUnitario = corpo.totalCentavos === undefined && unitario != null && (corpo.quantidade !== undefined || corpo.valorUnitarioCentavos !== undefined);
  const totalCentavos = totalDaLinha({
    totalCentavos: corpo.totalCentavos ?? (recalcularPeloUnitario ? undefined : Math.abs(item.totalCentavos)),
    valorUnitarioCentavos: unitario,
    quantidade,
    tipo,
  });
  const participantes = new Set((await participantesDoRole(db, role.id)).map((p) => p.membroId));
  let porcoes = corpo.porcoes ? (corpo.porcoes as Porcao[]) : item.porcoes;
  // Diminuiu a quantidade? Porções que passarem do novo total são refeitas do zero.
  try {
    porcoes = validarPorcoes(porcoes, quantidade, participantes);
  } catch (erro) {
    if (corpo.porcoes) throw erro;
    porcoes = [];
  }
  // virou desconto ou taxa: ninguém é dono, vai pela regra do rolê
  if (ehAjuste(tipo)) porcoes = [];
  await db
    .update(itens)
    .set({
      // Renomeou ou mudou o tipo? O emoji acompanha o nome novo.
      ...(corpo.descricao ? { descricao: corpo.descricao } : {}),
      ...((corpo.descricao && corpo.descricao !== item.descricao) || tipo !== item.tipo
        ? { emoji: emojiDoItem(corpo.descricao ?? item.descricao, tipo) }
        : {}),
      quantidade,
      totalCentavos,
      ...(corpo.valorUnitarioCentavos !== undefined ? { valorUnitarioCentavos: corpo.valorUnitarioCentavos } : {}),
      tipo,
      ...(corpo.incideServico !== undefined ? { incideServico: corpo.incideServico } : {}),
      porcoes,
      sugeridoPorIa: corpo.porcoes ? false : item.sugeridoPorIa,
      atualizadoEm: agora(),
    })
    .where(eq(itens.id, item.id));
  await tocarRole(db, role.id);
  return c.json(await roleCompleto(db, await roleDoGrupo(db, grupo.id, role.id)));
});

rotasItens.delete('/itens/:itemId', async (c) => {
  const { db } = c.get('deps');
  const grupo = c.get('grupo');
  membroObrigatorio(c);
  const role = await roleDoGrupo(db, grupo.id, c.req.param('roleId')!);
  exigirAberto(role);
  await db.delete(itens).where(and(eq(itens.id, c.req.param('itemId')), eq(itens.roleId, role.id)));
  await tocarRole(db, role.id);
  return c.json(await roleCompleto(db, await roleDoGrupo(db, grupo.id, role.id)));
});

/**
 * Atribuição em lote: o app aplica os toques (pincel, stepper…) com as
 * mesmas funções do núcleo e manda as porções finais de cada item mexido.
 */
rotasItens.post('/atribuir', async (c) => {
  const { db, agora } = c.get('deps');
  const grupo = c.get('grupo');
  const eu = membroObrigatorio(c);
  const role = await roleDoGrupo(db, grupo.id, c.req.param('roleId')!);
  exigirAberto(role);
  const { operacoes } = await lerCorpo(
    c,
    z.object({ operacoes: z.array(z.object({ itemId: z.uuid(), porcoes: z.array(EsquemaPorcao) })).min(1).max(300) }),
  );
  const participantes = new Set((await participantesDoRole(db, role.id)).map((p) => p.membroId));
  const doRole = await db
    .select()
    .from(itens)
    .where(
      and(
        eq(itens.roleId, role.id),
        inArray(
          itens.id,
          operacoes.map((o) => o.itemId),
        ),
      ),
    );
  const porId = new Map(doRole.map((i) => [i.id, i]));
  await db.transaction(async (tx) => {
    for (const op of operacoes) {
      const item = porId.get(op.itemId);
      if (!item) throw naoEncontrado('Item');
      if (ehAjuste(item.tipo)) continue;
      const porcoes = validarPorcoes(op.porcoes as Porcao[], Number(item.quantidade), participantes);
      await tx.update(itens).set({ porcoes, sugeridoPorIa: false, atualizadoEm: agora() }).where(eq(itens.id, item.id));
    }
    await tocarRole(tx, role.id);
    await registrarAtividade(tx, { grupoId: grupo.id, membroId: eu.id, tipo: 'itens_editados', dados: { roleId: role.id, itens: operacoes.length } });
  });
  return c.json(await roleCompleto(db, await roleDoGrupo(db, grupo.id, role.id)));
});

/** "O resto é comum": tudo que está sem dono vai para todos. */
rotasItens.post('/resto-comum', async (c) => {
  const { db, agora } = c.get('deps');
  const grupo = c.get('grupo');
  membroObrigatorio(c);
  const role = await roleDoGrupo(db, grupo.id, c.req.param('roleId')!);
  exigirAberto(role);
  await db.transaction(async (tx) => {
    for (const item of await itensDoRole(tx, role.id)) {
      if (ehAjuste(item.tipo)) continue;
      const novas = restoParaTodos(paraItemConta(item));
      if (novas !== item.porcoes) await tx.update(itens).set({ porcoes: novas, atualizadoEm: agora() }).where(eq(itens.id, item.id));
    }
    await tocarRole(tx, role.id);
  });
  return c.json(await roleCompleto(db, await roleDoGrupo(db, grupo.id, role.id)));
});
