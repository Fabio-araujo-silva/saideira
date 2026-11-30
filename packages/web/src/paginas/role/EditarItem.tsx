import { emojiDoItem, lerReais } from '@saideira/nucleo';
import { useState } from 'react';
import type { ItemApi } from '../../api/tipos';
import { reais } from '../../util/formato';

export interface CorpoItem {
  descricao: string;
  quantidade: number;
  totalCentavos: number;
}

/**
 * Corrigir o que a IA leu (ou pôr o item que faltou): nome, quantidade e
 * valor da linha. Fica escondido atrás de um lapisinho na ficha do item.
 */
export function EditarItem({
  item,
  aoSalvar,
  aoApagar,
  aoCancelar,
}: {
  /** Sem item = item novo (o que faltou na comanda). */
  item?: ItemApi;
  aoSalvar: (corpo: CorpoItem) => Promise<void>;
  aoApagar?: () => Promise<void>;
  aoCancelar: () => void;
}) {
  const [descricao, setDescricao] = useState(item?.descricao ?? '');
  const [quantidade, setQuantidade] = useState(item ? item.quantidade.toLocaleString('pt-BR') : '1');
  const [valor, setValor] = useState(item ? reais(Math.abs(item.totalCentavos)).replace('R$', '').trim() : '');
  const [ocupado, setOcupado] = useState(false);

  const qtd = Number(quantidade.replace(',', '.'));
  const centavos = lerReais(valor);
  const valido = descricao.trim().length > 0 && Number.isFinite(qtd) && qtd > 0 && centavos != null && centavos > 0;
  const emoji = descricao.trim() ? emojiDoItem(descricao, item?.tipo) : (item?.emoji ?? '🍽️');

  const executar = async (acao: () => Promise<void>) => {
    setOcupado(true);
    try {
      await acao();
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="coluna" style={{ gap: 14 }}>
      <label className="campo">
        <span>Item</span>
        <span className="linha" style={{ gap: 8, color: 'var(--giz)', fontSize: '1rem' }}>
          <span className="item__emoji" aria-hidden="true">
            {emoji}
          </span>
          <input className="entrada" value={descricao} maxLength={80} onChange={(e) => setDescricao(e.target.value)} autoFocus={!item} placeholder="ex.: Porção de fritas" style={{ flex: 1 }} />
        </span>
      </label>
      <div className="linha" style={{ gap: 12 }}>
        <label className="campo" style={{ width: 96 }}>
          <span>Qtd.</span>
          <input className="entrada" inputMode="decimal" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} style={{ textAlign: 'center' }} />
        </label>
        <label className="campo" style={{ flex: 1 }}>
          <span>Valor da linha (R$)</span>
          <input className="entrada" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" />
        </label>
      </div>
      <p className="mini" style={{ margin: 0, minHeight: '1.3em' }}>
        {valido && qtd > 1 ? `${reais(Math.round(centavos! / qtd))} cada` : ' '}
      </p>
      <button
        className="botao botao--chope botao--grande"
        disabled={!valido || ocupado}
        onClick={() => void executar(() => aoSalvar({ descricao: descricao.trim(), quantidade: qtd, totalCentavos: centavos! }))}
      >
        {item ? 'Salvar' : 'Pôr na conta'}
      </button>
      <div className="linha linha--entre">
        <button className="botao botao--texto" onClick={aoCancelar} disabled={ocupado}>
          voltar
        </button>
        {aoApagar && (
          <button
            className="botao botao--texto"
            style={{ color: 'var(--vermelho)' }}
            disabled={ocupado}
            onClick={() => {
              if (window.confirm('Tirar esse item da conta?')) void executar(aoApagar);
            }}
          >
            tirar da conta
          </button>
        )}
      </div>
    </div>
  );
}
