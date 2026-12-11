import { emojiDoItem, lerReais } from '@saideira/nucleo';
import { useState } from 'react';
import type { ItemApi } from '../../api/tipos';
import { Segmentado } from '../../componentes/Controles';
import { reais } from '../../util/formato';

export interface CorpoItem {
  descricao: string;
  quantidade: number;
  totalCentavos: number;
  tipo: ItemApi['tipo'];
}

type Natureza = 'item' | 'desconto' | 'taxa';
export type Rateio = 'proporcional' | 'igual';

/**
 * Corrigir o que a IA leu (ou pôr o item que faltou): nome, quantidade e
 * valor da linha. Fica escondido atrás de um lapisinho na ficha do item.
 * Cupom/desconto e taxa (entrega, embalagem) não têm dono: dá pra editar e
 * escolher como dividir (proporcional ao consumo ou igual), mais nada.
 */
export function EditarItem({
  item,
  aoSalvar,
  aoApagar,
  aoCancelar,
  rateio,
}: {
  /** Sem item = item novo (o que faltou na comanda). */
  item?: ItemApi;
  aoSalvar: (corpo: CorpoItem) => Promise<void>;
  aoApagar?: () => Promise<void>;
  aoCancelar: () => void;
  /** Como o rolê divide descontos e taxas (e como mudar). */
  rateio?: { descontos: Rateio; taxas: Rateio; aoMudar: (tipo: 'descontos' | 'taxas', modo: Rateio) => void };
}) {
  const [natureza, setNatureza] = useState<Natureza>(item?.tipo === 'desconto' ? 'desconto' : item?.tipo === 'taxa' ? 'taxa' : 'item');
  const tipo: ItemApi['tipo'] = natureza === 'item' ? (item?.tipo === 'couvert' ? 'couvert' : 'consumo') : natureza;
  const ajuste = natureza !== 'item';
  const [descricao, setDescricao] = useState(item?.descricao ?? '');
  const [quantidade, setQuantidade] = useState(item ? item.quantidade.toLocaleString('pt-BR') : '1');
  const [valor, setValor] = useState(item ? reais(Math.abs(item.totalCentavos)).replace('R$', '').trim() : '');
  const [ocupado, setOcupado] = useState(false);

  const qtd = Number(quantidade.replace(',', '.'));
  const centavos = lerReais(valor);
  const valido = descricao.trim().length > 0 && Number.isFinite(qtd) && qtd > 0 && centavos != null && centavos > 0;
  const emoji = descricao.trim() ? emojiDoItem(descricao, tipo) : (item?.emoji ?? '🍽️');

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
      <Segmentado
        rotulo="O que é"
        valor={natureza}
        aoMudar={setNatureza}
        opcoes={[
          { valor: 'item', rotulo: 'Item' },
          { valor: 'desconto', rotulo: 'Cupom / desconto' },
          { valor: 'taxa', rotulo: 'Taxa / entrega' },
        ]}
      />
      {ajuste && (
        <p className="mini" style={{ margin: '-4px 0 0' }}>
          Não é de ninguém: {natureza === 'taxa' ? 'a taxa entra na' : 'o desconto sai da'} conta de todo mundo.
        </p>
      )}
      {ajuste && rateio && (
        <Segmentado
          rotulo="Como dividir"
          valor={natureza === 'taxa' ? rateio.taxas : rateio.descontos}
          aoMudar={(v) => rateio.aoMudar(natureza === 'taxa' ? 'taxas' : 'descontos', v)}
          opcoes={[
            { valor: 'proporcional', rotulo: 'Proporcional ao consumo' },
            { valor: 'igual', rotulo: 'Igual pra todos' },
          ]}
        />
      )}
      <label className="campo">
        <span>{ajuste ? (natureza === 'taxa' ? 'Taxa' : 'Desconto') : 'Item'}</span>
        <span className="linha" style={{ gap: 8, color: 'var(--giz)', fontSize: '1rem' }}>
          <span className="item__emoji" aria-hidden="true">
            {emoji}
          </span>
          <input className="entrada" value={descricao} maxLength={80} onChange={(e) => setDescricao(e.target.value)} autoFocus={!item}  placeholder={natureza === 'taxa' ? 'ex.: Taxa de entrega' : natureza === 'desconto' ? 'ex.: Cupom PRIMEIRA' : 'ex.: Porção de fritas'} style={{ flex: 1 }} />
        </span>
      </label>
      <div className="linha" style={{ gap: 12 }}>
        <label className="campo" style={{ width: 96, display: ajuste ? 'none' : undefined }}>
          <span>Qtd.</span>
          <input className="entrada" inputMode="decimal" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} style={{ textAlign: 'center' }} />
        </label>
        <label className="campo" style={{ flex: 1 }}>
          <span>{ajuste ? 'Valor (R$)' : 'Valor da linha (R$)'}</span>
          <input className="entrada" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" />
        </label>
      </div>
      <p className="mini" style={{ margin: 0, minHeight: '1.3em' }}>
        {valido && qtd > 1 && !ajuste ? `${reais(Math.round(centavos! / qtd))} cada` : ' '}
      </p>
      <button
        className="botao botao--chope botao--grande"
        disabled={!valido || ocupado}
        onClick={() => void executar(() => aoSalvar({ descricao: descricao.trim(), quantidade: ajuste ? 1 : qtd, totalCentavos: centavos!, tipo }))}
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
