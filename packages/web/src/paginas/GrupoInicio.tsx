import { Link, useParams } from 'react-router';
import { useGrupo, useRoles, useSaldos } from '../api/consultas';
import { Avatar } from '../componentes/Avatar';
import { dataHora, primeiroNome, reais } from '../util/formato';

/** Início do grupo: botão grande de novo rolê, saldos e o que está aberto. */
export function GrupoInicio() {
  const { slug = '' } = useParams();
  const grupo = useGrupo(slug);
  const roles = useRoles(slug);
  const saldos = useSaldos(slug);
  const eu = grupo.data?.eu;
  const membro = (id: string) => grupo.data?.membros.find((m) => m.id === id);
  const abertos = roles.data?.roles.filter((r) => r.status === 'aberto') ?? [];
  const meu = saldos.data?.meu;

  return (
    <main className="pagina">
      <header className="cabecalho">
        <h1 className="letreiro">
          <span className="sobre">{grupo.data?.grupo.nome}</span>
          Fala, {primeiroNome(eu?.nome ?? '')}!
        </h1>
        <Link to={`/g/${slug}/eu`} aria-label="Meu perfil">
          {eu && <Avatar membro={eu} tam={44} />}
        </Link>
      </header>

      <Link to={`/g/${slug}/novo-role`} className="botao botao--chope botao--grande" style={{ textDecoration: 'none', minHeight: 72, fontSize: '1.2rem' }}>
        📸 Novo rolê
      </Link>

      {abertos.length > 0 && (
        <section className="secao">
          <h2>Rolê rolando</h2>
          {abertos.map((r) => (
            <Link key={r.id} to={`/g/${slug}/r/${r.id}`} className="vidro vidro--ambar cartao" style={{ textDecoration: 'none', color: 'inherit', display: 'grid', gap: 6 }}>
              <div className="linha linha--entre">
                <strong style={{ fontSize: '1.1rem' }}>{r.nome}</strong>
                <span className="dinheiro" style={{ fontWeight: 700 }}>{reais(r.totalContaCentavos)}</span>
              </div>
              <div className="linha linha--entre mini">
                <span>
                  {r.quantidadeItens} itens · {r.participantes.length} pessoas
                </span>
                {r.pendenteCentavos > 0 ? <span className="etiqueta etiqueta--alerta">{reais(r.pendenteCentavos)} sem dono</span> : <span className="etiqueta etiqueta--ok">pronto pra fechar</span>}
              </div>
            </Link>
          ))}
        </section>
      )}

      <section className="secao">
        <h2>Suas contas</h2>
        <div className="linha" style={{ gap: 10 }}>
          <Link to={`/g/${slug}/saldos`} className="vidro cartao" style={{ flex: 1, textDecoration: 'none', color: 'inherit' }}>
            <div className="mini">Te devem</div>
            <div className="dinheiro letreiro" style={{ fontSize: '1.5rem', color: '#9cf0bf' }}>
              {reais(meu?.totalMeDevem ?? 0)}
            </div>
          </Link>
          <Link to={`/g/${slug}/saldos`} className="vidro cartao" style={{ flex: 1, textDecoration: 'none', color: 'inherit' }}>
            <div className="mini">Você deve</div>
            <div className="dinheiro letreiro" style={{ fontSize: '1.5rem', color: (meu?.totalDevo ?? 0) > 0 ? '#ffab9d' : undefined }}>
              {reais(meu?.totalDevo ?? 0)}
            </div>
          </Link>
        </div>
        {meu && meu.devo.length > 0 && (
          <div className="vidro cartao coluna">
            {meu.devo.map((d) => {
              const credor = membro(d.credorId);
              return (
                <div key={d.credorId} className="linha linha--entre">
                  <span className="linha" style={{ gap: 8 }}>
                    {credor && <Avatar membro={credor} tam={28} />} Pra {credor?.nome}
                  </span>
                  <strong className="dinheiro">{reais(d.valorCentavos)}</strong>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="secao">
        <h2>Últimos rolês</h2>
        {roles.data?.roles.filter((r) => r.status === 'fechado').slice(0, 4).map((r) => (
          <Link key={r.id} to={`/g/${slug}/r/${r.id}`} className="vidro cartao linha linha--entre" style={{ textDecoration: 'none', color: 'inherit' }}>
            <span>
              <strong>{r.nome}</strong>
              <div className="mini">{dataHora(r.data)}</div>
            </span>
            <span style={{ textAlign: 'right' }}>
              <div className="dinheiro" style={{ fontWeight: 700 }}>{reais(r.totalContaCentavos)}</div>
              {r.minhaParteCentavos != null && <div className="mini">sua parte {reais(r.minhaParteCentavos)}</div>}
            </span>
          </Link>
        ))}
        {roles.data && roles.data.roles.length === 0 && (
          <div className="lousa">
            <p className="giz" style={{ margin: 0 }}>
              Primeiro rolê? Toca em "Novo rolê", escolhe quem foi e tira a foto da comanda. O garçom aqui faz as contas. 🍻
            </p>
          </div>
        )}
      </section>
    </main>
  );
}
