import { definirUnidadesDe, normalizarPorcoes, tornarComum, unidadesDe, unidadesLivres, type ItemConta, type Porcao } from '@saideira/nucleo';
import { useMemo, useState } from 'react';
import type { ItemApi, Membro } from '../../api/tipos';
import { Avatar } from '../../componentes/Avatar';
import { CampoDinheiro, Segmentado } from '../../componentes/Controles';
import { reais } from '../../util/formato';
import { Icone } from '../../componentes/Icone';

export interface CamposItem {
  descricao: string;
  quantidade: number;
  totalCentavos: number;
  tipo: ItemApi['tipo'];
  porcoes: Porcao[];
}

/**
 * Editor de um item: corrigir o que a IA leu e dividir por unidade
 * ("das 6, 2 foram do João") com stepper, ou o resto entre alguns.
 */
export function ItemEditor({
  item,
  participantes,
  membros,
  aoSalvar,
  aoExcluir,
}: {
  item: ItemApi | null;
  participantes: string[];
  membros: Map<string, Membro>;
  aoSalvar: (campos: CamposItem) => void;
  aoExcluir?: () => void;
}) {
  const [descricao, setDescricao] = useState(item?.descricao ?? '');
  const [quantidade, setQuantidade] = useState(item?.quantidade ?? 1);
  const [total, setTotal] = useState<number | null>(item ? Math.abs(item.totalCentavos) : null);
  const [tipo, setTipo] = useState<ItemApi['tipo']>(item?.tipo ?? 'consumo');
  const [porcoes, setPorcoes] = useState<Porcao[]>(item?.porcoes ?? []);
  const [dividirEntre, setDividirEntre] = useState<string[]>([]);

  const base: ItemConta = useMemo(
    () => ({ id: item?.id ?? 'novo', descricao, quantidade, totalCentavos: total ?? 0, tipo, porcoes }),
    [item?.id, descricao, quantidade, total, tipo, porcoes],
  );
  const livres = unidadesLivres(base);
  const unitario = total != null && quantidade > 0 ? Math.round(total / quantidade) : null;
  const compartilhadas = porcoes.filter((p) => p.alvo.tipo === 'todos' || p.alvo.ids.length > 1);

  const pronto = descricao.trim() && total != null && total > 0 && quantidade > 0;

  return (
    <div className="coluna" style={{ gap: 16 }}>
      <label className="campo">
        <span>O que é</span>
        <input className="entrada" value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Chopp 300 ml" />
      </label>
      <div className="linha" style={{ alignItems: 'end' }}>
        <label className="campo" style={{ width: 110 }}>
          <span>Quantidade</span>
          <input
            className="entrada dinheiro"
            inputMode="decimal"
            value={quantidade}
            onChange={(e) => {
              const q = Number(e.target.value.replace(',', '.'));
              if (Number.isFinite(q) && q >= 0) setQuantidade(q);
            }}
          />
        </label>
        <div style={{ flex: 1 }}>
          <CampoDinheiro rotulo="Valor total da linha" centavos={total} aoMudar={setTotal} />
        </div>
      </div>
      {unitario != null && quantidade > 1 && <p className="mini" style={{ margin: '-8px 0 0' }}>{reais(unitario)} cada</p>}

      <Segmentado
        rotulo="Tipo"
        valor={tipo}
        aoMudar={setTipo}
        opcoes={[
          { valor: 'consumo', rotulo: 'Consumo' },
          { valor: 'couvert', rotulo: 'Couvert' },
          { valor: 'desconto', rotulo: 'Desconto' },
        ]}
      />

      <div className="separador" />

      <div className="linha linha--entre">
        <strong>De quem é</strong>
        <span className="linha" style={{ gap: 6 }}>
          <button className="botao botao--pequeno" onClick={() => setPorcoes(tornarComum({ quantidade }))}>
            <Icone nome="galera" tam={20} /> Todo mundo
          </button>
          <button className="botao botao--pequeno" onClick={() => setPorcoes([])}>
            Limpar
          </button>
        </span>
      </div>

      <div className="coluna" style={{ gap: 8 }}>
        {participantes.map((id) => {
          const m = membros.get(id);
          if (!m) return null;
          const u = unidadesDe(base, id);
          return (
            <div key={id} className="linha">
              <Avatar membro={m} tam={32} />
              <span style={{ flex: 1, fontWeight: 600 }}>{m.nome}</span>
              <span className="stepper" aria-label={`Unidades de ${m.nome}`}>
                <button onClick={() => setPorcoes(definirUnidadesDe(base, id, u - 1))} aria-label="Menos" disabled={u <= 0}>
                  −
                </button>
                <span>{u.toLocaleString('pt-BR')}</span>
                <button onClick={() => setPorcoes(definirUnidadesDe(base, id, u + Math.min(1, livres)))} aria-label="Mais" disabled={livres <= 0}>
                  +
                </button>
              </span>
            </div>
          );
        })}
      </div>

      {compartilhadas.length > 0 && (
        <div className="mini">
          Compartilhado:{' '}
          {compartilhadas
            .map((p) => `${p.quantidade.toLocaleString('pt-BR')} ${p.alvo.tipo === 'todos' ? 'com todo mundo' : `entre ${p.alvo.ids.map((i) => membros.get(i)?.nome.split(' ')[0]).join(', ')}`}`)
            .join(' · ')}
        </div>
      )}

      {livres > 0 && (
        <div className="quadro cartao coluna" style={{ gap: 10 }}>
          <span style={{ fontWeight: 600 }}>
            Dividir o que sobrou ({livres.toLocaleString('pt-BR')}) entre:
          </span>
          <div className="linha" style={{ flexWrap: 'wrap', gap: 6 }}>
            {participantes.map((id) => {
              const m = membros.get(id);
              if (!m) return null;
              const marcado = dividirEntre.includes(id);
              return (
                <button key={id} className="chip" aria-pressed={marcado} onClick={() => setDividirEntre((l) => (marcado ? l.filter((x) => x !== id) : [...l, id]))}>
                  <Avatar membro={m} tam={28} />
                  {m.nome.split(' ')[0]}
                </button>
              );
            })}
          </div>
          <button
            className="botao botao--pequeno"
            disabled={dividirEntre.length === 0}
            onClick={() => {
              const todos = dividirEntre.length === participantes.length;
              setPorcoes(normalizarPorcoes([...porcoes, { quantidade: livres, alvo: todos ? { tipo: 'todos' } : { tipo: 'pessoas', ids: dividirEntre } }]));
              setDividirEntre([]);
            }}
          >
            Dividir
          </button>
        </div>
      )}

      <button
        className="botao botao--chope botao--grande"
        disabled={!pronto}
        onClick={() => aoSalvar({ descricao: descricao.trim(), quantidade, totalCentavos: total ?? 0, tipo, porcoes: normalizarPorcoes(porcoes) })}
      >
        Salvar
      </button>
      {aoExcluir && (
        <button className="botao botao--perigo" onClick={aoExcluir}>
          Tirar da conta
        </button>
      )}
    </div>
  );
}
