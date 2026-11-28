import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { api, ErroApi } from '../api/cliente';
import { sessoes } from '../api/sessoes';
import type { Grupo, Membro } from '../api/tipos';
import { vibrar } from '../util/formato';

/**
 * Teclado de PIN de vidro. Errou? O visor treme. Muitos erros? Avisa até
 * quando está travado.
 */
export function EntrarGrupo({ slug, aoEntrar }: { slug: string; aoEntrar: () => void }) {
  const info = useQuery({ queryKey: ['acesso', slug], queryFn: () => api<{ nome: string; travadoAte: string | null }>('GET', `/api/acesso/${slug}`), retry: false });
  const [pin, setPin] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [tremendo, setTremendo] = useState(false);
  const [enviando, setEnviando] = useState(false);

  const tentar = useCallback(
    async (codigo: string) => {
      setEnviando(true);
      try {
        const r = await api<{ token: string; grupo: Grupo; membros: Membro[] }>('POST', `/api/acesso/${slug}`, { corpo: { pin: codigo } });
        sessoes.salvar({ slug, token: r.token, nomeGrupo: r.grupo.nome, membroId: null });
        aoEntrar();
      } catch (e) {
        vibrar(60);
        setTremendo(true);
        window.setTimeout(() => setTremendo(false), 450);
        setPin('');
        if (e instanceof ErroApi && e.codigo === 'pin_travado') setErro('Muitas tentativas. Espera uns minutos.');
        else if (e instanceof ErroApi && (e.detalhes as { travadoAte?: string | null })?.travadoAte) setErro('Errou demais: travado por uns minutos.');
        else setErro(e instanceof Error ? e.message : 'PIN errado.');
      } finally {
        setEnviando(false);
      }
    },
    [slug, aoEntrar],
  );

  useEffect(() => {
    if (pin.length === 4 && !enviando) void tentar(pin);
  }, [pin, enviando, tentar]);

  const tecla = (d: string) => {
    vibrar();
    setErro(null);
    setPin((p) => (p.length < 4 ? p + d : p));
  };

  if (info.isError) {
    return (
      <main className="pagina">
        <div className="vidro cartao vazio">
          <p className="letreiro" style={{ fontSize: '1.4rem' }}>Grupo não encontrado</p>
          <p className="discreto">Confere se o link está completo.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="pagina" style={{ alignContent: 'center', minHeight: '100dvh' }}>
      <header style={{ textAlign: 'center', display: 'grid', gap: 6 }}>
        <span className="mini" style={{ textTransform: 'uppercase', letterSpacing: '.12em' }}>
          Entrar no grupo
        </span>
        <h1 className="letreiro" style={{ fontSize: '2rem' }}>
          {info.data?.nome ?? '…'}
        </h1>
        <p className="giz" style={{ margin: 0 }}>qual é o PIN da mesa?</p>
      </header>

      <div
        className="linha"
        style={{ justifyContent: 'center', gap: 16, margin: '8px 0', transform: tremendo ? 'translateX(0)' : undefined, animation: tremendo ? 'tremer .4s' : undefined }}
        aria-label={`${pin.length} de 4 dígitos`}
      >
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            style={{
              width: 18,
              height: 18,
              borderRadius: '50%',
              border: '2px solid rgba(255,244,220,.7)',
              background: i < pin.length ? 'linear-gradient(180deg,#ffd36b,#e08a12)' : 'transparent',
              boxShadow: i < pin.length ? '0 0 14px rgba(246,183,60,.6)' : 'none',
              transition: 'all .2s',
            }}
          />
        ))}
      </div>
      <p role="alert" style={{ textAlign: 'center', minHeight: 22, margin: 0, color: '#ffab9d', fontWeight: 600 }}>
        {erro}
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14, width: 'min(100%, 320px)', margin: '0 auto' }}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((d, i) =>
          d === '' ? (
            <span key={i} />
          ) : (
            <button
              key={i}
              className="vidro"
              style={{ aspectRatio: '1', borderRadius: '50%', fontSize: d === '⌫' ? '1.4rem' : '1.7rem', fontWeight: 600 }}
              disabled={enviando}
              onClick={() => (d === '⌫' ? setPin((p) => p.slice(0, -1)) : tecla(d))}
              aria-label={d === '⌫' ? 'Apagar' : d}
            >
              {d}
            </button>
          ),
        )}
      </div>
      <style>{`@keyframes tremer{20%,60%{transform:translateX(-10px)}40%,80%{transform:translateX(10px)}}`}</style>
    </main>
  );
}
