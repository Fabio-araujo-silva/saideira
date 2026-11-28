import type { Centavos } from './centavos';
import { Fracao } from './fracao';

/**
 * Arredonda um conjunto de valores exatos (frações de centavo) para centavos
 * inteiros garantindo que a soma bata com `totalAlvo`.
 *
 * Método dos maiores restos (Hamilton): todo mundo recebe o piso do seu valor
 * e os centavos que sobram vão, um a um, para quem tinha a maior parte
 * fracionária. Empates são resolvidos pela ordem de `desempate` (menor índice
 * primeiro) — assim o resultado é determinístico.
 */
export function arredondarPorMaioresRestos<K extends string>(
  exatos: ReadonlyMap<K, Fracao>,
  totalAlvo: Centavos,
  desempate: readonly K[] = [...exatos.keys()],
): Map<K, Centavos> {
  const chaves = [...exatos.keys()];
  const resultado = new Map<K, Centavos>();
  if (chaves.length === 0) {
    if (totalAlvo !== 0) throw new RangeError('Não há entre quem ratear um total diferente de zero');
    return resultado;
  }

  let somaPisos = 0n;
  for (const k of chaves) {
    const piso = exatos.get(k)!.piso();
    resultado.set(k, Number(piso));
    somaPisos += piso;
  }

  let sobra = BigInt(totalAlvo) - somaPisos;
  const ordem = new Map(desempate.map((k, i) => [k, i] as const));
  const porResto = [...chaves].sort((a, b) => {
    const c = exatos.get(b)!.resto().comparar(exatos.get(a)!.resto());
    if (c !== 0) return c;
    return (ordem.get(a) ?? Number.MAX_SAFE_INTEGER) - (ordem.get(b) ?? Number.MAX_SAFE_INTEGER);
  });

  // Normalmente 0 ≤ sobra < n. Se o alvo diverge mais que isso (ex.: total
  // impresso diferente da soma), distribui em voltas — ou retira, se negativa.
  let i = 0;
  while (sobra > 0n) {
    const k = porResto[i % porResto.length]!;
    resultado.set(k, resultado.get(k)! + 1);
    sobra -= 1n;
    i++;
  }
  i = 0;
  while (sobra < 0n) {
    const k = porResto[porResto.length - 1 - (i % porResto.length)]!;
    resultado.set(k, resultado.get(k)! - 1);
    sobra += 1n;
    i++;
  }
  return resultado;
}

/**
 * Divide um valor em centavos proporcionalmente a pesos (frações ou números).
 * Pesos todos zero ⇒ divide igual. Soma do resultado = `total`, sempre.
 */
export function ratearProporcional<K extends string>(
  total: Centavos,
  pesos: ReadonlyMap<K, Fracao>,
  desempate?: readonly K[],
): Map<K, Centavos> {
  return arredondarPorMaioresRestos(ratearExato(total, pesos), total, desempate);
}

/** Mesma ideia, mas devolve as frações exatas (sem arredondar). */
export function ratearExato<K extends string>(total: Centavos | Fracao, pesos: ReadonlyMap<K, Fracao>): Map<K, Fracao> {
  const t = total instanceof Fracao ? total : Fracao.de(total);
  const soma = Fracao.somar(pesos.values());
  const exatos = new Map<K, Fracao>();
  if (pesos.size === 0) return exatos;
  if (soma.ehZero()) {
    const parte = t.divididoPor(pesos.size);
    for (const k of pesos.keys()) exatos.set(k, parte);
    return exatos;
  }
  for (const [k, p] of pesos) exatos.set(k, t.vezes(p).divididoPor(soma));
  return exatos;
}

/** Divide igual entre as chaves. */
export function ratearIgual<K extends string>(total: Centavos, chaves: readonly K[]): Map<K, Centavos> {
  const pesos = new Map<K, Fracao>(chaves.map((k) => [k, Fracao.UM]));
  return ratearProporcional(total, pesos, chaves);
}
