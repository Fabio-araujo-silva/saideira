/**
 * Fração racional exata com BigInt.
 *
 * Toda a divisão da conta é feita em frações para que "1/3 da porção" não
 * vire 0,333… e perca centavos no caminho. Só se arredonda no final.
 */
export class Fracao {
  readonly n: bigint;
  readonly d: bigint;

  private constructor(n: bigint, d: bigint) {
    this.n = n;
    this.d = d;
  }

  static readonly ZERO = new Fracao(0n, 1n);
  static readonly UM = new Fracao(1n, 1n);

  static de(numerador: bigint | number, denominador: bigint | number = 1n): Fracao {
    let n = typeof numerador === 'bigint' ? numerador : BigInt(inteiro(numerador));
    let d = typeof denominador === 'bigint' ? denominador : BigInt(inteiro(denominador));
    if (d === 0n) throw new RangeError('Fração com denominador zero');
    if (d < 0n) {
      n = -n;
      d = -d;
    }
    const m = mdc(n < 0n ? -n : n, d);
    return new Fracao(n / m, d / m);
  }

  /**
   * Converte um número decimal (ex.: 1.5 kg, 0.25 de pizza) para fração
   * exata usando sua representação em texto, sem erro de ponto flutuante.
   */
  static deDecimal(valor: number | string): Fracao {
    const texto = typeof valor === 'number' ? numeroParaTexto(valor) : valor.trim().replace(',', '.');
    const casamento = /^(-?)(\d+)(?:\.(\d+))?$/.exec(texto);
    if (!casamento) throw new RangeError(`Número inválido: ${valor}`);
    const [, sinal, inteiros, decimais = ''] = casamento;
    const denominador = 10n ** BigInt(decimais.length);
    const numerador = BigInt(`${inteiros}${decimais}`) * (sinal === '-' ? -1n : 1n);
    return Fracao.de(numerador, denominador);
  }

  mais(outra: Fracao): Fracao {
    return Fracao.de(this.n * outra.d + outra.n * this.d, this.d * outra.d);
  }

  menos(outra: Fracao): Fracao {
    return Fracao.de(this.n * outra.d - outra.n * this.d, this.d * outra.d);
  }

  vezes(outra: Fracao | bigint | number): Fracao {
    const o = outra instanceof Fracao ? outra : Fracao.de(outra);
    return Fracao.de(this.n * o.n, this.d * o.d);
  }

  divididoPor(outra: Fracao | bigint | number): Fracao {
    const o = outra instanceof Fracao ? outra : Fracao.de(outra);
    if (o.n === 0n) throw new RangeError('Divisão por zero');
    return Fracao.de(this.n * o.d, this.d * o.n);
  }

  negativo(): Fracao {
    return Fracao.de(-this.n, this.d);
  }

  comparar(outra: Fracao): -1 | 0 | 1 {
    const a = this.n * outra.d;
    const b = outra.n * this.d;
    return a < b ? -1 : a > b ? 1 : 0;
  }

  igual(outra: Fracao): boolean {
    return this.n === outra.n && this.d === outra.d;
  }

  ehZero(): boolean {
    return this.n === 0n;
  }

  ehNegativa(): boolean {
    return this.n < 0n;
  }

  /** Maior inteiro ≤ fração (piso), correto também para negativos. */
  piso(): bigint {
    const q = this.n / this.d;
    return this.n < 0n && q * this.d !== this.n ? q - 1n : q;
  }

  /** Parte fracionária em [0, 1). */
  resto(): Fracao {
    return this.menos(Fracao.de(this.piso()));
  }

  /** Arredonda para o inteiro mais próximo (meio para cima). */
  arredondar(): bigint {
    return this.mais(Fracao.de(1n, 2n)).piso();
  }

  paraNumero(): number {
    return Number(this.n) / Number(this.d);
  }

  toString(): string {
    return this.d === 1n ? `${this.n}` : `${this.n}/${this.d}`;
  }

  static somar(fracoes: Iterable<Fracao>): Fracao {
    let total = Fracao.ZERO;
    for (const f of fracoes) total = total.mais(f);
    return total;
  }
}

function mdc(a: bigint, b: bigint): bigint {
  while (b !== 0n) [a, b] = [b, a % b];
  return a === 0n ? 1n : a;
}

function inteiro(valor: number): number {
  if (!Number.isSafeInteger(valor)) {
    throw new RangeError(`Esperava inteiro seguro, recebi ${valor}; use Fracao.deDecimal`);
  }
  return valor;
}

function numeroParaTexto(valor: number): string {
  if (!Number.isFinite(valor)) throw new RangeError(`Número inválido: ${valor}`);
  // toString evita notação científica para a faixa que nos interessa
  // (quantidades e preços), mas garantimos para valores muito pequenos.
  const texto = valor.toString();
  if (!texto.includes('e')) return texto;
  return valor.toFixed(12).replace(/0+$/, '').replace(/\.$/, '');
}
