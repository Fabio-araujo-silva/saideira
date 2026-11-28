/**
 * Dinheiro sempre trafega como inteiro em centavos (R$ 12,34 → 1234).
 */
export type Centavos = number;

export function ehCentavos(valor: unknown): valor is Centavos {
  return typeof valor === 'number' && Number.isSafeInteger(valor);
}

export function garantirCentavos(valor: number, campo = 'valor'): Centavos {
  if (!ehCentavos(valor)) throw new RangeError(`${campo} precisa ser inteiro em centavos, recebi ${valor}`);
  return valor;
}

/**
 * Formata em reais no padrão brasileiro: 1234 → "R$ 12,34".
 * `semSimbolo` devolve só "12,34" (útil em mensagens compactas).
 */
export function formatarReais(centavos: Centavos, opcoes: { semSimbolo?: boolean; sinal?: boolean } = {}): string {
  const negativo = centavos < 0;
  const abs = Math.abs(centavos);
  const reais = Math.floor(abs / 100);
  const cents = abs % 100;
  const milhar = reais.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const corpo = `${milhar},${cents.toString().padStart(2, '0')}`;
  const prefixoSinal = negativo ? '-' : opcoes.sinal && centavos > 0 ? '+' : '';
  return opcoes.semSimbolo ? `${prefixoSinal}${corpo}` : `${prefixoSinal}R$ ${corpo}`;
}

/**
 * Lê o que uma pessoa digitaria ou o que vem impresso numa comanda:
 * "12,34", "R$ 1.234,50", "12.5", "12", "-3,00".
 * Retorna null se não der para entender.
 */
export function lerReais(texto: string | number): Centavos | null {
  if (typeof texto === 'number') {
    return Number.isFinite(texto) ? Math.round(texto * 100) : null;
  }
  let t = texto.replace(/R\$|\s/gi, '').trim();
  if (!t) return null;
  const negativo = t.startsWith('-') || (t.startsWith('(') && t.endsWith(')'));
  t = t.replace(/^[-(]|\)$/g, '');
  const temVirgula = t.includes(',');
  const temPonto = t.includes('.');
  if (temVirgula && temPonto) {
    // o último separador é o decimal ("1.234,56" ou "1,234.56")
    const decimalEhVirgula = t.lastIndexOf(',') > t.lastIndexOf('.');
    t = decimalEhVirgula ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  } else if (temVirgula) {
    t = t.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  } else if (temPonto) {
    // "1.234" é milhar; "12.5" / "12.50" é decimal
    if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  }
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const [inteiros = '0', decimais = ''] = t.split('.');
  const cents = Number(inteiros) * 100 + Number((decimais + '00').slice(0, 2));
  const terceira = decimais.length > 2 ? Number(decimais[2]) : 0;
  const arredondado = cents + (terceira >= 5 ? 1 : 0);
  return negativo ? -arredondado : arredondado;
}

/** Valor decimal para APIs que pedem número em reais (ex.: Mercado Pago). */
export function centavosParaDecimal(centavos: Centavos): number {
  return Math.round(centavos) / 100;
}

/** "12.34" com ponto — formato exigido pelo BR Code do Pix. */
export function centavosParaTextoPix(centavos: Centavos): string {
  return (centavos / 100).toFixed(2);
}
