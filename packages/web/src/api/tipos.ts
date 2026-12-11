import type { Aviso, ConfigDivisao, DecisaoDevedor, Porcao, ProblemaComanda, PropostaDevedor, ResultadoDecisao } from '@saideira/nucleo';

export interface ConfigGrupo {
  valorMinimoCentavos: number;
  cobrarAposDias: number | null;
  lembrarAposDias: number | null;
  servico: { modo: 'proporcional' | 'igual' | 'nenhum'; percentual: number };
  metodoPadrao: 'mercadopago' | 'chave';
  cidade: string | null;
  /** Como dividir cupons/descontos (padrão: proporcional ao consumo). */
  descontos?: 'proporcional' | 'igual';
  /** Como dividir taxa de entrega/embalagem (padrão: proporcional). */
  taxas?: 'proporcional' | 'igual';
}

export interface Grupo {
  id: string;
  slug: string;
  nome: string;
  config: ConfigGrupo;
  criadoEm: string;
}

export interface Membro {
  id: string;
  nome: string;
  emoji: string | null;
  cor: number;
  telefone: string | null;
  telefoneExibicao: string | null;
  chavePix: string | null;
  tipoChavePix: string | null;
  chavePixExibicao: string | null;
  nomePix: string | null;
  email: string | null;
  ativo: boolean;
  /** Veio de outro grupo só pra um rolê (não aparece na galera). */
  soDoRole: boolean;
  mercadoPagoConectado: boolean;
}

export interface RespostaGrupo {
  grupo: Grupo;
  membros: Membro[];
  eu: Membro | null;
  recursos: { leituraComanda: boolean; transcricao?: boolean; mercadoPago?: boolean; mercadoPagoOauth: boolean };
}

export interface ItemApi {
  id: string;
  descricao: string;
  /** Emoji escolhido pela IA ou pelo nome do item. */
  emoji: string;
  quantidade: number;
  valorUnitarioCentavos: number | null;
  totalCentavos: number;
  tipo: 'consumo' | 'couvert' | 'desconto' | 'taxa';
  incideServico: boolean;
  porcoes: Porcao[];
  sugeridoPorIa: boolean;
  comandaId: string | null;
}

export interface LinhaApi {
  itemId: string;
  descricao: string;
  tipo: string;
  unidades: number;
  unidadesTexto: string;
  valorCentavos: number;
  dividiuCom: number;
}

export interface ParteApi {
  membroId: string;
  consumoCentavos: number;
  servicoCentavos: number;
  descontoCentavos: number;
  /** Taxa de entrega/embalagem que coube à pessoa. */
  taxaCentavos?: number;
  totalCentavos: number;
  linhas: LinhaApi[];
}

export interface DivisaoApi {
  partes: ParteApi[];
  totalContaCentavos: number;
  totalDistribuidoCentavos: number;
  servicoTotalCentavos: number;
  /** Serviço que saiu da conta porque alguém não quis pagar. */
  servicoDispensadoCentavos: number;
  pendenteCentavos: number;
  pendencias: { itemId: string; descricao: string; unidadesLivres: number; valorCentavos: number }[];
  avisos: Aviso[];
  fechado: boolean;
}

export interface RoleApi {
  id: string;
  nome: string;
  local: string | null;
  data: string;
  status: 'aberto' | 'fechado' | 'cancelado';
  modoPagamento: 'um_paga' | 'maquininha';
  pagadorId: string | null;
  metodoCobranca: 'mercadopago' | 'chave';
  configDivisao: ConfigDivisao;
  impresso: { subtotalCentavos?: number | null; servicoCentavos?: number | null; totalCentavos?: number | null };
  versao: number;
  criadoPor: string | null;
  criadoEm: string;
  fechadoEm: string | null;
}

export interface RoleCompleto {
  role: RoleApi;
  participantes: { membroId: string; pagouDireto: boolean; ordem: number }[];
  itens: ItemApi[];
  comandas: { id: string; status: string; erro: string | null; observacoes: string[]; criadoEm: string }[];
  divisao: DivisaoApi;
  conferencia: ProblemaComanda[];
  leitura?: { problemas: ProblemaComanda[]; observacoes: string[]; itensLidos: number };
  ia?: { atribuicoes: unknown[]; duvidas: string[]; desfazer?: { itemId: string; porcoes: Porcao[] }[]; semHistorico?: boolean };
}

export interface RoleResumo extends RoleApi {
  participantes: string[];
  totalContaCentavos: number;
  pendenteCentavos: number;
  minhaParteCentavos: number | null;
  quantidadeItens: number;
}

export interface PlanoFechamento {
  modo: 'um_paga' | 'maquininha';
  pagadorId: string | null;
  metodoPedido: 'mercadopago' | 'chave';
  metodoEfetivo: 'mercadopago' | 'chave' | 'nenhum';
  totalContaCentavos: number;
  partes: { membroId: string; totalCentavos: number; pagouDireto: boolean }[];
  propostas: (PropostaDevedor & { previa: ResultadoDecisao })[];
  bloqueios: { codigo: string; mensagem: string }[];
  avisos: { codigo: string; mensagem: string; membroId?: string }[];
  valorMinimoCentavos: number;
}

export type { DecisaoDevedor };

export interface Envio {
  id: string;
  membroId: string;
  nome: string;
  tipo: 'cobranca' | 'acumulado' | 'maquininha' | 'quitado' | 'lembrete' | 'aviso';
  texto: string;
  linkWhatsapp: string;
  temWhatsapp: boolean;
  linkPagina: string;
  valorCentavos: number;
  cobrancaId: string | null;
  statusCobranca?: string | null;
  enviadoEm: string | null;
  vistoEm?: string | null;
}

export interface Cobranca {
  id: string;
  devedorId: string;
  credorId: string;
  valorCentavos: number;
  pagoCentavos: number;
  status: 'pendente' | 'paga' | 'cancelada' | 'substituida' | 'expirada';
  metodo: 'mercadopago' | 'chave';
  roleId: string | null;
  composicao: { rotulo: string; valorCentavos: number }[];
  mpTicketUrl: string | null;
  pixCopiaECola: string | null;
  desatualizada: boolean;
  criadoEm: string;
  pagaEm: string | null;
  expiraEm: string | null;
  ultimoLembreteEm: string | null;
}

export interface Saldos {
  meu: {
    membroId: string;
    devo: { credorId: string; valorCentavos: number }[];
    meDevem: { devedorId: string; valorCentavos: number }[];
    totalDevo: number;
    totalMeDevem: number;
    liquido: number;
  } | null;
  pares: { devedorId: string; credorId: string; valorCentavos: number }[];
  posicoes: Record<string, number>;
  paraCobrar: { devedorId: string; credorId: string; valorLivreCentavos: number; vencido: boolean }[];
  cobrancasAbertas: Cobranca[];
}

export interface PaginaPublica {
  tipo: Envio['tipo'];
  nome: string;
  grupo: string;
  detalhe: {
    role?: { nome: string; data: string; local?: string | null };
    credor?: { nome: string } | null;
    parte?: { totalCentavos: number; servicoCentavos: number; descontoCentavos: number; linhas: { descricao: string; unidades: number; valorCentavos: number; dividiuCom: number }[] } | null;
    composicao?: { rotulo: string; valorCentavos: number }[];
    acumuladoCentavos?: number;
  };
  cobranca: {
    status: Cobranca['status'];
    substituida: boolean;
    valorCentavos: number;
    pagoCentavos: number;
    metodo: 'mercadopago' | 'chave';
    composicao: { rotulo: string; valorCentavos: number }[];
    pixCopiaECola: string | null;
    pixQrBase64: string | null;
    linkPagamento: string | null;
    expiraEm: string | null;
    pagaEm: string | null;
    recebedor: { nome: string; chavePix: string | null; tipoChave: string | null } | null;
  } | null;
  criadoEm: string;
}
