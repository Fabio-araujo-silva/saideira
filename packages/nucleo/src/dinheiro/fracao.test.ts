import { describe, expect, it } from 'vitest';
import { Fracao } from './fracao';

describe('Fracao', () => {
  it('simplifica na construção', () => {
    const f = Fracao.de(6, 8);
    expect(f.n).toBe(3n);
    expect(f.d).toBe(4n);
  });

  it('normaliza sinal no numerador', () => {
    const f = Fracao.de(1, -3);
    expect(f.n).toBe(-1n);
    expect(f.d).toBe(3n);
  });

  it('recusa denominador zero', () => {
    expect(() => Fracao.de(1, 0)).toThrow(RangeError);
  });

  it('soma 1/3 três vezes e dá exatamente 1', () => {
    const terco = Fracao.de(1, 3);
    expect(terco.mais(terco).mais(terco).igual(Fracao.UM)).toBe(true);
  });

  it('converte decimais sem erro de ponto flutuante', () => {
    expect(Fracao.deDecimal(0.1).mais(Fracao.deDecimal(0.2)).igual(Fracao.deDecimal('0.3'))).toBe(true);
    expect(Fracao.deDecimal('1,5').toString()).toBe('3/2');
    expect(Fracao.deDecimal(-2.25).toString()).toBe('-9/4');
  });

  it('piso e resto funcionam para negativos', () => {
    const f = Fracao.de(-7, 2); // -3.5
    expect(f.piso()).toBe(-4n);
    expect(f.resto().toString()).toBe('1/2');
  });

  it('arredonda meio para cima', () => {
    expect(Fracao.de(5, 2).arredondar()).toBe(3n);
    expect(Fracao.de(7, 3).arredondar()).toBe(2n);
    expect(Fracao.de(-5, 2).arredondar()).toBe(-2n);
  });

  it('compara frações', () => {
    expect(Fracao.de(1, 3).comparar(Fracao.de(1, 2))).toBe(-1);
    expect(Fracao.de(2, 4).comparar(Fracao.de(1, 2))).toBe(0);
    expect(Fracao.de(3, 4).comparar(Fracao.de(1, 2))).toBe(1);
  });

  it('divide e multiplica', () => {
    const f = Fracao.de(10).divididoPor(3).vezes(3);
    expect(f.igual(Fracao.de(10))).toBe(true);
    expect(() => Fracao.UM.divididoPor(0)).toThrow(RangeError);
  });
});
