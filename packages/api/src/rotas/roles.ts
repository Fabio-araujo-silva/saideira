import { sugerirParticipantes, tirarPessoa } from '@saideira/nucleo';
import { and, desc, eq, inArray, ne } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { lerCorpo, membroObrigatorio, type Ambiente } from '../ambiente';
import type { Executor } from '../db/cliente';
import { cobrancas, envios, itens, lancamentos, roleParticipantes, roles, sessoes } from '../db/schema';
import { registrarAtividade } from '../dominio/atividades';
import { itensDoRole, membroDoGrupo, membrosDoGrupo, participantesDoRole, roleDoGrupo } from '../dominio/carregar';
import {
  apresentarRole,
  configDivisaoInicial,
  divisaoDoRole,
  exigirAberto,
  exigirAdminDoRole,
  nomePadraoRole,
  roleCompleto,
  tocarRole,
} from '../dominio/roles';
import { conflito, invalido } from '../erros';
import { trazerPessoa } from '../dominio/pessoas';
import { sortearPin } from '../dominio/senhas';
import { hashPin } from '../seguranca/pin';
import { gerarSlug } from '../seguranca/tokens';

/** Rolês. Montadas em /api/grupos/:slug/roles. */
export const rotasRoles = new Hono<Ambiente>();

/** Histórico de presença usado para sugerir quem está no rolê de hoje. */
async function historicoPresenca(db: Executor, grupoId: string) {
  const ultimos = await db
    .select({ id: roles.id, data: roles.data })
    .from(roles)
    .where(and(eq(roles.grupoId, grupoId), ne(roles.status, 'cancelado')))
    .orderBy(desc(roles.data))
    .limit(30);
  if (ultimos.length === 0) return [];
  const pres = await db
    .select()
    .from(roleParticipantes)
    .where(
      inArray(
        roleParticipantes.roleId,
        ultimos.map((r) => r.id),
      ),
    );
  return ultimos.map((r) => ({
    data: r.data.toISOString(),
    participantes: pres.filter((p) => p.roleId === r.id).map((p) => p.membroId),
  }));
}

rotasRoles.get('/sugestao-participantes', async (c) => {
  const { db, agora } = c.get('deps');
  const grupo = c.get('grupo');
  const membros = (await membrosDoGrupo(db, grupo.id)).filter((m) => !m.soDoRole);
  const sugestoes = sugerirParticipantes({
    membros: membros.map((m) => m.id),
    historico: await historicoPresenca(db, grupo.id),
    agora: agora(),
    criadorId: c.get('membro')?.id ?? null,
  });
  return c.json({ sugestoes, nomeSugerido: nomePadraoRole(agora()) });
});

rotasRoles.get('/', async (c) => {
  const { db } = c.get('deps');
  const grupo = c.get('grupo');
  const eu = c.get('membro');
  const lista = await db.select().from(roles).where(eq(roles.grupoId, grupo.id)).orderBy(desc(roles.data)).limit(60);
  const ids = lista.map((r) => r.id);
  const [todosPart, todosItens] = ids.length
    ? await Promise.all([
        db.select().from(roleParticipantes).where(inArray(roleParticipantes.roleId, ids)),
        db.select().from(itens).where(inArray(itens.roleId, ids)),
      ])
    : [[], []];
  return c.json({
    roles: lista.map((r) => {
      const part = todosPart.filter((p) => p.roleId === r.id).sort((a, b) => a.ordem - b.ordem);
      const its = todosItens.filter((i) => i.roleId === r.id);
      const div = divisaoDoRole(r, part, its);
      return {
        ...apresentarRole(r),
        participantes: part.map((p) => p.membroId),
        totalContaCentavos: div.totalContaCentavos,
        pendenteCentavos: div.pendenteCentavos,
        minhaParteCentavos: eu ? (div.partes.find((p) => p.membroId === eu.id)?.totalCentavos ?? null) : null,
        quantidadeItens: its.length,
      };
    }),
  });
});

const EsquemaNovoRole = z.object({
  nome: z.string().trim().min(1).max(60).optional(),
  /** Senha do link do rolê; sem ela o servidor sorteia. */
  pin: z
    .string()
    .regex(/^\d{4}$/, 'A senha tem 4 números')
    .optional(),
  convidadosMarcam: z.boolean().optional(),
  local: z.string().trim().max(80).nullish(),
  participantes: z.array(z.uuid()).optional(),
});

rotasRoles.post('/', async (c) => {
  const { db, agora, cofre } = c.get('deps');
  const grupo = c.get('grupo');
  const eu = membroObrigatorio(c);
  const corpo = await lerCorpo(c, EsquemaNovoRole);
  const pin = corpo.pin ?? sortearPin();
  const pinHash = await hashPin(pin);
  const membros = await membrosDoGrupo(db, grupo.id);
  const validos = new Set(membros.map((m) => m.id));

  let participantes: string[];
  if (corpo.participantes) {
    participantes = [...new Set(corpo.participantes)].filter((id) => validos.has(id));
  } else {
    participantes = sugerirParticipantes({
      membros: membros.filter((m) => !m.soDoRole).map((m) => m.id),
      historico: await historicoPresenca(db, grupo.id),
      agora: agora(),
      criadorId: eu.id,
    })
      .filter((s) => s.marcado)
      .map((s) => s.membroId);
  }
  if (!participantes.includes(eu.id)) participantes.unshift(eu.id);

  const role = await db.transaction(async (tx) => {
    const [novo] = await tx
      .insert(roles)
      .values({
        grupoId: grupo.id,
        nome: corpo.nome ?? nomePadraoRole(agora()),
        local: corpo.local ?? null,
        data: agora(),
        pagadorId: eu.id,
        metodoCobranca: grupo.config.metodoPadrao,
        configDivisao: configDivisaoInicial(grupo.config),
        codigo: gerarSlug(),
        pinHash,
        pinCifrado: cofre.cifrar(pin),
        convidadosMarcam: corpo.convidadosMarcam ?? true,
        criadoPor: eu.id,
      })
      .returning();
    await tx.insert(roleParticipantes).values(participantes.map((membroId, ordem) => ({ roleId: novo!.id, membroId, ordem })));
    await registrarAtividade(tx, { grupoId: grupo.id, membroId: eu.id, tipo: 'role_criado', dados: { roleId: novo!.id, nome: novo!.nome } });
    return novo!;
  });
  return c.json(await roleCompleto(db, role), 201);
});

rotasRoles.get('/:roleId', async (c) => {
  const { db } = c.get('deps');
  const role = await roleDoGrupo(db, c.get('grupo').id, c.req.param('roleId'));
  // Atalho para o app só checar se mudou algo (polling barato).
  const versao = Number(c.req.query('seMudouDe') ?? NaN);
  if (versao === role.versao) return c.json({ mudou: false, versao });
  return c.json(await roleCompleto(db, role));
});

const EsquemaEditarRole = z.object({
  nome: z.string().trim().min(1).max(60).optional(),
  local: z.string().trim().max(80).nullish(),
  data: z.iso.datetime({ offset: true }).optional(),
  modoPagamento: z.enum(['um_paga', 'maquininha']).optional(),
  pagadorId: z.uuid().nullish(),
  metodoCobranca: z.enum(['mercadopago', 'chave']).optional(),
  servico: z
    .object({
      modo: z.enum(['proporcional', 'igual', 'nenhum']),
      percentual: z.number().min(0).max(30),
      valorFixoCentavos: z.number().int().min(0).nullable(),
      /** Quem não quer pagar serviço (a parte dessas pessoas sai da conta). */
      semServico: z.array(z.uuid()).max(100),
    })
    .partial()
    .optional(),
  sobra: z.enum(['pendente', 'todos']).optional(),
  descontos: z.enum(['proporcional', 'igual']).optional(),
  taxas: z.enum(['proporcional', 'igual']).optional(),
  impresso: z
    .object({
      subtotalCentavos: z.number().int().nullable(),
      servicoCentavos: z.number().int().nullable(),
      totalCentavos: z.number().int().nullable(),
    })
    .partial()
    .optional(),
});

rotasRoles.patch('/:roleId', async (c) => {
  const { db } = c.get('deps');
  const grupo = c.get('grupo');
  const eu = membroObrigatorio(c);
  const role = await roleDoGrupo(db, grupo.id, c.req.param('roleId'));
  exigirAberto(role);
  const corpo = await lerCorpo(c, EsquemaEditarRole);
  if (corpo.pagadorId) await membroDoGrupo(db, grupo.id, corpo.pagadorId);

  const configDivisao = {
    ...role.configDivisao,
    ...(corpo.sobra ? { sobra: corpo.sobra } : {}),
    ...(corpo.descontos ? { descontos: corpo.descontos } : {}),
    ...(corpo.taxas ? { taxas: corpo.taxas } : {}),
    servico: { ...role.configDivisao.servico, ...(corpo.servico ?? {}) },
  };
  await db
    .update(roles)
    .set({
      ...(corpo.nome !== undefined ? { nome: corpo.nome } : {}),
      ...(corpo.local !== undefined ? { local: corpo.local } : {}),
      ...(corpo.data ? { data: new Date(corpo.data) } : {}),
      ...(corpo.modoPagamento ? { modoPagamento: corpo.modoPagamento } : {}),
      ...(corpo.pagadorId !== undefined ? { pagadorId: corpo.pagadorId } : {}),
      ...(corpo.metodoCobranca ? { metodoCobranca: corpo.metodoCobranca } : {}),
      ...(corpo.impresso ? { impresso: { ...role.impresso, ...corpo.impresso } } : {}),
      configDivisao,
    })
    .where(eq(roles.id, role.id));
  await tocarRole(db, role.id);
  await registrarAtividade(db, { grupoId: grupo.id, membroId: eu.id, tipo: 'role_editado', dados: { roleId: role.id, campos: Object.keys(corpo) } });
  return c.json(await roleCompleto(db, await roleDoGrupo(db, grupo.id, role.id)));
});

rotasRoles.post('/:roleId/participantes', async (c) => {
  const { db } = c.get('deps');
  const grupo = c.get('grupo');
  const eu = membroObrigatorio(c);
  const role = await roleDoGrupo(db, grupo.id, c.req.param('roleId'));
  exigirAberto(role);
  const corpo = await lerCorpo(
    c,
    z
      .object({
        membroIds: z.array(z.uuid()).default([]),
        /** Gente de outros grupos do mesmo número: entra só neste rolê. */
        pessoas: z.array(z.uuid()).max(30).default([]),
      })
      .refine((b) => b.membroIds.length + b.pessoas.length > 0, 'Escolhe alguém.'),
  );
  const membroIds = [...corpo.membroIds];
  if (corpo.pessoas.length > 0) {
    const conta = c.get('conta');
    if (!conta) throw invalido('Chamar gente de outro grupo precisa entrar com o número.');
    for (const origemId of corpo.pessoas) {
      membroIds.push(await trazerPessoa(db, { telefoneConta: conta.telefone, grupoId: grupo.id, origemId, criadoPor: eu.id }));
    }
  }
  const atuais = await participantesDoRole(db, role.id);
  const ja = new Set(atuais.map((p) => p.membroId));
  const ativos = new Set((await membrosDoGrupo(db, grupo.id)).map((m) => m.id));
  const novos = [...new Set(membroIds)].filter((id) => !ja.has(id));
  if (novos.some((id) => !ativos.has(id))) throw invalido('Tem gente aí que não é do grupo.');
  if (novos.length > 0) {
    let ordem = Math.max(-1, ...atuais.map((p) => p.ordem));
    await db.insert(roleParticipantes).values(novos.map((membroId) => ({ roleId: role.id, membroId, ordem: ++ordem })));
    await tocarRole(db, role.id);
    await registrarAtividade(db, { grupoId: grupo.id, membroId: eu.id, tipo: 'participante_adicionado', dados: { roleId: role.id, membroIds: novos } });
  }
  return c.json(await roleCompleto(db, await roleDoGrupo(db, grupo.id, role.id)));
});

/**
 * Tira alguém do rolê (não do grupo). As porções que eram só dela voltam
 * a ficar sem dono; nas compartilhadas, os outros dividem a parte dela.
 */
rotasRoles.delete('/:roleId/participantes/:membroId', async (c) => {
  const { db } = c.get('deps');
  const grupo = c.get('grupo');
  const eu = membroObrigatorio(c);
  const role = await roleDoGrupo(db, grupo.id, c.req.param('roleId'));
  exigirAberto(role);
  const membroId = c.req.param('membroId');
  const atuais = await participantesDoRole(db, role.id);
  if (!atuais.some((p) => p.membroId === membroId)) return c.json(await roleCompleto(db, role));
  const restantes = atuais.filter((p) => p.membroId !== membroId).map((p) => p.membroId);

  await db.transaction(async (tx) => {
    await tx.delete(roleParticipantes).where(and(eq(roleParticipantes.roleId, role.id), eq(roleParticipantes.membroId, membroId)));
    for (const item of await itensDoRole(tx, role.id)) {
      const tocado = item.porcoes.some((p) => p.alvo.tipo === 'pessoas' && p.alvo.ids.includes(membroId));
      if (!tocado) continue;
      const porcoes = tirarPessoa(
        { id: item.id, descricao: item.descricao, quantidade: Number(item.quantidade), totalCentavos: item.totalCentavos, tipo: item.tipo, porcoes: item.porcoes },
        membroId,
        [...restantes, membroId],
      );
      await tx.update(itens).set({ porcoes }).where(eq(itens.id, item.id));
    }
    if (role.pagadorId === membroId) await tx.update(roles).set({ pagadorId: eu.id }).where(eq(roles.id, role.id));
    await tocarRole(tx, role.id);
    await registrarAtividade(tx, { grupoId: grupo.id, membroId: eu.id, tipo: 'participante_removido', dados: { roleId: role.id, membroId } });
  });
  return c.json(await roleCompleto(db, await roleDoGrupo(db, grupo.id, role.id)));
});

rotasRoles.patch('/:roleId/participantes/:membroId', async (c) => {
  const { db } = c.get('deps');
  const grupo = c.get('grupo');
  membroObrigatorio(c);
  const role = await roleDoGrupo(db, grupo.id, c.req.param('roleId'));
  exigirAberto(role);
  const { pagouDireto } = await lerCorpo(c, z.object({ pagouDireto: z.boolean() }));
  await db
    .update(roleParticipantes)
    .set({ pagouDireto })
    .where(and(eq(roleParticipantes.roleId, role.id), eq(roleParticipantes.membroId, c.req.param('membroId'))));
  await tocarRole(db, role.id);
  return c.json(await roleCompleto(db, await roleDoGrupo(db, grupo.id, role.id)));
});

rotasRoles.post('/:roleId/cancelar', async (c) => {
  const { db } = c.get('deps');
  const grupo = c.get('grupo');
  const eu = membroObrigatorio(c);
  const role = await roleDoGrupo(db, grupo.id, c.req.param('roleId'));
  exigirAberto(role);
  await db.update(roles).set({ status: 'cancelado' }).where(eq(roles.id, role.id));
  await tocarRole(db, role.id);
  await registrarAtividade(db, { grupoId: grupo.id, membroId: eu.id, tipo: 'role_cancelado', dados: { roleId: role.id, nome: role.nome } });
  return c.json({ ok: true });
});

/**
 * Excluir o rolê de vez (só quem criou). Rolê que já gerou cobrança ou
 * lançamento não sai: apagar mexeria nos saldos da galera (aí é cancelar).
 */
rotasRoles.delete('/:roleId', async (c) => {
  const { db } = c.get('deps');
  const grupo = c.get('grupo');
  const eu = membroObrigatorio(c);
  const role = await roleDoGrupo(db, grupo.id, c.req.param('roleId'));
  exigirAdminDoRole(role, eu.id);
  const [[cobranca], [lancamento]] = await Promise.all([
    db.select({ id: cobrancas.id }).from(cobrancas).where(eq(cobrancas.roleId, role.id)).limit(1),
    db.select({ id: lancamentos.id }).from(lancamentos).where(eq(lancamentos.roleId, role.id)).limit(1),
  ]);
  if (cobranca || lancamento) {
    throw conflito('role_com_cobranca', 'Esse rolê já gerou cobranças, então não dá pra excluir (mexeria nos saldos). Dá pra reabrir ou cancelar.');
  }
  await db.transaction(async (tx) => {
    await tx.delete(envios).where(eq(envios.roleId, role.id));
    await tx.delete(sessoes).where(eq(sessoes.roleId, role.id));
    await tx.delete(roles).where(eq(roles.id, role.id));
    await registrarAtividade(tx, { grupoId: grupo.id, membroId: eu.id, tipo: 'role_excluido', dados: { nome: role.nome } });
  });
  return c.json({ ok: true });
});

/**
 * Link e senha do rolê, para quem administra repassar. Rolês antigos (de
 * antes dos convites) ganham código e senha na primeira vez.
 */
rotasRoles.get('/:roleId/convite', async (c) => {
  const { db, cofre } = c.get('deps');
  const role = await roleDoGrupo(db, c.get('grupo').id, c.req.param('roleId'));
  let { codigo, pinCifrado } = role;
  if (!codigo || !pinCifrado) {
    const pin = sortearPin();
    codigo = codigo ?? gerarSlug();
    pinCifrado = cofre.cifrar(pin);
    await db.update(roles).set({ codigo, pinCifrado, pinHash: await hashPin(pin) }).where(eq(roles.id, role.id));
  }
  return c.json({ codigo, pin: cofre.decifrar(pinCifrado), convidadosMarcam: role.convidadosMarcam });
});

rotasRoles.patch('/:roleId/convite', async (c) => {
  const { db, cofre } = c.get('deps');
  const grupo = c.get('grupo');
  const eu = membroObrigatorio(c);
  const role = await roleDoGrupo(db, grupo.id, c.req.param('roleId'));
  const corpo = await lerCorpo(
    c,
    z.object({
      pin: z
        .string()
        .regex(/^\d{4}$/, 'A senha tem 4 números')
        .optional(),
      convidadosMarcam: z.boolean().optional(),
    }),
  );
  await db
    .update(roles)
    .set({
      ...(corpo.pin ? { pinHash: await hashPin(corpo.pin), pinCifrado: cofre.cifrar(corpo.pin), travadoAte: null } : {}),
      ...(corpo.convidadosMarcam !== undefined ? { convidadosMarcam: corpo.convidadosMarcam } : {}),
    })
    .where(eq(roles.id, role.id));
  await tocarRole(db, role.id);
  await registrarAtividade(db, { grupoId: grupo.id, membroId: eu.id, tipo: 'role_editado', dados: { roleId: role.id, campos: Object.keys(corpo).map((k) => (k === 'pin' ? 'senha' : k)) } });
  const [atual] = await db.select().from(roles).where(eq(roles.id, role.id));
  return c.json({ codigo: atual!.codigo, pin: cofre.decifrar(atual!.pinCifrado!), convidadosMarcam: atual!.convidadosMarcam });
});
