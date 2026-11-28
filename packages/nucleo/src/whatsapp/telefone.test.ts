import { describe, expect, it } from 'vitest';
import { formatarTelefone, linkWhatsapp, normalizarWhatsapp } from './telefone';

describe('normalizarWhatsapp', () => {
  it.each([
    ['(16) 99123-4567', '5516991234567'],
    ['16991234567', '5516991234567'],
    ['+55 16 99123-4567', '5516991234567'],
    ['5516991234567', '5516991234567'],
    ['016 99123-4567', '5516991234567'],
    ['(11) 3456-7890', '551134567890'],
    ['(11) 8765-4321', '5511987654321'],
    ['+1 415 555 2671', '14155552671'],
  ])('%s → %s', (entrada, esperado) => {
    expect(normalizarWhatsapp(entrada)).toBe(esperado);
  });

  it('rejeita o que não é telefone', () => {
    expect(normalizarWhatsapp('123')).toBeNull();
    expect(normalizarWhatsapp('')).toBeNull();
    expect(normalizarWhatsapp(null)).toBeNull();
  });
});

describe('formatarTelefone', () => {
  it('formata celular e fixo', () => {
    expect(formatarTelefone('5516991234567')).toBe('(16) 99123-4567');
    expect(formatarTelefone('551134567890')).toBe('(11) 3456-7890');
  });
});

describe('linkWhatsapp', () => {
  it('codifica a mensagem', () => {
    expect(linkWhatsapp('5516991234567', 'Oi, R$ 10,00 🍺')).toBe('https://wa.me/5516991234567?text=Oi%2C%20R%24%2010%2C00%20%F0%9F%8D%BA');
  });
  it('sem telefone abre o seletor', () => {
    expect(linkWhatsapp(null, 'oi')).toBe('https://wa.me/?text=oi');
  });
});
