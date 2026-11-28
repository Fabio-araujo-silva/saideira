import { restoParaTodos, tocarComPincel, tornarComum, modoItem, type Porcao } from '@saideira/nucleo';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, ErroApi } from '../../api/cliente';
import { chaves, invalidarDinheiro, useAcaoRole, useGrupo, useRole } from '../../api/consultas';
import type { ItemApi, Membro, RoleCompleto } from '../../api/tipos';
import { Avatar } from '../../componentes/Avatar';
import { useAvisos } from '../../componentes/Avisos';
import { Carregando, CopoAmericano, Folha } from '../../componentes/Controles';
import { prepararFoto } from '../../util/imagem';
import { reais, vibrar } from '../../util/formato';
import { Garcom } from './Garcom';
import { ItemCartao } from './ItemCartao';
import { ItemEditor, type CamposItem } from './ItemEditor';
import { useAtribuicao } from './useAtribuicao';

const TODOS = '__todos__';

/**
 * O coração do app: atribuir cada consumo da comanda às pessoas.
 * Escolhe gente no pincel lá em cima e vai tocando nos itens.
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

  const [pincel, setPincel] = useState<string[]>([]);
  const [editando, setEditando] = useState<ItemApi | 'novo' | null>(null);
  const [lendo, setLendo] = useState(false);
  const [quemFoi, setQuemFoi] = useState(false);
  const [tocado, setTocado] = useState<string | null>(null);
  const inputFoto = useRef<HTMLInputElement>(null);

  const membros = useMemo(() => new Map<string, Membro>((grupo.data?.membros ?? []).map((m) => [m.id, m])), [grupo.data?.membros]);

  const tocarItem = useCallback(
    (item: ItemApi) => {
      if (pincel.length === 0) {
        setEditando(item);
        return;
      }
      vibrar();
      setTocado(item.id);
      window.setTimeout(() => setTocado(null), 450);
      let novas: Porcao[];
      if (pincel[0] === TODOS) novas = modoItem(item) === 'comum' ? [] : tornarComum(item);
      else novas = tocarComPincel({ ...item }, pincel, participantes);
      aplicar(item.id, novas);
    },
    [pincel, participantes, aplicar],
  );

  const restoComum = () => {
    for (const item of itens) {
      if (item.tipo === 'desconto' && item.porcoes.length === 0) continue;
      const novas = restoParaTodos({ ...item });
      if (novas !== item.porcoes) aplicar(item.id, novas);
    }
    avisos.mostrar('O resto foi pra todo mundo.');
  };

  const mandarFotos = async (arquivos: FileList | null) => {
    if (!arquivos || arquivos.length === 0) return;
    setLendo(true);
    try {
      const imagens = await Promise.all([...arquivos].slice(0, 4).map((a) => prepararFoto(a)));
      const r = await acao.mutateAsync({ metodo: 'POST', caminho: '/comandas', corpo: { imagens } });
      const problemas = r.leitura?.problemas.length ?? 0;
      avisos.mostrar(problemas ? `Li ${r.leitura?.itensLidos} itens — confere os destacados.` : `Li ${r.leitura?.itensLidos} itens. Agora diz de quem é cada um!`);
    } catch (e) {
      avisos.erro(e);
    } finally {
      setLendo(false);
      if (inputFoto.current) inputFoto.current.value = '';
    }
  };

  const salvarItem = async (campos: CamposItem) => {
    const soma = campos.porcoes.reduce((s, p) => s + p.quantidade, 0);
    const corpo = { ...campos, porcoes: soma > campos.quantidade ? [] : campos.porcoes };
    try {
      if (editando === 'novo') await acao.mutateAsync({ metodo: 'POST', caminho: '/itens', corpo });
      else if (editando) await acao.mutateAsync({ metodo: 'PATCH', caminho: `/itens/${editando.id}`, corpo });
      setEditando(null);
    } catch (e) {
      avisos.erro(e);
    }
  };

  const excluirItem = async (item: ItemApi) => {
    try {
      await acao.mutateAsync({ metodo: 'DELETE', caminho: `/itens/${item.id}` });
      setEditando(null);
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
  if (r.status !== 'aberto') return <RoleEncerrado slug={slug} dados={role.data} membros={membros} />;

  const totais = divisao?.partes ?? [];
  const pendente = divisao?.pendenteCentavos ?? 0;
  const semItens = itens.length === 0;
  const lendoAgora = lendo || acao.isPending;

  return (
    <main className="pagina" style={{ paddingBottom: 200 }}>
      <header className="cabecalho">
        <Link to={`/g/${slug}`} className="botao botao--icone" aria-label="Voltar">
          ‹
        </Link>
        <h1 className="letreiro">
          <span className="sobre">{r.local ?? 'Rolê'}</span>
          {r.nome}
        </h1>
        <button className="botao botao--icone" onClick={() => setQuemFoi(true)} aria-label="Quem foi">
          👥
        </button>
      </header>

      <input ref={inputFoto} type="file" accept="image/*" capture="environment" multiple hidden onChange={(e) => void mandarFotos(e.target.files)} />

      {lendoAgora && lendo ? (
        <div className="vidro cartao">
          <CopoAmericano legenda="lendo a comanda… já já sai" />
        </div>
      ) : semItens ? (
        <section className="vidro vidro--ambar cartao coluna" style={{ justifyItems: 'center', textAlign: 'center', padding: '28px 18px' }}>
          <span style={{ fontSize: '3rem' }}>🧾</span>
          <strong style={{ fontSize: '1.2rem' }}>Tira a foto da comanda</strong>
          <span className="discreto">A IA lê os itens e você só diz de quem é cada um.</span>
          <button className="botao botao--chope botao--grande" onClick={() => inputFoto.current?.click()} disabled={!grupo.data.recursos.leituraComanda}>
            📸 Fotografar comanda
          </button>
          {!grupo.data.recursos.leituraComanda && <span className="mini">Leitura automática desligada neste servidor.</span>}
          <button className="botao" onClick={() => setEditando('novo')}>
            ✍️ Digitar os itens
          </button>
        </section>
      ) : null}

      {!semItens && (
        <div className="pincel vidro">
          <div className="dica">{pincel.length ? 'Agora toca nos itens que são dele(s) ✋' : 'Escolhe quem e toca nos itens · sem ninguém escolhido, toque edita'}</div>
          <div className="rolar-x">
            <button className="chip chip--sem-avatar" aria-pressed={pincel[0] === TODOS} onClick={() => setPincel((p) => (p[0] === TODOS ? [] : [TODOS]))}>
              👥 Todos
            </button>
            {participantes.map((id) => {
              const m = membros.get(id);
              if (!m) return null;
              const ativo = pincel.includes(id);
              return (
                <button
                  key={id}
                  className="chip"
                  aria-pressed={ativo}
                  onClick={() => {
                    vibrar();
                    setPincel((p) => {
                      const sem = p.filter((x) => x !== TODOS);
                      return ativo ? sem.filter((x) => x !== id) : [...sem, id];
                    });
                  }}
                >
                  <Avatar membro={m} tam={30} />
                  {m.nome.split(' ')[0]}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {!semItens && grupo.data.recursos.leituraComanda && <Garcom slug={slug} roleId={roleId} aoAntes={salvarAgora} />}

      {role.data.conferencia.length > 0 && (
        <div className="vidro cartao" style={{ borderColor: 'rgba(246,183,60,.6)' }}>
          <strong>⚠️ Confere com a comanda</strong>
          <ul className="mini" style={{ margin: '6px 0 0', paddingLeft: 18 }}>
            {role.data.conferencia.map((p, i) => (
              <li key={i}>{textoProblema(p)}</li>
            ))}
          </ul>
        </div>
      )}

      {!semItens && (
        <section className="coluna" style={{ gap: 10 }}>
          {itens.map((item) => (
            <ItemCartao key={item.id} item={item} participantes={participantes} membros={membros} aoTocar={tocarItem} tocado={tocado === item.id} />
          ))}
          <div className="linha" style={{ gap: 8 }}>
            <button className="botao" style={{ flex: 1 }} onClick={() => setEditando('novo')}>
              ＋ Item
            </button>
            {grupo.data.recursos.leituraComanda && (
              <button className="botao" style={{ flex: 1 }} onClick={() => inputFoto.current?.click()}>
                📸 Mais uma foto
              </button>
            )}
          </div>
          {divisao && divisao.servicoTotalCentavos > 0 && (
            <p className="mini" style={{ textAlign: 'center', margin: 0 }}>
              Serviço {reais(divisao.servicoTotalCentavos)} ({r.configDivisao.servico.modo === 'igual' ? 'igual pra todos' : 'proporcional ao consumo'}) · Conta {reais(divisao.totalContaCentavos)}
            </p>
          )}
        </section>
      )}

      {!semItens && (
        <div className="barra-fixa vidro vidro--escuro">
          <div className="totais">
            {totais.map((p) => {
              const m = membros.get(p.membroId);
              if (!m) return null;
              return (
                <div key={p.membroId} className="total-pessoa">
                  <Avatar membro={m} tam={26} />
                  <span>{m.nome.split(' ')[0]}</span>
                  <strong className="dinheiro">{reais(p.totalCentavos)}</strong>
                </div>
              );
            })}
          </div>
          <div className="linha" style={{ gap: 8 }}>
            {pendente > 0 ? (
              <>
                <button className="botao" style={{ flex: 1 }} onClick={restoComum}>
                  Resto é comum
                </button>
                <span className="etiqueta etiqueta--alerta dinheiro">{reais(pendente)} sem dono</span>
              </>
            ) : (
              <button className="botao botao--chope" style={{ flex: 1 }} onClick={() => void irFechar()} disabled={salvando}>
                Fechar a conta →
              </button>
            )}
          </div>
        </div>
      )}

      <Folha aberta={editando != null} aoFechar={() => setEditando(null)} titulo={editando === 'novo' ? 'Novo item' : 'Item'}>
        {editando != null && (
          <ItemEditor
            key={editando === 'novo' ? 'novo' : editando.id}
            item={editando === 'novo' ? null : editando}
            participantes={participantes}
            membros={membros}
            aoSalvar={(c) => void salvarItem(c)}
            aoExcluir={editando !== 'novo' ? () => void excluirItem(editando) : undefined}
          />
        )}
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
        />
      </Folha>
    </main>
  );
}

function textoProblema(p: RoleCompleto['conferencia'][number]): string {
  switch (p.codigo) {
    case 'subtotal_diverge':
      return `Itens somam ${reais(p.somaItensCentavos)}, mas o subtotal impresso é ${reais(p.impressoCentavos)}.`;
    case 'total_diverge':
      return `A conta deu ${reais(p.calculadoCentavos)}, mas o total impresso é ${reais(p.impressoCentavos)}.`;
    case 'linha_inconsistente':
      return `Uma linha não bate (quantidade × preço): ${reais(p.lidoCentavos)} lido, ${reais(p.esperadoCentavos)} esperado.`;
    case 'servico_atipico':
      return `Serviço de ${p.percentual}% — diferente do comum.`;
  }
}

/** Gerenciar quem está no rolê: tira quem não foi, põe quem chegou. */
function QuemFoi({
  slug,
  roleId,
  dados,
  membros,
  aoAtualizar,
  aoCancelar,
}: {
  slug: string;
  roleId: string;
  dados: RoleCompleto;
  membros: Membro[];
  aoAtualizar: (r: RoleCompleto) => void;
  aoCancelar: () => Promise<void>;
}) {
  const avisos = useAvisos();
  const noRole = new Set(dados.participantes.map((p) => p.membroId));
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
        {membros.map((m) => (
          <button key={m.id} className="chip" aria-pressed={noRole.has(m.id)} onClick={() => void alternar(m)}>
            <Avatar membro={m} tam={30} />
            {m.nome}
          </button>
        ))}
      </div>
      <p className="mini">Tirar alguém do rolê não tira do grupo. Os itens que eram só dele voltam a ficar sem dono.</p>
      <Link to={`/g/${slug}/galera`} className="botao">
        ＋ Cadastrar alguém novo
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
    </div>
  );
}

/** Rolê fechado/cancelado: resumo de quem pagou quanto e atalho pros envios. */
function RoleEncerrado({ slug, dados, membros }: { slug: string; dados: RoleCompleto; membros: Map<string, Membro> }) {
  const r = dados.role;
  const avisos = useAvisos();
  const cliente = useQueryClient();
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
          ‹
        </Link>
        <h1 className="letreiro">
          <span className="sobre">{r.status === 'fechado' ? 'Conta fechada' : 'Cancelado'}</span>
          {r.nome}
        </h1>
      </header>
      <section className="vidro cartao coluna">
        <div className="linha linha--entre">
          <span className="discreto">Total da conta</span>
          <strong className="dinheiro letreiro" style={{ fontSize: '1.4rem' }}>
            {reais(dados.divisao.totalContaCentavos)}
          </strong>
        </div>
        <div className="separador" />
        {dados.divisao.partes.map((p) => {
          const m = membros.get(p.membroId);
          return (
            <div key={p.membroId} className="linha linha--entre">
              <span className="linha" style={{ gap: 8 }}>
                {m && <Avatar membro={m} tam={28} />}
                {m?.nome}
                {r.pagadorId === p.membroId && r.modoPagamento === 'um_paga' && <span className="etiqueta etiqueta--ok">pagou</span>}
              </span>
              <strong className="dinheiro">{reais(p.totalCentavos)}</strong>
            </div>
          );
        })}
      </section>
      {r.status === 'fechado' && (
        <>
          <Link to={`/g/${slug}/r/${r.id}/enviar`} className="botao botao--zap botao--grande" style={{ textDecoration: 'none' }}>
            Ver mensagens do zap
          </Link>
          <button className="botao" onClick={() => void reabrir()}>
            Reabrir pra corrigir
          </button>
        </>
      )}
    </main>
  );
}
