import { formatarReais, type Centavos } from '../dinheiro/centavos';
import { Fracao } from '../dinheiro/fracao';
import type { TipoChavePix } from '../pix/chave';
import type { LinhaParte } from '../divisao/tipos';

/**
 * Mensagens que vão no privado do WhatsApp. Tom de boteco, curtas, com o
 * valor em negrito logo no começo e o código Pix sozinho no fim (fica fácil
 * de copiar com um toque longo).
 */

export interface ContextoRole {
  nome: string;
  /** ISO 8601. */
  data: string;
  local?: string | null;
}

export interface ParteParaMensagem {
  linhas: LinhaParte[];
  servicoCentavos: Centavos;
  descontoCentavos: Centavos;
  /** Taxa de entrega/embalagem (partes antigas não têm). */
  taxaCentavos?: Centavos;
  totalCentavos: Centavos;
}

export type InstrucaoPagamento =
  | { tipo: 'mercadopago'; linkPagamento: string; copiaECola: string }
  | { tipo: 'chave'; chaveExibicao: string; tipoChave: string; nomeRecebedor: string; copiaECola: string | null }
  | { tipo: 'nenhuma' };

export interface DadosMensagemCobranca {
  nomeDevedor: string;
  nomeCredor: string;
  role: ContextoRole | null;
  parte: ParteParaMensagem | null;
  /** Linhas extras da composição ("Já devia de antes", "Abatido…"). */
  composicao: { rotulo: string; valorCentavos: Centavos }[];
  valorCobrancaCentavos: Centavos;
  pagamento: InstrucaoPagamento;
  linkPagina?: string | null;
}

const MAX_LINHAS = 8;

export function mensagemCobranca(d: DadosMensagemCobranca): string {
  const partes: string[] = [];
  partes.push(`Fala, ${primeiroNome(d.nomeDevedor)}! 🍻`);
  if (d.role) {
    partes.push(`Fechamos a conta do *${d.role.nome}* (${dataCurta(d.role.data)}).`);
  }
  partes.push(`Ficou *${formatarReais(d.valorCobrancaCentavos)}* pra ${d.pagamento.tipo === 'chave' ? `passar pro(a) ${primeiroNome(d.nomeCredor)}` : `acertar com ${primeiroNome(d.nomeCredor)}`}.`);

  const extrato = d.parte ? extratoParte(d.parte) : [];
  const extras = d.composicao.filter((c) => c.rotulo !== 'Este rolê');
  if (extrato.length > 0 || extras.length > 0) {
    partes.push('');
    if (extrato.length > 0) partes.push(...extrato);
    if (extras.length > 0 && d.parte) partes.push(`Sua parte hoje: ${formatarReais(d.parte.totalCentavos)}`);
    for (const c of extras) partes.push(`${c.rotulo}: ${formatarReais(c.valorCentavos, { sinal: c.valorCentavos > 0 })}`);
  }

  partes.push('');
  partes.push(...instrucoes(d.pagamento, d.valorCobrancaCentavos));
  if (d.linkPagina) {
    partes.push('');
    partes.push(`Detalhes e QR Code: ${d.linkPagina}`);
  }
  if (d.pagamento.tipo !== 'nenhuma' && d.pagamento.copiaECola) {
    partes.push('');
    partes.push('Pix copia e cola 👇');
    partes.push(d.pagamento.copiaECola);
  }
  return partes.join('\n').trim();
}

export interface DadosMensagemAcumulado {
  nomeDevedor: string;
  nomeCredor: string;
  role: ContextoRole | null;
  parte: ParteParaMensagem | null;
  acumuladoCentavos: Centavos;
  minimoCentavos: Centavos;
}

/** Abaixo do mínimo: só avisa, sem cobrança. */
export function mensagemAcumulado(d: DadosMensagemAcumulado): string {
  const linhas = [`Fala, ${primeiroNome(d.nomeDevedor)}! 🍻`];
  if (d.role && d.parte) {
    linhas.push(`Sua parte no *${d.role.nome}* (${dataCurta(d.role.data)}) deu *${formatarReais(d.parte.totalCentavos)}*.`);
  }
  linhas.push(
    `Como ainda não chegou em ${formatarReais(d.minimoCentavos)}, fica anotado na conta com ${primeiroNome(d.nomeCredor)} pra próxima — sem pressa.`,
  );
  if (d.parte && d.acumuladoCentavos !== d.parte.totalCentavos) {
    linhas.push(`Total anotado até agora: ${formatarReais(d.acumuladoCentavos)}.`);
  }
  return linhas.join('\n');
}

/** Modo "cada um paga na maquininha". */
export function mensagemMaquininha(d: { nomeDevedor: string; role: ContextoRole; parte: ParteParaMensagem }): string {
  return [
    `Fala, ${primeiroNome(d.nomeDevedor)}! 🍻`,
    `No *${d.role.nome}* sua parte deu *${formatarReais(d.parte.totalCentavos)}*.`,
    'É só passar esse valor na maquininha. 💳',
    '',
    ...extratoParte(d.parte),
  ]
    .join('\n')
    .trim();
}

/** Compensação cobriu tudo ou o devedor tinha crédito. */
export function mensagemQuitado(d: {
  nomeDevedor: string;
  nomeCredor: string;
  role: ContextoRole | null;
  parte: ParteParaMensagem | null;
  saldoFinalCentavos: Centavos;
}): string {
  const linhas = [`Fala, ${primeiroNome(d.nomeDevedor)}! 🍻`];
  if (d.role && d.parte) linhas.push(`Sua parte no *${d.role.nome}* deu ${formatarReais(d.parte.totalCentavos)}.`);
  if (d.saldoFinalCentavos < 0) {
    linhas.push(
      `Mas ${primeiroNome(d.nomeCredor)} já te devia, então abateu tudo e ainda sobra *${formatarReais(-d.saldoFinalCentavos)}* pra você receber. 🙌`,
    );
  } else {
    linhas.push(`Mas abateu certinho com o que ${primeiroNome(d.nomeCredor)} te devia. Tá zerado! 🙌`);
  }
  return linhas.join('\n');
}

export function mensagemLembrete(d: {
  nomeDevedor: string;
  nomeCredor: string;
  valorCentavos: Centavos;
  diasEmAberto: number;
  pagamento: InstrucaoPagamento;
  linkPagina?: string | null;
}): string {
  const tempo = d.diasEmAberto <= 1 ? 'desde ontem' : `há ${d.diasEmAberto} dias`;
  const linhas = [
    `Oi, ${primeiroNome(d.nomeDevedor)}! Passando pra lembrar daquele *${formatarReais(d.valorCentavos)}* com ${primeiroNome(d.nomeCredor)} (aberto ${tempo}). 🍺`,
    '',
    ...instrucoes(d.pagamento, d.valorCentavos),
  ];
  if (d.linkPagina) linhas.push('', `Detalhes: ${d.linkPagina}`);
  if (d.pagamento.tipo !== 'nenhuma' && d.pagamento.copiaECola) linhas.push('', 'Pix copia e cola 👇', d.pagamento.copiaECola);
  return linhas.join('\n').trim();
}

const ROTULO_CHAVE: Record<TipoChavePix, string> = { cpf: 'CPF', cnpj: 'CNPJ', email: 'e-mail', telefone: 'celular', aleatoria: 'chave aleatória' };

/** Resumo para colar no grupo do WhatsApp da galera. */
export function resumoParaGrupo(d: {
  role: ContextoRole;
  totalContaCentavos: Centavos;
  nomePagador: string | null;
  /** Chave Pix de quem pagou (se cadastrada): vai junto pra galera já acertar. */
  pixPagador?: { tipo: TipoChavePix; exibicao: string; titular?: string | null } | null;
  partes: { nome: string; totalCentavos: Centavos; situacao?: string }[];
}): string {
  const linhas = [`🧾 *${d.role.nome}* — ${dataCurta(d.role.data)}`, `Total: ${formatarReais(d.totalContaCentavos)}`];
  if (d.nomePagador) linhas.push(`Quem pagou: ${d.nomePagador}`);
  if (d.nomePagador && d.pixPagador) {
    const titular = d.pixPagador.titular ? ` · ${d.pixPagador.titular}` : '';
    linhas.push(`Pix (${ROTULO_CHAVE[d.pixPagador.tipo]}): ${d.pixPagador.exibicao}${titular}`);
  }
  linhas.push('');
  for (const p of [...d.partes].sort((a, b) => b.totalCentavos - a.totalCentavos)) {
    linhas.push(`• ${p.nome}: ${formatarReais(p.totalCentavos)}${p.situacao ? ` (${p.situacao})` : ''}`);
  }
  linhas.push('', 'Saúde! 🍻');
  return linhas.join('\n');
}

/** "• 2× Chopp — R$ 20,00", "• 1/3 Porção de fritas — R$ 12,00". */
export function extratoParte(parte: ParteParaMensagem): string[] {
  const consumo = parte.linhas.filter((l) => l.tipo !== 'desconto' && l.tipo !== 'taxa' && !l.valorExato.ehZero());
  const ordenadas = [...consumo].sort((a, b) => b.valorExato.comparar(a.valorExato));
  const visiveis = ordenadas.slice(0, MAX_LINHAS);
  const linhas = visiveis.map((l) => `• ${descreverLinha(l)} — ${formatarReais(Number(l.valorExato.arredondar()))}`);
  const resto = ordenadas.slice(MAX_LINHAS);
  if (resto.length > 0) {
    const soma = Fracao.somar(resto.map((l) => l.valorExato));
    linhas.push(`• +${resto.length} ${resto.length === 1 ? 'item' : 'itens'} — ${formatarReais(Number(soma.arredondar()))}`);
  }
  if (parte.servicoCentavos !== 0) linhas.push(`• Serviço — ${formatarReais(parte.servicoCentavos)}`);
  if (parte.taxaCentavos) linhas.push(`• Taxa de entrega/embalagem — ${formatarReais(parte.taxaCentavos)}`);
  if (parte.descontoCentavos !== 0) linhas.push(`• Desconto — ${formatarReais(parte.descontoCentavos)}`);
  return linhas;
}

export function descreverLinha(l: Pick<LinhaParte, 'descricao' | 'unidades' | 'dividiuCom'>): string {
  const u = l.unidades;
  if (u.d === 1n) return u.n === 1n ? l.descricao : `${u.n}× ${l.descricao}`;
  return `${fracaoLegivel(u)} ${l.descricao}`;
}

/** 1/3 → "⅓", 7/3 → "2⅓", 5/7 → "5/7". */
export function fracaoLegivel(f: Fracao): string {
  const inteiro = f.piso();
  const resto = f.resto();
  if (resto.ehZero()) return `${inteiro}`;
  const simbolos: Record<string, string> = { '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾', '1/5': '⅕', '1/6': '⅙', '1/8': '⅛' };
  const r = simbolos[resto.toString()] ?? resto.toString();
  return inteiro === 0n ? r : `${inteiro}${simbolos[resto.toString()] ? '' : ' '}${r}`;
}

function instrucoes(p: InstrucaoPagamento, valor: Centavos): string[] {
  switch (p.tipo) {
    case 'mercadopago':
      return [`Paga pelo Pix nesse link (confirma sozinho ✅): ${p.linkPagamento}`];
    case 'chave':
      return [`Pix de ${formatarReais(valor)} para ${p.nomeRecebedor}`, `Chave (${p.tipoChave}): ${p.chaveExibicao}`];
    case 'nenhuma':
      return [];
  }
}

export function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? nome;
}

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** "qui, 27/11" no fuso de São Paulo. */
export function dataCurta(iso: string): string {
  const data = new Date(iso);
  const partes = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
  }).formatToParts(data);
  const dia = partes.find((p) => p.type === 'day')?.value ?? '';
  const mes = partes.find((p) => p.type === 'month')?.value ?? '';
  return `${DIAS[diaDaSemana(data)] ?? ''}, ${dia}/${mes}`;
}

function diaDaSemana(data: Date): number {
  const nome = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', weekday: 'short' }).format(data);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(nome);
}
