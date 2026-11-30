import { totalDoPedido, type LinhaPedido } from '@saideira/nucleo';
import { useEffect, useRef, useState } from 'react';
import type { Membro } from '../../api/tipos';
import { reais, vibrar } from '../../util/formato';

/**
 * Segura pra fechar: só confirma depois de `segundos` com o dedo em cima
 * (a barra enche); soltou antes, nada acontece. Evita fechar sem querer.
 */
export function SegurarParaFechar({ segundos = 5, rotulo, ocupado, aoConfirmar }: { segundos?: number; rotulo: string; ocupado: boolean; aoConfirmar: () => void }) {
  const [progresso, setProgresso] = useState(0);
  const inicio = useRef<number | null>(null);
  const quadro = useRef(0);

  const soltar = () => {
    cancelAnimationFrame(quadro.current);
    inicio.current = null;
    setProgresso(0);
  };
  useEffect(() => () => cancelAnimationFrame(quadro.current), []);

  const segurar = () => {
    if (ocupado) return;
    vibrar();
    inicio.current = performance.now();
    const passo = (agora: number) => {
      if (inicio.current == null) return;
      const p = Math.min(1, (agora - inicio.current) / (segundos * 1000));
      setProgresso(p);
      if (p >= 1) {
        inicio.current = null;
        vibrar(80);
        aoConfirmar();
        window.setTimeout(() => setProgresso(0), 300);
        return;
      }
      quadro.current = requestAnimationFrame(passo);
    };
    quadro.current = requestAnimationFrame(passo);
  };

  const faltam = Math.ceil(segundos * (1 - progresso));
  return (
    <button
      className="botao botao--grande segurar"
      onPointerDown={segurar}
      onPointerUp={soltar}
      onPointerLeave={soltar}
      onPointerCancel={soltar}
      onContextMenu={(e) => e.preventDefault()}
      disabled={ocupado}
      style={{ ['--progresso' as string]: progresso }}
    >
      <span className="segurar__barra" aria-hidden="true" />
      <span className="segurar__texto">{ocupado ? 'montando o pedido…' : progresso > 0 ? `segura… ${faltam}s` : rotulo}</span>
    </button>
  );
}

/**
 * O pedido da mesa pra mostrar pro garçom: grande, claro, na ordem do
 * cardápio. "Quem pediu" fica escondido (o garçom não precisa).
 */
export function PedidoGarcom({ linhas, numero, local, membros }: { linhas: LinhaPedido[]; numero: number; local: string | null; membros: Map<string, Membro> }) {
  const [quem, setQuem] = useState(false);
  const total = totalDoPedido(linhas);
  const unidades = linhas.reduce((s, l) => s + l.quantidade, 0);
  let secaoAnterior: string | null | undefined;
  return (
    <div className="coluna" style={{ gap: 12 }}>
      <div className="papel-garcom">
        <div className="papel-garcom__topo">
          <strong>Pedido da mesa</strong>
          <span>
            {local ? `${local} · ` : ''}rodada {numero}
          </span>
        </div>
        {linhas.map((l) => {
          const titulo = l.secao && l.secao !== secaoAnterior ? l.secao : null;
          secaoAnterior = l.secao;
          return (
            <div key={l.itemId}>
              {titulo && <div className="papel-garcom__secao">{titulo}</div>}
              <div className="papel-garcom__linha">
                <span className="papel-garcom__qtd">{l.quantidade}×</span>
                <span style={{ flex: 1 }}>{l.nome}</span>
              </div>
              {quem && (
                <div className="papel-garcom__quem">
                  {Object.entries(l.pessoas)
                    .map(([id, q]) => `${membros.get(id)?.nome.split(' ')[0] ?? '?'}${q > 1 ? ` ${q}` : ''}`)
                    .join(' · ')}
                </div>
              )}
            </div>
          );
        })}
        <div className="papel-garcom__total">
          <span>
            {unidades} {unidades === 1 ? 'item' : 'itens'}
          </span>
          {total != null && <span>{reais(total)}</span>}
        </div>
      </div>
      <button className="botao botao--texto" style={{ justifySelf: 'center' }} onClick={() => setQuem((v) => !v)}>
        {quem ? 'esconder quem pediu' : 'ver quem pediu o quê'}
      </button>
    </div>
  );
}
