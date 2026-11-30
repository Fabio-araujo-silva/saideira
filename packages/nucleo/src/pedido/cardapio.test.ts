import { describe, expect, it } from 'vitest';
import { aplicarOperacoesCardapio, juntarCardapios, lerLinhaCardapio, pedidoDaRodada, secoesDoCardapio, totalDoPedido, type ItemCardapio } from './cardapio';

const item = (id: string, nome: string, preco: number | null = null, secao: string | null = null): ItemCardapio => ({ id, nome, secao, precoCentavos: preco, emoji: '🍽️' });

describe('lerLinhaCardapio', () => {
  it('seção, item com preço e emoji, item sem preço', () => {
    expect(lerLinhaCardapio('# Esfihas', null)).toEqual({ secao: 'Esfihas' });
    const r = lerLinhaCardapio('Esfiha de carne | 4,90 | 🥟', 'Esfihas');
    expect(r).toMatchObject({ item: { nome: 'Esfiha de carne', secao: 'Esfihas', precoCentavos: 490, emoji: '🥟' } });
    expect(lerLinhaCardapio('- Rodízio de pizza |  |', null)).toMatchObject({ item: { nome: 'Rodízio de pizza', precoCentavos: null, emoji: '🍕' } });
  });

  it('ignora linha vazia ou sem nome', () => {
    expect(lerLinhaCardapio('   ', null)).toBeNull();
    expect(lerLinhaCardapio('|', null)).toBeNull();
    expect(lerLinhaCardapio('#', null)).toBeNull();
  });
});

describe('cardápio', () => {
  it('juntar fotos não repete item (ignora acento e caixa)', () => {
    const r = juntarCardapios([item('a', 'Esfiha de Carne')], [item('b', 'esfiha de carne'), item('c', 'Kibe')]);
    expect(r.map((i) => i.id)).toEqual(['a', 'c']);
  });

  it('adicionar, alterar e remover', () => {
    const r = aplicarOperacoesCardapio(
      [item('a', 'Coca', 700), item('b', 'Kibe', 550)],
      [
        { tipo: 'remover', id: 'b' },
        { tipo: 'alterar', id: 'a', precoCentavos: 800 },
        { tipo: 'adicionar', nome: 'Esfiha de frango', precoCentavos: 650 },
      ],
    );
    expect(r.map((i) => [i.nome, i.precoCentavos])).toEqual([
      ['Coca', 800],
      ['Esfiha de frango', 650],
    ]);
  });

  it('agrupa por seção na ordem do cardápio', () => {
    const s = secoesDoCardapio([item('a', 'Coca', null, 'Bebidas'), item('b', 'Kibe', null, 'Salgados'), item('c', 'Suco', null, 'Bebidas')]);
    expect(s.map((g) => [g.secao, g.itens.map((i) => i.id)])).toEqual([
      ['Bebidas', ['a', 'c']],
      ['Salgados', ['b']],
    ]);
  });
});

describe('pedido da rodada', () => {
  const cardapio = [item('esf', 'Esfiha', 490), item('coca', 'Coca', 700), item('kibe', 'Kibe', 550)];

  it('soma o que cada um pediu, na ordem do cardápio, e guarda de quem é', () => {
    const linhas = pedidoDaRodada(cardapio, { fabio: { kibe: 1, esf: 2 }, ana: { esf: 3, coca: 0 } });
    expect(linhas.map((l) => [l.nome, l.quantidade])).toEqual([
      ['Esfiha', 5],
      ['Kibe', 1],
    ]);
    expect(linhas[0]!.pessoas).toEqual({ fabio: 2, ana: 3 });
    expect(totalDoPedido(linhas)).toBe(5 * 490 + 550);
  });

  it('sem preço (rodízio) não tem total', () => {
    expect(totalDoPedido(pedidoDaRodada([item('p', 'Pizza')], { a: { p: 2 } }))).toBeNull();
    expect(totalDoPedido([])).toBeNull();
  });
});
