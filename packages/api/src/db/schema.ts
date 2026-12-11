import type { ConfigDivisao, EscolhasRodada, ImpressoComanda, ItemCardapio, LinhaPedido, Porcao } from '@saideira/nucleo';
import { sql } from 'drizzle-orm';
import {
  bigserial,
  boolean,
  check,
  customType,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array }>({
  dataType: () => 'bytea',
  fromDriver: (v) => (Buffer.isBuffer(v) ? v : Buffer.from(v)),
});

const criadoEm = () => timestamp('criado_em', { withTimezone: true }).notNull().defaultNow();

// ---------------------------------------------------------------------------
// Grupos e pessoas
// ---------------------------------------------------------------------------

export interface ConfigGrupo {
  /** Abaixo disso não gera cobrança, só acumula. */
  valorMinimoCentavos: number;
  /** Cobra mesmo abaixo do mínimo depois de N dias (null = nunca). */
  cobrarAposDias: number | null;
  /** Lembrete de cobrança pendente depois de N dias (null = nunca). */
  lembrarAposDias: number | null;
  servico: { modo: 'proporcional' | 'igual' | 'nenhum'; percentual: number };
  /** Método padrão quando alguém paga a conta. */
  metodoPadrao: 'mercadopago' | 'chave';
  /** Cidade que vai no Pix copia-e-cola. */
  cidade: string | null;
  /** Como dividir cupons/descontos nos rolês novos (padrão: proporcional ao consumo). */
  descontos?: 'proporcional' | 'igual';
  /** Como dividir taxa de entrega/embalagem nos rolês novos (padrão: proporcional). */
  taxas?: 'proporcional' | 'igual';
}

export const CONFIG_GRUPO_PADRAO: ConfigGrupo = {
  valorMinimoCentavos: 1000,
  cobrarAposDias: 30,
  lembrarAposDias: 3,
  servico: { modo: 'proporcional', percentual: 10 },
  metodoPadrao: 'mercadopago',
  cidade: null,
};

export const grupos = pgTable('grupos', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** Código do link (/g/<slug>). Aleatório e difícil de adivinhar. */
  slug: text('slug').notNull().unique(),
  nome: text('nome').notNull(),
  /** scrypt do PIN de 4 dígitos (formato sal:hash). */
  pinHash: text('pin_hash').notNull(),
  /** O mesmo PIN cifrado (AES-GCM), para quem já está no grupo poder ver e repassar. */
  pinCifrado: text('pin_cifrado'),
  config: jsonb('config').$type<ConfigGrupo>().notNull(),
  /** Trava de tentativas de PIN: até quando o grupo recusa novas tentativas. */
  travadoAte: timestamp('travado_ate', { withTimezone: true }),
  criadoEm: criadoEm(),
  atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
});

export const membros = pgTable(
  'membros',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    grupoId: uuid('grupo_id')
      .notNull()
      .references(() => grupos.id, { onDelete: 'cascade' }),
    nome: text('nome').notNull(),
    /** WhatsApp normalizado (5516991234567). */
    telefone: text('telefone'),
    chavePix: text('chave_pix'),
    tipoChavePix: text('tipo_chave_pix'),
    /** Nome do titular da chave (vai no BR Code). */
    nomePix: text('nome_pix'),
    /** E-mail usado como pagador no Mercado Pago (opcional). */
    email: text('email'),
    /** Matiz do avatar (0–359), para cada um ter sua cor. */
    cor: integer('cor').notNull().default(30),
    emoji: text('emoji'),
    ativo: boolean('ativo').notNull().default(true),
    /** Veio de outro grupo só pra um rolê: entra na conta, mas não aparece na galera. */
    soDoRole: boolean('so_do_role').notNull().default(false),
    criadoPor: uuid('criado_por'),
    criadoEm: criadoEm(),
    removidoEm: timestamp('removido_em', { withTimezone: true }),
  },
  (t) => [
    index('membros_grupo_idx').on(t.grupoId),
    uniqueIndex('membros_grupo_telefone_uq').on(t.grupoId, t.telefone).where(sql`${t.telefone} is not null and ${t.ativo}`),
  ],
);

/** Um aparelho que entrou no grupo com o PIN (e, depois, disse quem é). */
export const sessoes = pgTable(
  'sessoes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    grupoId: uuid('grupo_id')
      .notNull()
      .references(() => grupos.id, { onDelete: 'cascade' }),
    membroId: uuid('membro_id').references(() => membros.id, { onDelete: 'set null' }),
    /**
     * Sessão de convidado: entrou pelo link de UM rolê e só enxerga ele.
     * null = sessão de quem está no grupo (vê e administra tudo).
     */
    roleId: uuid('role_id'),
    /** sha256 do token; o token em si só existe no aparelho. */
    tokenHash: text('token_hash').notNull().unique(),
    userAgent: text('user_agent'),
    criadoEm: criadoEm(),
    ultimoUsoEm: timestamp('ultimo_uso_em', { withTimezone: true }).notNull().defaultNow(),
    revogadaEm: timestamp('revogada_em', { withTimezone: true }),
  },
  (t) => [index('sessoes_grupo_idx').on(t.grupoId)],
);

export const tentativasPin = pgTable(
  'tentativas_pin',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    grupoId: uuid('grupo_id')
      .notNull()
      .references(() => grupos.id, { onDelete: 'cascade' }),
    /** Tentativa na senha de um rolê (link de convidado); null = PIN do grupo. */
    roleId: uuid('role_id'),
    ip: text('ip'),
    sucesso: boolean('sucesso').notNull(),
    criadoEm: criadoEm(),
  },
  (t) => [index('tentativas_grupo_idx').on(t.grupoId, t.criadoEm), index('tentativas_role_idx').on(t.roleId, t.criadoEm)],
);

// ---------------------------------------------------------------------------
// Rolês, comandas e itens
// ---------------------------------------------------------------------------

export type StatusRole = 'aberto' | 'fechado' | 'cancelado';
export type ModoPagamento = 'um_paga' | 'maquininha';
export type MetodoCobranca = 'mercadopago' | 'chave';

export const roles = pgTable(
  'roles',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    grupoId: uuid('grupo_id')
      .notNull()
      .references(() => grupos.id, { onDelete: 'cascade' }),
    nome: text('nome').notNull(),
    local: text('local'),
    data: timestamp('data', { withTimezone: true }).notNull().defaultNow(),
    status: text('status').$type<StatusRole>().notNull().default('aberto'),
    modoPagamento: text('modo_pagamento').$type<ModoPagamento>().notNull().default('um_paga'),
    pagadorId: uuid('pagador_id').references(() => membros.id),
    metodoCobranca: text('metodo_cobranca').$type<MetodoCobranca>().notNull().default('mercadopago'),
    configDivisao: jsonb('config_divisao').$type<ConfigDivisao>().notNull(),
    /** O que está impresso na comanda (subtotal, serviço, total), para conferir. */
    impresso: jsonb('impresso').$type<ImpressoComanda>().notNull().default({}),
    /** Sobe a cada mudança; o app usa para saber se precisa recarregar. */
    versao: integer('versao').notNull().default(1),
    /** Código do link do rolê (/c/<codigo>). Não revela o grupo. */
    codigo: text('codigo').unique(),
    /** Senha de 4 dígitos do rolê: scrypt para conferir, cifrada para mostrar a quem administra. */
    pinHash: text('pin_hash'),
    pinCifrado: text('pin_cifrado'),
    /** Quem entra pelo link pode marcar o que consumiu (padrão) ou só ver. */
    convidadosMarcam: boolean('convidados_marcam').notNull().default(true),
    travadoAte: timestamp('travado_ate', { withTimezone: true }),
    criadoPor: uuid('criado_por').references(() => membros.id),
    criadoEm: criadoEm(),
    fechadoEm: timestamp('fechado_em', { withTimezone: true }),
    fechadoPor: uuid('fechado_por').references(() => membros.id),
  },
  (t) => [index('roles_grupo_data_idx').on(t.grupoId, t.data), check('roles_status_ck', sql`${t.status} in ('aberto','fechado','cancelado')`)],
);

export const roleParticipantes = pgTable(
  'role_participantes',
  {
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    membroId: uuid('membro_id')
      .notNull()
      .references(() => membros.id),
    ordem: integer('ordem').notNull().default(0),
    /** Pagou a própria parte direto na maquininha (não fica devendo). */
    pagouDireto: boolean('pagou_direto').notNull().default(false),
    adicionadoEm: timestamp('adicionado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.membroId] })],
);

/** O cardápio do rolê (lido da foto ou falado), pra mesa fazer o pedido junto. */
export const cardapios = pgTable('cardapios', {
  roleId: uuid('role_id')
    .primaryKey()
    .references(() => roles.id, { onDelete: 'cascade' }),
  itens: jsonb('itens').$type<ItemCardapio[]>().notNull().default([]),
  modelo: text('modelo'),
  criadoEm: criadoEm(),
  atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Uma rodada de pedido (rodízio ou não): cada um escolhe o seu, passando o
 * celular; fechar gera o pedido da mesa pro garçom.
 */
export const rodadas = pgTable(
  'rodadas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    numero: integer('numero').notNull(),
    status: text('status').$type<'aberta' | 'fechada'>().notNull().default('aberta'),
    /** membroId → itemId → quantidade */
    escolhas: jsonb('escolhas').$type<EscolhasRodada>().notNull().default({}),
    /** O pedido como foi pro garçom (fica igual mesmo se o cardápio mudar). */
    pedido: jsonb('pedido').$type<LinhaPedido[]>(),
    criadoEm: criadoEm(),
    fechadaEm: timestamp('fechada_em', { withTimezone: true }),
  },
  (t) => [uniqueIndex('rodadas_role_numero_uq').on(t.roleId, t.numero)],
);

export type StatusComanda = 'processando' | 'lida' | 'erro';

export const comandas = pgTable(
  'comandas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    imagem: bytea('imagem').notNull(),
    tipoMidia: text('tipo_midia').notNull(),
    status: text('status').$type<StatusComanda>().notNull().default('processando'),
    /** Resposta estruturada da IA, guardada como veio (auditoria). */
    leitura: jsonb('leitura'),
    erro: text('erro'),
    modelo: text('modelo'),
    uso: jsonb('uso'),
    enviadaPor: uuid('enviada_por').references(() => membros.id),
    criadoEm: criadoEm(),
    lidaEm: timestamp('lida_em', { withTimezone: true }),
  },
  (t) => [index('comandas_role_idx').on(t.roleId)],
);

export const itens = pgTable(
  'itens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    comandaId: uuid('comanda_id').references(() => comandas.id, { onDelete: 'set null' }),
    descricao: text('descricao').notNull(),
    /** Emoji ao lado do nome; escolhido pela IA na leitura ou pelo nome (nucleo/emojiDoItem). */
    emoji: text('emoji'),
    quantidade: numeric('quantidade', { precision: 12, scale: 3, mode: 'number' }).notNull().default(1),
    valorUnitarioCentavos: integer('valor_unitario_centavos'),
    totalCentavos: integer('total_centavos').notNull(),
    tipo: text('tipo').$type<'consumo' | 'couvert' | 'desconto' | 'taxa'>().notNull().default('consumo'),
    incideServico: boolean('incide_servico'),
    /** Para quem vai cada parte do item (ver nucleo/divisao). */
    porcoes: jsonb('porcoes').$type<Porcao[]>().notNull().default([]),
    /** As porções vieram de uma sugestão da IA ainda não revisada. */
    sugeridoPorIa: boolean('sugerido_por_ia').notNull().default(false),
    ordem: integer('ordem').notNull().default(0),
    criadoEm: criadoEm(),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('itens_role_idx').on(t.roleId, t.ordem),
    check('itens_tipo_ck', sql`${t.tipo} in ('consumo','couvert','desconto','taxa')`),
    check('itens_quantidade_ck', sql`${t.quantidade} > 0`),
  ],
);

// ---------------------------------------------------------------------------
// Dinheiro: livro, cobranças, envios
// ---------------------------------------------------------------------------

export type MeioPagamento = 'pix_mp' | 'pix' | 'dinheiro' | 'maquininha' | 'outro';

/** Livro de dívidas — só de inclusão. Nunca atualizar nem apagar linhas. */
export const lancamentos = pgTable(
  'lancamentos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    grupoId: uuid('grupo_id')
      .notNull()
      .references(() => grupos.id, { onDelete: 'cascade' }),
    tipo: text('tipo')
      .$type<'consumo' | 'pagamento' | 'compensacao' | 'perdao' | 'ajuste' | 'simplificacao' | 'estorno'>()
      .notNull(),
    devedorId: uuid('devedor_id')
      .notNull()
      .references(() => membros.id),
    credorId: uuid('credor_id')
      .notNull()
      .references(() => membros.id),
    valorCentavos: integer('valor_centavos').notNull(),
    roleId: uuid('role_id').references(() => roles.id),
    cobrancaId: uuid('cobranca_id'),
    estornaId: uuid('estorna_id'),
    meio: text('meio').$type<MeioPagamento>(),
    descricao: text('descricao'),
    /** Agrupa lançamentos criados juntos (ex.: os dois lados de uma compensação). */
    operacaoId: uuid('operacao_id'),
    criadoPor: uuid('criado_por').references(() => membros.id),
    criadoEm: criadoEm(),
  },
  (t) => [
    index('lancamentos_grupo_idx').on(t.grupoId, t.criadoEm),
    index('lancamentos_par_idx').on(t.grupoId, t.devedorId, t.credorId),
    uniqueIndex('lancamentos_estorno_uq').on(t.estornaId).where(sql`${t.estornaId} is not null`),
    check('lancamentos_partes_ck', sql`${t.devedorId} <> ${t.credorId}`),
    check('lancamentos_valor_ck', sql`${t.valorCentavos} <> 0`),
    check(
      'lancamentos_sinal_ck',
      sql`${t.tipo} in ('ajuste','simplificacao') or ${t.valorCentavos} > 0`,
    ),
  ],
);

export type StatusCobranca = 'pendente' | 'paga' | 'cancelada' | 'substituida' | 'expirada';

export const cobrancas = pgTable(
  'cobrancas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    grupoId: uuid('grupo_id')
      .notNull()
      .references(() => grupos.id, { onDelete: 'cascade' }),
    devedorId: uuid('devedor_id')
      .notNull()
      .references(() => membros.id),
    credorId: uuid('credor_id')
      .notNull()
      .references(() => membros.id),
    valorCentavos: integer('valor_centavos').notNull(),
    /** Quanto já entrou de pagamento nesta cobrança (parcial ou total). */
    pagoCentavos: integer('pago_centavos').notNull().default(0),
    status: text('status').$type<StatusCobranca>().notNull().default('pendente'),
    metodo: text('metodo').$type<MetodoCobranca>().notNull(),
    /** Rolê que originou (null em cobrança avulsa). */
    roleId: uuid('role_id').references(() => roles.id),
    composicao: jsonb('composicao').$type<{ rotulo: string; valorCentavos: number }[]>().notNull().default([]),
    mpPaymentId: text('mp_payment_id'),
    mpTicketUrl: text('mp_ticket_url'),
    pixCopiaECola: text('pix_copia_e_cola'),
    pixQrBase64: text('pix_qr_base64'),
    /** Chave de idempotência enviada ao Mercado Pago. */
    idempotencia: text('idempotencia').notNull().unique(),
    expiraEm: timestamp('expira_em', { withTimezone: true }),
    substituidaPor: uuid('substituida_por'),
    /** O saldo mudou depois de emitida (ex.: pagaram um Pix antigo). */
    desatualizada: boolean('desatualizada').notNull().default(false),
    criadoPor: uuid('criado_por').references(() => membros.id),
    criadoEm: criadoEm(),
    pagaEm: timestamp('paga_em', { withTimezone: true }),
    encerradaEm: timestamp('encerrada_em', { withTimezone: true }),
    ultimoLembreteEm: timestamp('ultimo_lembrete_em', { withTimezone: true }),
  },
  (t) => [
    index('cobrancas_grupo_status_idx').on(t.grupoId, t.status),
    index('cobrancas_par_idx').on(t.grupoId, t.devedorId, t.credorId),
    uniqueIndex('cobrancas_mp_uq').on(t.mpPaymentId).where(sql`${t.mpPaymentId} is not null`),
    check('cobrancas_valor_ck', sql`${t.valorCentavos} > 0`),
    check('cobrancas_partes_ck', sql`${t.devedorId} <> ${t.credorId}`),
    check('cobrancas_status_ck', sql`${t.status} in ('pendente','paga','cancelada','substituida','expirada')`),
  ],
);

export type TipoEnvio = 'cobranca' | 'acumulado' | 'maquininha' | 'quitado' | 'lembrete' | 'aviso';

/**
 * Cada mensagem preparada para o WhatsApp de alguém. Tem um token público
 * para a página pessoal (/p/<token>) com QR, copia-e-cola e status ao vivo.
 */
export const envios = pgTable(
  'envios',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    grupoId: uuid('grupo_id')
      .notNull()
      .references(() => grupos.id, { onDelete: 'cascade' }),
    roleId: uuid('role_id').references(() => roles.id),
    membroId: uuid('membro_id')
      .notNull()
      .references(() => membros.id),
    cobrancaId: uuid('cobranca_id').references(() => cobrancas.id),
    tipo: text('tipo').$type<TipoEnvio>().notNull(),
    texto: text('texto').notNull(),
    /** Retrato da parte da pessoa (extrato) para a página pública. */
    detalhe: jsonb('detalhe').notNull().default({}),
    tokenPublico: text('token_publico').notNull().unique(),
    /** Quando alguém tocou em "enviar" (abriu o WhatsApp). */
    enviadoEm: timestamp('enviado_em', { withTimezone: true }),
    vistoEm: timestamp('visto_em', { withTimezone: true }),
    criadoEm: criadoEm(),
  },
  (t) => [index('envios_role_idx').on(t.roleId), index('envios_membro_idx').on(t.membroId)],
);

// ---------------------------------------------------------------------------
// Mercado Pago
// ---------------------------------------------------------------------------

export const contasMercadoPago = pgTable('contas_mercado_pago', {
  membroId: uuid('membro_id')
    .primaryKey()
    .references(() => membros.id, { onDelete: 'cascade' }),
  mpUserId: text('mp_user_id'),
  /** Tokens cifrados com AES-256-GCM (SAIDEIRA_SEGREDO). */
  accessTokenCifrado: text('access_token_cifrado').notNull(),
  refreshTokenCifrado: text('refresh_token_cifrado'),
  expiraEm: timestamp('expira_em', { withTimezone: true }),
  origem: text('origem').$type<'oauth' | 'manual'>().notNull(),
  criadoEm: criadoEm(),
  atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
});

/** Todo webhook recebido, cru, para idempotência e investigação. */
export const eventosMercadoPago = pgTable(
  'eventos_mercado_pago',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    tipo: text('tipo'),
    dataId: text('data_id'),
    corpo: jsonb('corpo').notNull(),
    assinaturaOk: boolean('assinatura_ok').notNull(),
    processadoEm: timestamp('processado_em', { withTimezone: true }),
    erro: text('erro'),
    criadoEm: criadoEm(),
  },
  (t) => [index('eventos_mp_data_idx').on(t.dataId)],
);

/** Estado do OAuth em andamento (anti-CSRF). */
export const estadosOauth = pgTable('estados_oauth', {
  estado: text('estado').primaryKey(),
  membroId: uuid('membro_id')
    .notNull()
    .references(() => membros.id, { onDelete: 'cascade' }),
  verificador: text('verificador').notNull(),
  voltarPara: text('voltar_para'),
  criadoEm: criadoEm(),
});

// ---------------------------------------------------------------------------
// Auditoria
// ---------------------------------------------------------------------------

/** "Quem fez o quê": todo mundo administra, então tudo fica registrado. */
export const atividades = pgTable(
  'atividades',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    grupoId: uuid('grupo_id')
      .notNull()
      .references(() => grupos.id, { onDelete: 'cascade' }),
    membroId: uuid('membro_id').references(() => membros.id, { onDelete: 'set null' }),
    tipo: text('tipo').notNull(),
    dados: jsonb('dados').notNull().default({}),
    criadoEm: criadoEm(),
  },
  (t) => [index('atividades_grupo_idx').on(t.grupoId, t.criadoEm)],
);

// ---------------------------------------------------------------------------
// Beta fechado: allowlist de números e contas de aparelho
// ---------------------------------------------------------------------------

/** Números liberados pra usar o DANFE (o admin põe; quem já usa convida). */
export const allowlist = pgTable('allowlist', {
  /** Formato do WhatsApp (só dígitos, com 55). */
  telefone: text('telefone').primaryKey(),
  nome: text('nome'),
  /** Telefone de quem cadastrou a pessoa (null = o admin). */
  convidadoPor: text('convidado_por'),
  /** PIN pessoal de 4 dígitos (scrypt), criado no primeiro login; null = ainda não criou. */
  pinHash: text('pin_hash'),
  /** Errou o PIN demais: ninguém entra com esse número até essa hora. */
  pinTravadoAte: timestamp('pin_travado_ate', { withTimezone: true }),
  /**
   * 'autorizado' = usa à vontade (o admin pôs, ou alguém autorizado cadastrou);
   * 'visitante' = entrou sozinho pra testar, com poucas chamadas de IA;
   * 'barrado' = só um visitante cadastrou, então não entra (até um autorizado cadastrar).
   */
  acesso: text('acesso').$type<'autorizado' | 'visitante' | 'barrado'>().notNull().default('autorizado'),
  /** Chamadas de IA (foto, áudio, cardápio…) já gastas; só conta pra visitante. */
  usosIa: integer('usos_ia').notNull().default(0),
  /** IP de onde o visitante se cadastrou (freia quem cria número atrás de número). */
  ipCadastro: text('ip_cadastro'),
  criadoEm: criadoEm(),
});

/** Um aparelho que entrou com um número da allowlist. */
export const contas = pgTable(
  'contas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    telefone: text('telefone').notNull(),
    /** sha256 do token; o token em si só existe no aparelho. */
    tokenHash: text('token_hash').notNull().unique(),
    userAgent: text('user_agent'),
    criadoEm: criadoEm(),
    ultimoUsoEm: timestamp('ultimo_uso_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('contas_telefone_idx').on(t.telefone)],
);

/**
 * O número é o login: de quais grupos o dono do número faz parte e quem ele
 * é em cada um. Qualquer aparelho que entrar com o número recebe os grupos.
 */
export const gruposDaConta = pgTable(
  'grupos_da_conta',
  {
    telefone: text('telefone').notNull(),
    grupoId: uuid('grupo_id')
      .notNull()
      .references(() => grupos.id, { onDelete: 'cascade' }),
    membroId: uuid('membro_id').references(() => membros.id, { onDelete: 'set null' }),
    /** Saiu do grupo: não volta sozinho (nem pelo número cadastrado na galera). */
    saiuEm: timestamp('saiu_em', { withTimezone: true }),
    criadoEm: criadoEm(),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.telefone, t.grupoId] })],
);

/** Tentativas de entrar com número, por IP (freia quem sai chutando números). */
export const tentativasConta = pgTable(
  'tentativas_conta',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    ip: text('ip').notNull(),
    /** Número tentado (para travar o PIN de um número, venha de onde vier). */
    telefone: text('telefone'),
    sucesso: boolean('sucesso').notNull(),
    criadoEm: criadoEm(),
  },
  (t) => [index('tentativas_conta_ip_idx').on(t.ip, t.criadoEm), index('tentativas_conta_telefone_idx').on(t.telefone, t.criadoEm)],
);
