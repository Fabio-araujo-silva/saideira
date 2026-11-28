import { useEffect, useMemo } from 'react';

/**
 * Fundo do boteco com bolhas subindo como num copo de chope, e o reflexo
 * do vidro que acompanha o dedo/mouse. O reflexo é atualizado direto no
 * estilo (CSS vars) dentro de requestAnimationFrame: nenhum re-render.
 */
export function Fundo() {
  const bolhas = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => ({
        left: `${(i * 37) % 100}%`,
        tam: `${4 + ((i * 7) % 9)}px`,
        dur: `${11 + ((i * 5) % 9)}s`,
        atraso: `${-((i * 3.1) % 14)}s`,
        deriva: `${((i % 5) - 2) * 9}px`,
      })),
    [],
  );

  useEffect(() => {
    let quadro = 0;
    let ultimo: PointerEvent | null = null;
    const mover = (e: PointerEvent) => {
      ultimo = e;
      if (quadro) return;
      quadro = requestAnimationFrame(() => {
        quadro = 0;
        const ev = ultimo;
        if (!ev) return;
        const alvo = (ev.target as Element | null)?.closest?.('.vidro') as HTMLElement | null;
        if (!alvo) return;
        const r = alvo.getBoundingClientRect();
        alvo.style.setProperty('--luz-x', `${((ev.clientX - r.left) / r.width) * 100}%`);
        alvo.style.setProperty('--luz-y', `${((ev.clientY - r.top) / r.height) * 100 - 60}%`);
      });
    };
    window.addEventListener('pointermove', mover, { passive: true });
    window.addEventListener('pointerdown', mover, { passive: true });
    return () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerdown', mover);
      cancelAnimationFrame(quadro);
    };
  }, []);

  return (
    <div className="fundo-boteco" aria-hidden="true">
      {bolhas.map((b, i) => (
        <span
          key={i}
          className="bolha"
          style={{ left: b.left, ['--tam' as string]: b.tam, ['--dur' as string]: b.dur, ['--atraso' as string]: b.atraso, ['--deriva' as string]: b.deriva }}
        />
      ))}
    </div>
  );
}
