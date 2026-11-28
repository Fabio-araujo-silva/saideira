import type { Centavos } from '../dinheiro/centavos';
import type { IdMembro } from '../divisao/tipos';
import { diasEntre, dividasAbertas } from '../livro/idade';
import { saldoDirecionado, saldosDirecionados } from '../livro/saldos';
import { separarPar, type Lancamento } from '../livro/tipos';

export type StatusCobranca = 'pendente' | 'paga' | 'cancelada' | 'substituida' | 'expirada';

export interface CobrancaAberta {
  id: string;
  devedorId: IdMembro;
  credorId: IdMembro;
  valorCentavos: Centavos;
  criadaEm: string;
}

export interface ConfigCobranca {
  /** Abaixo disso não se gera cobrança: o valor acumula. 0 = sempre cobra. */
  valorMinimoCentavos: Centavos;
  /** Cobra mesmo abaixo do mínimo se a dívida mais antiga tiver N dias. null = nunca. */
  cobrarAposDias: number | null;
}

export const CONFIG_COBRANCA_PADRAO: ConfigCobranca = { valorMinimoCentavos: 1000, cobrarAposDias: 30 };

/** O que eu decido, por devedor, na tela de fechamento. */
export interface DecisaoDevedor {
  devedorId: IdMembro;
  /** `cobrar` gera cobrança agora; `acumular` só avisa e deixa para depois. */
  acao: 'cobrar' | 'acumular';
  /** Se já há cobrança aberta com o mesmo credor: juntar numa só ou manter separadas. */
  juncao: 'juntar' | 'separar';
  /** Abater o que o credor deve ao devedor. */
  compensar: boolean;
}

export interface DividaComOutro {
  credorId: IdMembro;
  valorCentavos: Centavos;
}

export type Motivo =
  | 'abaixo_do_minimo'
  | 'vencido_por_tempo'
  | 'tem_cobranca_aberta'
  | 'credor_tambem_deve'
  | 'deve_para_outros'
  | 'tinha_credito'
  | 'acumulado_de_antes';

/** O que o app mostra para cada devedor antes de eu confirmar. */
export interface PropostaDevedor {
  devedorId: IdMembro;
  credorId: IdMembro;
  /** Parte dele neste rolê (ou 0 numa cobrança avulsa). */
  valorNovoCentavos: Centavos;
  /** Saldo devedor→credor antes deste rolê (negativo = crédito dele). */
  saldoAnteriorCentavos: Centavos;
  /** Soma das cobranças pendentes devedor→credor. */
  emCobrancaAbertaCentavos: Centavos;
  cobrancasAbertas: CobrancaAberta[];
  /** Quanto o credor deve ao devedor (disponível para abater). */
  credorDeveCentavos: Centavos;
  /** Cobranças pendentes na direção contrária (credor → devedor). */
  cobrancasReversas: CobrancaAberta[];
  /** Dívidas do devedor com outras pessoas do grupo (só informativo). */
  outrasDividas: DividaComOutro[];
  idadeDiasDividaMaisAntiga: number | null;
  sugestao: DecisaoDevedor;
  motivos: Motivo[];
}

export interface EntradaPlano {
  credorId: IdMembro;
  /** Parte de cada devedor no rolê sendo fechado (sem o credor e sem quem pagou direto). */
  novasDividas: { devedorId: IdMembro; valorCentavos: Centavos }[];
  /** Livro do grupo ANTES de lançar este rolê. */
  lancamentos: readonly Lancamento[];
  cobrancasAbertas: readonly CobrancaAberta[];
  config: ConfigCobranca;
  agora: Date;
}

/**
 * Monta a proposta de fechamento para cada devedor, com uma sugestão
 * padrão que já resolve o caso comum sem eu tocar em nada:
 * - credor também deve? abate;
 * - já tem cobrança aberta? junta numa só;
 * - deu menos que o mínimo e não está velho? acumula.
 */
export function proporFechamento(entrada: EntradaPlano): PropostaDevedor[] {
  const { credorId, lancamentos, config, agora } = entrada;
  const saldos = saldosDirecionados(lancamentos);

  return entrada.novasDividas
    .filter((d) => d.devedorId !== credorId)
    .map(({ devedorId, valorCentavos }) => {
      const saldoAnterior = saldoDirecionado(lancamentos, devedorId, credorId);
      const reverso = saldoDirecionado(lancamentos, credorId, devedorId);
      const cobrancas = entrada.cobrancasAbertas.filter((c) => c.devedorId === devedorId && c.credorId === credorId);
      const emCobranca = cobrancas.reduce((s, c) => s + c.valorCentavos, 0);
      const reversas = entrada.cobrancasAbertas.filter((c) => c.devedorId === credorId && c.credorId === devedorId);

      const outras: DividaComOutro[] = [];
      for (const [k, v] of saldos) {
        const par = separarPar(k);
        if (par.devedorId === devedorId && par.credorId !== credorId && v > 0) {
          outras.push({ credorId: par.credorId, valorCentavos: v });
        }
      }
      outras.sort((a, b) => b.valorCentavos - a.valorCentavos);

      const idade = idadeComNovaDivida(lancamentos, devedorId, credorId, valorCentavos, agora);
      const motivos: Motivo[] = [];
      if (cobrancas.length > 0) motivos.push('tem_cobranca_aberta');
      if (reverso > 0) motivos.push('credor_tambem_deve');
      if (outras.length > 0) motivos.push('deve_para_outros');
      if (saldoAnterior < 0) motivos.push('tinha_credito');
      if (saldoAnterior > emCobranca) motivos.push('acumulado_de_antes');

      const base: Omit<PropostaDevedor, 'sugestao'> = {
        devedorId,
        credorId,
        valorNovoCentavos: valorCentavos,
        saldoAnteriorCentavos: saldoAnterior,
        emCobrancaAbertaCentavos: emCobranca,
        cobrancasAbertas: cobrancas,
        credorDeveCentavos: Math.max(0, reverso),
        cobrancasReversas: reversas,
        outrasDividas: outras,
        idadeDiasDividaMaisAntiga: idade,
        motivos,
      };

      const rascunho: DecisaoDevedor = {
        devedorId,
        acao: 'cobrar',
        juncao: cobrancas.length > 0 ? 'juntar' : 'separar',
        compensar: reverso > 0,
      };
      const previa = resolverDecisao({ ...base, sugestao: rascunho }, rascunho);
      const vencido = config.cobrarAposDias != null && idade != null && idade >= config.cobrarAposDias;
      if (previa.valorCobrancaCentavos > 0 && previa.valorCobrancaCentavos < config.valorMinimoCentavos) {
        if (vencido) motivos.push('vencido_por_tempo');
        else {
          motivos.push('abaixo_do_minimo');
          rascunho.acao = 'acumular';
        }
      }
      return { ...base, motivos, sugestao: rascunho };
    });
}

export type DesfechoCobranca =
  /** Gera cobrança nova. */
  | 'cobrar'
  /** Não gera nada agora; o valor fica acumulando. */
  | 'acumular'
  /** Saldo zerou (ex.: a compensação cobriu tudo). */
  | 'quitado'
  /** Saldo virou crédito: o credor é que está devendo. */
  | 'credito'
  /** O valor livre já está coberto pelas cobranças abertas. */
  | 'ja_coberto';

export interface ResultadoDecisao {
  desfecho: DesfechoCobranca;
  /** Valor da cobrança nova (0 se nenhuma). */
  valorCobrancaCentavos: Centavos;
  /** Quanto abater do que o credor deve ao devedor (vira 2 lançamentos de compensação). */
  compensacaoCentavos: Centavos;
  /** Cobranças abertas que serão substituídas pela nova. */
  substituirCobrancas: string[];
  /**
   * Cobranças credor → devedor que ficam com valor errado depois de abater:
   * são canceladas, e o que restar dessa dívida volta a acumular no livro.
   */
  cancelarCobrancasReversas: string[];
  /** Quanto o credor ainda deve ao devedor depois do abatimento. */
  reversoRestanteCentavos: Centavos;
  /** Saldo devedor→credor depois de tudo (antes de pagar a nova cobrança). */
  saldoFinalCentavos: Centavos;
  /** Explicação curta para a mensagem/tela. */
  composicao: { rotulo: string; valorCentavos: Centavos }[];
}

/**
 * Aplica uma decisão sobre a proposta e diz exatamente o que acontece.
 * Função pura usada na prévia (a cada toque) e no fechamento de verdade.
 */
export function resolverDecisao(proposta: PropostaDevedor, decisao: DecisaoDevedor): ResultadoDecisao {
  const saldoNovo = proposta.saldoAnteriorCentavos + proposta.valorNovoCentavos;
  const compensacao = decisao.compensar ? Math.max(0, Math.min(proposta.credorDeveCentavos, saldoNovo)) : 0;
  const saldoFinal = saldoNovo - compensacao;

  const composicao: ResultadoDecisao['composicao'] = [];
  if (proposta.valorNovoCentavos !== 0) composicao.push({ rotulo: 'Este rolê', valorCentavos: proposta.valorNovoCentavos });
  if (proposta.saldoAnteriorCentavos > 0) composicao.push({ rotulo: 'Já devia de antes', valorCentavos: proposta.saldoAnteriorCentavos });
  if (proposta.saldoAnteriorCentavos < 0) composicao.push({ rotulo: 'Crédito que tinha', valorCentavos: proposta.saldoAnteriorCentavos });
  if (compensacao > 0) composicao.push({ rotulo: 'Abatido do que te devem', valorCentavos: -compensacao });

  const vazio = (desfecho: DesfechoCobranca): ResultadoDecisao => ({
    desfecho,
    valorCobrancaCentavos: 0,
    compensacaoCentavos: compensacao,
    substituirCobrancas: [],
    cancelarCobrancasReversas: compensacao > 0 ? proposta.cobrancasReversas.map((c) => c.id) : [],
    reversoRestanteCentavos: proposta.credorDeveCentavos - compensacao,
    saldoFinalCentavos: saldoFinal,
    composicao,
  });

  if (saldoFinal < 0) return { ...vazio('credito'), substituirCobrancas: proposta.cobrancasAbertas.map((c) => c.id) };
  if (saldoFinal === 0) return { ...vazio('quitado'), substituirCobrancas: proposta.cobrancasAbertas.map((c) => c.id) };
  if (decisao.acao === 'acumular') return vazio('acumular');

  const abertas = proposta.cobrancasAbertas;
  // Separar só é possível se as cobranças abertas não passam do saldo final
  // (a compensação pode ter "comido" parte do que já estava cobrado).
  const podeSeparar = proposta.emCobrancaAbertaCentavos <= saldoFinal;
  if (decisao.juncao === 'separar' && podeSeparar) {
    const livre = saldoFinal - proposta.emCobrancaAbertaCentavos;
    if (livre === 0) return vazio('ja_coberto');
    return { ...vazio('cobrar'), valorCobrancaCentavos: livre };
  }
  return {
    ...vazio('cobrar'),
    valorCobrancaCentavos: saldoFinal,
    substituirCobrancas: abertas.map((c) => c.id),
  };
}

/** Idade da dívida mais antiga considerando que a nova entra agora. */
function idadeComNovaDivida(
  lancamentos: readonly Lancamento[],
  devedorId: IdMembro,
  credorId: IdMembro,
  valorNovo: Centavos,
  agora: Date,
): number | null {
  const abertas = dividasAbertas(lancamentos, devedorId, credorId);
  if (abertas.length > 0) return diasEntre(new Date(abertas[0]!.criadoEm), agora);
  return valorNovo > 0 ? 0 : null;
}

/**
 * Cobrança avulsa fora de rolê ("cobra o que o João me deve"): mesma
 * lógica, com valor novo zero.
 */
export function proporCobrancaAvulsa(entrada: Omit<EntradaPlano, 'novasDividas'> & { devedorId: IdMembro }): PropostaDevedor {
  const [proposta] = proporFechamento({ ...entrada, novasDividas: [{ devedorId: entrada.devedorId, valorCentavos: 0 }] });
  return proposta!;
}

/**
 * Devedores elegíveis para lembrete/cobrança agora: saldo positivo, sem
 * cobrança aberta cobrindo tudo, e acima do mínimo ou vencidos por tempo.
 */
export function cobrancasDevidas(
  lancamentos: readonly Lancamento[],
  cobrancasAbertas: readonly CobrancaAberta[],
  config: ConfigCobranca,
  agora: Date,
): { devedorId: IdMembro; credorId: IdMembro; valorLivreCentavos: Centavos; vencido: boolean }[] {
  const saida: { devedorId: IdMembro; credorId: IdMembro; valorLivreCentavos: Centavos; vencido: boolean }[] = [];
  for (const [k, saldo] of saldosDirecionados(lancamentos)) {
    if (saldo <= 0) continue;
    const { devedorId, credorId } = separarPar(k);
    const coberto = cobrancasAbertas
      .filter((c) => c.devedorId === devedorId && c.credorId === credorId)
      .reduce((s, c) => s + c.valorCentavos, 0);
    const livre = saldo - coberto;
    if (livre <= 0) continue;
    const abertas = dividasAbertas(lancamentos, devedorId, credorId);
    const idade = abertas.length > 0 ? diasEntre(new Date(abertas[0]!.criadoEm), agora) : null;
    const vencido = config.cobrarAposDias != null && idade != null && idade >= config.cobrarAposDias;
    if (livre >= config.valorMinimoCentavos || vencido) saida.push({ devedorId, credorId, valorLivreCentavos: livre, vencido });
  }
  return saida.sort((a, b) => b.valorLivreCentavos - a.valorLivreCentavos);
}
