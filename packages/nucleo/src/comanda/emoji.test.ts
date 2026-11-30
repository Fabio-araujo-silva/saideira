import { describe, expect, it } from 'vitest';
import { emojiDoItem, emojiValido } from './emoji';

describe('emojiDoItem', () => {
  it.each([
    ['Água sem gás', '💧'],
    ['Chopp Brahma 300ml', '🍺'],
    ['Heineken long neck', '🍺'],
    ['Caipirinha de limão', '🍹'],
    ['Caipiroska de morango', '🍹'],
    ['Dose de cachaça', '🥃'],
    ['Suco de laranja 500ml', '🧃'],
    ['Refrigerante lata Coca-Cola', '🥤'],
    ['Porção de fritas com cheddar', '🍟'],
    ['Isca de tilápia', '🐟'],
    ['Frango a passarinho', '🍗'],
    ['Espetinho de carne', '🥩'],
    ['Calabresa acebolada', '🥓'],
    ['Porção de torresmo', '🥓'],
    ['Pastel de carne', '🥟'],
    ['X-Salada', '🍔'],
    ['Pudim', '🍰'],
  ])('%s → %s', (descricao, emoji) => {
    expect(emojiDoItem(descricao)).toBe(emoji);
  });

  it('couvert e desconto têm emoji próprio, seja qual for o nome', () => {
    expect(emojiDoItem('Couvert artístico', 'couvert')).toBe('🎵');
    expect(emojiDoItem('Cortesia da casa', 'desconto')).toBe('🏷️');
    expect(emojiDoItem('COUVERT')).toBe('🎵');
  });

  it('não reconhece → prato genérico', () => {
    expect(emojiDoItem('Item 42')).toBe('🍽️');
  });
});

describe('emojiValido', () => {
  it('aceita um emoji só, inclusive os compostos', () => {
    expect(emojiValido('🍺')).toBe('🍺');
    expect(emojiValido(' 🍽️ ')).toBe('🍽️');
    expect(emojiValido('🧑‍🍳')).toBe('🧑‍🍳');
  });

  it('recusa texto, vazio e mais de um emoji', () => {
    expect(emojiValido('cerveja')).toBeNull();
    expect(emojiValido('')).toBeNull();
    expect(emojiValido(null)).toBeNull();
    expect(emojiValido('🍺🍺')).toBeNull();
    expect(emojiValido('a')).toBeNull();
  });
});
