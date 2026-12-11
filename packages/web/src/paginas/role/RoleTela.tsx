import { ehAjuste, type Porcao } from '@saideira/nucleo';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api, ErroApi } from '../../api/cliente';
import { chaves, invalidarDinheiro, useAcaoRole, useGrupo, useRole } from '../../api/consultas';
import type { ItemApi, Membro, RoleCompleto } from '../../api/tipos';
import { Avatar } from '../../componentes/Avatar';
import { useAvisos } from '../../componentes/Avisos';
import { BarraFixa, Carregando, Folha } from '../../componentes/Controles';
import { Icone } from '../../componentes/Icone';
import { OutrosGrupos, usePessoasDeOutrosGrupos } from '../../componentes/OutrosGrupos';
import { useEscolherFoto } from '../../componentes/EscolherFoto';
import { LeituraCardapio } from '../pedido/LeituraCardapio';
import { chavePedido, type EstadoPedido } from '../pedido/tipos';
import { reais } from '../../util/formato';
import { ConviteRole } from './ConviteRole';
import { ExtratoPessoa, OutrasPessoas, parteParaApi } from './ExtratoPessoa';
import { EditarItem, type CorpoItem, type Rateio } from './EditarItem';
import { BotaoFotosComanda } from './FotosComanda';
import { ItemCartao } from './ItemCartao';
import { Microfone } from './Microfone';
import { Palpite } from './Palpite';
import { QuemConsumiu } from './QuemConsumiu';
import { casaCobraServico, explicacaoServico, TaxaServico } from './TaxaServico';
import { useAtribuicao } from './useAtribuicao';

const CHAVE_APRENDEU = 'saideira:aprendeu-a-tocar';

/**
 * O coração do app: dizer de quem é cada item da comanda.
 * Um jeito só: toca no item e marca quem consumiu. Ou fala no microfone.
 */
export function RoleTela() {
  const { slug = '', roleId = '' } = useParams();
  const grupo = useGrupo(slug);
  const role = useRole(slug, roleId, { aoVivo: true });
  const acao = useAcaoRole(slug, roleId);
  const cliente = useQueryClient();
  const avisos = useAvisos();
  const navegar = useNavigate();
  const { itens, participantes, divisao, aplicar, salvando, salvarAgora } = useAtribuicao(slug, roleId, role.data);

  const [aberto, setAberto] = useState<string | null>(null);
  /** Fotos indo pra IA (ela vê se é comanda ou cardápio). */
  const [lendo, setLendo] = useState<File[] | null>(null);
  const [quemFoi, setQuemFoi] = useState(false);
  const [vendoPessoa, setVendoPessoa] = useState<string | null>(null);
  const [mexendoServico, setMexendoServico] = useState(false);
  /** Corrigindo o item aberto (lapisinho) ou pondo um que faltou. */
  const [corrigindo, setCorrigindo] = useState(false);
  const [novoItem, setNovoItem] = useState(false);
  const [busca, setBusca] = useSearchParams();
  const [convidando, setConvidando] = useState(busca.get('convidar') === '1');
  const [aprendeu, setAprendeu] = useState(() => localStorage.getItem(CHAVE_APRENDEU) === '1');
  const foto = useEscolherFoto(setLendo);
  const pedido = useQuery({
    queryKey: chavePedido(slug, roleId),
    queryFn: () => api<EstadoPedido>('GET', `/api/grupos/${slug}/roles/${roleId}/pedido`, { slug }),
  });

  const membros = useMemo(() => new Map<string, Membro>((grupo.data?.membros ?? []).map((m) => [m.id, m])), [grupo.data?.membros]);

  const tocarItem = useCallback(
    (item: ItemApi) => {
      setAberto(item.id);
      // cupom e taxa não têm dono: tocar abre direto pra editar / escolher como dividir
      if (ehAjuste(item.tipo)) {
        setCorrigindo(true);
        return;
      }
      if (!aprendeu) {
        localStorage.setItem(CHAVE_APRENDEU, '1');
        setAprendeu(true);
      }
    },
    [aprendeu],
  );

  const comandaLida = (novo: RoleCompleto & { leitura?: { itensLidos: number } }) => {
    cliente.setQueryData(chaves.role(slug, roleId), novo);
    setLendo(null);
    avisos.mostrar(`Li ${novo.leitura?.itensLidos ?? novo.itens.length} itens. Agora diz de quem é cada um!`);
  };

  const mudarRateio = async (tipo: 'descontos' | 'taxas', modo: Rateio) => {
    try {
      await salvarAgora();
      await acao.mutateAsync({ metodo: 'PATCH', caminho: '', corpo: { [tipo]: modo } });
    } catch (e) {
      avisos.erro(e);
    }
  };

  const mudarServico = async (servico: Record<string, unknown>) => {
    try {
      await salvarAgora();
      await acao.mutateAsync({ metodo: 'PATCH', caminho: '', corpo: { servico } });
    } catch (e) {
      avisos.erro(e);
    }
  };

  const salvarItem = async (corpo: CorpoItem, itemId?: string) => {
    try {
      await salvarAgora();
      await acao.mutateAsync(itemId ? { metodo: 'PATCH', caminho: `/itens/${itemId}`, corpo } : { metodo: 'POST', caminho: '/itens', corpo });
      setCorrigindo(false);
      setNovoItem(false);
      // cupom/taxa não tem "de quem é?": salvou, fecha
      if (ehAjuste(corpo.tipo)) setAberto(null);
      avisos.mostrar(ehAjuste(corpo.tipo) ? 'Pronto: entra na conta de todo mundo.' : itemId ? 'Item corrigido.' : 'Item na conta.');
    } catch (e) {
      avisos.erro(e);
    }
  };

  const apagarItem = async (itemId: string) => {
    try {
      await salvarAgora();
      await acao.mutateAsync({ metodo: 'DELETE', caminho: `/itens/${itemId}` });
      setCorrigindo(false);
      setAberto(null);
    } catch (e) {
      avisos.erro(e);
    }
  };

  const irFechar = async () => {
    await salvarAgora();
    navegar(`/g/${slug}/r/${roleId}/fechar`);
  };

  if (role.isLoading || !grupo.data) return <Carregando />;
  if (!role.data) return <Carregando texto="Rolê não encontrado." />;
  const r = role.data.role;
  // Áudio, sugestão e excluir são de quem criou o rolê; o resto marca tocando nos itens.
  const souAdmin = !r.criadoPor || r.criadoPor === grupo.data.eu?.id;
  const excluir = async () => {
    if (!window.confirm(`Excluir "${r.nome}" de vez? Os itens e as fotos somem e não dá pra desfazer.`)) return;
    try {
      await api('DELETE', `/api/grupos/${slug}/roles/${roleId}`, { slug });
      cliente.removeQueries({ queryKey: chaves.role(slug, roleId) });
      invalidarDinheiro(cliente, slug);
      avisos.mostrar('Rolê excluído.');
      navegar(`/g/${slug}`, { replace: true });
    } catch (e) {
      avisos.erro(e);
    }
  };
  if (r.status !== 'aberto') return <RoleEncerrado slug={slug} dados={role.data} membros={membros} aoExcluir={souAdmin && r.status === 'cancelado' ? excluir : undefined} />;

  const totais = divisao?.partes ?? [];
  const faltam = divisao?.pendencias.length ?? 0;
  const semItens = itens.length === 0;
  const itemAberto = aberto ? itens.find((i) => i.id === aberto) : undefined;
  // o dedinho vai no primeiro item sem dono, até a pessoa tocar num item
  const itemDaDica = aprendeu ? null : itens.find((i) => i.porcoes.length === 0 && !ehAjuste(i.tipo))?.id;
  const rateio = {
    descontos: r.configDivisao.descontos,
    taxas: r.configDivisao.taxas ?? 'proporcional',
    aoMudar: (tipo: 'descontos' | 'taxas', modo: Rateio) => void mudarRateio(tipo, modo),
  };
  const servico = r.configDivisao.servico;
  const temServico = casaCobraServico(servico);
  const semServico = new Set(servico.semServico ?? []);
  const nomesSemServico = participantes.filter((id) => semServico.has(id)).map((id) => membros.get(id)?.nome.split(' ')[0] ?? '?');
  const partePessoa = vendoPessoa ? divisao?.partes.find((p) => p.membroId === vendoPessoa) : undefined;
  const membroPessoa = vendoPessoa ? membros.get(vendoPessoa) : undefined;

  return (
    <main className="pagina" style={{ paddingBottom: 240 }}>
      <header className="cabecalho">
        <Link to={`/g/${slug}`} className="botao botao--icone" aria-label="Voltar">
          <Icone nome="voltar" />
        </Link>
        <h1 className="letreiro">
          <span className="sobre">{r.local ?? 'rolê'}</span>
          {r.nome}
        </h1>
        <button className="botao botao--icone" onClick={() => setQuemFoi(true)} aria-label="Quem foi">
          <Icone nome="galera" />
        </button>
        <button className="botao botao--icone" onClick={() => setConvidando(true)} aria-label="Mandar a conta pra galera">
          <Icone nome="enviar" />
        </button>
      </header>

      {foto.entradas}

      {lendo ? (
        <LeituraCardapio
          key={lendo.map((a) => a.name + a.size).join()}
          slug={slug}
          roleId={roleId}
          arquivos={lendo}
          juntar={false}
          aoVoltar={() => setLendo(null)}
          aoTerminar={(estado, novos) => {
            // era o cardápio: vira o pedido da mesa, já na conferência dos itens
            cliente.setQueryData(chavePedido(slug, roleId), estado);
            setLendo(null);
            navegar(`/g/${slug}/r/${roleId}/pedido`, { state: { revisar: novos } });
          }}
          automatico={{ aoComanda: comandaLida }}
        />
      ) : semItens ? (
        <section className="coluna" style={{ justifyItems: 'center', textAlign: 'center', padding: '28px 0 8px', gap: 16 }}>
          <Icone nome="comanda" tam={72} />
          <h2 className="letreiro" style={{ fontSize: '1.9rem' }}>
            Tira a foto
          </h2>
          <p className="discreto" style={{ margin: 0, maxWidth: 330 }}>
            Da comanda ou do cardápio: a IA vê qual é. Cardápio vira o pedido da mesa; comanda vira a conta e você só diz de quem é cada item.
          </p>
          <button className="botao botao--chope botao--grande" onClick={foto.tirarFoto} disabled={!grupo.data.recursos.leituraComanda}>
            <Icone nome="camera" tam={26} /> Tirar foto
          </button>
          <button className="botao botao--texto" onClick={foto.abrirGaleria} disabled={!grupo.data.recursos.leituraComanda}>
            ou pega da galeria
          </button>
          {!grupo.data.recursos.leituraComanda && <span className="mini">A leitura por foto está desligada neste servidor.</span>}
          {(pedido.data?.cardapio?.length ?? 0) > 0 && (
            <Link to={`/g/${slug}/r/${roleId}/pedido`} className="quadro cartao linha" style={{ textAlign: 'left', color: 'inherit', textDecoration: 'none', width: '100%' }}>
              <Icone nome="cardapio" tam={28} />
              <span style={{ flex: 1 }}>
                <strong>Pedido da mesa</strong>
                <div className="mini">
                  {pedido.data!.cardapio!.length} no cardápio
                  {pedido.data!.rodadas.length > 0 ? ` · ${pedido.data!.rodadas.length} ${pedido.data!.rodadas.length === 1 ? 'rodada' : 'rodadas'}` : ''} · toca pra pedir
                </div>
              </span>
              <Icone nome="seguir" tam={20} />
            </Link>
          )}
        </section>
      ) : (
        <section style={{ display: 'grid' }}>
          {itens.map((item) => (
            <ItemCartao
              key={item.id}
              item={item}
              participantes={participantes}
              membros={membros}
              aoTocar={tocarItem}
              tocado={false}
              dica={item.id === itemDaDica}
              rateio={item.tipo === 'taxa' ? rateio.taxas : rateio.descontos}
            />
          ))}
          <button className="faltou-item" onClick={() => setNovoItem(true)}>
            + faltou item, cupom ou taxa?
          </button>
          <BotaoFotosComanda slug={slug} dados={role.data} />
          {divisao && (
            <div className="conta" style={{ padding: '14px 4px 0' }}>
              {temServico && (
                <>
                  <div className="conta__linha discreto">
                    <span>serviço</span>
                    <span className="conta__pontos" />
                    <span className="dinheiro">{servico.modo === 'nenhum' ? 'tirado' : reais(divisao.servicoTotalCentavos)}</span>
                  </div>
                  <div className="linha" style={{ gap: 8, alignItems: 'flex-start', marginTop: -2 }}>
                    <span className="mini" style={{ flex: 1 }}>
                      {explicacaoServico(servico, nomesSemServico, divisao.servicoDispensadoCentavos)}
                    </span>
                    <button className="botao botao--pequeno" onClick={() => setMexendoServico(true)}>
                      {servico.modo === 'nenhum' ? 'pôr de volta' : 'tirar'}
                    </button>
                  </div>
                </>
              )}
              <div className="conta__linha conta__total">
                <span>total</span>
                <span className="conta__pontos" />
                <span className="dinheiro">{reais(divisao.totalContaCentavos)}</span>
              </div>
            </div>
          )}
        </section>
      )}

      {!semItens && !lendo && (
        <BarraFixa>
          <div className="totais">
            {totais.map((p) => {
              const m = membros.get(p.membroId);
              if (!m) return null;
              return (
                <button key={p.membroId} className="total-pessoa" onClick={() => setVendoPessoa(p.membroId)} aria-label={`Ver o que ficou com ${m.nome}`}>
                  <Avatar membro={m} tam={28} />
                  <span>{m.nome.split(' ')[0]}</span>
                  <strong className="dinheiro">{reais(p.totalCentavos)}</strong>
                </button>
              );
            })}
          </div>
          {faltam > 0 ? (
            souAdmin ? (
              <div className="barra-acoes">
                <span />
                <Microfone slug={slug} roleId={roleId} aoAntes={salvarAgora} transcricao={grupo.data.recursos.transcricao} />
                {grupo.data.recursos.leituraComanda ? <Palpite slug={slug} roleId={roleId} aoAntes={salvarAgora} /> : <span />}
              </div>
            ) : (
              <p className="mini" style={{ margin: 0, textAlign: 'center' }}>
                toca nos itens pra dizer de quem é
              </p>
            )
          ) : (
            <div className="linha" style={{ gap: 12 }}>
              {souAdmin && <Microfone slug={slug} roleId={roleId} aoAntes={salvarAgora} transcricao={grupo.data.recursos.transcricao} compacto />}
              <button className="botao botao--chope botao--grande" style={{ flex: 1 }} onClick={() => void irFechar()} disabled={salvando}>
                Fechar a conta <Icone nome="seguir" />
              </button>
            </div>
          )}
        </BarraFixa>
      )}

      <Folha
        aberta={itemAberto != null}
        aoFechar={() => {
          setAberto(null);
          setCorrigindo(false);
        }}
        titulo={itemAberto && ehAjuste(itemAberto.tipo) ? (itemAberto.tipo === 'taxa' ? 'Taxa' : 'Cupom / desconto') : corrigindo ? 'Corrigir item' : 'De quem é?'}
      >
        {itemAberto && corrigindo && (
          <EditarItem
            key={itemAberto.id}
            item={itemAberto}
            aoSalvar={(corpo) => salvarItem(corpo, itemAberto.id)}
            aoApagar={() => apagarItem(itemAberto.id)}
            aoCancelar={() => {
              setCorrigindo(false);
              if (ehAjuste(itemAberto.tipo)) setAberto(null);
            }}
            rateio={rateio}
          />
        )}
        {itemAberto && !corrigindo && (
          <QuemConsumiu
            aoCorrigir={() => setCorrigindo(true)}
            item={itemAberto}
            participantes={participantes}
            membros={membros}
            aoMudar={(porcoes: Porcao[]) => aplicar(itemAberto.id, porcoes)}
            aoFechar={() => {
              // "Pronto" num palpite confirma o chute
              if (itemAberto.sugeridoPorIa) aplicar(itemAberto.id, itemAberto.porcoes);
              setAberto(null);
            }}
          />
        )}
      </Folha>

      <Folha aberta={novoItem} aoFechar={() => setNovoItem(false)} titulo="Item que faltou">
        {novoItem && <EditarItem aoSalvar={(corpo) => salvarItem(corpo)} aoCancelar={() => setNovoItem(false)} rateio={rateio} />}
      </Folha>

      <Folha aberta={partePessoa != null && membroPessoa != null} aoFechar={() => setVendoPessoa(null)} titulo="O que ficou com cada um">
        {partePessoa && membroPessoa && (
          <ExtratoPessoa
            membro={membroPessoa}
            parte={parteParaApi(partePessoa)}
            semServico={semServico.has(membroPessoa.id) && servico.modo !== 'nenhum'}
            servicoNaConta={temServico && servico.modo !== 'nenhum'}
          >
            <OutrasPessoas atual={membroPessoa.id} ids={participantes} membros={membros} aoEscolher={setVendoPessoa} />
          </ExtratoPessoa>
        )}
      </Folha>

      <Folha aberta={mexendoServico} aoFechar={() => setMexendoServico(false)} titulo="Taxa de serviço">
        {mexendoServico && divisao && (
          <TaxaServico
            servico={servico}
            modoPadrao={grupo.data.grupo.config.servico.modo === 'igual' ? 'igual' : 'proporcional'}
            participantes={participantes}
            membros={membros}
            servicoDe={new Map(divisao.partes.map((p) => [p.membroId, p.servicoCentavos]))}
            dispensadoCentavos={divisao.servicoDispensadoCentavos}
            aoMudar={(s) => void mudarServico(s)}
            ocupado={acao.isPending}
          />
        )}
      </Folha>

      <Folha
        aberta={convidando}
        aoFechar={() => {
          setConvidando(false);
          if (busca.get('convidar')) setBusca({}, { replace: true });
        }}
        titulo="Chamar a galera pra conta"
      >
        {convidando && <ConviteRole slug={slug} roleId={roleId} nomeRole={r.nome} />}
      </Folha>

      <Folha aberta={quemFoi} aoFechar={() => setQuemFoi(false)} titulo="Quem foi">
        <QuemFoi
          slug={slug}
          roleId={roleId}
          dados={role.data}
          membros={grupo.data.membros}
          aoAtualizar={(novo) => cliente.setQueryData(chaves.role(slug, roleId), novo)}
          aoCancelar={async () => {
            await api('POST', `/api/grupos/${slug}/roles/${roleId}/cancelar`, { slug, corpo: {} });
            invalidarDinheiro(cliente, slug);
            navegar(`/g/${slug}`);
          }}
          aoExcluir={souAdmin ? excluir : undefined}
        />
      </Folha>
    </main>
  );
}

/** Gerenciar quem está no rolê: tira quem não foi, põe quem chegou. */
function QuemFoi({
  slug,
  roleId,
  dados,
  membros,
  aoAtualizar,
  aoCancelar,
  aoExcluir,
}: {
  slug: string;
  roleId: string;
  dados: RoleCompleto;
  membros: Membro[];
  aoAtualizar: (r: RoleCompleto) => void;
  aoCancelar: () => Promise<void>;
  /** Só pra quem criou o rolê. */
  aoExcluir?: () => Promise<void>;
}) {
  const avisos = useAvisos();
  const cliente = useQueryClient();
  const noRole = new Set(dados.participantes.map((p) => p.membroId));
  // Galera do grupo + quem veio de outro grupo e está neste rolê.
  const visiveis = membros.filter((m) => !m.soDoRole || noRole.has(m.id));
  const deFora = usePessoasDeOutrosGrupos(membros.filter((m) => !m.soDoRole || noRole.has(m.id)));
  const chamar = async (pessoaId: string) => {
    try {
      const r = await api<RoleCompleto>('POST', `/api/grupos/${slug}/roles/${roleId}/participantes`, { slug, corpo: { pessoas: [pessoaId] } });
      await cliente.invalidateQueries({ queryKey: chaves.grupo(slug) });
      aoAtualizar(r);
    } catch (e) {
      avisos.erro(e);
    }
  };
  const alternar = async (m: Membro) => {
    try {
      const r = noRole.has(m.id)
        ? await api<RoleCompleto>('DELETE', `/api/grupos/${slug}/roles/${roleId}/participantes/${m.id}`, { slug })
        : await api<RoleCompleto>('POST', `/api/grupos/${slug}/roles/${roleId}/participantes`, { slug, corpo: { membroIds: [m.id] } });
      aoAtualizar(r);
    } catch (e) {
      avisos.erro(e);
    }
  };
  return (
    <div className="coluna">
      <div className="linha" style={{ flexWrap: 'wrap', gap: 8 }}>
        {visiveis.map((m) => (
          <button key={m.id} className="chip" aria-pressed={noRole.has(m.id)} onClick={() => void alternar(m)}>
            <Avatar membro={m} tam={30} />
            {m.nome}
          </button>
        ))}
      </div>
      <OutrosGrupos pessoas={deFora} aoTocar={(p) => void chamar(p.id)} />
      <p className="mini">Tirar alguém do rolê não tira do grupo. Os itens que eram só dele voltam a ficar sem dono.</p>
      <Link to={`/g/${slug}/galera`} className="botao">
        <Icone nome="mais" /> Cadastrar alguém novo
      </Link>
      <button
        className="botao botao--perigo"
        onClick={() => {
          if (window.confirm('Cancelar este rolê? Os itens ficam guardados, mas ninguém é cobrado.')) {
            void aoCancelar().catch((e: ErroApi) => avisos.erro(e));
          }
        }}
      >
        Cancelar rolê
      </button>
      {aoExcluir && (
        <button className="botao botao--texto" style={{ color: 'var(--vermelho)', justifySelf: 'center' }} onClick={() => void aoExcluir()}>
          excluir rolê de vez
        </button>
      )}
    </div>
  );
}

/** Rolê fechado/cancelado: resumo de quem pagou quanto e atalho pros envios. */
function RoleEncerrado({ slug, dados, membros, aoExcluir }: { slug: string; dados: RoleCompleto; membros: Map<string, Membro>; aoExcluir?: () => Promise<void> }) {
  const r = dados.role;
  const avisos = useAvisos();
  const cliente = useQueryClient();
  const [vendo, setVendo] = useState<string | null>(null);
  const servico = r.configDivisao.servico;
  const servicoNaConta = servico.modo !== 'nenhum' && casaCobraServico(servico);
  const parteVendo = vendo ? dados.divisao.partes.find((p) => p.membroId === vendo) : undefined;
  const membroVendo = vendo ? membros.get(vendo) : undefined;
  const reabrir = async () => {
    if (!window.confirm('Reabrir? As cobranças deste rolê serão canceladas e você poderá editar de novo.')) return;
    try {
      await api('POST', `/api/grupos/${slug}/roles/${r.id}/reabrir`, { slug, corpo: {} });
      await cliente.invalidateQueries({ queryKey: chaves.role(slug, r.id) });
      invalidarDinheiro(cliente, slug);
    } catch (e) {
      avisos.erro(e);
    }
  };
  return (
    <main className="pagina">
      <header className="cabecalho">
        <Link to={`/g/${slug}/roles`} className="botao botao--icone" aria-label="Voltar">
          <Icone nome="voltar" />
        </Link>
        <h1 className="letreiro">
          <span className="sobre">{r.status === 'fechado' ? 'Conta fechada' : 'Cancelado'}</span>
          {r.nome}
        </h1>
      </header>
      <section className="conta">
        {dados.divisao.partes.map((p) => {
          const m = membros.get(p.membroId);
          return (
            <button key={p.membroId} className="conta__linha conta__linha--toque" onClick={() => setVendo(p.membroId)}>
              <span className="linha" style={{ gap: 8 }}>
                {m && <Avatar membro={m} tam={28} />}
                {m?.nome}
                {r.pagadorId === p.membroId && r.modoPagamento === 'um_paga' && <span className="etiqueta etiqueta--ok">pagou</span>}
              </span>
              <span className="conta__pontos" />
              <span className="dinheiro">{reais(p.totalCentavos)}</span>
            </button>
          );
        })}
        <div className="separador" style={{ margin: '6px 0' }} />
        <div className="conta__linha conta__total">
          <span>total</span>
          <span className="conta__pontos" />
          <span className="dinheiro">{reais(dados.divisao.totalContaCentavos)}</span>
        </div>
        <span className="mini">Toca num nome pra ver o que ficou com a pessoa.</span>
      </section>
      <BotaoFotosComanda slug={slug} dados={dados} />
      <Folha aberta={parteVendo != null && membroVendo != null} aoFechar={() => setVendo(null)} titulo="O que ficou com cada um">
        {parteVendo && membroVendo && (
          <ExtratoPessoa
            membro={membroVendo}
            parte={parteVendo}
            semServico={(servico.semServico ?? []).includes(membroVendo.id)}
            servicoNaConta={servicoNaConta}
          >
            <OutrasPessoas atual={membroVendo.id} ids={dados.divisao.partes.map((p) => p.membroId)} membros={membros} aoEscolher={setVendo} />
          </ExtratoPessoa>
        )}
      </Folha>
      {r.status === 'fechado' && (
        <>
          <Link to={`/g/${slug}/r/${r.id}/enviar`} className="botao botao--zap botao--grande">
            <Icone nome="zap" /> Mensagens do zap
          </Link>
          <button className="botao botao--texto" onClick={() => void reabrir()}>
            reabrir pra corrigir
          </button>
        </>
      )}
      {aoExcluir && (
        <button className="botao botao--texto" style={{ color: 'var(--vermelho)' }} onClick={() => void aoExcluir()}>
          excluir rolê de vez
        </button>
      )}
    </main>
  );
}
