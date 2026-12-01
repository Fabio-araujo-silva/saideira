import { useEffect, useId, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { centavosDoTexto, formatarReais } from '../util/formato';

/** Folha que sobe de baixo, com véu escurecendo o resto. Esc ou toque fora fecha. */
export function Folha({ aberta, aoFechar, titulo, children }: { aberta: boolean; aoFechar: () => void; titulo?: string; children: ReactNode }) {
  useEffect(() => {
    if (!aberta) return;
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && aoFechar();
    window.addEventListener('keydown', tecla);
    const anterior = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', tecla);
      document.body.style.overflow = anterior;
    };
  }, [aberta, aoFechar]);
  if (!aberta) return null;
  return createPortal(
    <>
      <div className="veu" onClick={aoFechar} />
      <div className="folha" role="dialog" aria-modal="true" aria-label={titulo}>
        <div className="alca" />
        {titulo && (
          <h2 className="letreiro" style={{ fontSize: '1.7rem', marginBottom: 16 }}>
            {titulo}
          </h2>
        )}
        {children}
      </div>
    </>,
    document.body,
  );
}

/**
 * Barra fixa embaixo (totais + ação). Vai por portal direto no <body>:
 * dentro da página, qualquer transform/backdrop-filter de um ancestral
 * prenderia o position:fixed e a barra sumiria da tela.
 */
export function BarraFixa({ children }: { children: ReactNode }) {
  return createPortal(<div className="barra-fixa">{children}</div>, document.body);
}

export function Interruptor({ ligado, aoMudar, rotulo, descricao }: { ligado: boolean; aoMudar: (v: boolean) => void; rotulo: ReactNode; descricao?: ReactNode }) {
  const id = useId();
  return (
    <div className="linha linha--entre" style={{ minHeight: 44 }}>
      <label htmlFor={id} style={{ flex: 1 }}>
        <div style={{ fontWeight: 600 }}>{rotulo}</div>
        {descricao && <div className="mini">{descricao}</div>}
      </label>
      <button id={id} className="interruptor" role="switch" aria-checked={ligado} onClick={() => aoMudar(!ligado)} />
    </div>
  );
}

export function Segmentado<T extends string>({ valor, opcoes, aoMudar, rotulo }: { valor: T; opcoes: { valor: T; rotulo: ReactNode }[]; aoMudar: (v: T) => void; rotulo: string }) {
  return (
    <div className="segmentado" role="group" aria-label={rotulo}>
      {opcoes.map((o) => (
        <button key={o.valor} aria-pressed={valor === o.valor} onClick={() => aoMudar(o.valor)}>
          {o.rotulo}
        </button>
      ))}
    </div>
  );
}

/**
 * Campo de dinheiro: a pessoa digita "12,90"; guarda em centavos.
 * Zero fica vazio (só o "0,00" de fundo) e tocar no campo seleciona tudo,
 * então digitar já troca o valor, sem apagar nada na mão.
 */
export function CampoDinheiro({ centavos, aoMudar, rotulo, autoFocus }: { centavos: number | null; aoMudar: (c: number | null) => void; rotulo: string; autoFocus?: boolean }) {
  const comoTexto = (c: number | null) => (c ? formatarReais(c, { semSimbolo: true }) : '');
  const [texto, setTexto] = useState(comoTexto(centavos));
  const [ultimo, setUltimo] = useState(centavos);
  // Valor trocado de fora (ex.: botão "valor todo"): mostra o novo.
  if (centavos !== ultimo) {
    setUltimo(centavos);
    if (centavos !== centavosDoTexto(texto)) setTexto(comoTexto(centavos));
  }
  return (
    <label className="campo">
      <span>{rotulo}</span>
      <input
        className="entrada dinheiro"
        inputMode="decimal"
        placeholder="0,00"
        autoFocus={autoFocus}
        value={texto}
        onFocus={(e) => {
          const el = e.currentTarget;
          // No celular o toque posiciona o cursor depois do foco; seleciona na volta.
          setTimeout(() => el.select(), 0);
        }}
        onChange={(e) => {
          const c = centavosDoTexto(e.target.value);
          setTexto(e.target.value);
          setUltimo(c);
          aoMudar(c);
        }}
        onBlur={() => setTexto(comoTexto(centavos))}
      />
    </label>
  );
}

/** Copo americano sendo desenhado a giz: o "carregando" da comanda. */
export function CopoAmericano({ legenda }: { legenda?: string }) {
  return (
    <div className="coluna" style={{ justifyItems: 'center', padding: '18px 0' }}>
      <svg className="copo-americano" viewBox="0 0 110 150" role="img" aria-label="Carregando" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path className="traco" d="M10 8 C40 9 70 7 100 8 C97 50 94 95 91 138 C90 145 85 146 80 146 L30 146 C25 146 20 145 19 138 C16 95 13 50 10 8 Z" stroke="#f3efe4" strokeWidth="3" />
        <path className="traco" d="M12 34 C40 35 70 33 98 34" stroke="#f3efe4" strokeWidth="2.5" />
        <path className="traco" d="M30 40 L35 140 M50 40 L52 142 M66 40 L64 142 M82 40 L77 140" stroke="#f3efe4" strokeOpacity=".45" strokeWidth="2" />
        <path className="chope" d="M15 60 C30 66 45 52 58 60 C70 67 85 54 96 60" stroke="#f6d66b" strokeWidth="3" />
        <path className="chope" d="M14 22 C20 14 28 18 33 15 C38 11 46 14 50 17 C56 12 64 14 68 17 C74 13 82 15 86 18 C92 15 97 18 97 22" stroke="#f3efe4" strokeWidth="2.5" />
      </svg>
      {legenda && <p className="giz" style={{ margin: 0, textAlign: 'center', fontSize: '1.2rem' }}>{legenda}</p>}
    </div>
  );
}

export function Carregando({ texto = 'Carregando…' }: { texto?: string }) {
  return (
    <div className="vazio">
      <span className="mini">{texto}</span>
    </div>
  );
}
