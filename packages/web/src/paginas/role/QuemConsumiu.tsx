import { membrosDoAlvo, type Porcao } from '@saideira/nucleo';
import type { ItemApi, Membro } from '../../api/tipos';
import { Avatar } from '../../componentes/Avatar';
import { Icone } from '../../componentes/Icone';
import { reais, vibrar } from '../../util/formato';

/** Quem está no item hoje (expande "todo mundo"). */
export function pessoasDoItem(item: Pick<ItemApi, 'porcoes'>, participantes: string[]): Set<string> {
  const ids = new Set<string>();
  for (const p of item.porcoes) for (const id of membrosDoAlvo(p.alvo, participantes)) ids.add(id);
  return ids;
}

/** Porções do item dividido igual entre essas pessoas (todo mundo vira "todos"). */
export function porcoesPara(item: Pick<ItemApi, 'quantidade'>, ids: Set<string>, participantes: string[]): Porcao[] {
  if (ids.size === 0) return [];
  if (participantes.length > 1 && participantes.every((p) => ids.has(p))) return [{ quantidade: item.quantidade, alvo: { tipo: 'todos' } }];
  return [{ quantidade: item.quantidade, alvo: { tipo: 'pessoas', ids: participantes.filter((p) => ids.has(p)) } }];
}

/**
 * O único jeito de atribuir: tocar no item e marcar quem consumiu.
 * Cada toque já vale (divide igual entre os marcados).
 */
export function QuemConsumiu({
  item,
  participantes,
  membros,
  aoMudar,
  aoFechar,
}: {
  item: ItemApi;
  participantes: string[];
  membros: Map<string, Membro>;
  aoMudar: (porcoes: Porcao[]) => void;
  aoFechar: () => void;
}) {
  const marcados = pessoasDoItem(item, participantes);
  const todos = participantes.length > 0 && participantes.every((p) => marcados.has(p));

  const alternar = (id: string) => {
    vibrar();
    const novo = new Set(marcados);
    if (novo.has(id)) novo.delete(id);
    else novo.add(id);
    aoMudar(porcoesPara(item, novo, participantes));
  };

  const cada = marcados.size > 0 ? Math.round(item.totalCentavos / marcados.size) : null;

  return (
    <div className="coluna" style={{ gap: 18 }}>
      <div className="linha linha--entre" style={{ alignItems: 'baseline' }}>
        <span style={{ fontSize: '1.25rem' }}>
          {item.quantidade !== 1 && <span className="cor-amarelo">{item.quantidade.toLocaleString('pt-BR')}× </span>}
          {item.descricao}
        </span>
        <span className="dinheiro" style={{ fontSize: '1.25rem' }}>
          {reais(item.totalCentavos)}
        </span>
      </div>

      <div className="quem-grade">
        <button
          className="chip chip--grande"
          aria-pressed={todos}
          onClick={() => {
            vibrar();
            aoMudar(todos ? [] : porcoesPara(item, new Set(participantes), participantes));
          }}
        >
          <Icone nome="galera" tam={30} />
          todo mundo
        </button>
        {participantes.map((id) => {
          const m = membros.get(id);
          if (!m) return null;
          return (
            <button key={id} className="chip chip--grande" aria-pressed={marcados.has(id)} onClick={() => alternar(id)}>
              <Avatar membro={m} tam={34} />
              {m.nome.split(' ')[0]}
            </button>
          );
        })}
      </div>

      <p className="mini" style={{ margin: 0, textAlign: 'center', minHeight: '1.3em' }}>
        {cada != null && marcados.size > 1 ? `${reais(cada)} pra cada um` : marcados.size === 1 ? 'só pra uma pessoa' : 'toca em quem consumiu'}
      </p>

      <button className="botao botao--chope botao--grande" onClick={aoFechar}>
        Pronto
      </button>
    </div>
  );
}
