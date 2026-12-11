import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { api } from '../../api/cliente';
import { chaves, useGrupo, useRole } from '../../api/consultas';
import type { Membro, RoleCompleto } from '../../api/tipos';
import { Avatar } from '../../componentes/Avatar';
import { useAvisos } from '../../componentes/Avisos';
import { Carregando, Folha } from '../../componentes/Controles';
import { useEscolherFoto } from '../../componentes/EscolherFoto';
import { Icone } from '../../componentes/Icone';
import { dataHora, vibrar } from '../../util/formato';
import { Microfone } from '../role/Microfone';
import { LeituraCardapio } from './LeituraCardapio';
import { PedidoGarcom, SegurarParaFechar } from './PedidoGarcom';
import { RevisarCardapio } from './RevisarCardapio';
import { RodadaPassaCelular } from './RodadaPassaCelular';
import { chavePedido, type EstadoPedido } from './tipos';

/**
 * Fazer o pedido da mesa (rodízio ou não): foto do cardápio → a IA lê ao
 * vivo → confere → cada um escolhe o seu passando o celular → segura pra
 * fechar a rodada → pedido bonitinho pro garçom. Quantas rodadas quiser.
 */
export function Pedido() {
  const { slug = '', roleId = '' } = useParams();
  const grupo = useGrupo(slug);
  const role = useRole(slug, roleId);
  const cliente = useQueryClient();
  const avisos = useAvisos();
  const pedido = useQuery({
    queryKey: chavePedido(slug, roleId),
    queryFn: () => api<EstadoPedido>('GET', `/api/grupos/${slug}/roles/${roleId}/pedido`, { slug }),
  });
  const [leitura, setLeitura] = useState<{ arquivos: File[]; juntar: boolean } | null>(null);
  // vindo da foto do rolê (a IA viu que era cardápio): já abre conferindo os itens
  const veioDaFoto = (useLocation().state as { revisar?: number } | null)?.revisar;
  const [revisando, setRevisando] = useState<{ novos: number | null } | null>(veioDaFoto != null ? { novos: veioDaFoto } : null);
  const [passando, setPassando] = useState<number | null>(null);
  const [vendo, setVendo] = useState<string | null>(null);
  const [fechando, setFechando] = useState(false);
  const [mexendoMesa, setMexendoMesa] = useState(false);

  const foto = useEscolherFoto((arquivos) => {
    setRevisando(null);
    setLeitura({ arquivos, juntar: Boolean(pedido.data?.cardapio?.length) });
  });
  const membros = useMemo(() => new Map<string, Membro>((grupo.data?.membros ?? []).map((m) => [m.id, m])), [grupo.data?.membros]);
  const guardar = (e: EstadoPedido) => cliente.setQueryData(chavePedido(slug, roleId), e);

  if (!pedido.data || !role.data || !grupo.data) return <Carregando />;
  const { cardapio, rodadas } = pedido.data;
  const r = role.data.role;
  const naMesa = role.data.participantes.map((p) => membros.get(p.membroId)).filter((m): m is Membro => Boolean(m));
  const aberta = rodadas.find((x) => x.status === 'aberta');
  const fechadas = rodadas.filter((x) => x.status === 'fechada').reverse();
  const rodadaVendo = rodadas.find((x) => x.id === vendo);
  const temIa = grupo.data.recursos.leituraComanda;
  // O áudio é de quem criou o rolê (os outros corrigem na mão).
  const souAdmin = !r.criadoPor || r.criadoPor === grupo.data.eu?.id;


  const comecarRodada = async () => {
    try {
      guardar(await api<EstadoPedido>('POST', `/api/grupos/${slug}/roles/${roleId}/pedido/rodadas`, { slug, corpo: {} }));
      setPassando(0);
    } catch (e) {
      avisos.erro(e);
    }
  };

  const fecharRodada = async (id: string) => {
    setFechando(true);
    try {
      guardar(await api<EstadoPedido>('POST', `/api/grupos/${slug}/roles/${roleId}/pedido/rodadas/${id}/fechar`, { slug, corpo: {} }));
      setVendo(id);
    } catch (e) {
      avisos.erro(e);
    } finally {
      setFechando(false);
    }
  };

  const alternarMesa = async (m: Membro) => {
    const esta = role.data.participantes.some((p) => p.membroId === m.id);
    try {
      const novo = esta
        ? await api<RoleCompleto>('DELETE', `/api/grupos/${slug}/roles/${roleId}/participantes/${m.id}`, { slug })
        : await api<RoleCompleto>('POST', `/api/grupos/${slug}/roles/${roleId}/participantes`, { slug, corpo: { membroIds: [m.id] } });
      cliente.setQueryData(chaves.role(slug, roleId), novo);
      vibrar();
    } catch (e) {
      avisos.erro(e);
    }
  };

  // ---- passando o celular: a tela inteira é da pessoa da vez
  if (passando != null && aberta && cardapio) {
    return (
      <RodadaPassaCelular
        slug={slug}
        roleId={roleId}
        rodada={aberta}
        cardapio={cardapio}
        pessoas={naMesa}
        inicio={passando}
        aoMudar={guardar}
        aoSair={() => setPassando(null)}
      />
    );
  }

  return (
    <main className="pagina" style={{ paddingBottom: 140 }}>
      <header className="cabecalho">
        <Link to={`/g/${slug}/r/${roleId}`} className="botao botao--icone" aria-label="Voltar pro rolê">
          <Icone nome="voltar" />
        </Link>
        <h1 className="letreiro">
          <span className="sobre">{r.local ?? r.nome}</span>
          Pedido da mesa
        </h1>
      </header>

      {foto.entradas}

      {leitura ? (
        <LeituraCardapio
          key={leitura.arquivos.map((a) => a.name + a.size).join()}
          slug={slug}
          roleId={roleId}
          arquivos={leitura.arquivos}
          juntar={leitura.juntar}
          aoVoltar={() => setLeitura(null)}
          aoTerminar={(estado, novos) => {
            guardar(estado);
            setLeitura(null);
            setRevisando({ novos });
          }}
        />
      ) : revisando || (cardapio && cardapio.length === 0) ? (
        <RevisarCardapio
          slug={slug}
          roleId={roleId}
          itens={cardapio ?? []}
          novos={revisando?.novos ?? null}
          transcricao={Boolean(grupo.data.recursos.transcricao)}
          comVoz={souAdmin && temIa}
          aoMudar={guardar}
          aoMaisFotos={foto.abrirGaleria}
          aoPronto={() => setRevisando(null)}
        />
      ) : !cardapio ? (
        <section className="coluna" style={{ justifyItems: 'center', textAlign: 'center', gap: 16, padding: '20px 0' }}>
          <Icone nome="cardapio" tam={72} />
          <h2 className="letreiro" style={{ fontSize: '1.9rem' }}>
            Fotografa o cardápio
          </h2>
          <p className="discreto" style={{ margin: 0, maxWidth: 330 }}>
            Pode ser mais de uma foto. A IA monta a lista e cada um escolhe o seu passando o celular. No fim sai o pedido da mesa pro garçom.
          </p>
          <button className="botao botao--chope botao--grande" onClick={foto.tirarFoto} disabled={!temIa}>
            <Icone nome="camera" tam={26} /> Tirar foto do cardápio
          </button>
          <button className="botao botao--texto" onClick={foto.abrirGaleria} disabled={!temIa}>
            ou pega da galeria
          </button>
          {temIa && souAdmin && (
            <Microfone
              slug={slug}
              roleId={roleId}
              aoAntes={async () => undefined}
              transcricao={Boolean(grupo.data.recursos.transcricao)}
              acao={{
                legenda: 'ou fala os itens',
                dica: 'Tô ouvindo! Fala os itens do cardápio (e o preço, se tiver).',
                placeholder: 'esfiha de carne 4,90, kibe 5,50, coca lata 7…',
                fazendo: 'montando o cardápio (Claude)…',
                enviar: async (texto) => {
                  const res = await api<EstadoPedido & { voz: { resumo: string; duvidas: string[]; mudancas: number } }>(
                    'POST',
                    `/api/grupos/${slug}/roles/${roleId}/pedido/cardapio/voz`,
                    { slug, corpo: { texto } },
                  );
                  guardar(res);
                  if (res.voz.mudancas > 0) setRevisando({ novos: res.cardapio?.length ?? 0 });
                  return { feitos: res.voz.mudancas, resumo: res.voz.resumo, duvida: res.voz.duvidas[0] };
                },
              }}
            />
          )}
          <button className="botao botao--texto" onClick={() => setRevisando({ novos: null })}>
            ou monta na mão
          </button>
        </section>
      ) : (
        <>
          <button className="quadro cartao linha" style={{ textAlign: 'left' }} onClick={() => setRevisando({ novos: null })}>
            <Icone nome="cardapio" tam={28} />
            <span style={{ flex: 1 }}>
              <strong>Cardápio</strong>
              <div className="mini">
                {cardapio.length} {cardapio.length === 1 ? 'item' : 'itens'} · toca pra conferir ou corrigir
              </div>
            </span>
            <Icone nome="lapis" tam={18} />
          </button>

          <section className="secao">
            <h2>Na mesa ({naMesa.length})</h2>
            {mexendoMesa ? (
              <div className="linha" style={{ flexWrap: 'wrap', gap: 8 }}>
                {grupo.data.membros
                  .filter((m) => !m.soDoRole || naMesa.some((n) => n.id === m.id))
                  .map((m) => (
                    <button key={m.id} className="chip" aria-pressed={naMesa.some((n) => n.id === m.id)} onClick={() => void alternarMesa(m)}>
                      <Avatar membro={m} tam={28} />
                      {m.nome.split(' ')[0]}
                    </button>
                  ))}
                <button className="botao botao--texto" onClick={() => setMexendoMesa(false)}>
                  pronto
                </button>
              </div>
            ) : (
              <button className="linha" style={{ gap: 6, flexWrap: 'wrap', background: 'none', border: 0, padding: 0, color: 'inherit' }} onClick={() => setMexendoMesa(true)}>
                {naMesa.map((m) => (
                  <span key={m.id} className="linha" style={{ gap: 4 }}>
                    <Avatar membro={m} tam={28} />
                    <span className="mini">{m.nome.split(' ')[0]}</span>
                  </span>
                ))}
                <span className="mini cor-amarelo">· mudar</span>
              </button>
            )}
          </section>

          {aberta ? (
            <section className="quadro cartao coluna" style={{ gap: 12 }}>
              <strong style={{ fontSize: '1.3rem' }}>Rodada {aberta.numero}</strong>
              <div className="coluna" style={{ gap: 4 }}>
                {naMesa.map((m, n) => {
                  const q = Object.values(aberta.escolhas[m.id] ?? {}).reduce((s, x) => s + x, 0);
                  return (
                    <button key={m.id} className="linha" style={{ gap: 8, background: 'none', border: 0, padding: '4px 0', color: 'inherit', textAlign: 'left' }} onClick={() => setPassando(n)}>
                      <Avatar membro={m} tam={28} />
                      <span style={{ flex: 1 }}>{m.nome.split(' ')[0]}</span>
                      <span className={q ? 'cor-amarelo' : 'mini'}>{q ? `${q} ${q === 1 ? 'item' : 'itens'}` : 'ainda não escolheu'}</span>
                    </button>
                  );
                })}
              </div>
              <button className="botao botao--chope" onClick={() => setPassando(Math.max(0, naMesa.findIndex((m) => !aberta.escolhas[m.id])))}>
                Passar o celular <Icone nome="seguir" />
              </button>
              <SegurarParaFechar rotulo="Fechar pedidos da rodada (segura 5s)" ocupado={fechando} aoConfirmar={() => void fecharRodada(aberta.id)} />
            </section>
          ) : (
            <button className="botao botao--chope botao--grande" onClick={() => void comecarRodada()} disabled={naMesa.length === 0}>
              Começar a rodada {rodadas.length + 1}
            </button>
          )}

          {fechadas.length > 0 && (
            <section className="secao">
              <h2>Rodadas fechadas</h2>
              {fechadas.map((x) => (
                <button key={x.id} className="item" onClick={() => setVendo(x.id)} style={{ gridTemplateColumns: '1fr auto' }}>
                  <span className="item__nome">Rodada {x.numero}</span>
                  <span className="mini">
                    {x.pedido.reduce((s, l) => s + l.quantidade, 0)} itens · {x.fechadaEm ? dataHora(x.fechadaEm) : ''}
                  </span>
                </button>
              ))}
              <p className="mini" style={{ margin: 0 }}>
                Na hora de dividir, o que cada um pediu aqui vira só um palpite: quem manda é a conta final.
              </p>
            </section>
          )}
        </>
      )}

      <Folha aberta={rodadaVendo != null} aoFechar={() => setVendo(null)} titulo="Mostra pro garçom">
        {rodadaVendo && <PedidoGarcom linhas={rodadaVendo.pedido} numero={rodadaVendo.numero} local={r.local} membros={membros} />}
      </Folha>
    </main>
  );
}
