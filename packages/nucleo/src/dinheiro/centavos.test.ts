import { describe, expect, it } from 'vitest';
import { centavosParaTextoPix, formatarReais, lerReais } from './centavos';

describe('formatarReais', () => {
  it('formata no padrão brasileiro', () => {
    expect(formatarReais(1234)).toBe('R$ 12,34');
    expect(formatarReais(5)).toBe('R$ 0,05');
    expect(formatarReais(123456789)).toBe('R$ 1.234.567,89');
    expect(formatarReais(-1500)).toBe('-R$ 15,00');
  });

  it('opções sem símbolo e com sinal', () => {
    expect(formatarReais(990, { semSimbolo: true })).toBe('9,90');
    expect(formatarReais(990, { sinal: true })).toBe('+R$ 9,90');
    expect(formatarReais(0, { sinal: true })).toBe('R$ 0,00');
  });
});

describe('lerReais', () => {
  it.each([
    ['12,34', 1234],
    ['R$ 1.234,50', 123450],
    ['12.5', 1250],
    ['12', 1200],
    ['1.234', 123400],
    ['1,234.56', 123456],
    ['-3,00', -300],
    ['(4,50)', -450],
    ['0,999', 100],
    [' R$  7,9 ', 790],
  ])('lê %s como %i centavos', (texto, esperado) => {
    expect(lerReais(texto)).toBe(esperado);
  });

  it('lê números', () => {
    expect(lerReais(12.34)).toBe(1234);
    expect(lerReais(0.1 + 0.2)).toBe(30);
  });

  it('devolve null para lixo', () => {
    expect(lerReais('abc')).toBeNull();
    expect(lerReais('')).toBeNull();
    expect(lerReais('1,2,3')).toBeNull();
  });
});

describe('centavosParaTextoPix', () => {
  it('usa ponto e duas casas', () => {
    expect(centavosParaTextoPix(1234)).toBe('12.34');
    expect(centavosParaTextoPix(100)).toBe('1.00');
  });
});
