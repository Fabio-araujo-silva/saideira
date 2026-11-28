import { describe, expect, it } from 'vitest';
import {
  definirUnidadesDe,
  modoItem,
  normalizarPorcoes,
  quemEstaNoItem,
  restoParaTodos,
  tirarPessoa,
  tocarComPincel,
  tornarComum,
  unidadesLivres,
} from './edicao';
import type { ItemConta, Porcao } from './tipos';

const galera = ['ana', 'bia', 'caio'];
const it_ = (quantidade: number, porcoes: Porcao[] = []): ItemConta => ({
  id: 'x',
  descricao: 'Chopp',
  quantidade,
  totalCentavos: quantidade * 1000,
  tipo: 'consumo',
  porcoes,
});
const aplicar = (item: ItemConta, porcoes: Porcao[]) => ({ ...item, porcoes });

describe('tocarComPincel', () => {
  it('item vazio vai inteiro para o pincel', () => {
    const p = tocarComPincel(it_(1), ['ana'], galera);
    expect(p).toEqual([{ quantidade: 1, alvo: { tipo: 'pessoas', ids: ['ana'] } }]);
  });

  it('tocar de novo com a mesma pessoa desfaz', () => {
    let item = it_(1);
    item = aplicar(item, tocarComPincel(item, ['ana'], galera));
    item = aplicar(item, tocarComPincel(item, ['ana'], galera));
    expect(modoItem(item)).toBe('vazio');
  });

  it('pessoas diferentes vão entrando na divisão', () => {
    let item = it_(1);
    item = aplicar(item, tocarComPincel(item, ['ana'], galera));
    item = aplicar(item, tocarComPincel(item, ['bia'], galera));
    expect(modoItem(item)).toBe('dividido');
    expect([...quemEstaNoItem(item, galera)]).toEqual(['ana', 'bia']);
  });

  it('quando todo mundo entra, vira comum', () => {
    let item = it_(2);
    for (const id of galera) item = aplicar(item, tocarComPincel(item, [id], galera));
    expect(modoItem(item)).toBe('comum');
  });

  it('tocar em item comum tira a pessoa do comum', () => {
    const item = it_(1, tornarComum(it_(1)));
    const p = tocarComPincel(item, ['caio'], galera);
    expect(p).toEqual([{ quantidade: 1, alvo: { tipo: 'pessoas', ids: ['ana', 'bia'] } }]);
  });

  it('pincel com duas pessoas liga as duas de uma vez', () => {
    const p = tocarComPincel(it_(1), ['ana', 'bia'], galera);
    expect(p[0]!.alvo).toEqual({ tipo: 'pessoas', ids: ['ana', 'bia'] });
  });

  it('em modo unidades, dá uma unidade livre para o pincel', () => {
    const item = it_(4, [{ quantidade: 2, alvo: { tipo: 'pessoas', ids: ['ana'] } }]);
    const p = tocarComPincel(item, ['bia'], galera);
    expect(unidadesLivres(aplicar(item, p))).toBe(1);
  });

  it('em modo unidades sem sobra, desfaz as porções do pincel', () => {
    const item = it_(2, [
      { quantidade: 1, alvo: { tipo: 'pessoas', ids: ['ana'] } },
      { quantidade: 1, alvo: { tipo: 'pessoas', ids: ['bia'] } },
    ]);
    const p = tocarComPincel(item, ['bia'], galera);
    expect(p).toEqual([{ quantidade: 1, alvo: { tipo: 'pessoas', ids: ['ana'] } }]);
  });

  it('pincel vazio não muda nada', () => {
    const item = it_(1);
    expect(tocarComPincel(item, [], galera)).toBe(item.porcoes);
  });
});

describe('definirUnidadesDe', () => {
  it('stepper respeita o máximo disponível', () => {
    const item = it_(3, [{ quantidade: 2, alvo: { tipo: 'todos' } }]);
    const p = definirUnidadesDe(item, 'ana', 5);
    expect(p).toContainEqual({ quantidade: 1, alvo: { tipo: 'pessoas', ids: ['ana'] } });
  });

  it('zero remove as unidades da pessoa', () => {
    const item = it_(3, [{ quantidade: 2, alvo: { tipo: 'pessoas', ids: ['ana'] } }]);
    expect(definirUnidadesDe(item, 'ana', 0)).toEqual([]);
  });
});

describe('restoParaTodos', () => {
  it('completa com comum só o que está livre', () => {
    const item = it_(6, [{ quantidade: 2, alvo: { tipo: 'pessoas', ids: ['ana'] } }]);
    const p = restoParaTodos(item);
    expect(p).toContainEqual({ quantidade: 4, alvo: { tipo: 'todos' } });
    expect(unidadesLivres(aplicar(item, p))).toBe(0);
  });

  it('item vazio vira comum inteiro', () => {
    expect(restoParaTodos(it_(2))).toEqual([{ quantidade: 2, alvo: { tipo: 'todos' } }]);
  });
});

describe('tirarPessoa', () => {
  it('tira de porções compartilhadas e descarta as exclusivas', () => {
    const item = it_(2, [
      { quantidade: 1, alvo: { tipo: 'pessoas', ids: ['ana'] } },
      { quantidade: 1, alvo: { tipo: 'todos' } },
    ]);
    const p = tirarPessoa(item, 'ana', galera);
    expect(p).toEqual([{ quantidade: 1, alvo: { tipo: 'pessoas', ids: ['bia', 'caio'] } }]);
  });
});

describe('normalizarPorcoes', () => {
  it('junta alvos iguais independente da ordem dos ids', () => {
    const p = normalizarPorcoes([
      { quantidade: 1, alvo: { tipo: 'pessoas', ids: ['ana', 'bia'] } },
      { quantidade: 0.5, alvo: { tipo: 'pessoas', ids: ['bia', 'ana'] } },
      { quantidade: 0, alvo: { tipo: 'todos' } },
    ]);
    expect(p).toEqual([{ quantidade: 1.5, alvo: { tipo: 'pessoas', ids: ['ana', 'bia'] } }]);
  });
});
