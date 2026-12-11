import { ehAjuste, emojiDoItem, Fracao, normalizarPorcoes, type Porcao } from '@saideira/nucleo';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { lerCorpo, membroObrigatorio, type Ambiente, type Ctx } from '../ambiente';
import type { Executor } from '../db/cliente';
import { comandas, itens, roles } from '../db/schema';
import { gastarUsoIa } from '../dominio/allowlist';
import { registrarAtividade } from '../dominio/atividades';
import { itensDoRole, membrosDoGrupo, participantesDoRole, roleDoGrupo, type Role } from '../dominio/carregar';
import { exigirAberto, exigirAdminDoRole, roleCompleto, tocarRole } from '../dominio/roles';
import { ErroApi, naoEncontrado } from '../erros';
import type { AtribuicaoIa, HistoricoConsumo, ImagemComanda, ItemParaIa, PessoaParaIa, ServicoIA } from '../servicos/ia';
import { pedidosDoRole } from './pedido';

/** Comanda e IA. Montadas em /api/grupos/:slug/roles/:roleId. */
export const rotasComanda = new Hono<Ambiente>();

export const EsquemaImagem = z.object({
  base64: z.string().min(16).max(11_000_000),
  tipoMidia: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
});

export function iaObrigatoria(ia: Ambiente['Variables']['deps']['ia']) {
  if (!ia) throw new ErroApi(503, 'ia_desligada', 'A leitura automática está desligada neste servidor. Dá para digitar os itens.');
  return ia;
}

/**
 * Foto(s) da comanda → itens. As fotos ficam guardadas (auditoria e para
 * conferir depois); os itens lidos entram no fim da lista, sem dono.
 */
rotasComanda.post('/comandas', async (c) => {
  const { db } = c.get('deps');
  const ia = iaObrigatoria(c.get('deps').ia);
  const role = await roleDoGrupo(db, c.get('grupo').id, c.req.param('roleId')!);
  exigirAberto(role);
  const { imagens } = await lerCorpo(c, z.object({ imagens: z.array(EsquemaImagem).min(1).max(4) }));
  await gastarUsoIa(c);
  return c.json(await lerComandaNoRole(c, ia, role, imagens as ImagemComanda[]));
});

/**
 * Lê a comanda e põe os itens no rolê (quem chama já cobrou o uso de IA).
 * Serve a rota da comanda e a da foto única (que descobre se é comanda ou cardápio).
 */
export async function lerComandaNoRole(c: Ctx, ia: ServicoIA, role: Role, imagens: ImagemComanda[]) {
  const { db, agora } = c.get('deps');
  const grupo = c.get('grupo');
  const eu = membroObrigatorio(c);
  const linhas = await db
    .insert(comandas)
    .values(imagens.map((img) => ({ roleId: role.id, imagem: Buffer.from(img.base64, 'base64'), tipoMidia: img.tipoMidia, enviadaPor: eu.id })))
    .returning({ id: comandas.id });
  const ids = linhas.map((l) => l.id);
  const principal = ids[0]!;

  let lida;
  try {
    lida = await ia.lerComanda(imagens);
  } catch (erro) {
    await db
      .update(comandas)
      .set({ status: 'erro', erro: erro instanceof Error ? erro.message : String(erro) })
      .where(inArray(comandas.id, ids));
    throw erro;
  }

  const { modelo, uso, ...leitura } = lida;
  await db
    .update(comandas)
    .set({ status: lida.legivel ? 'lida' : 'erro', leitura, modelo, uso, lidaEm: agora(), erro: lida.legivel ? null : 'ilegivel' })
    .where(inArray(comandas.id, ids));

  if (!lida.legivel) {
    throw new ErroApi(422, 'comanda_ilegivel', 'Não consegui ler essa comanda. Tenta uma foto mais de perto, com luz, ou digita os itens.', {
      observacoes: lida.observacoes,
    });
  }

  await db.transaction(async (tx) => {
    const existentes = await itensDoRole(tx, role.id);
    await tx.insert(itens).values(
      lida.itens.map((i, n) => ({
        roleId: role.id,
        comandaId: principal,
        descricao: i.descricao,
        emoji: i.emoji ?? emojiDoItem(i.descricao, i.tipo),
        quantidade: i.quantidade,
        valorUnitarioCentavos: i.valorUnitarioCentavos,
        totalCentavos: i.totalCentavos,
        tipo: i.tipo,
        incideServico: i.incideServico,
        ordem: existentes.length + n,
      })),
    );
    // Primeira comanda do rolê define serviço e totais impressos.
    if (existentes.length === 0) {
      const servico = { ...role.configDivisao.servico };
      if (lida.servicoPercentual != null) servico.percentual = lida.servicoPercentual;
      if (lida.servicoCentavos != null) servico.valorFixoCentavos = lida.servicoCentavos;
      if (lida.servicoPercentual === 0 || lida.servicoCentavos === 0) servico.modo = 'nenhum';
      await tx
        .update(roles)
        .set({
          configDivisao: { ...role.configDivisao, servico },
          impresso: { subtotalCentavos: lida.subtotalCentavos, servicoCentavos: lida.servicoCentavos, totalCentavos: lida.totalCentavos },
          ...(role.local ? {} : { local: lida.estabelecimento }),
        })
        .where(eq(roles.id, role.id));
    }
    await tocarRole(tx, role.id);
    await registrarAtividade(tx, {
      grupoId: grupo.id,
      membroId: eu.id,
      tipo: 'comanda_lida',
      dados: { roleId: role.id, itens: lida.itens.length, tentativas: uso.tentativas },
    });
  });

  return {
    ...(await roleCompleto(db, await roleDoGrupo(db, grupo.id, role.id))),
    leitura: { problemas: lida.problemas, observacoes: lida.observacoes, itensLidos: lida.itens.length },
  };
}

rotasComanda.get('/comandas/:comandaId/imagem', async (c) => {
  const { db } = c.get('deps');
  const role = await roleDoGrupo(db, c.get('grupo').id, c.req.param('roleId')!);
  const [foto] = await db
    .select({ imagem: comandas.imagem, tipoMidia: comandas.tipoMidia })
    .from(comandas)
    .where(and(eq(comandas.id, c.req.param('comandaId')), eq(comandas.roleId, role.id)))
    .limit(1);
  if (!foto) throw naoEncontrado('Foto');
  return c.body(new Uint8Array(foto.imagem), 200, { 'Content-Type': foto.tipoMidia, 'Cache-Control': 'private, max-age=86400' });
});

async function contextoIa(db: Executor, grupoId: string, roleId: string, euId: string) {
  const [participantes, todos, membros] = await Promise.all([participantesDoRole(db, roleId), itensDoRole(db, roleId), membrosDoGrupo(db, grupoId)]);
  // desconto e taxa não são de ninguém: a IA nem vê, não tem o que atribuir
  const lista = todos.filter((i) => !ehAjuste(i.tipo));
  const nomes = new Map(membros.map((m) => [m.id, m.nome]));
  const pessoas: PessoaParaIa[] = participantes.map((p) => ({ id: p.membroId, nome: nomes.get(p.membroId) ?? '?', souEu: p.membroId === euId }));
  const itensIa: ItemParaIa[] = lista.map((i) => ({
    id: i.id,
    descricao: i.descricao,
    quantidade: Number(i.quantidade),
    totalCentavos: i.totalCentavos,
    porcoes: i.porcoes,
  }));
  return { participantes, lista, pessoas, itensIa };
}

/** Aplica as porções da IA, respeitando a quantidade de cada item. */
async function aplicarAtribuicoes(db: Executor, atribuicoes: AtribuicaoIa[], lista: { id: string; quantidade: number }[], marcarComoSugestao: boolean, momento: Date) {
  const porId = new Map(lista.map((i) => [i.id, i]));
  for (const a of atribuicoes) {
    const item = porId.get(a.itemId);
    if (!item) continue;
    const porcoes = normalizarPorcoes(a.porcoes as Porcao[]);
    const soma = Fracao.somar(porcoes.map((p) => Fracao.deDecimal(p.quantidade)));
    if (soma.comparar(Fracao.deDecimal(item.quantidade)) > 0) continue;
    await db.update(itens).set({ porcoes, sugeridoPorIa: marcarComoSugestao, atualizadoEm: momento }).where(eq(itens.id, item.id));
  }
}

const TIPOS_AUDIO = /^audio\/(webm|ogg|mp4|mpeg|mp3|wav|x-m4a|aac)(;.*)?$/;

/** Áudio do microfone → texto (ElevenLabs). Quem entende a frase é o /ia/atribuir. */
rotasComanda.post('/ia/transcrever', async (c) => {
  const { db, transcricao } = c.get('deps');
  if (!transcricao) throw new ErroApi(503, 'transcricao_desligada', 'A transcrição está desligada neste servidor.');
  const grupo = c.get('grupo');
  const eu = membroObrigatorio(c);
  const role = await roleDoGrupo(db, grupo.id, c.req.param('roleId')!);
  exigirAberto(role);
  exigirAdminDoRole(role, eu.id);
  const { base64, tipoMidia } = await lerCorpo(
    c,
    z.object({ base64: z.string().min(100).max(8_000_000), tipoMidia: z.string().regex(TIPOS_AUDIO, 'Formato de áudio não suportado.') }),
  );
  await gastarUsoIa(c);
  const texto = await transcricao.transcrever(Buffer.from(base64, 'base64'), tipoMidia);
  return c.json({ texto });
});

/** "A pizza foi minha e da Ana, as cervejas todo mundo menos a Bia." */
rotasComanda.post('/ia/atribuir', async (c) => {
  const { db, agora } = c.get('deps');
  const ia = iaObrigatoria(c.get('deps').ia);
  const grupo = c.get('grupo');
  const eu = membroObrigatorio(c);
  const role = await roleDoGrupo(db, grupo.id, c.req.param('roleId')!);
  exigirAberto(role);
  exigirAdminDoRole(role, eu.id);
  const { texto, aplicar } = await lerCorpo(c, z.object({ texto: z.string().trim().min(2).max(1000), aplicar: z.boolean().default(true) }));
  const ctx = await contextoIa(db, grupo.id, role.id, eu.id);
  if (ctx.lista.length === 0) throw new ErroApi(400, 'sem_itens', 'Primeiro tira a foto da comanda ou digita os itens.');

  await gastarUsoIa(c);
  const resultado = await ia.interpretarAtribuicao({ texto, itens: ctx.itensIa, pessoas: ctx.pessoas });
  // Guarda o antes, para o app oferecer "desfazer".
  const antes = ctx.lista
    .filter((i) => resultado.atribuicoes.some((a) => a.itemId === i.id))
    .map((i) => ({ itemId: i.id, porcoes: i.porcoes }));
  if (aplicar && resultado.atribuicoes.length > 0) {
    await db.transaction(async (tx) => {
      await aplicarAtribuicoes(
        tx,
        resultado.atribuicoes,
        ctx.lista.map((i) => ({ id: i.id, quantidade: Number(i.quantidade) })),
        false,
        agora(),
      );
      await tocarRole(tx, role.id);
      await registrarAtividade(tx, { grupoId: grupo.id, membroId: eu.id, tipo: 'itens_editados', dados: { roleId: role.id, via: 'ia', texto } });
    });
  }
  return c.json({
    ...(await roleCompleto(db, await roleDoGrupo(db, grupo.id, role.id))),
    ia: { atribuicoes: resultado.atribuicoes, duvidas: resultado.duvidas, desfazer: antes, aplicado: aplicar },
  });
});

/**
 * O garçom sugere quem pediu o quê pelo histórico. Só mexe em itens sem
 * dono, e marca como sugestão (o app mostra em tom fantasma até confirmar).
 */
rotasComanda.post('/ia/sugerir', async (c) => {
  const { db, agora } = c.get('deps');
  const ia = iaObrigatoria(c.get('deps').ia);
  const grupo = c.get('grupo');
  const eu = membroObrigatorio(c);
  const role = await roleDoGrupo(db, grupo.id, c.req.param('roleId')!);
  exigirAberto(role);
  exigirAdminDoRole(role, eu.id);
  const ctx = await contextoIa(db, grupo.id, role.id, eu.id);
  const semDono = ctx.itensIa.filter((i) => i.porcoes.length === 0);
  if (semDono.length === 0) return c.json({ ...(await roleCompleto(db, role)), ia: { atribuicoes: [], duvidas: [] } });

  const historico = await historicoDeConsumo(
    db,
    grupo.id,
    ctx.pessoas.map((p) => p.id),
  );
  // O que cada um pediu no app hoje (rodadas do pedido) é pista fraca: a comanda manda.
  const pedidos = await pedidosDoRole(db, role.id);
  if (historico.every((h) => h.itens.length === 0) && pedidos.length === 0) {
    return c.json({ ...(await roleCompleto(db, role)), ia: { atribuicoes: [], duvidas: [], semHistorico: true } });
  }
  await gastarUsoIa(c);
  const resultado = await ia.sugerirAtribuicao({ itens: semDono, pessoas: ctx.pessoas, historico, pedidos });
  const confiaveis = resultado.atribuicoes.filter((a) => a.confianca !== 'baixa');
  await db.transaction(async (tx) => {
    await aplicarAtribuicoes(
      tx,
      confiaveis,
      semDono.map((i) => ({ id: i.id, quantidade: i.quantidade })),
      true,
      agora(),
    );
    await tocarRole(tx, role.id);
  });
  return c.json({ ...(await roleCompleto(db, await roleDoGrupo(db, grupo.id, role.id))), ia: { atribuicoes: confiaveis, duvidas: resultado.duvidas } });
});

/** O que cada um pediu sozinho nos últimos rolês fechados. */
export async function historicoDeConsumo(db: Executor, grupoId: string, pessoas: string[]): Promise<HistoricoConsumo[]> {
  const fechados = await db
    .select({ id: roles.id })
    .from(roles)
    .where(and(eq(roles.grupoId, grupoId), eq(roles.status, 'fechado')))
    .orderBy(desc(roles.data))
    .limit(20);
  const contagem = new Map<string, Map<string, number>>(pessoas.map((p) => [p, new Map()]));
  if (fechados.length > 0) {
    const lista = await db
      .select()
      .from(itens)
      .where(
        inArray(
          itens.roleId,
          fechados.map((r) => r.id),
        ),
      );
    for (const item of lista) {
      for (const p of item.porcoes) {
        if (p.alvo.tipo !== 'pessoas' || p.alvo.ids.length !== 1) continue;
        const mapa = contagem.get(p.alvo.ids[0]!);
        if (!mapa) continue;
        const chave = item.descricao.toLowerCase();
        mapa.set(chave, (mapa.get(chave) ?? 0) + 1);
      }
    }
  }
  return [...contagem].map(([pessoaId, mapa]) => ({
    pessoaId,
    itens: [...mapa]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([descricao, vezes]) => ({ descricao, vezes })),
  }));
}
