import { linkWhatsapp } from '@saideira/nucleo';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { lerCorpo, membroObrigatorio, type Ambiente } from '../ambiente';
import { cobrancas, envios, lancamentos, roles } from '../db/schema';
import { registrarAtividade } from '../dominio/atividades';
import { itensDoRole, membrosDoGrupo, participantesDoRole, roleDoGrupo } from '../dominio/carregar';
import { cancelarPixNoMercadoPago } from '../dominio/cobrancas';
import { fecharRole, montarPlano, montarResumoGrupo } from '../dominio/fechamento';
import { divisaoDoRole, exigirAberto, tocarRole } from '../dominio/roles';
import { conflito } from '../erros';

/** Fechar a conta e mandar no zap. Montadas em /api/grupos/:slug/roles/:roleId. */
export const rotasFechamento = new Hono<Ambiente>();

rotasFechamento.get('/plano', async (c) => {
  const { db, agora, config } = c.get('deps');
  const grupo = c.get('grupo');
  const role = await roleDoGrupo(db, grupo.id, c.req.param('roleId')!);
  exigirAberto(role);
  return c.json(await montarPlano(db, grupo, role, agora(), config.mercadoPagoLigado));
});

const EsquemaDecisao = z.object({
  devedorId: z.uuid(),
  acao: z.enum(['cobrar', 'acumular']),
  juncao: z.enum(['juntar', 'separar']),
  compensar: z.boolean(),
});

rotasFechamento.post('/fechar', async (c) => {
  const deps = c.get('deps');
  const grupo = c.get('grupo');
  const eu = membroObrigatorio(c);
  const { decisoes } = await lerCorpo(c, z.object({ decisoes: z.array(EsquemaDecisao).default([]) }));
  const resultado = await fecharRole(deps, { grupo, roleId: c.req.param('roleId')!, eu, decisoes });
  return c.json(resultado);
});

/** Mensagens geradas no fechamento (para a fila de envio). */
rotasFechamento.get('/envios', async (c) => {
  const { db, config } = c.get('deps');
  const grupo = c.get('grupo');
  const role = await roleDoGrupo(db, grupo.id, c.req.param('roleId')!);
  const [lista, membros, participantes, itens] = await Promise.all([
    db.select().from(envios).where(eq(envios.roleId, role.id)).orderBy(asc(envios.criadoEm)),
    membrosDoGrupo(db, grupo.id, true),
    participantesDoRole(db, role.id),
    itensDoRole(db, role.id),
  ]);
  const porId = new Map(membros.map((m) => [m.id, m]));
  const ids = lista.map((e) => e.cobrancaId).filter((x): x is string => Boolean(x));
  const cobs = ids.length ? await db.select().from(cobrancas).where(inArray(cobrancas.id, ids)) : [];
  const cobPorId = new Map(cobs.map((x) => [x.id, x]));
  // o resumo sai de novo a cada abertura: dá pra copiar de qualquer aparelho, a qualquer hora
  const resumoGrupo = role.status === 'fechado' ? montarResumoGrupo(role, divisaoDoRole(role, participantes, itens), porId) : null;
  return c.json({
    resumoGrupo,
    envios: lista.map((e) => {
      const m = porId.get(e.membroId)!;
      const cob = e.cobrancaId ? cobPorId.get(e.cobrancaId) : undefined;
      return {
        id: e.id,
        membroId: e.membroId,
        nome: m.nome,
        tipo: e.tipo,
        texto: e.texto,
        linkWhatsapp: linkWhatsapp(m.telefone, e.texto),
        temWhatsapp: Boolean(m.telefone),
        linkPagina: `${config.urlPublica}/p/${e.tokenPublico}`,
        valorCentavos: cob?.valorCentavos ?? (e.detalhe as { parte?: { totalCentavos?: number } }).parte?.totalCentavos ?? 0,
        cobrancaId: e.cobrancaId,
        statusCobranca: cob?.status ?? null,
        enviadoEm: e.enviadoEm?.toISOString() ?? null,
        vistoEm: e.vistoEm?.toISOString() ?? null,
      };
    }),
  });
});

/** Tocou em "enviar": registra para a fila mostrar quem já recebeu. */
rotasFechamento.post('/envios/:envioId/enviado', async (c) => {
  const { db, agora } = c.get('deps');
  const role = await roleDoGrupo(db, c.get('grupo').id, c.req.param('roleId')!);
  await db
    .update(envios)
    .set({ enviadoEm: agora() })
    .where(and(eq(envios.id, c.req.param('envioId')), eq(envios.roleId, role.id), isNull(envios.enviadoEm)));
  return c.json({ ok: true });
});

/**
 * Reabrir um rolê fechado: estorna os lançamentos do fechamento e cancela
 * as cobranças que ele gerou. Se alguém já pagou alguma delas, não deixa
 * (o dinheiro entrou de verdade): acerte com um ajuste manual.
 */
rotasFechamento.post('/reabrir', async (c) => {
  const deps = c.get('deps');
  const { db, agora } = deps;
  const grupo = c.get('grupo');
  const eu = membroObrigatorio(c);
  const momento = agora();

  const canceladas = await db.transaction(async (tx) => {
    const role = await roleDoGrupo(tx, grupo.id, c.req.param('roleId')!, { travar: true });
    if (role.status !== 'fechado') throw conflito('role_nao_fechado', 'Esse rolê não está fechado.');
    const geradas = await tx.select().from(cobrancas).where(eq(cobrancas.roleId, role.id));
    if (geradas.some((g) => g.pagoCentavos > 0)) {
      throw conflito('ja_tem_pagamento', 'Alguém já pagou uma cobrança deste rolê. Registre um ajuste em vez de reabrir.');
    }
    const doRole = await tx
      .select()
      .from(lancamentos)
      .where(and(eq(lancamentos.roleId, role.id), inArray(lancamentos.tipo, ['consumo', 'compensacao'])));
    const jaEstornados = new Set(
      (
        await tx
          .select({ estornaId: lancamentos.estornaId })
          .from(lancamentos)
          .where(
            and(
              eq(lancamentos.tipo, 'estorno'),
              inArray(
                lancamentos.estornaId,
                doRole.map((l) => l.id).concat('00000000-0000-0000-0000-000000000000'),
              ),
            ),
          )
      ).map((x) => x.estornaId),
    );
    for (const l of doRole) {
      if (jaEstornados.has(l.id)) continue;
      await tx.insert(lancamentos).values({
        grupoId: grupo.id,
        tipo: 'estorno',
        devedorId: l.devedorId,
        credorId: l.credorId,
        valorCentavos: Math.abs(l.valorCentavos),
        estornaId: l.id,
        roleId: role.id,
        descricao: `Rolê reaberto: ${role.nome}`,
        criadoPor: eu.id,
        criadoEm: momento,
      });
    }
    const pendentes = geradas.filter((g) => g.status === 'pendente');
    if (pendentes.length > 0) {
      await tx
        .update(cobrancas)
        .set({ status: 'cancelada', encerradaEm: momento })
        .where(
          inArray(
            cobrancas.id,
            pendentes.map((g) => g.id),
          ),
        );
    }
    await tx.update(roles).set({ status: 'aberto', fechadoEm: null, fechadoPor: null }).where(eq(roles.id, role.id));
    await tocarRole(tx, role.id);
    await registrarAtividade(tx, { grupoId: grupo.id, membroId: eu.id, tipo: 'role_reaberto', dados: { roleId: role.id, cobrancasCanceladas: pendentes.length } });
    return pendentes;
  });

  for (const cob of canceladas) await cancelarPixNoMercadoPago(deps, cob);
  return c.json({ ok: true, cobrancasCanceladas: canceladas.length });
});
