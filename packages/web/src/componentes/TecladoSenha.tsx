import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ErroApi } from '../api/cliente';
import { vibrar } from '../util/formato';

/**
 * Teclado de senha de 4 dígitos desenhado a giz. Manda sozinho ao
 * completar (sem botão de "entrar"). Errou? O visor treme e limpa.
 */
export function TecladoSenha({
  titulo,
  sobre,
  dica,
  tentar,
  rodape,
}: {
  titulo: ReactNode;
  sobre?: ReactNode;
  dica: string;
  tentar: (pin: string) => Promise<void>;
  /** Linha discreta embaixo do teclado (trocar número, esqueci…). */
  rodape?: ReactNode;
}) {
  const [pin, setPin] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [tremendo, setTremendo] = useState(false);
  const [enviando, setEnviando] = useState(false);

  const enviar = useCallback(
    async (codigo: string) => {
      setEnviando(true);
      try {
        await tentar(codigo);
      } catch (e) {
        vibrar(60);
        setTremendo(true);
        window.setTimeout(() => setTremendo(false), 450);
        setPin('');
        if (e instanceof ErroApi && e.codigo === 'pin_travado') setErro('Muitas tentativas. Espera uns minutos.');
        else if (e instanceof ErroApi && (e.detalhes as { travadoAte?: string | null })?.travadoAte) setErro('Errou demais: travado por uns minutos.');
        else setErro(e instanceof Error ? e.message : 'Senha errada.');
      } finally {
        setEnviando(false);
      }
    },
    [tentar],
  );

  useEffect(() => {
    if (pin.length === 4 && !enviando) void enviar(pin);
  }, [pin, enviando, enviar]);

  // Teclado físico também (no computador).
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) setPin((p) => (p.length < 4 ? p + e.key : p));
      else if (e.key === 'Backspace') setPin((p) => p.slice(0, -1));
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, []);

  const tocar = (d: string) => {
    vibrar();
    setErro(null);
    setPin((p) => (p.length < 4 ? p + d : p));
  };

  return (
    <main className="pagina" style={{ alignContent: 'center', minHeight: '100dvh' }}>
      <header style={{ textAlign: 'center', display: 'grid', gap: 6 }}>
        {sobre && <span className="discreto">{sobre}</span>}
        <h1 className="letreiro" style={{ fontSize: '2.2rem' }}>
          {titulo}
        </h1>
        <p className="giz" style={{ margin: 0, fontSize: '1.2rem' }}>
          {dica}
        </p>
      </header>

      <div className="linha" style={{ justifyContent: 'center', gap: 16, margin: '8px 0', animation: tremendo ? 'tremer .4s' : undefined }} aria-label={`${pin.length} de 4 dígitos`}>
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            style={{
              width: 18,
              height: 18,
              borderRadius: '50%',
              border: '2px solid var(--giz-linha)',
              background: i < pin.length ? 'var(--amarelo)' : 'transparent',
              transition: 'all .2s',
            }}
          />
        ))}
      </div>
      <p role="alert" className="cor-vermelho" style={{ textAlign: 'center', minHeight: 24, margin: 0 }}>
        {erro}
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14, width: 'min(100%, 320px)', margin: '0 auto' }}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((d, i) =>
          d === '' ? (
            <span key={i} />
          ) : (
            <button
              key={i}
              className="quadro"
              style={{ aspectRatio: '1', borderRadius: '50% 46% 52% 48% / 48% 52% 46% 50%', fontSize: d === '⌫' ? '1.5rem' : '2rem', fontFamily: 'var(--fonte-titulo)', fontWeight: 700 }}
              disabled={enviando}
              onClick={() => (d === '⌫' ? setPin((p) => p.slice(0, -1)) : tocar(d))}
              aria-label={d === '⌫' ? 'Apagar' : d}
            >
              {d}
            </button>
          ),
        )}
      </div>
      {rodape && <div style={{ textAlign: 'center' }}>{rodape}</div>}
      <style>{`@keyframes tremer{20%,60%{transform:translateX(-10px)}40%,80%{transform:translateX(10px)}}`}</style>
    </main>
  );
}
