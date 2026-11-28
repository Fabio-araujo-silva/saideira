import { Fracao } from '../dinheiro/fracao';
import type { Alvo, IdMembro, ItemConta, Porcao } from './tipos';

/**
 * Operações de edição de porções — o que acontece quando a pessoa toca num
 * item na tela de atribuir. São funções puras: recebem o item e devolvem as
 * porções novas, então o app aplica otimista e o servidor valida igual.
 *
 * Um item pode estar em quatro "modos" de leitura:
 * - vazio: ninguém assumiu;
 * - comum: uma porção `todos` cobrindo tudo;
 * - dividido: uma porção só, cobrindo tudo, entre algumas pessoas;
 * - unidades: várias porções (ex.: 2 do João, 1 de todos).
 */
export type ModoItem = 'vazio' | 'comum' | 'dividido' | 'unidades';

export function modoItem(item: Pick<ItemConta, 'quantidade' | 'porcoes'>): ModoItem {
  const porcoes = item.porcoes.filter((p) => p.quantidade > 0);
  if (porcoes.length === 0) return 'vazio';
  if (porcoes.length === 1 && cobreTudo(item.quantidade, porcoes[0]!)) {
    return porcoes[0]!.alvo.tipo === 'todos' ? 'comum' : 'dividido';
  }
  return 'unidades';
}

/** Unidades ainda sem dono (nunca negativo). */
export function unidadesLivres(item: Pick<ItemConta, 'quantidade' | 'porcoes'>): number {
  const total = Fracao.deDecimal(item.quantidade);
  const usadas = Fracao.somar(item.porcoes.filter((p) => p.quantidade > 0).map((p) => Fracao.deDecimal(p.quantidade)));
  const livres = total.menos(usadas);
  return livres.ehNegativa() ? 0 : livres.paraNumero();
}

/** Quem tem alguma parte no item (expande `todos` nos participantes). */
export function quemEstaNoItem(item: Pick<ItemConta, 'porcoes'>, participantes: readonly IdMembro[]): Set<IdMembro> {
  const ids = new Set<IdMembro>();
  for (const p of item.porcoes) {
    if (p.quantidade <= 0) continue;
    for (const id of membrosDoAlvo(p.alvo, participantes)) ids.add(id);
  }
  return ids;
}

/** Unidades exclusivas de uma pessoa (porções só dela). */
export function unidadesDe(item: Pick<ItemConta, 'porcoes'>, id: IdMembro): number {
  return item.porcoes
    .filter((p) => p.alvo.tipo === 'pessoas' && p.alvo.ids.length === 1 && p.alvo.ids[0] === id)
    .reduce((s, p) => s + p.quantidade, 0);
}

/**
 * Toque com o "pincel" (uma ou mais pessoas selecionadas) num item.
 *
 * - vazio → o item inteiro vai para as pessoas do pincel;
 * - comum/dividido → liga/desliga as pessoas do pincel na divisão
 *   (se todas já estavam, saem; senão, entram). Comum vira dividido;
 *   se a divisão ficar com todo mundo, volta a ser comum;
 * - unidades → se há unidade livre, dá 1 unidade para o pincel; se não há,
 *   tira as porções exclusivas do pincel (desfaz).
 */
export function tocarComPincel(item: ItemConta, pincel: readonly IdMembro[], participantes: readonly IdMembro[]): Porcao[] {
  const alvoPincel = [...new Set(pincel)];
  if (alvoPincel.length === 0) return item.porcoes;
  const modo = modoItem(item);

  if (modo === 'vazio') {
    return [{ quantidade: item.quantidade, alvo: alvoDe(alvoPincel, participantes) }];
  }

  if (modo === 'comum' || modo === 'dividido') {
    const atuais = membrosDoAlvo(item.porcoes.find((p) => p.quantidade > 0)!.alvo, participantes);
    const todosJaEstao = alvoPincel.every((id) => atuais.includes(id));
    const novos = todosJaEstao
      ? atuais.filter((id) => !alvoPincel.includes(id))
      : [...atuais, ...alvoPincel.filter((id) => !atuais.includes(id))];
    if (novos.length === 0) return [];
    return [{ quantidade: item.quantidade, alvo: alvoDe(novos, participantes) }];
  }

  // modo unidades
  const livres = unidadesLivres(item);
  if (livres > 0) {
    const passo = Math.min(1, livres);
    return normalizarPorcoes([...item.porcoes, { quantidade: passo, alvo: alvoDe(alvoPincel, participantes) }]);
  }
  const chave = chaveAlvo(alvoDe(alvoPincel, participantes));
  const semPincel = item.porcoes.filter((p) => chaveAlvo(p.alvo) !== chave);
  return semPincel.length === item.porcoes.length ? item.porcoes : semPincel;
}

/** O item inteiro vira comum (todos do rolê). */
export function tornarComum(item: Pick<ItemConta, 'quantidade'>): Porcao[] {
  return [{ quantidade: item.quantidade, alvo: { tipo: 'todos' } }];
}

/** O que está livre vira comum; o resto fica como está. */
export function restoParaTodos(item: ItemConta): Porcao[] {
  const livres = unidadesLivres(item);
  if (livres <= 0) return item.porcoes;
  if (item.porcoes.length === 0) return tornarComum(item);
  return normalizarPorcoes([...item.porcoes, { quantidade: livres, alvo: { tipo: 'todos' } }]);
}

/**
 * Define quantas unidades são só de uma pessoa (o stepper do editor).
 * Não deixa passar do total: o máximo é o que ela já tem + o que está livre.
 */
export function definirUnidadesDe(item: ItemConta, id: IdMembro, unidades: number): Porcao[] {
  const atual = unidadesDe(item, id);
  const maximo = atual + unidadesLivres(item);
  const alvo = Math.max(0, Math.min(unidades, maximo));
  const outras = item.porcoes.filter(
    (p) => !(p.alvo.tipo === 'pessoas' && p.alvo.ids.length === 1 && p.alvo.ids[0] === id),
  );
  if (alvo === 0) return outras;
  return normalizarPorcoes([...outras, { quantidade: alvo, alvo: { tipo: 'pessoas', ids: [id] } }]);
}

/** Tira uma pessoa de todas as porções do item (ex.: "não, essa não foi minha"). */
export function tirarPessoa(item: ItemConta, id: IdMembro, participantes: readonly IdMembro[]): Porcao[] {
  const novas: Porcao[] = [];
  for (const p of item.porcoes) {
    const membros = membrosDoAlvo(p.alvo, participantes);
    if (!membros.includes(id)) {
      novas.push(p);
      continue;
    }
    const restantes = membros.filter((m) => m !== id);
    if (restantes.length > 0) novas.push({ quantidade: p.quantidade, alvo: alvoDe(restantes, participantes) });
  }
  return normalizarPorcoes(novas);
}

/**
 * Junta porções com o mesmo alvo e descarta vazias, mantendo a ordem de
 * primeira aparição. Ex.: [1 João, 1 João, 1 todos] → [2 João, 1 todos].
 */
export function normalizarPorcoes(porcoes: readonly Porcao[]): Porcao[] {
  const porChave = new Map<string, Porcao>();
  for (const p of porcoes) {
    if (!(p.quantidade > 0)) continue;
    const alvo: Alvo = p.alvo.tipo === 'todos' ? p.alvo : { tipo: 'pessoas', ids: [...new Set(p.alvo.ids)] };
    if (alvo.tipo === 'pessoas' && alvo.ids.length === 0) continue;
    const chave = chaveAlvo(alvo);
    const existente = porChave.get(chave);
    if (existente) {
      existente.quantidade = Fracao.deDecimal(existente.quantidade).mais(Fracao.deDecimal(p.quantidade)).paraNumero();
    } else {
      porChave.set(chave, { quantidade: p.quantidade, alvo });
    }
  }
  return [...porChave.values()];
}

export function membrosDoAlvo(alvo: Alvo, participantes: readonly IdMembro[]): IdMembro[] {
  if (alvo.tipo === 'todos') return [...participantes];
  return alvo.ids.filter((id) => participantes.includes(id));
}

/**
 * Se a lista cobre todo mundo do rolê, vira `todos`. Consequência
 * intencional: quem chegar depois entra nos itens comuns, como na mesa.
 */
function alvoDe(ids: readonly IdMembro[], participantes: readonly IdMembro[]): Alvo {
  const unicos = [...new Set(ids)];
  const cobreTodos = participantes.length > 1 && participantes.every((p) => unicos.includes(p));
  return cobreTodos ? { tipo: 'todos' } : { tipo: 'pessoas', ids: unicos };
}

function chaveAlvo(alvo: Alvo): string {
  return alvo.tipo === 'todos' ? '*' : [...alvo.ids].sort().join('|');
}

function cobreTudo(quantidade: number, porcao: Porcao): boolean {
  return Fracao.deDecimal(porcao.quantidade).comparar(Fracao.deDecimal(quantidade)) >= 0;
}
