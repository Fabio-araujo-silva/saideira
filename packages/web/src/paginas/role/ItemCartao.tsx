import { membrosDoAlvo, modoItem, unidadesDe, unidadesLivres } from '@saideira/nucleo';
import { memo, type ReactNode } from 'react';
import type { ItemApi, Membro } from '../../api/tipos';
import { PilhaAvatares } from '../../componentes/Avatar';
import { reais } from '../../util/formato';

const num = (q: number) => q.toLocaleString('pt-BR');

/** Dividido por unidade: só porções de uma pessoa cada (ex.: João 2, Maria 1). */
export function porUnidade(item: Pick<ItemApi, 'porcoes'>): boolean {
  return item.porcoes.length > 0 && item.porcoes.every((p) => p.alvo.tipo === 'pessoas' && p.alvo.ids.length === 1);
}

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
  dica = false,
  rateio = 'proporcional',
}: {
  item: ItemApi;
  participantes: string[];
  membros: Map<string, Membro>;
  aoTocar: (item: ItemApi) => void;
  tocado: boolean;
  /** Mostra o dedinho ensinando a tocar (só no primeiro item, até aprender). */
  dica?: boolean;
  /** Como o rolê divide cupons e taxas (eles não têm dono). */
  rateio?: 'proporcional' | 'igual';
}) {
  const modo = modoItem(item);
  const ajusteAuto = item.tipo === 'taxa' || (item.tipo === 'desconto' && item.porcoes.length === 0);
  const livres = ajusteAuto ? 0 : unidadesLivres(item);
  const ids = new Set<string>();
  for (const p of item.porcoes) for (const id of membrosDoAlvo(p.alvo, participantes)) ids.add(id);
  const pessoas = [...ids].map((id) => membros.get(id)).filter((m): m is Membro => Boolean(m));

  const classes = ['item'];
  if (livres > 0) classes.push('item--sem-dono');
  if (item.sugeridoPorIa) classes.push('item--sugerido');
  if (item.tipo === 'desconto' || item.tipo === 'taxa') classes.push('item--desconto');
  if (tocado) classes.push('item--tocado');

  let rotulo: ReactNode;
  if (ajusteAuto)
    rotulo = (
      <span className="mini">
        {item.tipo === 'taxa' ? 'taxa' : 'desconto'}, {rateio === 'igual' ? 'dividido igual entre todos' : 'proporcional ao consumo de cada um'}
      </span>
    );
  else if (modo === 'vazio') rotulo = <span className="cor-amarelo" style={{ fontSize: '0.95rem' }}>de quem é?</span>;
  else if (modo === 'comum') rotulo = <span className="mini">todo mundo</span>;
  else if (porUnidade(item))
    rotulo = (
      <span className="mini">
        {pessoas.map((m) => `${m.nome.split(' ')[0]} ${num(unidadesDe(item, m.id))}`).join(' · ')}
        {livres > 0 && <span className="cor-amarelo"> · falta dono pra {num(livres)}</span>}
      </span>
    );
  else if (livres > 0) rotulo = <span className="cor-amarelo" style={{ fontSize: '0.95rem' }}>falta dono pra {num(livres)}</span>;
  else rotulo = <span className="mini">{pessoas.length === 1 ? `só ${pessoas[0]!.nome.split(' ')[0]}` : `dividido por ${pessoas.length}`}</span>;

  return (
    <button className={classes.join(' ')} onClick={() => aoTocar(item)}>
      <span className="item__nome">
        <span className="item__emoji" aria-hidden="true">
          {item.emoji}
        </span>
        {item.quantidade !== 1 && <span className="item__qtd">{num(item.quantidade)}×</span>}
        {item.descricao}
        {item.tipo === 'couvert' && <span className="mini"> (couvert)</span>}
      </span>
      <span className="item__pontos" />
      <span className="item__valor dinheiro">{reais(item.totalCentavos)}</span>
      <span className="item__rodape">
        {pessoas.length > 0 && <PilhaAvatares membros={pessoas} limite={modo === 'comum' ? 12 : 6} espremida={modo === 'comum'} />}
        {rotulo}
        {item.sugeridoPorIa && <span className="etiqueta">palpite</span>}
      </span>
      {dica && (
        <span className="dica-toque" aria-hidden="true">
          <span className="dica-toque__onda" />
          <svg className="dica-toque__dedo" viewBox="0 0 40 48" width="40" height="48" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 26 L14 8 C14 5 18 5 18 8 L18 22 M18 20 C18 17 22 17 22 20 L22 23 M22 21 C22 18 26 18 26 21 L26 24 M26 22.5 C26 20 30 20 30 22.5 L30 32 C30 40 25 45 19 45 C13 45 10 41 8 36 L5 29 C4 26 7.5 24.5 9.5 27 L14 32" />
          </svg>
          <span className="dica-toque__texto">toca pra dizer de quem é</span>
        </span>
      )}
    </button>
  );
});
