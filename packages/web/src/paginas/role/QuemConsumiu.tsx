import { definirUnidadesDe, membrosDoAlvo, unidadesDe, unidadesLivres, type Porcao } from '@saideira/nucleo';
import { useState } from 'react';
import type { ItemApi, Membro } from '../../api/tipos';
import { Avatar } from '../../componentes/Avatar';
import { Icone } from '../../componentes/Icone';
import { reais, vibrar } from '../../util/formato';
import { porUnidade } from './ItemCartao';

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
  aoCorrigir,
}: {
  item: ItemApi;
  participantes: string[];
  membros: Map<string, Membro>;
  aoMudar: (porcoes: Porcao[]) => void;
  aoFechar: () => void;
  /** Lapisinho discreto: a IA leu errado? corrige nome, quantidade e valor. */
  aoCorrigir?: () => void;
}) {
  const marcados = pessoasDoItem(item, participantes);
  const todos = participantes.length > 0 && participantes.every((p) => marcados.has(p));
  // "dividir diferente" só faz sentido com mais de uma unidade inteira (2 guaranás, 3 chopes…)
  const podeDiferente = item.quantidade > 1 && Number.isInteger(item.quantidade);
  const [diferente, setDiferente] = useState(() => podeDiferente && porUnidade(item));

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
          <span className="item__emoji" aria-hidden="true">
            {item.emoji}
          </span>
          {item.quantidade !== 1 && <span className="cor-amarelo">{item.quantidade.toLocaleString('pt-BR')}× </span>}
          {item.descricao}
        </span>
        <span className="linha" style={{ gap: 2 }}>
          <span className="dinheiro" style={{ fontSize: '1.25rem' }}>
            {reais(item.totalCentavos)}
          </span>
          {aoCorrigir && (
            <button className="botao-sutil" onClick={aoCorrigir} aria-label="Corrigir item" title="Corrigir item">
              <Icone nome="lapis" tam={16} />
            </button>
          )}
        </span>
      </div>

      {diferente ? (
        <PorUnidade item={item} participantes={participantes} membros={membros} aoMudar={aoMudar} />
      ) : (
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
      )}

      {!diferente && (
        <p className="mini" style={{ margin: 0, textAlign: 'center', minHeight: '1.3em' }}>
          {cada != null && marcados.size > 1 ? `${reais(cada)} pra cada um` : marcados.size === 1 ? 'só pra uma pessoa' : 'toca em quem consumiu'}
        </p>
      )}

      {podeDiferente && (
        <button
          className="botao botao--texto"
          style={{ justifySelf: 'center' }}
          onClick={() => {
            // trocar de jeito começa do zero, pra não misturar as duas contas
            aoMudar([]);
            setDiferente((v) => !v);
          }}
        >
          {diferente ? 'dividir igual' : 'dividir diferente'}
        </button>
      )}

      <button className="botao botao--chope botao--grande" onClick={aoFechar}>
        Pronto
      </button>
    </div>
  );
}

/** Cada um diz quantas unidades foram dele (2 guaranás pro João, 1 pra Maria). */
function PorUnidade({
  item,
  participantes,
  membros,
  aoMudar,
}: {
  item: ItemApi;
  participantes: string[];
  membros: Map<string, Membro>;
  aoMudar: (porcoes: Porcao[]) => void;
}) {
  const base = { ...item, porcoes: item.porcoes };
  const livres = unidadesLivres(base);
  const unitario = item.quantidade > 0 ? Math.round(item.totalCentavos / item.quantidade) : 0;
  return (
    <div className="coluna" style={{ gap: 6 }}>
      {participantes.map((id) => {
        const m = membros.get(id);
        if (!m) return null;
        const u = unidadesDe(base, id);
        return (
          <div key={id} className="linha" style={{ minHeight: 48 }}>
            <Avatar membro={m} tam={34} />
            <span style={{ flex: 1, fontSize: '1.15rem', color: u > 0 ? 'var(--giz)' : 'var(--giz-3)' }}>{m.nome.split(' ')[0]}</span>
            <span className="stepper">
              <button
                aria-label={`Menos pra ${m.nome}`}
                disabled={u <= 0}
                onClick={() => {
                  vibrar();
                  aoMudar(definirUnidadesDe(base, id, u - 1));
                }}
              >
                −
              </button>
              <span>{u}</span>
              <button
                aria-label={`Mais pra ${m.nome}`}
                disabled={livres <= 0}
                onClick={() => {
                  vibrar();
                  aoMudar(definirUnidadesDe(base, id, u + 1));
                }}
              >
                +
              </button>
            </span>
          </div>
        );
      })}
      <p className="mini" style={{ margin: '6px 0 0', textAlign: 'center' }}>
        {livres > 0 ? `falta dono pra ${livres} · ${reais(unitario)} cada` : `tudo certo · ${reais(unitario)} cada`}
      </p>
    </div>
  );
}
