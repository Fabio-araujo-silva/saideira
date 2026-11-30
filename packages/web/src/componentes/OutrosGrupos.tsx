import { useQuery } from '@tanstack/react-query';
import { api } from '../api/cliente';
import type { Membro } from '../api/tipos';
import { Avatar } from './Avatar';

export interface PessoaDeOutroGrupo {
  id: string;
  nome: string;
  emoji: string | null;
  cor: number;
  telefone: string | null;
  grupo: string;
}

/** Gente dos seus outros grupos que ainda não está neste (por WhatsApp). */
export function usePessoasDeOutrosGrupos(membrosDaqui: Membro[]) {
  const consulta = useQuery({
    queryKey: ['pessoas-da-conta'],
    queryFn: () => api<{ pessoas: PessoaDeOutroGrupo[] }>('GET', '/api/conta/pessoas'),
    staleTime: 60_000,
  });
  const daqui = new Set(membrosDaqui.map((m) => m.id));
  const telefonesDaqui = new Set(membrosDaqui.map((m) => m.telefone).filter(Boolean));
  return (consulta.data?.pessoas ?? []).filter((p) => !daqui.has(p.id) && !(p.telefone && telefonesDaqui.has(p.telefone)));
}

/**
 * "De outros grupos": chama qualquer pessoa dos seus grupos pra este rolê.
 * Ela entra só no rolê; a galera do grupo continua a mesma.
 */
export function OutrosGrupos({
  pessoas,
  marcadas,
  aoTocar,
}: {
  pessoas: PessoaDeOutroGrupo[];
  marcadas?: Set<string>;
  aoTocar: (p: PessoaDeOutroGrupo) => void;
}) {
  if (pessoas.length === 0) return null;
  return (
    <div className="coluna" style={{ gap: 6 }}>
      <span className="mini">De outros grupos (entram só neste rolê)</span>
      <div className="linha" style={{ flexWrap: 'wrap', gap: 8 }}>
        {pessoas.map((p) => (
          <button key={p.id} className="chip" aria-pressed={marcadas?.has(p.id) ?? false} onClick={() => aoTocar(p)} title={p.grupo}>
            <Avatar membro={{ nome: p.nome, emoji: p.emoji, cor: p.cor }} tam={30} />
            {p.nome}
            <span className="mini" style={{ opacity: 0.7 }}>
              · {p.grupo}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
