import {
  CONFIG_COBRANCA_PADRAO,
  linkWhatsapp,
  mensagemAcumulado,
  mensagemCobranca,
  mensagemMaquininha,
  mensagemQuitado,
  normalizarChavePix,
  proporFechamento,
  resolverDecisao,
  resumoParaGrupo,
  saldoDirecionado,
  type ContextoRole,
  type DecisaoDevedor,
  type ParteMembro,
  type ParteParaMensagem,
  type PropostaDevedor,
  type ResultadoDecisao,
  type ResultadoDivisao,
  type TipoChavePix,
} from '@saideira/nucleo';
import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import type { Dependencias, Grupo, Membro } from '../ambiente';
import type { Executor } from '../db/cliente';
import { cobrancas, envios, lancamentos, roles, type TipoEnvio } from '../db/schema';
import { conflito } from '../erros';
import { gerarToken } from '../seguranca/tokens';
import { registrarAtividade } from './atividades';
import {
  cobrancasPendentes,
  itensDoRole,
  livroDoGrupo,
  membrosComMercadoPago,
  membrosDoGrupo,
  paraCobrancaAberta,
  participantesDoRole,
  roleDoGrupo,
  type Cobranca,
  type Role,
} from './carregar';
import { cancelarPixNoMercadoPago, emitirPix, instrucaoDaCobranca } from './cobrancas';
import { divisaoDoRole, exigirAberto, tocarRole } from './roles';

export type MetodoEfetivo = 'mercadopago' | 'chave' | 'nenhum';

export interface PlanoFechamento {
  modo: Role['modoPagamento'];
  pagadorId: string | null;
  metodoPedido: Role['metodoCobranca'];
  /** O que vai acontecer de fato (MP sem conta conectada cai para a chave). */
  metodoEfetivo: MetodoEfetivo;
  totalContaCentavos: number;
  partes: { membroId: string; totalCentavos: number; pagouDireto: boolean }[];
  propostas: (PropostaDevedor & { previa: ResultadoDecisao })[];
  /** Impedem fechar (ex.: itens sem dono). */
  bloqueios: { codigo: string; mensagem: string }[];
  /** Não impedem, mas a pessoa deve saber. */
  avisos: { codigo: string; mensagem: string; membroId?: string }[];
  valorMinimoCentavos: number;
}

/** Monta a prévia do fechamento: quem deve quanto e o que o app sugere fazer. */
export async function montarPlano(db: Executor, grupo: Grupo, role: Role, momento: Date, mercadoPagoLigado = true): Promise<PlanoFechamento> {
  const [participantes, lista, membros] = await Promise.all([participantesDoRole(db, role.id), itensDoRole(db, role.id), membrosDoGrupo(db, grupo.id, true)]);
  const porId = new Map(membros.map((m) => [m.id, m]));
  const divisao = divisaoDoRole(role, participantes, lista);
  const pagouDireto = new Set(participantes.filter((p) => p.pagouDireto).map((p) => p.membroId));

  const bloqueios: PlanoFechamento['bloqueios'] = [];
  const avisos: PlanoFechamento['avisos'] = [];
  if (lista.length === 0) bloqueios.push({ codigo: 'sem_itens', mensagem: 'O rolê ainda não tem itens.' });
  if (!divisao.fechado && lista.length > 0) {
    bloqueios.push({ codigo: 'pendencias', mensagem: `Ainda tem ${divisao.pendencias.length} item(ns) sem dono. Atribua ou mande "o resto é comum".` });
  }

  const config = {
    valorMinimoCentavos: grupo.config.valorMinimoCentavos ?? CONFIG_COBRANCA_PADRAO.valorMinimoCentavos,
    cobrarAposDias: grupo.config.cobrarAposDias ?? null,
  };

  let propostas: PlanoFechamento['propostas'] = [];
  let metodoEfetivo: MetodoEfetivo = 'nenhum';
  const pagador = role.pagadorId ? porId.get(role.pagadorId) : undefined;

  if (role.modoPagamento === 'um_paga') {
    if (!pagador) bloqueios.push({ codigo: 'sem_pagador', mensagem: 'Diga quem pagou a conta.' });
    else {
      const comMp = await membrosComMercadoPago(db, [pagador.id]);
      const pedeMp = mercadoPagoLigado && role.metodoCobranca === 'mercadopago';
      metodoEfetivo = pedeMp && comMp.has(pagador.id) ? 'mercadopago' : pagador.chavePix ? 'chave' : 'nenhum';
      if (pedeMp && metodoEfetivo !== 'mercadopago') {
        avisos.push({
          codigo: 'pagador_sem_mp',
          membroId: pagador.id,
          mensagem: pagador.chavePix
            ? `${pagador.nome} não conectou o Mercado Pago: vai com a chave Pix (confirmação manual).`
            : `${pagador.nome} não conectou o Mercado Pago nem tem chave Pix: as mensagens saem sem dados de pagamento.`,
        });
      } else if (metodoEfetivo === 'nenhum') {
        avisos.push({ codigo: 'pagador_sem_chave', membroId: pagador.id, mensagem: `${pagador.nome} não tem chave Pix cadastrada.` });
      }

      const [livro, abertas] = await Promise.all([livroDoGrupo(db, grupo.id), cobrancasPendentes(db, grupo.id)]);
      const novasDividas = divisao.partes
        .filter((p) => p.membroId !== pagador.id && !pagouDireto.has(p.membroId) && p.totalCentavos > 0)
        .map((p) => ({ devedorId: p.membroId, valorCentavos: p.totalCentavos }));
      propostas = proporFechamento({
        credorId: pagador.id,
        novasDividas,
        lancamentos: livro,
        cobrancasAbertas: abertas.map(paraCobrancaAberta),
        config,
        agora: momento,
      }).map((p) => ({ ...p, previa: resolverDecisao(p, p.sugestao) }));
    }
  }

  for (const p of participantes) {
    const m = porId.get(p.membroId);
    if (m && !m.telefone && p.membroId !== role.pagadorId) {
      avisos.push({ codigo: 'sem_whatsapp', membroId: m.id, mensagem: `${m.nome} não tem WhatsApp cadastrado: dá para mandar escolhendo o contato.` });
    }
  }

  return {
    modo: role.modoPagamento,
    pagadorId: role.pagadorId,
    metodoPedido: role.metodoCobranca,
    metodoEfetivo,
    totalContaCentavos: divisao.totalContaCentavos,
    partes: divisao.partes.map((p) => ({ membroId: p.membroId, totalCentavos: p.totalCentavos, pagouDireto: pagouDireto.has(p.membroId) })),
    propostas,
    bloqueios,
    avisos,
    valorMinimoCentavos: config.valorMinimoCentavos,
  };
}

export interface EnvioPronto {
  id: string;
  membroId: string;
  nome: string;
  tipo: TipoEnvio;
  texto: string;
  linkWhatsapp: string;
  temWhatsapp: boolean;
  linkPagina: string;
  valorCentavos: number;
  cobrancaId: string | null;
  enviadoEm: string | null;
}

interface EnvioRascunho {
  envioId: string;
  token: string;
  membroId: string;
  tipo: TipoEnvio;
  parte: ParteMembro | null;
  resultado: ResultadoDecisao | null;
  cobrancaId: string | null;
  acumuladoCentavos: number;
}

/**
 * Fecha o rolê: tudo que mexe em dinheiro acontece numa transação só
 * (lançamentos, compensações, cobranças, substituições, envios). Depois do
 * commit, gera os Pix no Mercado Pago e cancela os substituídos.
 */
export async function fecharRole(
  deps: Dependencias,
  p: { grupo: Grupo; roleId: string; eu: Membro; decisoes: DecisaoDevedor[] },
): Promise<{ envios: EnvioPronto[]; resumoGrupo: string; avisos: string[] }> {
  const { db, agora } = deps;
  const momento = agora();
  const operacaoId = randomUUID();

  const feito = await db.transaction(async (tx) => {
    const role = await roleDoGrupo(tx, p.grupo.id, p.roleId, { travar: true });
    exigirAberto(role);
    const plano = await montarPlano(tx, p.grupo, role, momento, deps.config.mercadoPagoLigado);
    if (plano.bloqueios.length > 0) throw conflito('nao_da_para_fechar', plano.bloqueios[0]!.mensagem, plano.bloqueios);

    const [participantes, lista] = await Promise.all([participantesDoRole(tx, role.id), itensDoRole(tx, role.id)]);
    const divisao = divisaoDoRole(role, participantes, lista);
    const partePorId = new Map(divisao.partes.map((x) => [x.membroId, x]));
    const rascunhos: EnvioRascunho[] = [];
    const novasCobrancas: Cobranca[] = [];
    const substituidas: string[] = [];

    if (role.modoPagamento === 'maquininha') {
      for (const parte of divisao.partes) {
        if (parte.membroId === p.eu.id || parte.totalCentavos <= 0) continue;
        rascunhos.push(rascunho(parte.membroId, 'maquininha', parte));
      }
    } else {
      const credorId = role.pagadorId!;
      const decisaoDe = new Map(p.decisoes.map((d) => [d.devedorId, d]));
      const livroAntes = await livroDoGrupo(tx, p.grupo.id);
      for (const proposta of plano.propostas) {
        const decisao = { ...proposta.sugestao, ...(decisaoDe.get(proposta.devedorId) ?? {}), devedorId: proposta.devedorId };
        const r = resolverDecisao(proposta, decisao);
        const base = { grupoId: p.grupo.id, roleId: role.id, operacaoId, criadoPor: p.eu.id, criadoEm: momento };

        if (proposta.valorNovoCentavos > 0) {
          await tx.insert(lancamentos).values({
            ...base,
            tipo: 'consumo',
            devedorId: proposta.devedorId,
            credorId,
            valorCentavos: proposta.valorNovoCentavos,
            descricao: role.nome,
          });
        }
        if (r.compensacaoCentavos > 0) {
          await tx.insert(lancamentos).values([
            { ...base, tipo: 'compensacao', devedorId: proposta.devedorId, credorId, valorCentavos: r.compensacaoCentavos, descricao: 'Abatido do que te deviam' },
            { ...base, tipo: 'compensacao', devedorId: credorId, credorId: proposta.devedorId, valorCentavos: r.compensacaoCentavos, descricao: 'Abatido do que te deviam' },
          ]);
        }

        let cobrancaId: string | null = null;
        if (r.desfecho === 'cobrar') {
          const id = randomUUID();
          const [nova] = await tx
            .insert(cobrancas)
            .values({
              id,
              grupoId: p.grupo.id,
              devedorId: proposta.devedorId,
              credorId,
              valorCentavos: r.valorCobrancaCentavos,
              metodo: plano.metodoEfetivo === 'mercadopago' ? 'mercadopago' : 'chave',
              roleId: role.id,
              composicao: r.composicao,
              idempotencia: id,
              criadoPor: p.eu.id,
              criadoEm: momento,
            })
            .returning();
          novasCobrancas.push(nova!);
          cobrancaId = id;
        }
        if (r.substituirCobrancas.length > 0) {
          await tx
            .update(cobrancas)
            .set({ status: 'substituida', substituidaPor: cobrancaId, encerradaEm: momento })
            .where(inArray(cobrancas.id, r.substituirCobrancas));
          substituidas.push(...r.substituirCobrancas);
        }
        if (r.cancelarCobrancasReversas.length > 0) {
          await tx
            .update(cobrancas)
            .set({ status: 'cancelada', encerradaEm: momento })
            .where(inArray(cobrancas.id, r.cancelarCobrancasReversas));
          substituidas.push(...r.cancelarCobrancasReversas);
        }

        const tipo: TipoEnvio =
          r.desfecho === 'cobrar' ? 'cobranca' : r.desfecho === 'acumular' ? 'acumulado' : r.desfecho === 'ja_coberto' ? 'aviso' : 'quitado';
        const acumulado = saldoDirecionado(livroAntes, proposta.devedorId, credorId) + proposta.valorNovoCentavos - r.compensacaoCentavos;
        rascunhos.push({ ...rascunho(proposta.devedorId, tipo, partePorId.get(proposta.devedorId) ?? null), resultado: r, cobrancaId, acumuladoCentavos: acumulado });
      }
      // Quem pagou direto na maquininha só recebe o valor dele, para conferir.
      for (const part of participantes) {
        const parte = partePorId.get(part.membroId);
        if (part.pagouDireto && part.membroId !== credorId && parte && parte.totalCentavos > 0) {
          rascunhos.push(rascunho(part.membroId, 'maquininha', parte));
        }
      }
    }

    for (const r of rascunhos) {
      await tx.insert(envios).values({
        id: r.envioId,
        grupoId: p.grupo.id,
        roleId: role.id,
        membroId: r.membroId,
        cobrancaId: r.cobrancaId,
        tipo: r.tipo,
        texto: '',
        tokenPublico: r.token,
        criadoEm: momento,
      });
    }

    await tx.update(roles).set({ status: 'fechado', fechadoEm: momento, fechadoPor: p.eu.id }).where(eq(roles.id, role.id));
    await tocarRole(tx, role.id);
    await registrarAtividade(tx, {
      grupoId: p.grupo.id,
      membroId: p.eu.id,
      tipo: 'role_fechado',
      dados: { roleId: role.id, modo: role.modoPagamento, cobrancas: novasCobrancas.length, total: divisao.totalContaCentavos },
    });
    return { role, divisao, rascunhos, novasCobrancas, substituidas };
  });

  // ---- depois do commit: Mercado Pago e textos ----------------------------
  const membros = await membrosDoGrupo(db, p.grupo.id, true);
  const porId = new Map(membros.map((m) => [m.id, m]));
  const avisos: string[] = [];
  const cobrancaPorId = new Map<string, Cobranca>();
  const contexto: ContextoRole = { nome: feito.role.nome, data: feito.role.data.toISOString(), local: feito.role.local };

  for (const c of feito.novasCobrancas) {
    const { cobranca, aviso } = await emitirPix(deps, c, {
      credor: porId.get(c.credorId)!,
      devedor: porId.get(c.devedorId)!,
      grupo: p.grupo,
      descricao: `${feito.role.nome} — DANFE`,
    });
    cobrancaPorId.set(cobranca.id, cobranca);
    if (aviso) avisos.push(aviso);
  }
  if (feito.substituidas.length > 0) {
    const antigas = await db.select().from(cobrancas).where(inArray(cobrancas.id, feito.substituidas));
    for (const antiga of antigas) await cancelarPixNoMercadoPago(deps, antiga);
  }

  const prontos: EnvioPronto[] = [];
  for (const r of feito.rascunhos) {
    const membro = porId.get(r.membroId)!;
    const credor = feito.role.pagadorId ? porId.get(feito.role.pagadorId)! : null;
    const linkPagina = `${deps.config.urlPublica}/p/${r.token}`;
    const parte = r.parte ? paraMensagem(r.parte) : null;
    const cobranca = r.cobrancaId ? cobrancaPorId.get(r.cobrancaId)! : null;
    const texto = textoDoEnvio({ r, membro, credor, contexto, parte, cobranca, linkPagina, minimo: p.grupo.config.valorMinimoCentavos });
    await db
      .update(envios)
      .set({ texto, detalhe: detalheDoEnvio(r, contexto, credor) })
      .where(eq(envios.id, r.envioId));
    prontos.push({
      id: r.envioId,
      membroId: r.membroId,
      nome: membro.nome,
      tipo: r.tipo,
      texto,
      linkWhatsapp: linkWhatsapp(membro.telefone, texto),
      temWhatsapp: Boolean(membro.telefone),
      linkPagina,
      valorCentavos: cobranca?.valorCentavos ?? r.parte?.totalCentavos ?? 0,
      cobrancaId: r.cobrancaId,
      enviadoEm: null,
    });
  }

  const resumoGrupo = montarResumoGrupo(feito.role, feito.divisao, porId);

  return { envios: prontos, resumoGrupo, avisos };
}

/** O texto pro grupo da galera: total, quem pagou e quanto deu pra cada um. */
export function montarResumoGrupo(role: Role, divisao: ResultadoDivisao, porId: Map<string, Membro>): string {
  const umPaga = role.modoPagamento === 'um_paga';
  const semServico = new Set(divisao.servicoTotalCentavos + divisao.servicoDispensadoCentavos > 0 ? (role.configDivisao.servico.semServico ?? []) : []);
  const pagador = role.pagadorId ? porId.get(role.pagadorId) : undefined;
  return resumoParaGrupo({
    role: { nome: role.nome, data: role.data.toISOString(), local: role.local },
    totalContaCentavos: divisao.totalContaCentavos,
    nomePagador: umPaga && pagador ? pagador.nome : null,
    pixPagador: umPaga && pagador ? pixDe(pagador) : null,
    partes: divisao.partes.map((x) => {
      const situacoes = [
        ...(umPaga && x.membroId === role.pagadorId ? ['pagou a conta'] : []),
        ...(semServico.has(x.membroId) ? ['sem serviço'] : []),
      ];
      return { nome: porId.get(x.membroId)?.nome ?? '?', totalCentavos: x.totalCentavos, situacao: situacoes.join(', ') || undefined };
    }),
  });
}

/** A chave Pix de quem pagou, do jeito que se lê (e se copia) no WhatsApp. */
function pixDe(m: Membro) {
  if (!m.chavePix) return null;
  const chave = normalizarChavePix(m.chavePix, (m.tipoChavePix as TipoChavePix | null) ?? undefined);
  return chave ? { tipo: chave.tipo, exibicao: chave.exibicao, titular: m.nomePix } : null;
}

function rascunho(membroId: string, tipo: TipoEnvio, parte: ParteMembro | null): EnvioRascunho {
  return { envioId: randomUUID(), token: gerarToken(18), membroId, tipo, parte, resultado: null, cobrancaId: null, acumuladoCentavos: 0 };
}

export function paraMensagem(p: ParteMembro): ParteParaMensagem {
  return { linhas: p.linhas, servicoCentavos: p.servicoCentavos, descontoCentavos: p.descontoCentavos, taxaCentavos: p.taxaCentavos, totalCentavos: p.totalCentavos };
}

function textoDoEnvio(x: {
  r: EnvioRascunho;
  membro: Membro;
  credor: Membro | null;
  contexto: ContextoRole;
  parte: ParteParaMensagem | null;
  cobranca: Cobranca | null;
  linkPagina: string;
  minimo: number;
}): string {
  const { r, membro, credor, contexto, parte, cobranca, linkPagina } = x;
  switch (r.tipo) {
    case 'maquininha':
      return mensagemMaquininha({ nomeDevedor: membro.nome, role: contexto, parte: parte! });
    case 'cobranca':
      return mensagemCobranca({
        nomeDevedor: membro.nome,
        nomeCredor: credor!.nome,
        role: contexto,
        parte,
        composicao: r.resultado!.composicao,
        valorCobrancaCentavos: cobranca!.valorCentavos,
        pagamento: instrucaoDaCobranca(cobranca!, credor!, linkPagina),
        linkPagina,
      });
    case 'acumulado':
      return mensagemAcumulado({
        nomeDevedor: membro.nome,
        nomeCredor: credor!.nome,
        role: contexto,
        parte,
        acumuladoCentavos: r.acumuladoCentavos,
        minimoCentavos: x.minimo,
      });
    case 'quitado':
      return mensagemQuitado({ nomeDevedor: membro.nome, nomeCredor: credor!.nome, role: contexto, parte, saldoFinalCentavos: r.resultado!.saldoFinalCentavos });
    default:
      return `Fala, ${membro.nome.split(' ')[0]}! Sua parte no *${contexto.nome}* já está somada na cobrança que está aberta com ${credor?.nome ?? 'a galera'}. Detalhes: ${linkPagina}`;
  }
}

/** O que a página pública mostra (retrato do momento do fechamento). */
function detalheDoEnvio(r: EnvioRascunho, contexto: ContextoRole, credor: Membro | null) {
  return {
    role: contexto,
    credor: credor ? { nome: credor.nome } : null,
    parte: r.parte
      ? {
          totalCentavos: r.parte.totalCentavos,
          servicoCentavos: r.parte.servicoCentavos,
          descontoCentavos: r.parte.descontoCentavos,
          taxaCentavos: r.parte.taxaCentavos ?? 0,
          linhas: r.parte.linhas.map((l) => ({
            descricao: l.descricao,
            unidades: l.unidades.paraNumero(),
            valorCentavos: Number(l.valorExato.arredondar()),
            dividiuCom: l.dividiuCom,
          })),
        }
      : null,
    composicao: r.resultado?.composicao ?? [],
    acumuladoCentavos: r.acumuladoCentavos,
  };
}
