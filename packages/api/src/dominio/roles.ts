import {
  calcularDivisao,
  calcularServicoTotal,
  conferirComanda,
  emojiDoItem,
  fracaoLegivel,
  type ConfigDivisao,
  type ResultadoDivisao,
} from '@saideira/nucleo';
import { desc, eq, sql } from 'drizzle-orm';
import type { Executor } from '../db/cliente';
import { comandas, roles, type ConfigGrupo } from '../db/schema';
import { conflito, ErroApi } from '../erros';
import { entradaDivisao, itensDoRole, participantesDoRole, type Item, type Participante, type Role } from './carregar';

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

/** "Rolê de quinta", no fuso de São Paulo. */
export function nomePadraoRole(data: Date): string {
  const dia = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', weekday: 'short' }).format(data);
  const i = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(dia);
  // madrugada ainda é o rolê da noite anterior
  const hora = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hourCycle: 'h23' }).format(data));
  const ajustado = hora < 6 ? (i + 6) % 7 : i;
  return `Rolê de ${DIAS[ajustado]}`;
}

export function configDivisaoInicial(config: ConfigGrupo): ConfigDivisao {
  return {
    servico: { modo: config.servico.modo, percentual: config.servico.percentual, valorFixoCentavos: null },
    sobra: 'pendente',
    descontos: config.descontos ?? 'proporcional',
    taxas: config.taxas ?? 'proporcional',
  };
}

export function exigirAberto(role: Role) {
  if (role.status !== 'aberto') {
    throw conflito('role_fechado', role.status === 'fechado' ? 'Esse rolê já foi fechado. Reabra para mexer.' : 'Esse rolê foi cancelado.');
  }
}

/**
 * Áudio e sugestão da IA são do admin do rolê (quem criou). Os outros
 * marcam tocando nos itens. Rolê antigo sem criador: liberado.
 */
export function ehAdminDoRole(role: Role, membroId: string | null | undefined): boolean {
  return !role.criadoPor || role.criadoPor === membroId;
}

export function exigirAdminDoRole(role: Role, membroId: string) {
  if (!ehAdminDoRole(role, membroId)) {
    throw new ErroApi(403, 'so_admin_do_role', 'Só quem criou o rolê usa o áudio e a sugestão. Toca nos itens pra marcar o seu.');
  }
}

/** Marca o rolê como alterado (o app compara a versão para recarregar). */
export async function tocarRole(db: Executor, roleId: string) {
  await db
    .update(roles)
    .set({ versao: sql`${roles.versao} + 1` })
    .where(eq(roles.id, roleId));
}

export function divisaoDoRole(role: Role, participantes: Participante[], itens: Item[]): ResultadoDivisao {
  return calcularDivisao(entradaDivisao(participantes, itens, role.configDivisao));
}

/** Divisão em JSON: frações viram número + texto legível. */
export function apresentarDivisao(r: ResultadoDivisao) {
  return {
    partes: r.partes.map((p) => ({
      membroId: p.membroId,
      consumoCentavos: p.consumoCentavos,
      servicoCentavos: p.servicoCentavos,
      descontoCentavos: p.descontoCentavos,
      taxaCentavos: p.taxaCentavos,
      totalCentavos: p.totalCentavos,
      linhas: p.linhas.map((l) => ({
        itemId: l.itemId,
        descricao: l.descricao,
        tipo: l.tipo,
        unidades: l.unidades.paraNumero(),
        unidadesTexto: fracaoLegivel(l.unidades),
        valorCentavos: Number(l.valorExato.arredondar()),
        dividiuCom: l.dividiuCom,
      })),
    })),
    totalContaCentavos: r.totalContaCentavos,
    totalDistribuidoCentavos: r.totalDistribuidoCentavos,
    servicoTotalCentavos: r.servicoTotalCentavos,
    servicoDispensadoCentavos: r.servicoDispensadoCentavos,
    pendenteCentavos: r.pendenteCentavos,
    pendencias: r.pendencias.map((p) => ({
      itemId: p.itemId,
      descricao: p.descricao,
      unidadesLivres: p.unidadesLivres.paraNumero(),
      valorCentavos: Number(p.valorExato.arredondar()),
    })),
    avisos: r.avisos,
    fechado: r.fechado,
  };
}

export function apresentarRole(role: Role) {
  return {
    id: role.id,
    nome: role.nome,
    local: role.local,
    data: role.data.toISOString(),
    status: role.status,
    modoPagamento: role.modoPagamento,
    pagadorId: role.pagadorId,
    metodoCobranca: role.metodoCobranca,
    configDivisao: role.configDivisao,
    impresso: role.impresso,
    versao: role.versao,
    codigo: role.codigo,
    convidadosMarcam: role.convidadosMarcam,
    criadoPor: role.criadoPor,
    criadoEm: role.criadoEm.toISOString(),
    fechadoEm: role.fechadoEm?.toISOString() ?? null,
  };
}

export function apresentarItem(i: Item) {
  return {
    id: i.id,
    descricao: i.descricao,
    // Itens de antes do emoji (ou sem um) ganham pelo nome.
    emoji: i.emoji ?? emojiDoItem(i.descricao, i.tipo),
    quantidade: Number(i.quantidade),
    valorUnitarioCentavos: i.valorUnitarioCentavos,
    totalCentavos: i.totalCentavos,
    tipo: i.tipo,
    incideServico: i.incideServico ?? i.tipo === 'consumo',
    porcoes: i.porcoes,
    sugeridoPorIa: i.sugeridoPorIa,
    comandaId: i.comandaId,
  };
}

/** Tudo que a tela do rolê precisa numa resposta só. */
export async function roleCompleto(db: Executor, role: Role) {
  const [participantes, lista, fotos] = await Promise.all([
    participantesDoRole(db, role.id),
    itensDoRole(db, role.id),
    db
      .select({ id: comandas.id, status: comandas.status, erro: comandas.erro, leitura: comandas.leitura, criadoEm: comandas.criadoEm })
      .from(comandas)
      .where(eq(comandas.roleId, role.id))
      .orderBy(desc(comandas.criadoEm)),
  ]);
  const divisao = divisaoDoRole(role, participantes, lista);
  const entrada = entradaDivisao(participantes, lista, role.configDivisao);
  const conferencia = conferirComanda(
    lista.map((i) => ({ id: i.id, quantidade: Number(i.quantidade), totalCentavos: i.totalCentavos, valorUnitarioCentavos: i.valorUnitarioCentavos })),
    role.impresso,
    calcularServicoTotal(entrada),
  );
  return {
    role: apresentarRole(role),
    participantes: participantes.map((p) => ({ membroId: p.membroId, pagouDireto: p.pagouDireto, ordem: p.ordem })),
    itens: lista.map(apresentarItem),
    comandas: fotos.map((f) => ({
      id: f.id,
      status: f.status,
      erro: f.erro,
      observacoes: (f.leitura as { observacoes?: string[] } | null)?.observacoes ?? [],
      criadoEm: f.criadoEm.toISOString(),
    })),
    divisao: apresentarDivisao(divisao),
    conferencia,
  };
}
