import { emojiDoItem, lerReais, secoesDoCardapio, type ItemCardapio } from '@saideira/nucleo';
import { useState } from 'react';
import { api } from '../../api/cliente';
import { useAvisos } from '../../componentes/Avisos';
import { Icone } from '../../componentes/Icone';
import { reais } from '../../util/formato';
import { Microfone } from '../role/Microfone';
import type { EstadoPedido } from './tipos';

const semReais = (c: number | null) => (c == null ? '' : reais(c).replace('R$', '').trim());

/**
 * Depois de ler: "quer adicionar ou corrigir algo?". Toca no item pra
 * corrigir, põe item na mão, ou fala ("tira a coca, põe esfiha de frango").
 */
export function RevisarCardapio({
  slug,
  roleId,
  itens,
  novos,
  transcricao,
  comVoz,
  aoMudar,
  aoMaisFotos,
  aoPronto,
}: {
  slug: string;
  roleId: string;
  itens: ItemCardapio[];
  /** Quantos itens a última leitura trouxe (null = só revisando). */
  novos: number | null;
  transcricao: boolean;
  /** Áudio só pra quem criou o rolê. */
  comVoz: boolean;
  aoMudar: (estado: EstadoPedido) => void;
  aoMaisFotos: () => void;
  aoPronto: () => void;
}) {
  const avisos = useAvisos();
  const [editando, setEditando] = useState<string | null>(null);
  const [nome, setNome] = useState('');
  const [preco, setPreco] = useState('');
  const [secao, setSecao] = useState('');
  const [salvando, setSalvando] = useState(false);

  const abrir = (i: ItemCardapio | null) => {
    setEditando(i?.id ?? 'novo');
    setNome(i?.nome ?? '');
    setPreco(semReais(i?.precoCentavos ?? null));
    setSecao(i?.secao ?? itens.at(-1)?.secao ?? '');
  };

  const salvarLista = async (lista: ItemCardapio[]) => {
    setSalvando(true);
    try {
      const r = await api<EstadoPedido>('PUT', `/api/grupos/${slug}/roles/${roleId}/pedido/cardapio`, { slug, corpo: { itens: lista } });
      aoMudar(r);
      setEditando(null);
    } catch (e) {
      avisos.erro(e);
    } finally {
      setSalvando(false);
    }
  };

  const salvarItem = () => {
    const precoCentavos = preco.trim() ? lerReais(preco) : null;
    const dados = { nome: nome.trim(), secao: secao.trim() || null, precoCentavos };
    if (editando === 'novo') void salvarLista([...itens, { id: '', emoji: emojiDoItem(dados.nome), ...dados }].map(semIdVazio));
    else void salvarLista(itens.map((i) => (i.id === editando ? { ...i, ...dados, emoji: i.nome === dados.nome ? i.emoji : emojiDoItem(dados.nome) } : i)));
  };

  const formulario = (
    <div className="quadro cartao coluna" style={{ gap: 10 }}>
      <input className="entrada" placeholder="nome do item" value={nome} autoFocus onChange={(e) => setNome(e.target.value)} />
      <div className="linha" style={{ gap: 10 }}>
        <input className="entrada" inputMode="decimal" placeholder="preço (opcional)" value={preco} onChange={(e) => setPreco(e.target.value)} style={{ flex: 1 }} />
        <input className="entrada" placeholder="seção" value={secao} onChange={(e) => setSecao(e.target.value)} style={{ flex: 1 }} />
      </div>
      <div className="linha linha--entre">
        <button className="botao botao--texto" onClick={() => setEditando(null)} disabled={salvando}>
          voltar
        </button>
        <span className="linha" style={{ gap: 6 }}>
          {editando !== 'novo' && (
            <button className="botao botao--texto" style={{ color: 'var(--vermelho)' }} disabled={salvando} onClick={() => void salvarLista(itens.filter((i) => i.id !== editando))}>
              tirar
            </button>
          )}
          <button className="botao botao--chope botao--pequeno" disabled={salvando || !nome.trim()} onClick={salvarItem}>
            Salvar
          </button>
        </span>
      </div>
    </div>
  );

  return (
    <section className="coluna" style={{ gap: 16 }}>
      <div className="lousa">
        <p className="giz" style={{ margin: 0, fontSize: '1.2rem' }}>
          {novos != null ? `Li ${novos} ${novos === 1 ? 'item' : 'itens'}.` : `${itens.length} ${itens.length === 1 ? 'item' : 'itens'} no cardápio.`} Quer adicionar ou corrigir algo?
        </p>
        <p className="mini" style={{ margin: '4px 0 0' }}>
          {comVoz ? 'Toca no item pra corrigir, ou fala: “tira a coca, põe esfiha de frango 6,50”.' : 'Toca no item pra corrigir.'}
        </p>
      </div>

      {comVoz && (
      <Microfone
        slug={slug}
        roleId={roleId}
        aoAntes={async () => undefined}
        transcricao={transcricao}
        acao={{
          legenda: 'fala o que mudar ou pôr',
          dica: 'Tô ouvindo! Fala o que pôr, tirar ou corrigir.',
          placeholder: 'tira a coca, põe esfiha de frango 6,50…',
          fazendo: 'mexendo no cardápio (Claude)…',
          enviar: async (texto) => {
            const r = await api<EstadoPedido & { voz: { resumo: string; duvidas: string[]; mudancas: number } }>(
              'POST',
              `/api/grupos/${slug}/roles/${roleId}/pedido/cardapio/voz`,
              { slug, corpo: { texto } },
            );
            aoMudar(r);
            return { feitos: r.voz.mudancas, resumo: r.voz.resumo, duvida: r.voz.duvidas[0] };
          },
        }}
      />
      )}

      {secoesDoCardapio(itens).map((g) => (
        <div key={g.secao ?? ''} className="coluna" style={{ gap: 0 }}>
          {g.secao && <h3 className="cardapio-secao">{g.secao}</h3>}
          {g.itens.map((i) =>
            editando === i.id ? (
              <div key={i.id}>{formulario}</div>
            ) : (
              <button key={i.id} className="cardapio-linha" onClick={() => abrir(i)}>
                <span className="item__emoji" aria-hidden="true">
                  {i.emoji}
                </span>
                <span style={{ flex: 1 }}>{i.nome}</span>
                {i.precoCentavos != null && <span className="dinheiro mini">{reais(i.precoCentavos)}</span>}
                <Icone nome="lapis" tam={14} />
              </button>
            ),
          )}
        </div>
      ))}

      {editando === 'novo' ? (
        formulario
      ) : (
        <div className="linha" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="botao botao--pequeno" onClick={() => abrir(null)}>
            <Icone nome="mais" tam={18} /> item na mão
          </button>
          <button className="botao botao--pequeno" onClick={aoMaisFotos}>
            <Icone nome="camera" tam={18} /> mais fotos
          </button>
        </div>
      )}

      <button className="botao botao--chope botao--grande" onClick={aoPronto} disabled={itens.length === 0}>
        Tá certo <Icone nome="seguir" />
      </button>
    </section>
  );
}

/** Item novo vai sem id: o servidor dá um. */
function semIdVazio(i: ItemCardapio) {
  return i.id ? i : { ...i, id: undefined as unknown as string };
}
