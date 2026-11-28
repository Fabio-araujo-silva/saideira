import { Fracao, membrosDoAlvo, modoItem, unidadesLivres } from '@saideira/nucleo';
import { memo } from 'react';
import type { ItemApi, Membro } from '../../api/tipos';
import { PilhaAvatares } from '../../componentes/Avatar';
import { reais } from '../../util/formato';

function quantidadeTexto(q: number) {
  return Number.isInteger(q) ? `${q}×` : `${q.toLocaleString('pt-BR')}×`;
}

/**
 * Um item da comanda: nome, valor, quem está nele e quanto ainda está sem
 * dono. `memo` porque a lista re-renderiza a cada toque no pincel.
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
  const livres = item.tipo === 'desconto' && item.porcoes.length === 0 ? 0 : unidadesLivres(item);
  const ids = new Set<string>();
  for (const p of item.porcoes) for (const id of membrosDoAlvo(p.alvo, participantes)) ids.add(id);
  const pessoas = [...ids].map((id) => membros.get(id)).filter((m): m is Membro => Boolean(m));
  const atribuido = item.quantidade > 0 ? Math.min(1, (item.quantidade - livres) / item.quantidade) : 1;

  const classes = ['item', 'vidro', 'vidro--fino'];
  if (livres > 0) classes.push('item--sem-dono');
  if (item.sugeridoPorIa) classes.push('item--sugerido');
  if (item.tipo === 'desconto') classes.push('item--desconto');
  if (tocado) classes.push('item--tocado');

  let rotulo: string;
  if (item.tipo === 'desconto' && item.porcoes.length === 0) rotulo = 'desconto dividido no proporcional';
  else if (modo === 'vazio') rotulo = 'toque pra dizer de quem é';
  else if (modo === 'comum') rotulo = 'comum · todo mundo';
  else if (livres > 0) rotulo = `${Fracao.deDecimal(livres).paraNumero().toLocaleString('pt-BR')} sem dono`;
  else rotulo = pessoas.length === 1 ? `só ${pessoas[0]!.nome.split(' ')[0]}` : `dividido por ${pessoas.length}`;

  return (
    <button className={classes.join(' ')} onClick={() => aoTocar(item)}>
      <span className="item__nome">
        {item.quantidade !== 1 && <span className="item__qtd">{quantidadeTexto(item.quantidade)}</span>}
        {item.descricao}
        {item.tipo === 'couvert' && <span className="etiqueta" style={{ marginLeft: 6 }}>couvert</span>}
      </span>
      <span className="item__valor dinheiro">{reais(item.totalCentavos)}</span>
      <span className="item__rodape">
        {pessoas.length > 0 && modo !== 'comum' && <PilhaAvatares membros={pessoas} />}
        {modo === 'comum' && <span aria-hidden="true">👥</span>}
        <span className="mini" style={{ color: livres > 0 ? 'var(--cerveja)' : undefined }}>
          {item.sugeridoPorIa ? `💡 sugestão · ${rotulo}` : rotulo}
        </span>
        <span className="item__barra" aria-hidden="true">
          <span style={{ transform: `scaleX(${atribuido})` }} />
        </span>
      </span>
    </button>
  );
});
