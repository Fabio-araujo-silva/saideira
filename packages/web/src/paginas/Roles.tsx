import { Link, useParams } from 'react-router';
import { useRoles } from '../api/consultas';
import { Carregando } from '../componentes/Controles';
import { dataHora, reais } from '../util/formato';
import { Icone } from '../componentes/Icone';

const STATUS = {
  aberto: { rotulo: 'aberto', classe: 'etiqueta--alerta' },
  fechado: { rotulo: 'fechado', classe: 'etiqueta--ok' },
  cancelado: { rotulo: 'cancelado', classe: '' },
} as const;

export function Roles() {
  const { slug = '' } = useParams();
  const roles = useRoles(slug);
  if (!roles.data) return <Carregando />;
  return (
    <main className="pagina">
      <header className="cabecalho">
        <h1 className="letreiro">Rolês</h1>
        <Link to={`/g/${slug}/novo-role`} className="botao botao--chope botao--pequeno" style={{ textDecoration: 'none' }}>
          <Icone nome="mais" tam={20} /> Novo
        </Link>
      </header>
      {roles.data.roles.length === 0 && (
        <div className="lousa">
          <p className="giz" style={{ margin: 0 }}>Nenhum rolê ainda. Bora marcar um?</p>
        </div>
      )}
      {roles.data.roles.map((r) => (
        <Link key={r.id} to={`/g/${slug}/r/${r.id}`} className="quadro cartao" style={{ textDecoration: 'none', color: 'inherit', display: 'grid', gap: 4 }}>
          <div className="linha linha--entre">
            <strong>{r.nome}</strong>
            <span className="dinheiro" style={{ fontWeight: 700 }}>{reais(r.totalContaCentavos)}</span>
          </div>
          <div className="linha linha--entre mini">
            <span>
              {dataHora(r.data)}
              {r.local ? ` · ${r.local}` : ''}
            </span>
            <span className={`etiqueta ${STATUS[r.status].classe}`}>{STATUS[r.status].rotulo}</span>
          </div>
          {r.minhaParteCentavos != null && r.status !== 'cancelado' && <span className="mini">sua parte: {reais(r.minhaParteCentavos)}</span>}
        </Link>
      ))}
    </main>
  );
}
