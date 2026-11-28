import type { Centavos } from '../dinheiro/centavos';
import type { ItemConta } from '../divisao/tipos';

export interface ImpressoComanda {
  subtotalCentavos?: Centavos | null;
  servicoCentavos?: Centavos | null;
  totalCentavos?: Centavos | null;
}

export type ProblemaComanda =
  | { codigo: 'linha_inconsistente'; itemId: string; esperadoCentavos: Centavos; lidoCentavos: Centavos }
  | { codigo: 'subtotal_diverge'; somaItensCentavos: Centavos; impressoCentavos: Centavos }
  | { codigo: 'total_diverge'; calculadoCentavos: Centavos; impressoCentavos: Centavos }
  | { codigo: 'servico_atipico'; percentual: number };

export interface ItemLido extends Pick<ItemConta, 'id' | 'quantidade' | 'totalCentavos'> {
  valorUnitarioCentavos?: Centavos | null;
}

/**
 * Confere o que a IA leu contra o que está impresso na comanda. Diferença
 * de até `toleranciaCentavos` é arredondamento da casa e passa batido.
 * Não corrige nada sozinha: só aponta, para a tela mostrar "confere aí".
 */
export function conferirComanda(
  itens: ItemLido[],
  impresso: ImpressoComanda,
  servicoCalculadoCentavos: Centavos,
  toleranciaCentavos = 2,
): ProblemaComanda[] {
  const problemas: ProblemaComanda[] = [];

  for (const item of itens) {
    if (item.valorUnitarioCentavos == null) continue;
    const esperado = Math.round(item.valorUnitarioCentavos * item.quantidade);
    if (Math.abs(esperado - item.totalCentavos) > toleranciaCentavos) {
      problemas.push({ codigo: 'linha_inconsistente', itemId: item.id, esperadoCentavos: esperado, lidoCentavos: item.totalCentavos });
    }
  }

  const soma = itens.reduce((s, i) => s + i.totalCentavos, 0);
  if (impresso.subtotalCentavos != null && Math.abs(soma - impresso.subtotalCentavos) > toleranciaCentavos) {
    problemas.push({ codigo: 'subtotal_diverge', somaItensCentavos: soma, impressoCentavos: impresso.subtotalCentavos });
  }

  const calculado = soma + servicoCalculadoCentavos;
  if (impresso.totalCentavos != null && Math.abs(calculado - impresso.totalCentavos) > toleranciaCentavos) {
    problemas.push({ codigo: 'total_diverge', calculadoCentavos: calculado, impressoCentavos: impresso.totalCentavos });
  }

  if (impresso.servicoCentavos != null && soma > 0) {
    const percentual = Math.round((impresso.servicoCentavos / soma) * 1000) / 10;
    if (percentual > 0 && (percentual < 5 || percentual > 20)) problemas.push({ codigo: 'servico_atipico', percentual });
  }
  return problemas;
}
