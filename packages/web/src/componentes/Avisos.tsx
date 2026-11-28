import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';

interface Aviso {
  id: number;
  texto: string;
  tipo: 'ok' | 'erro';
  acao?: { rotulo: string; fazer: () => void };
}

interface ApiAvisos {
  mostrar(texto: string, opcoes?: { tipo?: 'ok' | 'erro'; acao?: Aviso['acao']; duracao?: number }): void;
  erro(erro: unknown): void;
}

const Contexto = createContext<ApiAvisos | null>(null);

/** Avisos flutuantes no topo ("Feito! Desfazer"), em vidro. */
export function ProvedorAvisos({ children }: { children: ReactNode }) {
  const [lista, setLista] = useState<Aviso[]>([]);
  const seq = useRef(0);

  const tirar = useCallback((id: number) => setLista((l) => l.filter((a) => a.id !== id)), []);

  const mostrar = useCallback<ApiAvisos['mostrar']>(
    (texto, opcoes = {}) => {
      const id = ++seq.current;
      setLista((l) => [...l.slice(-2), { id, texto, tipo: opcoes.tipo ?? 'ok', acao: opcoes.acao }]);
      window.setTimeout(() => tirar(id), opcoes.duracao ?? (opcoes.acao ? 6000 : 3200));
    },
    [tirar],
  );

  const api = useMemo<ApiAvisos>(
    () => ({
      mostrar,
      erro: (e) => mostrar(e instanceof Error ? e.message : 'Algo deu errado.', { tipo: 'erro', duracao: 5000 }),
    }),
    [mostrar],
  );

  return (
    <Contexto.Provider value={api}>
      {children}
      <div className="avisos" role="status" aria-live="polite">
        {lista.map((a) => (
          <div key={a.id} className={`aviso vidro ${a.tipo === 'erro' ? 'aviso--erro' : ''}`}>
            <span>{a.tipo === 'erro' ? '⚠️' : '🍺'}</span>
            <span>{a.texto}</span>
            {a.acao && (
              <button
                onClick={() => {
                  a.acao!.fazer();
                  tirar(a.id);
                }}
              >
                {a.acao.rotulo}
              </button>
            )}
          </div>
        ))}
      </div>
    </Contexto.Provider>
  );
}

export function useAvisos(): ApiAvisos {
  const ctx = useContext(Contexto);
  if (!ctx) throw new Error('useAvisos fora do ProvedorAvisos');
  return ctx;
}
