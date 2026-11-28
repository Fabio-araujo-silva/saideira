import {
  cobrancasDevidas,
  diasEntre,
  linkWhatsapp,
  mensagemLembrete,
  planejarSimplificacao,
  posicoesLiquidas,
  proporCobrancaAvulsa,
  resolverDecisao,
  resumoDoMembro,
  saldoDirecionado,
  saldosDirecionados,
  separarPar,
  mensagemCobranca,
} from '@saideira/nucleo';
import { randomUUID } from 'node:crypto';
import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { lerCorpo, membroObrigatorio, type Ambiente, type Ctx } from '../ambiente';
import { cobrancas, envios, lancamentos, roles } from '../db/schema';
import { registrarAtividade } from '../dominio/atividades';
import { cobrancasPendentes, livroDoGrupo, membroDoGrupo, paraCobrancaAberta, type Cobranca } from '../dominio/carregar';
import { cancelarPixNoMercadoPago, emitirPix, instrucaoDaCobranca, registrarPagamentoDeCobranca } from '../dominio/cobrancas';
import { tokenMercadoPago } from '../dominio/contaMp';
import { conflito, invalido, naoEncontrado } from '../erros';
import { gerarToken } from '../seguranca/tokens';
import { STATUS_PAGO } from '../servicos/mercadopago';

/** Saldos, extrato e cobranças. Montadas em /api/grupos/:slug. */
export const rotasDinheiro = new Hono<Ambiente>();

function apresentarCobranca(c: Cobranca) {
  return {
    id: c.id,
    devedorId: c.devedorId,
    credorId: c.credorId,
    valorCentavos: c.valorCentavos,
    pagoCentavos: c.pagoCentavos,
    status: c.status,
    metodo: c.metodo,
    roleId: c.roleId,
    composicao: c.composicao,
    mpTicketUrl: c.mpTicketUrl,
    pixCopiaECola: c.pixCopiaECola,
    desatualizada: c.desatualizada,
    criadoEm: c.criadoEm.toISOString(),
    pagaEm: c.pagaEm?.toISOString() ?? null,
    expiraEm: c.expiraEm?.toISOString() ?? null,
    ultimoLembreteEm: c.ultimoLembreteEm?.toISOString() ?? null,
  };
}

/** Quem deve quanto para quem, do meu ponto de vista e do grupo todo. */
rotasDinheiro.get('/saldos', async (c) => {
  const { db, agora } = c.get('deps');
  const grupo = c.get('grupo');
  const eu = c.get('membro');
  const [livro, abertas] = await Promise.all([livroDoGrupo(db, grupo.id), cobrancasPendentes(db, grupo.id)]);
  const pares = [...saldosDirecionados(livro)]
    .filter(([, v]) => v > 0)
    .map(([k, v]) => ({ ...separarPar(k), valorCentavos: v }))
    .sort((a, b) => b.valorCentavos - a.valorCentavos);
  const config = { valorMinimoCentavos: grupo.config.valorMinimoCentavos, cobrarAposDias: grupo.config.cobrarAposDias };
  return c.json({
    meu: eu ? resumoDoMembro(livro, eu.id) : null,
    pares,
    posicoes: Object.fromEntries(posicoesLiquidas(livro)),
    /** Dívidas que já dá para cobrar e ainda não estão numa cobrança. */
    paraCobrar: cobrancasDevidas(livro, abertas.map(paraCobrancaAberta), config, agora()),
    cobrancasAbertas: abertas.map(apresentarCobranca),
  });
});

/** Extrato de um membro: tudo que mexeu no saldo dele, do mais novo ao mais velho. */
rotasDinheiro.get('/membros/:membroId/extrato', async (c) => {
  const { db } = c.get('deps');
  const grupo = c.get('grupo');
  const membro = await membroDoGrupo(db, grupo.id, c.req.param('membroId'));
  const linhas = await db
    .select({ l: lancamentos, roleNome: roles.nome })
    .from(lancamentos)
    .leftJoin(roles, eq(roles.id, lancamentos.roleId))
    .where(and(eq(lancamentos.grupoId, grupo.id), or(eq(lancamentos.devedorId, membro.id), eq(lancamentos.credorId, membro.id))))
    .orderBy(desc(lancamentos.criadoEm))
    .limit(300);
  const estornados = new Set(linhas.filter((x) => x.l.tipo === 'estorno').map((x) => x.l.estornaId));
  return c.json({
    membroId: membro.id,
    lancamentos: linhas.map(({ l, roleNome }) => ({
      id: l.id,
      tipo: l.tipo,
      devedorId: l.devedorId,
      credorId: l.credorId,
      valorCentavos: l.valorCentavos,
      roleId: l.roleId,
      roleNome,
      cobrancaId: l.cobrancaId,
      meio: l.meio,
      descricao: l.descricao,
      estornado: estornados.has(l.id),
      criadoEm: l.criadoEm.toISOString(),
    })),
  });
});

rotasDinheiro.get('/cobrancas', async (c) => {
  const { db } = c.get('deps');
  const grupo = c.get('grupo');
  const status = c.req.query('status');
  const lista = await db
    .select()
    .from(cobrancas)
    .where(status ? and(eq(cobrancas.grupoId, grupo.id), eq(cobrancas.status, status as Cobranca['status'])) : eq(cobrancas.grupoId, grupo.id))
    .orderBy(desc(cobrancas.criadoEm))
    .limit(200);
  return c.json({ cobrancas: lista.map(apresentarCobranca) });
});

async function cobrancaDoGrupo(c: Ctx): Promise<Cobranca> {
  const { db } = c.get('deps');
  const [cob] = await db
    .select()
    .from(cobrancas)
    .where(and(eq(cobrancas.id, c.req.param('cobrancaId') ?? ''), eq(cobrancas.grupoId, c.get('grupo').id)))
    .limit(1);
  if (!cob) throw naoEncontrado('Cobrança');
  return cob;
}

/** Marcar como paga (Pix por fora, dinheiro…), inteira ou parcial. */
rotasDinheiro.post('/cobrancas/:cobrancaId/pagamento', async (c) => {
  const deps = c.get('deps');
  const grupo = c.get('grupo');
  const eu = membroObrigatorio(c);
  const cob = await cobrancaDoGrupo(c);
  const corpo = await lerCorpo(
    c,
    z.object({
      valorCentavos: z.number().int().positive().optional(),
      meio: z.enum(['pix', 'dinheiro', 'maquininha', 'outro']).default('pix'),
      descricao: z.string().max(140).optional(),
    }),
  );
  const restante = cob.valorCentavos - cob.pagoCentavos;
  const valor = corpo.valorCentavos ?? restante;
  if (valor <= 0) throw conflito('ja_paga', 'Essa cobrança já está paga.');
  await deps.db.transaction(async (tx) => {
    await registrarPagamentoDeCobranca(tx, { cobranca: cob, valorCentavos: valor, meio: corpo.meio, membroId: eu.id, momento: deps.agora(), descricao: corpo.descricao });
    await registrarAtividade(tx, { grupoId: grupo.id, membroId: eu.id, tipo: 'pagamento_registrado', dados: { cobrancaId: cob.id, valor, meio: corpo.meio } });
  });
  const [atual] = await deps.db.select().from(cobrancas).where(eq(cobrancas.id, cob.id));
  // Pagou por fora um Pix do Mercado Pago? Cancela o QR para não pagarem duas vezes.
  if (atual!.status === 'paga') await cancelarPixNoMercadoPago(deps, atual!);
  return c.json({ cobranca: apresentarCobranca(atual!) });
});

rotasDinheiro.post('/cobrancas/:cobrancaId/cancelar', async (c) => {
  const deps = c.get('deps');
  const grupo = c.get('grupo');
  const eu = membroObrigatorio(c);
  const cob = await cobrancaDoGrupo(c);
  if (cob.status !== 'pendente') throw conflito('nao_pendente', 'Só dá para cancelar cobrança pendente.');
  await deps.db.update(cobrancas).set({ status: 'cancelada', encerradaEm: deps.agora() }).where(eq(cobrancas.id, cob.id));
  await registrarAtividade(deps.db, { grupoId: grupo.id, membroId: eu.id, tipo: 'cobranca_cancelada', dados: { cobrancaId: cob.id } });
  await cancelarPixNoMercadoPago(deps, cob);
  return c.json({ ok: true });
});

/** Confere no Mercado Pago se já pagaram (além do webhook). */
rotasDinheiro.post('/cobrancas/:cobrancaId/sincronizar', async (c) => {
  const deps = c.get('deps');
  const cob = await cobrancaDoGrupo(c);
  if (cob.mpPaymentId && cob.status !== 'paga') {
    const token = await tokenMercadoPago(deps, cob.credorId);
    if (token) {
      const pag = await deps.mp.consultarPagamento(token, cob.mpPaymentId);
      if (STATUS_PAGO.has(pag.status)) {
        await deps.db.transaction((tx) =>
          registrarPagamentoDeCobranca(tx, { cobranca: cob, valorCentavos: pag.valorCentavos - cob.pagoCentavos, meio: 'pix_mp', membroId: null, momento: pag.aprovadoEm ?? deps.agora() }),
        );
      }
    }
  }
  const [atual] = await deps.db.select().from(cobrancas).where(eq(cobrancas.id, cob.id));
  return c.json({ cobranca: apresentarCobranca(atual!) });
});

/** Mensagem de lembrete para mandar no zap. */
rotasDinheiro.post('/cobrancas/:cobrancaId/lembrete', async (c) => {
  const deps = c.get('deps');
  const grupo = c.get('grupo');
  membroObrigatorio(c);
  const cob = await cobrancaDoGrupo(c);
  if (cob.status !== 'pendente') throw conflito('nao_pendente', 'Essa cobrança não está mais aberta.');
  const [devedor, credor] = await Promise.all([membroDoGrupo(deps.db, grupo.id, cob.devedorId), membroDoGrupo(deps.db, grupo.id, cob.credorId)]);
  const token = gerarToken(18);
  const linkPagina = `${deps.config.urlPublica}/p/${token}`;
  const texto = mensagemLembrete({
    nomeDevedor: devedor.nome,
    nomeCredor: credor.nome,
    valorCentavos: cob.valorCentavos - cob.pagoCentavos,
    diasEmAberto: diasEntre(cob.criadoEm, deps.agora()),
    pagamento: instrucaoDaCobranca(cob, credor, linkPagina),
    linkPagina,
  });
  await deps.db.insert(envios).values({ grupoId: grupo.id, roleId: cob.roleId, membroId: devedor.id, cobrancaId: cob.id, tipo: 'lembrete', texto, tokenPublico: token, detalhe: { credor: { nome: credor.nome }, composicao: cob.composicao } });
  await deps.db.update(cobrancas).set({ ultimoLembreteEm: deps.agora() }).where(eq(cobrancas.id, cob.id));
  return c.json({ texto, linkWhatsapp: linkWhatsapp(devedor.telefone, texto), linkPagina });
});

/**
 * Cobrança avulsa: "cobra o que o João me deve" (acumulado abaixo do mínimo,
 * cobrança desatualizada que precisa reemitir, Pix vencido…).
 * Usa a mesma lógica do fechamento: junta com as abertas do par.
 */
rotasDinheiro.post('/cobrancas', async (c) => {
  const deps = c.get('deps');
  const { db, agora } = deps;
  const grupo = c.get('grupo');
  const eu = membroObrigatorio(c);
  const corpo = await lerCorpo(
    c,
    z.object({
      devedorId: z.uuid(),
      credorId: z.uuid().optional(),
      metodo: z.enum(['mercadopago', 'chave']).optional(),
      compensar: z.boolean().default(true),
    }),
  );
  const credorId = corpo.credorId ?? eu.id;
  if (credorId === corpo.devedorId) throw invalido('Ninguém cobra de si mesmo.');
  const [devedor, credor] = await Promise.all([membroDoGrupo(db, grupo.id, corpo.devedorId), membroDoGrupo(db, grupo.id, credorId)]);

  const criada = await db.transaction(async (tx) => {
    const [livro, abertas] = await Promise.all([livroDoGrupo(tx, grupo.id), cobrancasPendentes(tx, grupo.id)]);
    const proposta = proporCobrancaAvulsa({
      credorId,
      devedorId: devedor.id,
      lancamentos: livro,
      cobrancasAbertas: abertas.map(paraCobrancaAberta),
      config: { valorMinimoCentavos: 0, cobrarAposDias: null },
      agora: agora(),
    });
    const r = resolverDecisao(proposta, { devedorId: devedor.id, acao: 'cobrar', juncao: 'juntar', compensar: corpo.compensar });
    if (r.desfecho !== 'cobrar') throw conflito('nada_a_cobrar', `${devedor.nome} não deve nada para ${credor.nome} agora.`);
    const momento = agora();
    const operacaoId = randomUUID();
    if (r.compensacaoCentavos > 0) {
      await tx.insert(lancamentos).values([
        { grupoId: grupo.id, tipo: 'compensacao', devedorId: devedor.id, credorId, valorCentavos: r.compensacaoCentavos, operacaoId, criadoPor: eu.id, descricao: 'Abatido do que te deviam' },
        { grupoId: grupo.id, tipo: 'compensacao', devedorId: credorId, credorId: devedor.id, valorCentavos: r.compensacaoCentavos, operacaoId, criadoPor: eu.id, descricao: 'Abatido do que te deviam' },
      ]);
    }
    const id = randomUUID();
    const comMp = (corpo.metodo ?? grupo.config.metodoPadrao) === 'mercadopago';
    const [nova] = await tx
      .insert(cobrancas)
      .values({ id, grupoId: grupo.id, devedorId: devedor.id, credorId, valorCentavos: r.valorCobrancaCentavos, metodo: comMp ? 'mercadopago' : 'chave', composicao: r.composicao, idempotencia: id, criadoPor: eu.id, criadoEm: momento })
      .returning();
    const encerrar = [...r.substituirCobrancas, ...r.cancelarCobrancasReversas];
    if (r.substituirCobrancas.length) await tx.update(cobrancas).set({ status: 'substituida', substituidaPor: id, encerradaEm: momento }).where(inArray(cobrancas.id, r.substituirCobrancas));
    if (r.cancelarCobrancasReversas.length) await tx.update(cobrancas).set({ status: 'cancelada', encerradaEm: momento }).where(inArray(cobrancas.id, r.cancelarCobrancasReversas));
    await registrarAtividade(tx, { grupoId: grupo.id, membroId: eu.id, tipo: 'cobranca_emitida', dados: { cobrancaId: id, valor: r.valorCobrancaCentavos } });
    return { nova: nova!, encerrar, composicao: r.composicao };
  });

  const { cobranca, aviso } = await emitirPix(deps, criada.nova, { credor, devedor, grupo, descricao: 'Acerto — Saideira' });
  if (criada.encerrar.length) {
    for (const antiga of await db.select().from(cobrancas).where(inArray(cobrancas.id, criada.encerrar))) await cancelarPixNoMercadoPago(deps, antiga);
  }
  const token = gerarToken(18);
  const linkPagina = `${deps.config.urlPublica}/p/${token}`;
  const texto = mensagemCobranca({
    nomeDevedor: devedor.nome,
    nomeCredor: credor.nome,
    role: null,
    parte: null,
    composicao: criada.composicao,
    valorCobrancaCentavos: cobranca.valorCentavos,
    pagamento: instrucaoDaCobranca(cobranca, credor, linkPagina),
    linkPagina,
  });
  await db.insert(envios).values({ grupoId: grupo.id, membroId: devedor.id, cobrancaId: cobranca.id, tipo: 'cobranca', texto, tokenPublico: token, detalhe: { credor: { nome: credor.nome }, composicao: criada.composicao } });
  return c.json({ cobranca: apresentarCobranca(cobranca), texto, linkWhatsapp: linkWhatsapp(devedor.telefone, texto), linkPagina, aviso }, 201);
});

/** Pagamento fora de cobrança ("o João me passou 20 conto em dinheiro"). */
rotasDinheiro.post('/pagamentos', async (c) => {
  const { db } = c.get('deps');
  const grupo = c.get('grupo');
  const eu = membroObrigatorio(c);
  const corpo = await lerCorpo(
    c,
    z.object({
      devedorId: z.uuid(),
      credorId: z.uuid(),
      valorCentavos: z.number().int().positive(),
      meio: z.enum(['pix', 'dinheiro', 'maquininha', 'outro']).default('pix'),
      descricao: z.string().max(140).optional(),
      /** "perdao" = deixa pra lá: abate sem dinheiro entrar. */
      tipo: z.enum(['pagamento', 'perdao']).default('pagamento'),
    }),
  );
  if (corpo.devedorId === corpo.credorId) throw invalido('Escolha duas pessoas diferentes.');
  await membroDoGrupo(db, grupo.id, corpo.devedorId);
  await membroDoGrupo(db, grupo.id, corpo.credorId);
  await db.transaction(async (tx) => {
    await tx.insert(lancamentos).values({
      grupoId: grupo.id,
      tipo: corpo.tipo,
      devedorId: corpo.devedorId,
      credorId: corpo.credorId,
      valorCentavos: corpo.valorCentavos,
      meio: corpo.tipo === 'pagamento' ? corpo.meio : null,
      descricao: corpo.descricao ?? null,
      criadoPor: eu.id,
    });
    // Se ficou menos dívida do que o que está cobrado, as cobranças do par ficam desatualizadas.
    const saldo = saldoDirecionado(await livroDoGrupo(tx, grupo.id), corpo.devedorId, corpo.credorId);
    const abertas = (await cobrancasPendentes(tx, grupo.id)).filter((x) => x.devedorId === corpo.devedorId && x.credorId === corpo.credorId);
    const cobrado = abertas.reduce((s, x) => s + x.valorCentavos - x.pagoCentavos, 0);
    if (abertas.length && saldo < cobrado) {
      await tx.update(cobrancas).set({ desatualizada: true }).where(inArray(cobrancas.id, abertas.map((x) => x.id)));
    }
    await registrarAtividade(tx, { grupoId: grupo.id, membroId: eu.id, tipo: corpo.tipo === 'perdao' ? 'perdao_registrado' : 'pagamento_registrado', dados: corpo });
  });
  return c.json({ ok: true }, 201);
});

rotasDinheiro.get('/simplificar', async (c) => {
  const { db } = c.get('deps');
  return c.json(planejarSimplificacao(await livroDoGrupo(db, c.get('grupo').id)));
});

/**
 * Aplica a simplificação: reescreve quem deve para quem preservando a
 * posição de cada um. Cobranças pendentes de todo mundo envolvido são
 * canceladas (os valores mudaram); depois é só cobrar de novo.
 */
rotasDinheiro.post('/simplificar', async (c) => {
  const deps = c.get('deps');
  const grupo = c.get('grupo');
  const eu = membroObrigatorio(c);
  const momento = deps.agora();
  const canceladas = await deps.db.transaction(async (tx) => {
    const plano = planejarSimplificacao(await livroDoGrupo(tx, grupo.id));
    if (plano.economizaTransferencias <= 0) throw conflito('nada_a_simplificar', 'As dívidas do grupo já estão no mais simples possível.');
    const operacaoId = randomUUID();
    await tx.insert(lancamentos).values(plano.lancamentos.map((l) => ({ ...l, grupoId: grupo.id, operacaoId, criadoPor: eu.id, criadoEm: momento })));
    const abertas = await cobrancasPendentes(tx, grupo.id);
    if (abertas.length) await tx.update(cobrancas).set({ status: 'cancelada', encerradaEm: momento }).where(inArray(cobrancas.id, abertas.map((x) => x.id)));
    await registrarAtividade(tx, { grupoId: grupo.id, membroId: eu.id, tipo: 'dividas_simplificadas', dados: { antes: plano.antes.length, depois: plano.depois.length } });
    return abertas;
  });
  for (const cob of canceladas) await cancelarPixNoMercadoPago(deps, cob);
  return c.json({ ok: true, cobrancasCanceladas: canceladas.length });
});

