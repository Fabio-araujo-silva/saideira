import type { Centavos } from '../dinheiro/centavos';
import { Fracao } from '../dinheiro/fracao';
import { arredondarPorMaioresRestos, ratearExato } from '../dinheiro/rateio';
import { ehAjuste } from './tipos';
import type {
  Aviso,
  EntradaDivisao,
  IdMembro,
  ItemConta,
  LinhaParte,
  ParteMembro,
  PendenciaItem,
  ResultadoDivisao,
} from './tipos';

interface PorcaoResolvida {
  unidades: Fracao;
  membros: IdMembro[];
}

interface Acumulador {
  consumo: Fracao;
  desconto: Fracao;
  taxa: Fracao;
  servico: Fracao;
  baseServico: Fracao;
  linhas: LinhaParte[];
}

/**
 * Divide a conta de um rolê entre os participantes.
 *
 * Regras (ver docs/regras-de-negocio.md):
 * 1. Cada porção de item é dividida igual entre seus membros.
 * 2. Unidades sem dono ficam pendentes (ou viram comuns, conforme config).
 * 3. Serviço incide nos itens marcados; proporcional à base de cada um por
 *    padrão, ou igual entre todos. Quem não paga serviço tem a parte tirada
 *    da conta.
 * 4. Ajustes (descontos e taxas de entrega/embalagem) não são de ninguém:
 *    vão proporcionais ao consumo (ou iguais, conforme config). Desconto
 *    antigo com porções explícitas ainda respeita as porções.
 * 5. Tudo em frações exatas; arredonda só no fim por maiores restos, então a
 *    soma das partes + pendência = total da conta, centavo por centavo.
 */
export function calcularDivisao(entrada: EntradaDivisao): ResultadoDivisao {
  const participantes = semRepetir(entrada.participantes);
  const noRole = new Set(participantes);
  const { config } = entrada;
  const avisos: Aviso[] = [];
  const pendencias: PendenciaItem[] = [];

  const acc = new Map<IdMembro, Acumulador>(
    participantes.map((id) => [
      id,
      { consumo: Fracao.ZERO, desconto: Fracao.ZERO, taxa: Fracao.ZERO, servico: Fracao.ZERO, baseServico: Fracao.ZERO, linhas: [] },
    ]),
  );

  let totalItens = 0;
  let baseServicoTotal = Fracao.ZERO;
  let basePendente = Fracao.ZERO;
  let pendenteItens = Fracao.ZERO;
  const ajustesSemDono: ItemConta[] = [];

  if (participantes.length === 0) {
    avisos.push({ codigo: 'sem_participantes', mensagem: 'O rolê não tem ninguém. Adicione quem foi.' });
  }

  for (const item of entrada.itens) {
    totalItens += item.totalCentavos;
    const total = Fracao.de(item.totalCentavos);
    const incide = ehAjuste(item.tipo) ? false : (item.incideServico ?? item.tipo === 'consumo');
    if (incide) baseServicoTotal = baseServicoTotal.mais(total);
    if (item.totalCentavos === 0) {
      avisos.push({ codigo: 'item_sem_valor', itemId: item.id, mensagem: `"${item.descricao}" está sem valor.` });
    }

    if (item.tipo === 'taxa' || (item.tipo === 'desconto' && item.porcoes.length === 0)) {
      ajustesSemDono.push(item);
      continue;
    }

    let quantidade = paraFracaoPositiva(item.quantidade);
    if (!quantidade) {
      avisos.push({
        codigo: 'quantidade_invalida',
        itemId: item.id,
        mensagem: `"${item.descricao}" tem quantidade inválida; considerei 1.`,
      });
      quantidade = Fracao.UM;
    }

    const porcoes = resolverPorcoes(item, participantes, noRole, avisos);
    const atribuidas = Fracao.somar(porcoes.map((p) => p.unidades));
    if (atribuidas.comparar(quantidade) > 0) {
      avisos.push({
        codigo: 'porcao_excedente',
        itemId: item.id,
        mensagem: `"${item.descricao}" tem ${fmt(atribuidas)} unidades atribuídas para ${fmt(quantidade)} na comanda; dividi proporcionalmente.`,
      });
    }
    const denominador = atribuidas.comparar(quantidade) > 0 ? atribuidas : quantidade;

    const livres = quantidade.menos(atribuidas);
    if (livres.comparar(Fracao.ZERO) > 0) {
      if (config.sobra === 'todos' && participantes.length > 0) {
        porcoes.push({ unidades: livres, membros: participantes });
      } else {
        const valorLivre = total.vezes(livres).divididoPor(denominador);
        pendencias.push({ itemId: item.id, descricao: item.descricao, unidadesLivres: livres, valorExato: valorLivre });
        pendenteItens = pendenteItens.mais(valorLivre);
        if (incide) basePendente = basePendente.mais(valorLivre);
      }
    }

    for (const porcao of porcoes) {
      const valorPorcao = total.vezes(porcao.unidades).divididoPor(denominador);
      const n = porcao.membros.length;
      const valorCada = valorPorcao.divididoPor(n);
      const unidadesCada = porcao.unidades.divididoPor(n);
      const fracaoCada = porcao.unidades.divididoPor(denominador).divididoPor(n);
      for (const membro of porcao.membros) {
        const a = acc.get(membro)!;
        if (item.tipo === 'desconto') a.desconto = a.desconto.mais(valorCada);
        else a.consumo = a.consumo.mais(valorCada);
        if (incide) a.baseServico = a.baseServico.mais(valorCada);
        adicionarLinha(a.linhas, {
          itemId: item.id,
          descricao: item.descricao,
          tipo: item.tipo,
          unidades: unidadesCada,
          fracaoDoItem: fracaoCada,
          valorExato: valorCada,
          dividiuCom: n,
        });
      }
    }
  }

  // --- Taxa de serviço -----------------------------------------------------
  // Quem está em `semServico` não paga a sua parte, e ela sai da conta: a casa
  // recebe menos serviço e a parte dos outros não muda.
  const servicoCasa = calcularServicoTotal(entrada, baseServicoTotal);
  const semServico = new Set((config.servico.semServico ?? []).filter((id) => noRole.has(id)));
  let servicoPendente = Fracao.ZERO;
  let servicoDispensado = Fracao.ZERO;
  if (servicoCasa !== 0 && participantes.length > 0) {
    const S = Fracao.de(servicoCasa);
    const usarIgual = config.servico.modo === 'igual' || baseServicoTotal.ehZero();
    for (const [id, a] of acc) {
      const parte = usarIgual ? S.divididoPor(participantes.length) : S.vezes(a.baseServico).divididoPor(baseServicoTotal);
      if (semServico.has(id)) servicoDispensado = servicoDispensado.mais(parte);
      else a.servico = a.servico.mais(parte);
    }
    if (!usarIgual) servicoPendente = S.vezes(basePendente).divididoPor(baseServicoTotal);
  } else if (servicoCasa !== 0) {
    servicoPendente = Fracao.de(servicoCasa);
  }
  const servicoDispensadoCentavos = Number(servicoDispensado.arredondar());
  const servicoTotal = servicoCasa - servicoDispensadoCentavos;

  // --- Ajustes (descontos e taxas): proporcionais ao consumo ou iguais --------
  for (const item of ajustesSemDono) {
    if (participantes.length === 0) {
      pendenteItens = pendenteItens.mais(Fracao.de(item.totalCentavos));
      continue;
    }
    const pesos = new Map<IdMembro, Fracao>(
      participantes.map((id) => {
        const consumo = acc.get(id)!.consumo;
        const modo = item.tipo === 'taxa' ? (config.taxas ?? 'proporcional') : config.descontos;
        const peso = modo === 'igual' ? Fracao.UM : consumo.ehNegativa() ? Fracao.ZERO : consumo;
        return [id, peso];
      }),
    );
    const partes = ratearExato(item.totalCentavos, pesos);
    for (const [id, valor] of partes) {
      if (valor.ehZero()) continue;
      const a = acc.get(id)!;
      if (item.tipo === 'taxa') a.taxa = a.taxa.mais(valor);
      else a.desconto = a.desconto.mais(valor);
      adicionarLinha(a.linhas, {
        itemId: item.id,
        descricao: item.descricao,
        tipo: item.tipo,
        unidades: Fracao.ZERO,
        fracaoDoItem: valor.divididoPor(item.totalCentavos === 0 ? 1 : item.totalCentavos),
        valorExato: valor,
        dividiuCom: participantes.length,
      });
    }
  }

  // --- Arredondamento final --------------------------------------------------
  const totalConta = totalItens + servicoTotal;
  const pendenteExato = pendenteItens.mais(servicoPendente);
  const pendenteCentavos = Number(pendenteExato.arredondar());
  const alvoDistribuido = totalConta - pendenteCentavos;

  const totaisExatos = new Map<IdMembro, Fracao>();
  const servicosExatos = new Map<IdMembro, Fracao>();
  const descontosExatos = new Map<IdMembro, Fracao>();
  const taxasExatas = new Map<IdMembro, Fracao>();
  for (const [id, a] of acc) {
    totaisExatos.set(id, a.consumo.mais(a.servico).mais(a.desconto).mais(a.taxa));
    servicosExatos.set(id, a.servico);
    descontosExatos.set(id, a.desconto);
    taxasExatas.set(id, a.taxa);
  }

  const totais =
    participantes.length > 0 ? arredondarPorMaioresRestos(totaisExatos, alvoDistribuido, participantes) : new Map();
  const servicos = arredondarComponente(servicosExatos, participantes);
  const descontos = arredondarComponente(descontosExatos, participantes);
  const taxas = arredondarComponente(taxasExatas, participantes);

  const partes: ParteMembro[] = participantes.map((id) => {
    const a = acc.get(id)!;
    const total = totais.get(id) ?? 0;
    const servico = servicos.get(id) ?? 0;
    const desconto = descontos.get(id) ?? 0;
    const taxa = taxas.get(id) ?? 0;
    return {
      membroId: id,
      linhas: a.linhas,
      consumoCentavos: total - servico - desconto - taxa,
      servicoCentavos: servico,
      descontoCentavos: desconto,
      taxaCentavos: taxa,
      totalCentavos: total,
      totalExato: totaisExatos.get(id)!,
    };
  });

  return {
    partes,
    totalContaCentavos: totalConta,
    totalDistribuidoCentavos: participantes.length > 0 ? alvoDistribuido : 0,
    servicoTotalCentavos: servicoTotal,
    servicoDispensadoCentavos,
    pendenteCentavos: participantes.length > 0 ? pendenteCentavos : totalConta,
    pendencias,
    avisos,
    fechado: participantes.length > 0 && pendencias.length === 0 && pendenteCentavos === 0,
  };
}

/** Quanto a casa cobra de serviço, em centavos. */
export function calcularServicoTotal(entrada: EntradaDivisao, baseServico?: Fracao): Centavos {
  const { servico } = entrada.config;
  if (servico.modo === 'nenhum') return 0;
  if (servico.valorFixoCentavos != null) return servico.valorFixoCentavos;
  const base =
    baseServico ??
    Fracao.somar(
      entrada.itens
        .filter((i) => i.incideServico ?? i.tipo === 'consumo')
        .map((i) => Fracao.de(i.totalCentavos)),
    );
  if (base.ehNegativa()) return 0;
  return Number(base.vezes(Fracao.deDecimal(servico.percentual)).divididoPor(100).arredondar());
}

function resolverPorcoes(
  item: ItemConta,
  participantes: IdMembro[],
  noRole: Set<IdMembro>,
  avisos: Aviso[],
): PorcaoResolvida[] {
  const resolvidas: PorcaoResolvida[] = [];
  for (const porcao of item.porcoes) {
    const unidades = paraFracaoPositiva(porcao.quantidade);
    if (!unidades) continue;
    let membros: IdMembro[];
    if (porcao.alvo.tipo === 'todos') {
      membros = participantes;
    } else {
      const pedidos = semRepetir(porcao.alvo.ids);
      membros = pedidos.filter((id) => noRole.has(id));
      if (membros.length < pedidos.length) {
        avisos.push({
          codigo: 'pessoa_fora_do_role',
          itemId: item.id,
          mensagem: `"${item.descricao}" estava com alguém que saiu do rolê; a parte dela voltou para o item.`,
        });
      }
    }
    if (membros.length === 0) continue;
    resolvidas.push({ unidades, membros });
  }
  return resolvidas;
}

/** Junta linhas do mesmo item (ex.: duas porções da mesma cerveja). */
function adicionarLinha(linhas: LinhaParte[], nova: LinhaParte) {
  const existente = linhas.find((l) => l.itemId === nova.itemId);
  if (!existente) {
    linhas.push(nova);
    return;
  }
  const i = linhas.indexOf(existente);
  linhas[i] = {
    ...existente,
    unidades: existente.unidades.mais(nova.unidades),
    fracaoDoItem: existente.fracaoDoItem.mais(nova.fracaoDoItem),
    valorExato: existente.valorExato.mais(nova.valorExato),
    dividiuCom: existente.dividiuCom === nova.dividiuCom ? existente.dividiuCom : 0,
  };
}

function arredondarComponente(exatos: Map<IdMembro, Fracao>, ordem: IdMembro[]): Map<IdMembro, Centavos> {
  if (exatos.size === 0) return new Map();
  const alvo = Number(Fracao.somar(exatos.values()).arredondar());
  return arredondarPorMaioresRestos(exatos, alvo, ordem);
}

function paraFracaoPositiva(valor: number): Fracao | null {
  if (!Number.isFinite(valor) || valor <= 0) return null;
  return Fracao.deDecimal(valor);
}

function semRepetir<T>(lista: readonly T[]): T[] {
  return [...new Set(lista)];
}

function fmt(f: Fracao): string {
  const n = f.paraNumero();
  return Number.isInteger(n) ? `${n}` : n.toFixed(2).replace('.', ',');
}
