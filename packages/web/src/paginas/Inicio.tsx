import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { sessoes, type SessaoGrupo } from '../api/sessoes';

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
    <main className="pagina" style={{ alignContent: 'start' }}>
      <header style={{ textAlign: 'center', padding: '28px 0 8px', display: 'grid', gap: 10, justifyItems: 'center' }}>
        <img src="/icone.svg" alt="" width={92} height={92} style={{ filter: 'drop-shadow(0 12px 30px rgba(224,138,18,.35))' }} />
        <h1 className="letreiro" style={{ fontSize: '2.6rem', lineHeight: 1 }}>
          Saideira
        </h1>
        <p className="giz" style={{ margin: 0 }}>
          tira a foto da comanda, o resto é com a gente
        </p>
      </header>

      {grupos.length > 0 && (
        <section className="secao">
          <h2>Seus grupos</h2>
          {grupos.map((g) => (
            <Link key={g.slug} to={`/g/${g.slug}`} className="vidro cartao linha linha--entre" style={{ textDecoration: 'none', color: 'inherit' }}>
              <span style={{ fontWeight: 700, fontSize: '1.05rem' }}>{g.nomeGrupo}</span>
              <span aria-hidden="true">›</span>
            </Link>
          ))}
        </section>
      )}

      <Link to="/novo" className="botao botao--chope botao--grande" style={{ textDecoration: 'none' }}>
        🍻 Criar um grupo
      </Link>

      <section className="vidro cartao coluna">
        <label className="campo">
          <span>Recebeu o link de um grupo?</span>
          <input className="entrada" placeholder="Cole o link aqui" value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && entrarPeloLink()} />
        </label>
        <button className="botao" onClick={entrarPeloLink} disabled={!link.trim()}>
          Entrar no grupo
        </button>
      </section>

      <p className="mini" style={{ textAlign: 'center' }}>
        Feito pra dividir a conta do bar sem ninguém sacar a calculadora.
      </p>
    </main>
  );
}
