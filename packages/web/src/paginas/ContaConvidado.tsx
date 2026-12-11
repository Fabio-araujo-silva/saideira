import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { api, ErroApi } from '../api/cliente';
import { convites, sessoes } from '../api/sessoes';
import type { DivisaoApi, ItemApi, Membro } from '../api/tipos';
import { Avatar } from '../componentes/Avatar';
import { useAvisos } from '../componentes/Avisos';
import { Carregando } from '../componentes/Controles';
import { TecladoSenha } from '../componentes/TecladoSenha';
import { reais, vibrar } from '../util/formato';
import { ItemCartao } from './role/ItemCartao';

interface Conta {
  grupo: string;
  role: { nome: string; local: string | null; data: string; status: 'aberto' | 'fechado' | 'cancelado'; versao: number; podeMarcar: boolean };
  pessoas: { id: string; nome: string; cor: number; emoji: string | null }[];
  itens: Pick<ItemApi, 'id' | 'descricao' | 'emoji' | 'quantidade' | 'totalCentavos' | 'tipo' | 'porcoes'>[];
  divisao: DivisaoApi;
  eu: string | null;
  admin: boolean;
}

/**
 * Quem recebe o link do rolê: digita a senha e vê só a conta daquele
 * rolê. Se o rolê deixar, toca no nome e marca o que consumiu.
 */
export function ContaConvidado() {
  const { codigo = '' } = useParams();
  const cliente = useQueryClient();
  const avisos = useAvisos();
  const [token, setToken] = useState<string | null>(() => convites.token(codigo));
  const [soVer, setSoVer] = useState(false);
  const [tocado, setTocado] = useState<string | null>(null);

  // Sem token do convite, tenta os grupos deste aparelho (quem administra não digita senha).
  const conta = useQuery({
    queryKey: ['convite', codigo, token],
    queryFn: async ({ signal }) => {
      const candidatos = token ? [token] : sessoes.todas().map((s) => s.token);
      for (const t of candidatos) {
        try {
          const r = await api<Conta>('GET', `/api/convite/${codigo}/conta`, { token: t, sinal: signal });
          if (!token) setToken(t);
          return r;
        } catch (e) {
          if (e instanceof ErroApi && e.status === 401) continue;
          throw e;
        }
      }
      if (token) {
        convites.remover(codigo);
        setToken(null);
      }
      return null;
    },
    refetchInterval: (q) => (q.state.data?.role.status === 'aberto' ? 4000 : false),
    retry: false,
  });

  const info = useQuery({
    queryKey: ['convite-info', codigo],
    queryFn: () => api<{ nome: string; grupo: string }>('GET', `/api/convite/${codigo}`),
    enabled: conta.data === null,
    retry: false,
  });

  const entrar = useCallback(
    async (pin: string) => {
      const r = await api<{ token: string }>('POST', `/api/convite/${codigo}`, { corpo: { pin } });
      convites.salvar(codigo, r.token);
      setToken(r.token);
    },
    [codigo],
  );

  const pessoas = useMemo(
    () => new Map((conta.data?.pessoas ?? []).map((p) => [p.id, { ...p, telefone: null } as unknown as Membro])),
    [conta.data?.pessoas],
  );

  const atualizar = (nova: Conta) => cliente.setQueryData(['convite', codigo, token], nova);

  const souEu = async (membroId: string) => {
    try {
      atualizar(await api<Conta>('POST', `/api/convite/${codigo}/eu`, { token, corpo: { membroId } }));
    } catch (e) {
      avisos.erro(e);
    }
  };

  const marcar = async (item: { id: string; tipo: string }) => {
    const d = conta.data;
    if (!d || !d.role.podeMarcar || !d.eu) return;
    // cupom e taxa não se marcam: já vão rateados
    if (item.tipo === 'desconto' || item.tipo === 'taxa') return;
    vibrar();
    setTocado(item.id);
    window.setTimeout(() => setTocado(null), 400);
    try {
      atualizar(await api<Conta>('POST', `/api/convite/${codigo}/marcar`, { token, corpo: { itemId: item.id } }));
    } catch (e) {
      avisos.erro(e);
    }
  };

  if (conta.isLoading) return <Carregando />;
  if (conta.isError || (conta.data === null && info.isError)) {
    return (
      <main className="pagina">
        <div className="vazio">
          <p className="letreiro" style={{ fontSize: '1.6rem' }}>Conta não encontrada</p>
          <p className="discreto">Confere se o link está completo.</p>
        </div>
      </main>
    );
  }
  if (!conta.data) {
    return <TecladoSenha sobre={info.data?.grupo} titulo={info.data?.nome ?? '…'} dica="qual é a senha da conta?" tentar={entrar} />;
  }

  const d = conta.data;
  const minhaParte = d.eu ? d.divisao.partes.find((p) => p.membroId === d.eu) : undefined;
  const precisaDizerQuem = d.role.podeMarcar && !d.eu && !soVer;

  if (precisaDizerQuem) {
    return (
      <main className="pagina" style={{ alignContent: 'start' }}>
        <header style={{ textAlign: 'center', display: 'grid', gap: 6, paddingTop: 24 }}>
          <span className="discreto">{d.role.nome}</span>
          <h1 className="letreiro" style={{ fontSize: '2.3rem' }}>
            Quem é você?
          </h1>
        </header>
        <div className="linha" style={{ flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
          {d.pessoas.map((p) => (
            <button key={p.id} className="chip" style={{ fontSize: '1.2rem', minHeight: 52 }} onClick={() => void souEu(p.id)}>
              <Avatar membro={p} tam={36} />
              {p.nome}
            </button>
          ))}
        </div>
        <button className="botao botao--texto" style={{ justifySelf: 'center' }} onClick={() => setSoVer(true)}>
          só quero ver a conta
        </button>
      </main>
    );
  }

  const fechado = d.role.status !== 'aberto';
  return (
    <main className="pagina" style={{ paddingBottom: 60 }}>
      <header style={{ display: 'grid', gap: 2 }}>
        <span className="cor-amarelo">{d.role.local ?? d.grupo}</span>
        <h1 className="letreiro" style={{ fontSize: '2.2rem' }}>
          {d.role.nome}
        </h1>
      </header>

      {minhaParte && (
        <section style={{ textAlign: 'center', display: 'grid', gap: 2 }}>
          <span className="discreto">sua parte{fechado ? '' : ' até agora'}</span>
          <div className="valor-gigante dinheiro">{reais(minhaParte.totalCentavos)}</div>
        </section>
      )}

      {d.role.podeMarcar && d.eu ? (
        <p className="lousa" style={{ margin: 0 }}>
          Toca no que você consumiu. Tocou errado? Toca de novo.
        </p>
      ) : fechado ? (
        <p className="lousa" style={{ margin: 0 }}>
          Conta fechada. Você recebe o valor e o Pix no WhatsApp.
        </p>
      ) : null}

      <section style={{ display: 'grid' }}>
        {d.itens.map((item) => (
          <ItemCartao
            key={item.id}
            item={{ ...item, valorUnitarioCentavos: null, incideServico: item.tipo === 'consumo', sugeridoPorIa: false, comandaId: null }}
            participantes={d.pessoas.map((p) => p.id)}
            membros={pessoas}
            aoTocar={(i) => void marcar(i)}
            tocado={tocado === item.id}
          />
        ))}
      </section>

      <section className="secao">
        <h2>Quanto deu pra cada um</h2>
        <div className="conta">
          {d.divisao.partes.map((p) => {
            const m = pessoas.get(p.membroId);
            return (
              <div key={p.membroId} className={`conta__linha ${p.membroId === d.eu ? 'cor-amarelo' : ''}`}>
                <span className="linha" style={{ gap: 8 }}>
                  {m && <Avatar membro={m} tam={26} />}
                  {m?.nome}
                </span>
                <span className="conta__pontos" />
                <span className="dinheiro">{reais(p.totalCentavos)}</span>
              </div>
            );
          })}
          {d.divisao.pendenteCentavos > 0 && (
            <div className="conta__linha cor-amarelo">
              <span>ainda sem dono</span>
              <span className="conta__pontos" />
              <span className="dinheiro">{reais(d.divisao.pendenteCentavos)}</span>
            </div>
          )}
          <div className="separador" style={{ margin: '6px 0' }} />
          <div className="conta__linha conta__total">
            <span>total</span>
            <span className="conta__pontos" />
            <span className="dinheiro">{reais(d.divisao.totalContaCentavos)}</span>
          </div>
        </div>
      </section>
    </main>
  );
}
