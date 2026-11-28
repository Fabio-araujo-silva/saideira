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
      <div className="folha vidro vidro--escuro" role="dialog" aria-modal="true" aria-label={titulo}>
        <div className="alca" />
        {titulo && (
          <h2 className="letreiro" style={{ fontSize: '1.3rem', marginBottom: 14 }}>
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
  return createPortal(<div className="barra-fixa vidro vidro--escuro">{children}</div>, document.body);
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

/** Campo de dinheiro: a pessoa digita "12,90"; guarda em centavos. */
export function CampoDinheiro({ centavos, aoMudar, rotulo, autoFocus }: { centavos: number | null; aoMudar: (c: number | null) => void; rotulo: string; autoFocus?: boolean }) {
  const [texto, setTexto] = useState(centavos != null ? formatarReais(centavos, { semSimbolo: true }) : '');
  return (
    <label className="campo">
      <span>{rotulo}</span>
      <input
        className="entrada dinheiro"
        inputMode="decimal"
        placeholder="0,00"
        autoFocus={autoFocus}
        value={texto}
        onChange={(e) => {
          setTexto(e.target.value);
          aoMudar(centavosDoTexto(e.target.value));
        }}
        onBlur={() => centavos != null && setTexto(formatarReais(centavos, { semSimbolo: true }))}
      />
    </label>
  );
}

/** Copo americano enchendo de chope: o "carregando" da leitura da comanda. */
export function CopoAmericano({ legenda }: { legenda?: string }) {
  return (
    <div className="coluna" style={{ justifyItems: 'center', padding: '18px 0' }}>
      <svg className="copo-americano" viewBox="0 0 108 150" role="img" aria-label="Carregando">
        <defs>
          <clipPath id="copo-recorte">
            <path d="M8 6 H100 L90 138 Q89 146 81 146 H27 Q19 146 18 138 Z" />
          </clipPath>
          <linearGradient id="copo-chope" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffd36b" />
            <stop offset="1" stopColor="#e08a12" />
          </linearGradient>
        </defs>
        <g clipPath="url(#copo-recorte)">
          <rect className="liquido" x="0" y="20" width="108" height="130" fill="url(#copo-chope)" />
          <g className="espuma">
            <rect x="0" y="10" width="108" height="16" fill="#fff4dc" />
            <circle cx="20" cy="12" r="8" fill="#fff4dc" />
            <circle cx="44" cy="9" r="9" fill="#fff4dc" />
            <circle cx="70" cy="11" r="8" fill="#fff4dc" />
            <circle cx="92" cy="10" r="9" fill="#fff4dc" />
          </g>
        </g>
        <g stroke="#fff" strokeOpacity=".2" strokeWidth="3">
          <path d="M26 40 L32 140" />
          <path d="M44 40 L47 142" />
          <path d="M64 40 L61 142" />
          <path d="M82 40 L76 140" />
        </g>
        <path d="M8 6 H100 L90 138 Q89 146 81 146 H27 Q19 146 18 138 Z" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="3" strokeLinejoin="round" />
        <path d="M6 32 H102" stroke="#fff" strokeOpacity=".35" strokeWidth="2" />
      </svg>
      {legenda && <p className="giz" style={{ margin: 0, textAlign: 'center' }}>{legenda}</p>}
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
