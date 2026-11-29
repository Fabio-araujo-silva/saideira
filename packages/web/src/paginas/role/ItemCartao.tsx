import { membrosDoAlvo, modoItem, unidadesLivres } from '@saideira/nucleo';
import { memo, type ReactNode } from 'react';
import type { ItemApi, Membro } from '../../api/tipos';
import { PilhaAvatares } from '../../componentes/Avatar';
import { reais } from '../../util/formato';

const num = (q: number) => q.toLocaleString('pt-BR');

/**
 * Um item da comanda escrito como no cardápio da lousa:
 * "8× Chopp ............ R$ 79,20", e embaixo de quem é.
 * `memo` porque a lista re-renderiza a cada toque no pincel.
 */
export const ItemCartao = memo(function ItemCartao({
  item,
  participantes,
  membros,
  aoTocar,
  tocado,
}: {
  item: ItemApi;
  participantes: string[];
  membros: Map<string, Membro>;
  aoTocar: (item: ItemApi) => void;
  tocado: boolean;
}) {
  const modo = modoItem(item);
  const descontoAuto = item.tipo === 'desconto' && item.porcoes.length === 0;
  const livres = descontoAuto ? 0 : unidadesLivres(item);
  const ids = new Set<string>();
  for (const p of item.porcoes) for (const id of membrosDoAlvo(p.alvo, participantes)) ids.add(id);
  const pessoas = [...ids].map((id) => membros.get(id)).filter((m): m is Membro => Boolean(m));

  const classes = ['item'];
  if (livres > 0) classes.push('item--sem-dono');
  if (item.sugeridoPorIa) classes.push('item--sugerido');
  if (item.tipo === 'desconto') classes.push('item--desconto');
  if (tocado) classes.push('item--tocado');

  let rotulo: ReactNode;
  if (descontoAuto) rotulo = <span className="mini">desconto, dividido no proporcional</span>;
  else if (modo === 'vazio') rotulo = <span className="cor-amarelo" style={{ fontSize: '0.95rem' }}>de quem é?</span>;
  else if (modo === 'comum') rotulo = <span className="mini">todo mundo</span>;
  else if (livres > 0) rotulo = <span className="cor-amarelo" style={{ fontSize: '0.95rem' }}>falta dono pra {num(livres)}</span>;
  else rotulo = <span className="mini">{pessoas.length === 1 ? `só ${pessoas[0]!.nome.split(' ')[0]}` : `dividido por ${pessoas.length}`}</span>;

  return (
    <button className={classes.join(' ')} onClick={() => aoTocar(item)}>
      <span className="item__nome">
        {item.quantidade !== 1 && <span className="item__qtd">{num(item.quantidade)}×</span>}
        {item.descricao}
        {item.tipo === 'couvert' && <span className="mini"> (couvert)</span>}
      </span>
      <span className="item__pontos" />
      <span className="item__valor dinheiro">{reais(item.totalCentavos)}</span>
      <span className="item__rodape">
        {pessoas.length > 0 && modo !== 'comum' && <PilhaAvatares membros={pessoas} limite={6} />}
        {rotulo}
        {item.sugeridoPorIa && <span className="etiqueta">palpite</span>}
      </span>
    </button>
  );
});
