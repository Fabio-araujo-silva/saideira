import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { sessoes, type SessaoGrupo } from '../api/sessoes';
import { Icone } from '../componentes/Icone';

/** Primeira tela: meus grupos, criar um novo ou colar o link de um grupo. */
export function Inicio() {
  const [grupos, setGrupos] = useState<SessaoGrupo[]>(sessoes.todas());
  const [link, setLink] = useState('');
  const navegar = useNavigate();

  useEffect(() => {
    const atualizar = () => setGrupos(sessoes.todas());
    window.addEventListener('saideira:sessoes', atualizar);
    return () => window.removeEventListener('saideira:sessoes', atualizar);
  }, []);

  // Um grupo só? Vai direto, sem tela no meio.
  useEffect(() => {
    if (grupos.length === 1 && !sessionStorage.getItem('saideira:ficou-no-inicio')) {
      navegar(`/g/${grupos[0]!.slug}`, { replace: true });
    }
  }, [grupos, navegar]);

  const entrarPeloLink = () => {
    const casamento = /\/g\/([A-Za-z0-9]{6,})/.exec(link) ?? /^([A-Za-z0-9]{6,})$/.exec(link.trim());
    if (casamento) navegar(`/g/${casamento[1]}`);
  };

  return (
    <main className="pagina" style={{ alignContent: 'start', gap: 28 }}>
      <header style={{ textAlign: 'center', padding: '36px 0 4px', display: 'grid', gap: 12, justifyItems: 'center' }}>
        <img src="/icone.svg" alt="" width={104} height={104} />
        <h1 className="letreiro" style={{ fontSize: '3.4rem' }}>
          Saideira
        </h1>
        <p className="giz" style={{ margin: 0, fontSize: '1.25rem' }}>
          tira a foto da comanda, <span className="sublinhado">o resto é com a gente</span>
        </p>
      </header>

      {grupos.length > 0 && (
        <section className="secao">
          <h2>Seus grupos</h2>
          {grupos.map((g) => (
            <Link key={g.slug} to={`/g/${g.slug}`} className="item" style={{ color: 'inherit', textDecoration: 'none', gridTemplateColumns: '1fr auto' }}>
              <span className="item__nome">{g.nomeGrupo}</span>
              <Icone nome="seguir" tam={22} />
            </Link>
          ))}
        </section>
      )}

      <Link to="/novo" className="botao botao--chope botao--grande">
        <Icone nome="mais" /> Criar um grupo
      </Link>

      <section className="coluna">
        <label className="campo">
          <span>Recebeu o link de um grupo?</span>
          <input className="entrada" placeholder="cola o link aqui" value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && entrarPeloLink()} />
        </label>
        <button className="botao" onClick={entrarPeloLink} disabled={!link.trim()}>
          Entrar no grupo
        </button>
      </section>
    </main>
  );
}
