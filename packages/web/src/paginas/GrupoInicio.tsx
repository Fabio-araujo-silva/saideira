import { Link, useParams } from 'react-router';
import { useGrupo, useRoles, useSaldos } from '../api/consultas';
import { Avatar } from '../componentes/Avatar';
import { Icone } from '../componentes/Icone';
import { dataHora, primeiroNome, reais } from '../util/formato';

/** Início do grupo: novo rolê, o que está rolando e as minhas contas. */
export function GrupoInicio() {
  const { slug = '' } = useParams();
  const grupo = useGrupo(slug);
  const roles = useRoles(slug);
  const saldos = useSaldos(slug);
  const eu = grupo.data?.eu;
  const membro = (id: string) => grupo.data?.membros.find((m) => m.id === id);
  const abertos = roles.data?.roles.filter((r) => r.status === 'aberto') ?? [];
  const fechados = roles.data?.roles.filter((r) => r.status === 'fechado').slice(0, 5) ?? [];
  const meu = saldos.data?.meu;

  return (
    <main className="pagina">
      <header className="cabecalho">
        <h1 className="letreiro">
          <span className="sobre">{grupo.data?.grupo.nome}</span>
          Fala, {primeiroNome(eu?.nome ?? '')}!
        </h1>
        <Link to={`/g/${slug}/eu`} aria-label="Meu perfil">
          {eu && <Avatar membro={eu} tam={46} />}
        </Link>
      </header>

      <Link to={`/g/${slug}/novo-role`} className="botao botao--chope botao--grande" style={{ minHeight: 68 }}>
        <Icone nome="camera" tam={28} /> Novo rolê
      </Link>

      {abertos.length > 0 && (
        <section className="secao">
          <h2>Rolando agora</h2>
          {abertos.map((r) => (
            <Link key={r.id} to={`/g/${slug}/r/${r.id}`} className="item" style={{ color: 'inherit', textDecoration: 'none' }}>
              <span className="item__nome">{r.nome}</span>
              <span className="item__pontos" />
              <span className="item__valor dinheiro">{reais(r.totalContaCentavos)}</span>
              <span className="item__rodape mini">
                {r.quantidadeItens} itens · {r.participantes.length} pessoas
                {r.pendenteCentavos > 0 ? (
                  <span className="etiqueta etiqueta--alerta">{reais(r.pendenteCentavos)} sem dono</span>
                ) : (
                  <span className="etiqueta etiqueta--ok">pronto pra fechar</span>
                )}
              </span>
            </Link>
          ))}
        </section>
      )}

      <section className="secao">
        <h2>Suas contas</h2>
        <Link to={`/g/${slug}/saldos`} className="linha" style={{ color: 'inherit', textDecoration: 'none', alignItems: 'stretch', gap: 0 }}>
          <div style={{ flex: 1, paddingRight: 12 }}>
            <div className="discreto">te devem</div>
            <div className="letreiro dinheiro cor-verde" style={{ fontSize: '2.1rem' }}>
              {reais(meu?.totalMeDevem ?? 0)}
            </div>
          </div>
          <div style={{ width: 2, background: 'var(--giz-fraco)', borderRadius: 2 }} />
          <div style={{ flex: 1, paddingLeft: 16 }}>
            <div className="discreto">você deve</div>
            <div className={`letreiro dinheiro ${(meu?.totalDevo ?? 0) > 0 ? 'cor-rosa' : ''}`} style={{ fontSize: '2.1rem' }}>
              {reais(meu?.totalDevo ?? 0)}
            </div>
          </div>
        </Link>
        {meu?.devo.map((d) => {
          const credor = membro(d.credorId);
          return (
            <div key={d.credorId} className="linha linha--entre discreto">
              <span className="linha" style={{ gap: 8 }}>
                {credor && <Avatar membro={credor} tam={26} />} pra {credor?.nome}
              </span>
              <span className="dinheiro">{reais(d.valorCentavos)}</span>
            </div>
          );
        })}
      </section>

      <section className="secao">
        <h2>Últimos rolês</h2>
        {fechados.map((r) => (
          <Link key={r.id} to={`/g/${slug}/r/${r.id}`} className="item" style={{ color: 'inherit', textDecoration: 'none' }}>
            <span className="item__nome">{r.nome}</span>
            <span className="item__pontos" />
            <span className="item__valor dinheiro">{reais(r.totalContaCentavos)}</span>
            <span className="item__rodape mini">
              {dataHora(r.data)}
              {r.minhaParteCentavos != null && <> · sua parte {reais(r.minhaParteCentavos)}</>}
            </span>
          </Link>
        ))}
        {roles.data && fechados.length === 0 && abertos.length === 0 && (
          <p className="lousa" style={{ margin: 0 }}>
            Primeiro rolê? Toca em "Novo rolê", marca quem foi e fotografa a comanda. As contas ficam com a gente.
          </p>
        )}
      </section>

      <Link
        to="/"
        className="botao botao--texto"
        style={{ justifySelf: 'center' }}
        onClick={() => sessionStorage.setItem('saideira:ficou-no-inicio', '1')}
      >
        seus grupos · criar outro
      </Link>
    </main>
  );
}
