import { resolverDecisao, type DecisaoDevedor } from '@saideira/nucleo';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../api/cliente';
import { chaves, invalidarDinheiro, useAcaoRole, useGrupo, usePlano, useRole } from '../api/consultas';
import type { Envio, Membro, PlanoFechamento } from '../api/tipos';
import { Avatar } from '../componentes/Avatar';
import { useAvisos } from '../componentes/Avisos';
import { BarraFixa, Carregando, Folha, Interruptor, Segmentado } from '../componentes/Controles';
import { primeiroNome, reais } from '../util/formato';
import { Icone } from '../componentes/Icone';
import { ExtratoPessoa, OutrasPessoas } from './role/ExtratoPessoa';
import { casaCobraServico, explicacaoServico, TaxaServico } from './role/TaxaServico';

type Proposta = PlanoFechamento['propostas'][number];

/**
 * Fechar a conta: como foi o pagamento hoje e, para cada um, o que fazer
 * (cobrar, deixar anotado, juntar, abater). Já vem tudo decidido pelo
 * padrão; mexe só quem quiser.
 */
export function Fechar() {
  const { slug = '', roleId = '' } = useParams();
  const grupo = useGrupo(slug);
  const role = useRole(slug, roleId);
  const plano = usePlano(slug, roleId, role.data?.role.versao);
  const acao = useAcaoRole(slug, roleId);
  const cliente = useQueryClient();
  const navegar = useNavigate();
  const avisos = useAvisos();
  const [decisoes, setDecisoes] = useState<Map<string, DecisaoDevedor>>(new Map());
  const [maisOpcoes, setMaisOpcoes] = useState(false);
  const [fechando, setFechando] = useState(false);
  const [vendo, setVendo] = useState<string | null>(null);

  const membros = useMemo(() => new Map<string, Membro>((grupo.data?.membros ?? []).map((m) => [m.id, m])), [grupo.data?.membros]);

  // Quando o plano muda (trocou pagador, etc.), parte das sugestões novas.
  useEffect(() => {
    if (plano.data) setDecisoes(new Map(plano.data.propostas.map((p) => [p.devedorId, p.sugestao])));
  }, [plano.data]);

  if (!grupo.data || !role.data || !plano.data) return <Carregando />;
  const r = role.data.role;
  const p = plano.data;
  const pagador = p.pagadorId ? membros.get(p.pagadorId) : undefined;

  const editar = async (corpo: Record<string, unknown>) => {
    try {
      await acao.mutateAsync({ metodo: 'PATCH', caminho: '', corpo });
    } catch (e) {
      avisos.erro(e);
    }
  };

  const pagouDireto = async (membroId: string, valor: boolean) => {
    try {
      await acao.mutateAsync({ metodo: 'PATCH', caminho: `/participantes/${membroId}`, corpo: { pagouDireto: valor } });
    } catch (e) {
      avisos.erro(e);
    }
  };

  const fechar = async () => {
    setFechando(true);
    try {
      const res = await api<{ envios: Envio[]; resumoGrupo: string; avisos: string[] }>('POST', `/api/grupos/${slug}/roles/${roleId}/fechar`, {
        slug,
        corpo: { decisoes: [...decisoes.values()] },
      });
      cliente.setQueryData(chaves.envios(slug, roleId), { envios: res.envios });
      sessionStorage.setItem(`saideira:resumo:${roleId}`, res.resumoGrupo);
      for (const a of res.avisos) avisos.mostrar(a, { tipo: 'erro', duracao: 7000 });
      invalidarDinheiro(cliente, slug);
      void cliente.invalidateQueries({ queryKey: chaves.role(slug, roleId) });
      navegar(`/g/${slug}/r/${roleId}/enviar`, { replace: true });
    } catch (e) {
      avisos.erro(e);
      setFechando(false);
    }
  };

  const servico = r.configDivisao.servico;
  const temServico = casaCobraServico(servico);
  const servicoLigado = temServico && servico.modo !== 'nenhum';
  const divisao = role.data.divisao;
  const idsParticipantes = role.data.participantes.map((x) => x.membroId);
  const semServico = new Set(servico.semServico ?? []);
  const nomesSemServico = idsParticipantes.filter((id) => semServico.has(id)).map((id) => primeiroNome(membros.get(id)?.nome ?? '?'));
  const parteVendo = vendo ? divisao.partes.find((x) => x.membroId === vendo) : undefined;
  const membroVendo = vendo ? membros.get(vendo) : undefined;

  const umPaga = p.modo === 'um_paga';
  const cobrancas = p.propostas.map((pr) => resolverDecisao(pr, decisoes.get(pr.devedorId) ?? pr.sugestao)).filter((x) => x.desfecho === 'cobrar');
  const totalACobrar = cobrancas.reduce((s, x) => s + x.valorCobrancaCentavos, 0);

  return (
    <main className="pagina" style={{ paddingBottom: 140 }}>
      <header className="cabecalho">
        <Link to={`/g/${slug}/r/${roleId}`} className="botao botao--icone" aria-label="Voltar">
          <Icone nome="voltar" />
        </Link>
        <h1 className="letreiro">
          <span className="sobre">{r.nome}</span>
          Fechar a conta
        </h1>
      </header>

      <section className="quadro cartao coluna">
        <div className="linha linha--entre">
          <span className="discreto">Conta</span>
          <strong className="letreiro dinheiro" style={{ fontSize: '1.6rem' }}>
            {reais(p.totalContaCentavos)}
          </strong>
        </div>
        {temServico && (
          <span className="mini">
            {servicoLigado ? `com ${reais(divisao.servicoTotalCentavos)} de serviço. ` : ''}
            {explicacaoServico(servico, nomesSemServico, divisao.servicoDispensadoCentavos)}
          </span>
        )}
        <Segmentado
          rotulo="Como vão pagar"
          valor={p.modo}
          aoMudar={(v) => void editar({ modoPagamento: v })}
          opcoes={[
            { valor: 'um_paga', rotulo: 'alguém pagou' },
            { valor: 'maquininha', rotulo: 'cada um na maquininha' },
          ]}
        />
        {umPaga && (
          <>
            <span className="mini">Quem pagou a conta?</span>
            <div className="rolar-x">
              {role.data.participantes.map(({ membroId }) => {
                const m = membros.get(membroId);
                if (!m) return null;
                return (
                  <button key={membroId} className="chip" aria-pressed={p.pagadorId === membroId} onClick={() => void editar({ pagadorId: membroId })}>
                    <Avatar membro={m} tam={30} />
                    {primeiroNome(m.nome)}
                  </button>
                );
              })}
            </div>
            {grupo.data.recursos.mercadoPago && (
              <Segmentado
                rotulo="Como cobrar"
                valor={p.metodoPedido}
                aoMudar={(v) => void editar({ metodoCobranca: v })}
                opcoes={[
                  { valor: 'mercadopago', rotulo: 'Pix QR · Mercado Pago' },
                  { valor: 'chave', rotulo: 'Chave Pix' },
                ]}
              />
            )}
            <p className="mini" style={{ margin: 0 }}>
              {p.metodoEfetivo === 'mercadopago'
                ? `O Pix cai na conta do Mercado Pago de ${pagador ? primeiroNome(pagador.nome) : 'quem pagou'} e o app dá baixa sozinho.`
                : p.metodoEfetivo === 'chave'
                  ? `Vai a chave Pix de ${pagador ? primeiroNome(pagador.nome) : 'quem pagou'} com o copia-e-cola já com o valor. A baixa é manual.`
                  : 'Sem chave Pix: a mensagem vai só com o valor.'}
            </p>
          </>
        )}
      </section>

      <section className="secao">
        <h2>Revisa o que ficou com cada um</h2>
        <div className="rolar-x">
          {divisao.partes.map((x) => {
            const m = membros.get(x.membroId);
            if (!m) return null;
            return (
              <button key={x.membroId} className="chip" onClick={() => setVendo(x.membroId)}>
                <Avatar membro={m} tam={30} />
                {primeiroNome(m.nome)} <span className="dinheiro">{reais(x.totalCentavos)}</span>
              </button>
            );
          })}
        </div>
      </section>

      {p.bloqueios.map((b) => (
        <div key={b.codigo} className="quadro cartao" style={{ borderColor: 'rgba(239,93,71,.6)' }}>
          {b.mensagem}{' '}
          <Link to={`/g/${slug}/r/${roleId}`}>Voltar pros itens</Link>
        </div>
      ))}
      {p.avisos
        .filter((a) => a.codigo !== 'sem_whatsapp')
        .map((a, i) => (
          <div key={i} className="quadro cartao mini" style={{ color: '#ffd98a' }}>
            {a.mensagem}{' '}
            {a.membroId === grupo.data.eu?.id && (
              <Link to={`/g/${slug}/eu`} style={{ fontWeight: 700 }}>
                Ajustar
              </Link>
            )}
          </div>
        ))}

      {umPaga && p.propostas.length > 0 && (
        <section className="secao">
          <h2>Cada um</h2>
          {p.propostas.map((pr) => (
            <CartaoDevedor
              key={pr.devedorId}
              proposta={pr}
              decisao={decisoes.get(pr.devedorId) ?? pr.sugestao}
              aoMudar={(d) => setDecisoes((m) => new Map(m).set(pr.devedorId, d))}
              membros={membros}
              minimo={p.valorMinimoCentavos}
            />
          ))}
        </section>
      )}

      {umPaga && (
        <section className="secao">
          <h2>Pagou a própria parte na maquininha?</h2>
          <div className="quadro cartao coluna">
            {p.partes
              .filter((x) => x.membroId !== p.pagadorId)
              .map((x) => {
                const m = membros.get(x.membroId);
                if (!m) return null;
                return (
                  <Interruptor
                    key={x.membroId}
                    ligado={x.pagouDireto}
                    aoMudar={(v) => void pagouDireto(x.membroId, v)}
                    rotulo={
                      <span className="linha" style={{ gap: 8 }}>
                        <Avatar membro={m} tam={26} /> {m.nome} <span className="mini dinheiro">{reais(x.totalCentavos)}</span>
                      </span>
                    }
                  />
                );
              })}
          </div>
        </section>
      )}

      {!umPaga && (
        <section className="quadro cartao coluna">
          {p.partes.map((x) => {
            const m = membros.get(x.membroId);
            return (
              <div key={x.membroId} className="linha linha--entre">
                <span className="linha" style={{ gap: 8 }}>
                  {m && <Avatar membro={m} tam={28} />}
                  {m?.nome}
                </span>
                <strong className="dinheiro">{reais(x.totalCentavos)}</strong>
              </div>
            );
          })}
          <p className="mini" style={{ margin: 0 }}>
            Cada um recebe no zap quanto passar na maquininha. Ninguém fica devendo ninguém.
          </p>
        </section>
      )}

      <button className="botao botao--pequeno" style={{ justifySelf: 'center' }} onClick={() => setMaisOpcoes((v) => !v)}>
        <Icone nome="ajustes" tam={20} /> {maisOpcoes ? 'menos opções' : 'mais opções'}
      </button>
      {maisOpcoes && (
        <section className="quadro cartao coluna">
          <strong>Taxa de serviço</strong>
          {temServico ? (
            <TaxaServico
              servico={servico}
              modoPadrao={grupo.data.grupo.config.servico.modo === 'igual' ? 'igual' : 'proporcional'}
              participantes={idsParticipantes}
              membros={membros}
              servicoDe={new Map(divisao.partes.map((x) => [x.membroId, x.servicoCentavos]))}
              dispensadoCentavos={divisao.servicoDispensadoCentavos}
              aoMudar={(sv) => void editar({ servico: sv })}
              ocupado={acao.isPending}
            />
          ) : (
            <p className="mini" style={{ margin: 0 }}>
              A comanda não tem taxa de serviço.
            </p>
          )}
        </section>
      )}

      <Folha aberta={parteVendo != null && membroVendo != null} aoFechar={() => setVendo(null)} titulo="O que ficou com cada um">
        {parteVendo && membroVendo && (
          <ExtratoPessoa membro={membroVendo} parte={parteVendo} semServico={semServico.has(membroVendo.id)} servicoNaConta={servicoLigado}>
            <OutrasPessoas atual={membroVendo.id} ids={divisao.partes.map((x) => x.membroId)} membros={membros} aoEscolher={setVendo} />
          </ExtratoPessoa>
        )}
      </Folha>

      <BarraFixa>
        <button className="botao botao--zap botao--grande" disabled={p.bloqueios.length > 0 || fechando || acao.isPending} onClick={() => void fechar()}>
          {fechando ? 'Fechando…' : umPaga && totalACobrar > 0 ? `Confirmar e mandar no zap · ${reais(totalACobrar)}` : 'Confirmar e mandar no zap'}
        </button>
      </BarraFixa>
    </main>
  );
}

function CartaoDevedor({
  proposta,
  decisao,
  aoMudar,
  membros,
  minimo,
}: {
  proposta: Proposta;
  decisao: DecisaoDevedor;
  aoMudar: (d: DecisaoDevedor) => void;
  membros: Map<string, Membro>;
  minimo: number;
}) {
  const m = membros.get(proposta.devedorId);
  const credor = membros.get(proposta.credorId);
  const r = resolverDecisao(proposta, decisao);
  const nome = primeiroNome(m?.nome ?? '');
  const nomeCredor = primeiroNome(credor?.nome ?? '');
  const abaixoMinimo = proposta.motivos.includes('abaixo_do_minimo') || (r.valorCobrancaCentavos > 0 && r.valorCobrancaCentavos < minimo) || decisao.acao === 'acumular';

  let titulo: string;
  let cor: string | undefined;
  switch (r.desfecho) {
    case 'cobrar':
      titulo = reais(r.valorCobrancaCentavos);
      break;
    case 'acumular':
      titulo = 'fica anotado';
      cor = '#ffd98a';
      break;
    case 'quitado':
      titulo = 'zerou';
      cor = '#9cf0bf';
      break;
    case 'credito':
      titulo = `crédito ${reais(-r.saldoFinalCentavos)}`;
      cor = '#9cf0bf';
      break;
    default:
      titulo = 'já cobrado';
  }

  return (
    <article className="devedor">
      <div className="devedor__topo">
        {m && <Avatar membro={m} tam={38} />}
        <div>
          <strong>{m?.nome}</strong>
          <div className="mini">parte de hoje {reais(proposta.valorNovoCentavos)}</div>
        </div>
        <div className="devedor__valor">
          <div className="letreiro dinheiro" style={{ fontSize: '1.25rem', color: cor }}>
            {titulo}
          </div>
          {r.desfecho === 'acumular' && <div className="mini">{reais(r.saldoFinalCentavos)} no total</div>}
        </div>
      </div>

      {r.composicao.length > 1 && (
        <div className="motivos">
          {r.composicao.map((c, i) => (
            <span key={i} className="etiqueta">
              {c.rotulo} {reais(c.valorCentavos)}
            </span>
          ))}
        </div>
      )}

      {abaixoMinimo && r.saldoFinalCentavos > 0 && (
        <Interruptor
          ligado={decisao.acao === 'cobrar'}
          aoMudar={(v) => aoMudar({ ...decisao, acao: v ? 'cobrar' : 'acumular' })}
          rotulo="Cobrar agora"
          descricao={`Abaixo de ${reais(minimo)} normalmente fica anotado pra próxima.`}
        />
      )}
      {proposta.cobrancasAbertas.length > 0 && decisao.acao === 'cobrar' && (
        <Interruptor
          ligado={decisao.juncao === 'juntar'}
          aoMudar={(v) => aoMudar({ ...decisao, juncao: v ? 'juntar' : 'separar' })}
          rotulo={`Juntar com o Pix aberto de ${reais(proposta.emCobrancaAbertaCentavos)}`}
          descricao={decisao.juncao === 'juntar' ? 'Cancela o antigo e manda um só com tudo.' : 'Mantém o antigo e manda outro só com o de hoje.'}
        />
      )}
      {proposta.credorDeveCentavos > 0 && (
        <Interruptor
          ligado={decisao.compensar}
          aoMudar={(v) => aoMudar({ ...decisao, compensar: v })}
          rotulo={`Abater ${reais(proposta.credorDeveCentavos)} que ${nomeCredor} deve a ${nome}`}
          descricao="Um acerto só em vez de dois Pix cruzados."
        />
      )}
      {proposta.outrasDividas.length > 0 && (
        <p className="mini" style={{ margin: 0 }}>
          ℹ️ {nome} também deve{' '}
          {proposta.outrasDividas.map((o, i) => (
            <span key={o.credorId}>
              {i > 0 ? ', ' : ''}
              {reais(o.valorCentavos)} pra {primeiroNome(membros.get(o.credorId)?.nome ?? '?')}
            </span>
          ))}
          . Isso é cobrado à parte.
        </p>
      )}
    </article>
  );
}
