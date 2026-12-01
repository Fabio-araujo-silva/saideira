import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { api } from '../api/cliente';
import { invalidarDinheiro, useGrupo, useSaldos } from '../api/consultas';
import type { Cobranca, Membro } from '../api/tipos';
import { Avatar } from '../componentes/Avatar';
import { useAvisos } from '../componentes/Avisos';
import { CampoDinheiro, Carregando, Folha, Segmentado } from '../componentes/Controles';
import { primeiroNome, reais, tempoAtras } from '../util/formato';
import { copiarTexto } from '../util/copiar';

/**
 * Quem deve quanto. Do meu ponto de vista primeiro (te devem / você deve),
 * com as ações à mão: cobrar o acumulado, lembrar, marcar pago, perdoar.
 */
export function Saldos() {
  const { slug = '' } = useParams();
  const grupo = useGrupo(slug);
  const saldos = useSaldos(slug);
  const cliente = useQueryClient();
  const avisos = useAvisos();
  const [acerto, setAcerto] = useState<{ devedorId: string; credorId: string; cobranca?: Cobranca } | null>(null);
  const membros = useMemo(() => new Map<string, Membro>((grupo.data?.membros ?? []).map((m) => [m.id, m])), [grupo.data?.membros]);
  const simplificacao = useQuery({
    queryKey: ['simplificar', slug, saldos.dataUpdatedAt],
    queryFn: () => api<{ economizaTransferencias: number; depois: { devedorId: string; credorId: string; valorCentavos: number }[] }>('GET', `/api/grupos/${slug}/simplificar`, { slug }),
    enabled: Boolean(saldos.data),
  });

  if (!saldos.data || !grupo.data) return <Carregando />;
  const eu = grupo.data.eu!;
  const s = saldos.data;
  const nome = (id: string) => membros.get(id)?.nome ?? '?';
  const cobrancaDe = (devedorId: string, credorId: string) => s.cobrancasAbertas.filter((c) => c.devedorId === devedorId && c.credorId === credorId);

  const abrirZap = (link: string) => window.open(link, '_blank', 'noopener');

  const cobrarAgora = async (devedorId: string) => {
    try {
      const r = await api<{ linkWhatsapp: string; aviso: string | null }>('POST', `/api/grupos/${slug}/cobrancas`, { slug, corpo: { devedorId } });
      invalidarDinheiro(cliente, slug);
      if (r.aviso) avisos.mostrar(r.aviso, { tipo: 'erro' });
      abrirZap(r.linkWhatsapp);
    } catch (e) {
      avisos.erro(e);
    }
  };

  const lembrar = async (c: Cobranca) => {
    try {
      const r = await api<{ linkWhatsapp: string }>('POST', `/api/grupos/${slug}/cobrancas/${c.id}/lembrete`, { slug, corpo: {} });
      invalidarDinheiro(cliente, slug);
      abrirZap(r.linkWhatsapp);
    } catch (e) {
      avisos.erro(e);
    }
  };

  const simplificar = async () => {
    if (!window.confirm('Reorganizar quem paga quem com menos Pix? As cobranças abertas serão canceladas e refeitas depois.')) return;
    try {
      await api('POST', `/api/grupos/${slug}/simplificar`, { slug, corpo: {} });
      invalidarDinheiro(cliente, slug);
      avisos.mostrar('Dívidas simplificadas!');
    } catch (e) {
      avisos.erro(e);
    }
  };

  return (
    <main className="pagina">
      <header className="cabecalho">
        <h1 className="letreiro">Saldos</h1>
      </header>

      <section className="secao">
        <h2>Te devem · {reais(s.meu?.totalMeDevem ?? 0)}</h2>
        {s.meu?.meDevem.length === 0 && <div className="quadro cartao mini">Ninguém te deve nada.</div>}
        {s.meu?.meDevem.map((d) => {
          const abertas = cobrancaDe(d.devedorId, eu.id);
          const m = membros.get(d.devedorId);
          const emAberto = abertas.reduce((t, c) => t + c.valorCentavos - c.pagoCentavos, 0);
          const desatualizada = abertas.some((c) => c.desatualizada);
          return (
            <article key={d.devedorId} className="devedor">
              <div className="devedor__topo">
                {m && <Avatar membro={m} tam={38} />}
                <div>
                  <strong>{m?.nome}</strong>
                  <div className="mini">
                    {abertas.length ? `Pix enviado ${tempoAtras(abertas[0]!.criadoEm)}` : 'ainda não cobrado'}
                    {desatualizada && ' · valor mudou'}
                  </div>
                </div>
                <strong className="devedor__valor letreiro dinheiro" style={{ fontSize: '1.2rem' }}>
                  {reais(d.valorCentavos)}
                </strong>
              </div>
              <div className="linha" style={{ gap: 6, flexWrap: 'wrap' }}>
                {(abertas.length === 0 || emAberto < d.valorCentavos || desatualizada) && (
                  <button className="botao botao--pequeno botao--zap" onClick={() => void cobrarAgora(d.devedorId)}>
                    {abertas.length ? 'Reenviar cobrança' : 'Cobrar agora'}
                  </button>
                )}
                {abertas.length > 0 && !desatualizada && (
                  <button className="botao botao--pequeno" onClick={() => void lembrar(abertas[0]!)}>
                    Lembrar
                  </button>
                )}
                <button className="botao botao--pequeno" onClick={() => setAcerto({ devedorId: d.devedorId, credorId: eu.id, cobranca: abertas[0] })}>
                  Já pagou
                </button>
              </div>
            </article>
          );
        })}
      </section>

      <section className="secao">
        <h2>Você deve · {reais(s.meu?.totalDevo ?? 0)}</h2>
        {s.meu?.devo.length === 0 && <div className="quadro cartao mini">Tá tudo pago. Saúde!</div>}
        {s.meu?.devo.map((d) => {
          const credor = membros.get(d.credorId);
          const aberta = cobrancaDe(eu.id, d.credorId)[0];
          return (
            <article key={d.credorId} className="devedor">
              <div className="devedor__topo">
                {credor && <Avatar membro={credor} tam={38} />}
                <div>
                  <strong>Pra {credor?.nome}</strong>
                  {credor?.chavePixExibicao && <div className="mini">Pix: {credor.chavePixExibicao}</div>}
                </div>
                <strong className="devedor__valor letreiro dinheiro" style={{ fontSize: '1.2rem', color: '#ffab9d' }}>
                  {reais(d.valorCentavos)}
                </strong>
              </div>
              <div className="linha" style={{ gap: 6 }}>
                {aberta?.mpTicketUrl && (
                  <a className="botao botao--pequeno botao--chope" href={aberta.mpTicketUrl} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
                    Pagar com Pix
                  </a>
                )}
                {aberta?.pixCopiaECola && (
                  <button
                    className="botao botao--pequeno"
                    onClick={() => void copiarTexto(aberta.pixCopiaECola!).then((ok) => avisos.mostrar(ok ? 'Copia-e-cola copiado!' : 'Não deu pra copiar aqui.', ok ? undefined : { tipo: 'erro' }))}
                  >
                    Copiar Pix
                  </button>
                )}
                <button className="botao botao--pequeno" onClick={() => setAcerto({ devedorId: eu.id, credorId: d.credorId, cobranca: aberta })}>
                  Já paguei
                </button>
              </div>
            </article>
          );
        })}
      </section>

      {s.pares.some((p) => p.devedorId !== eu.id && p.credorId !== eu.id) && (
        <section className="secao">
          <h2>Entre a galera</h2>
          <div className="quadro cartao coluna">
            {s.pares
              .filter((p) => p.devedorId !== eu.id && p.credorId !== eu.id)
              .map((p) => (
                <div key={`${p.devedorId}${p.credorId}`} className="linha linha--entre">
                  <span>
                    {primeiroNome(nome(p.devedorId))} → {primeiroNome(nome(p.credorId))}
                  </span>
                  <span className="dinheiro">{reais(p.valorCentavos)}</span>
                </div>
              ))}
          </div>
        </section>
      )}

      {(simplificacao.data?.economizaTransferencias ?? 0) > 0 && (
        <section className="lousa coluna">
          <p className="giz" style={{ margin: 0 }}>
            Dá pra acertar tudo com {simplificacao.data!.economizaTransferencias} Pix a menos:
          </p>
          <div className="giz" style={{ fontSize: '1.15rem' }}>
            {simplificacao.data!.depois.map((t, i) => (
              <div key={i}>
                {primeiroNome(nome(t.devedorId))} → {primeiroNome(nome(t.credorId))}: {reais(t.valorCentavos)}
              </div>
            ))}
          </div>
          <button className="botao botao--pequeno" onClick={() => void simplificar()} style={{ justifySelf: 'start' }}>
            Simplificar dívidas
          </button>
        </section>
      )}

      <Folha aberta={acerto != null} aoFechar={() => setAcerto(null)} titulo="Registrar acerto">
        {acerto && (
          <Acerto
            slug={slug}
            {...acerto}
            nomeDevedor={nome(acerto.devedorId)}
            nomeCredor={nome(acerto.credorId)}
            valorSugerido={
              acerto.cobranca
                ? acerto.cobranca.valorCentavos - acerto.cobranca.pagoCentavos
                : (s.pares.find((p) => p.devedorId === acerto.devedorId && p.credorId === acerto.credorId)?.valorCentavos ?? 0)
            }
            aoTerminar={() => {
              setAcerto(null);
              invalidarDinheiro(cliente, slug);
            }}
          />
        )}
      </Folha>
    </main>
  );
}

function Acerto(p: {
  slug: string;
  devedorId: string;
  credorId: string;
  cobranca?: Cobranca;
  nomeDevedor: string;
  nomeCredor: string;
  valorSugerido: number;
  aoTerminar: () => void;
}) {
  const [valor, setValor] = useState<number | null>(null);
  const [meio, setMeio] = useState<'pix' | 'dinheiro' | 'perdao'>('pix');
  const avisos = useAvisos();
  const salvar = async () => {
    if (!valor || valor <= 0) return;
    try {
      if (p.cobranca && meio !== 'perdao') {
        await api('POST', `/api/grupos/${p.slug}/cobrancas/${p.cobranca.id}/pagamento`, { slug: p.slug, corpo: { valorCentavos: valor, meio } });
      } else {
        await api('POST', `/api/grupos/${p.slug}/pagamentos`, {
          slug: p.slug,
          corpo: { devedorId: p.devedorId, credorId: p.credorId, valorCentavos: valor, meio: meio === 'perdao' ? 'outro' : meio, tipo: meio === 'perdao' ? 'perdao' : 'pagamento' },
        });
      }
      avisos.mostrar(meio === 'perdao' ? 'Anotado: essa ficou por conta da casa.' : 'Pagamento registrado!');
      p.aoTerminar();
    } catch (e) {
      avisos.erro(e);
    }
  };
  return (
    <div className="coluna">
      <p className="discreto" style={{ margin: 0 }}>
        {primeiroNome(p.nomeDevedor)} → {primeiroNome(p.nomeCredor)}
      </p>
      <CampoDinheiro rotulo="Quanto" centavos={valor} aoMudar={setValor} />
      {p.valorSugerido > 0 && (
        <button
          className="botao botao--pequeno"
          aria-pressed={valor === p.valorSugerido}
          onClick={() => setValor(p.valorSugerido)}
          style={{ justifySelf: 'start' }}
        >
          Valor todo · {reais(p.valorSugerido)}
        </button>
      )}
      <Segmentado
        rotulo="Como"
        valor={meio}
        aoMudar={setMeio}
        opcoes={[
          { valor: 'pix', rotulo: 'Pix' },
          { valor: 'dinheiro', rotulo: 'Dinheiro' },
          { valor: 'perdao', rotulo: 'Deixa pra lá' },
        ]}
      />
      <p className="mini" style={{ margin: 0 }}>
        {meio === 'perdao' ? 'Abate a dívida sem dinheiro entrar (fica registrado).' : 'Pode ser só uma parte: o resto continua devendo.'}
      </p>
      <button className="botao botao--chope botao--grande" onClick={() => void salvar()} disabled={!valor}>
        Registrar
      </button>
    </div>
  );
}
