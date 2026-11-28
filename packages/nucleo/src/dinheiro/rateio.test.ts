import { describe, expect, it } from 'vitest';
import { Fracao } from './fracao';
import { arredondarPorMaioresRestos, ratearIgual, ratearProporcional } from './rateio';

const soma = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);

describe('ratearIgual', () => {
  it('R$ 10,00 entre 3 fecha em 1000 centavos', () => {
    const r = ratearIgual(1000, ['ana', 'bia', 'caio']);
    expect(soma(r)).toBe(1000);
    expect([...r.values()].sort()).toEqual([333, 333, 334]);
  });

  it('o centavo extra vai para o primeiro na ordem de desempate', () => {
    const r = ratearIgual(1000, ['ana', 'bia', 'caio']);
    expect(r.get('ana')).toBe(334);
  });

  it('valor negativo (desconto) também fecha', () => {
    const r = ratearIgual(-1000, ['ana', 'bia', 'caio']);
    expect(soma(r)).toBe(-1000);
  });
});

describe('ratearProporcional', () => {
  it('serviço de 10% proporcional ao consumo', () => {
    const pesos = new Map([
      ['ana', Fracao.de(5000)],
      ['bia', Fracao.de(2500)],
      ['caio', Fracao.de(2500)],
    ]);
    const r = ratearProporcional(1000, pesos);
    expect(r.get('ana')).toBe(500);
    expect(r.get('bia')).toBe(250);
    expect(r.get('caio')).toBe(250);
  });

  it('pesos zerados dividem igual', () => {
    const pesos = new Map([
      ['ana', Fracao.ZERO],
      ['bia', Fracao.ZERO],
    ]);
    expect(ratearProporcional(101, pesos).get('ana')).toBe(51);
  });

  it('nunca perde centavo em muitos cenários aleatórios', () => {
    let semente = 42;
    const aleatorio = () => (semente = (semente * 1103515245 + 12345) % 2 ** 31);
    for (let caso = 0; caso < 500; caso++) {
      const n = 1 + (aleatorio() % 9);
      const pesos = new Map<string, Fracao>();
      for (let i = 0; i < n; i++) pesos.set(`p${i}`, Fracao.de(aleatorio() % 10000, 1 + (aleatorio() % 7)));
      const total = aleatorio() % 100000;
      expect(soma(ratearProporcional(total, pesos))).toBe(total);
    }
  });
});

describe('arredondarPorMaioresRestos', () => {
  it('distribui divergência maior que n em voltas', () => {
    const exatos = new Map([
      ['a', Fracao.de(100)],
      ['b', Fracao.de(100)],
    ]);
    const r = arredondarPorMaioresRestos(exatos, 205);
    expect(soma(r)).toBe(205);
  });

  it('retira quando o alvo é menor', () => {
    const exatos = new Map([
      ['a', Fracao.de(100)],
      ['b', Fracao.de(100)],
    ]);
    const r = arredondarPorMaioresRestos(exatos, 198);
    expect(soma(r)).toBe(198);
  });

  it('sem chaves só aceita total zero', () => {
    expect(arredondarPorMaioresRestos(new Map(), 0).size).toBe(0);
    expect(() => arredondarPorMaioresRestos(new Map(), 1)).toThrow();
  });
});
