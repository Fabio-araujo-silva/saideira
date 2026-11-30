import { secoesDoCardapio, type ItemCardapio } from '@saideira/nucleo';
import { useMemo, useState } from 'react';
import { api } from '../../api/cliente';
import type { Membro } from '../../api/tipos';
import { Avatar } from '../../componentes/Avatar';
import { useAvisos } from '../../componentes/Avisos';
import { Icone } from '../../componentes/Icone';
import { reais, vibrar } from '../../util/formato';
import type { EstadoPedido, RodadaApi } from './tipos';

const normal = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/**
 * Passa o celular: uma tela por pessoa (nome no topo), o cardápio inteiro
 * embaixo, "Pronto" leva pra próxima. As setas pulam ou voltam pra quem
 * quiser. O que cada um escolhe é salvo ao sair da tela dele.
 */
export function RodadaPassaCelular({
  slug,
  roleId,
  rodada,
  cardapio,
  pessoas,
  inicio = 0,
  aoMudar,
  aoSair,
}: {
  slug: string;
  roleId: string;
  rodada: RodadaApi;
  cardapio: ItemCardapio[];
  pessoas: Membro[];
  inicio?: number;
  aoMudar: (estado: EstadoPedido) => void;
  aoSair: () => void;
}) {
  const avisos = useAvisos();
  const [indice, setIndice] = useState(Math.min(inicio, pessoas.length - 1));
  const [escolhas, setEscolhas] = useState<Record<string, Record<string, number>>>(() => structuredClone(rodada.escolhas));
  const [salvos, setSalvos] = useState<Record<string, Record<string, number>>>(() => structuredClone(rodada.escolhas));
  const [busca, setBusca] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const pessoa = pessoas[indice]!;
  const deles = escolhas[pessoa.id] ?? {};
  const total = Object.values(deles).reduce((s, q) => s + q, 0);

  const secoes = useMemo(() => {
    const b = normal(busca.trim());
    return secoesDoCardapio(b ? cardapio.filter((i) => normal(i.nome).includes(b) || normal(i.secao ?? '').includes(b)) : cardapio);
  }, [cardapio, busca]);

  const mudar = (itemId: string, delta: number) => {
    vibrar();
    setEscolhas((e) => {
      const atual = { ...(e[pessoa.id] ?? {}) };
      atual[itemId] = Math.max(0, Math.min(99, (atual[itemId] ?? 0) + delta));
      if (atual[itemId] === 0) delete atual[itemId];
      return { ...e, [pessoa.id]: atual };
    });
  };

  /** Salva a pessoa atual (se mudou) antes de trocar de tela. */
  const salvar = async () => {
    if (JSON.stringify(deles) === JSON.stringify(salvos[pessoa.id] ?? {})) return true;
    setOcupado(true);
    try {
      const r = await api<EstadoPedido>('PUT', `/api/grupos/${slug}/roles/${roleId}/pedido/rodadas/${rodada.id}/pessoas/${pessoa.id}`, {
        slug,
        corpo: { itens: deles },
      });
      setSalvos((s) => ({ ...s, [pessoa.id]: deles }));
      aoMudar(r);
      return true;
    } catch (e) {
      avisos.erro(e);
      return false;
    } finally {
      setOcupado(false);
    }
  };

  const irPara = async (n: number) => {
    if (n < 0 || n >= pessoas.length || !(await salvar())) return;
    setBusca('');
    setIndice(n);
    window.scrollTo({ top: 0 });
  };

  const pronto = async () => {
    if (indice < pessoas.length - 1) return irPara(indice + 1);
    if (await salvar()) aoSair();
  };

  const proximo = pessoas[indice + 1];

  return (
    <div className="passa">
      <header className="passa__topo">
        <button className="botao botao--icone" aria-label="Fechar e voltar" onClick={() => void salvar().then((ok) => ok && aoSair())} disabled={ocupado}>
          <Icone nome="voltar" />
        </button>
        <button className="botao botao--icone" aria-label="Pessoa anterior" onClick={() => void irPara(indice - 1)} disabled={indice === 0 || ocupado}>
          ‹
        </button>
        <div className="passa__quem">
          <Avatar membro={pessoa} tam={40} />
          <div>
            <strong className="letreiro" style={{ fontSize: '1.8rem' }}>
              {pessoa.nome.split(' ')[0]}
            </strong>
            <div className="mini">
              rodada {rodada.numero} · {indice + 1} de {pessoas.length}
            </div>
          </div>
        </div>
        <button className="botao botao--icone" aria-label="Próxima pessoa" onClick={() => void irPara(indice + 1)} disabled={indice === pessoas.length - 1 || ocupado}>
          ›
        </button>
      </header>

      {cardapio.length > 12 && (
        <input className="entrada" placeholder="procurar no cardápio" value={busca} onChange={(e) => setBusca(e.target.value)} style={{ margin: '4px 0 8px' }} />
      )}

      <div className="coluna" style={{ gap: 0, paddingBottom: 120 }}>
        {secoes.map((g) => (
          <div key={g.secao ?? ''}>
            {g.secao && <h3 className="cardapio-secao">{g.secao}</h3>}
            {g.itens.map((i) => {
              const q = deles[i.id] ?? 0;
              return (
                <div key={i.id} className={`cardapio-linha ${q > 0 ? 'cardapio-linha--escolhido' : ''}`}>
                  <button className="cardapio-linha__nome" onClick={() => mudar(i.id, 1)}>
                    <span className="item__emoji" aria-hidden="true">
                      {i.emoji}
                    </span>
                    <span style={{ flex: 1, textAlign: 'left' }}>{i.nome}</span>
                    {i.precoCentavos != null && <span className="dinheiro mini">{reais(i.precoCentavos)}</span>}
                  </button>
                  <span className="stepper">
                    <button aria-label={`Menos ${i.nome}`} disabled={q === 0} onClick={() => mudar(i.id, -1)}>
                      −
                    </button>
                    <span>{q}</span>
                    <button aria-label={`Mais ${i.nome}`} onClick={() => mudar(i.id, 1)}>
                      +
                    </button>
                  </span>
                </div>
              );
            })}
          </div>
        ))}
        {secoes.length === 0 && <p className="mini">Nada com “{busca}” no cardápio.</p>}
      </div>

      <div className="passa__rodape">
        <span className="mini">{total === 0 ? 'nada ainda (dá pra pular)' : `${total} ${total === 1 ? 'item' : 'itens'}`}</span>
        <button className="botao botao--chope botao--grande" style={{ flex: 1 }} onClick={() => void pronto()} disabled={ocupado}>
          {proximo ? (
            <>
              Pronto, vez de {proximo.nome.split(' ')[0]} <Icone nome="seguir" />
            </>
          ) : (
            <>
              Pronto, ver a rodada <Icone nome="seguir" />
            </>
          )}
        </button>
      </div>
    </div>
  );
}

