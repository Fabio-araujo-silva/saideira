import type { Membro } from '../api/tipos';
import { iniciais } from '../util/formato';

type Pessoa = Pick<Membro, 'nome' | 'cor' | 'emoji'>;

export function Avatar({ membro, tam = 30, titulo }: { membro: Pessoa; tam?: number; titulo?: string }) {
  return (
    <span className="avatar" style={{ ['--h' as string]: membro.cor, ['--tam' as string]: `${tam}px` }} title={titulo ?? membro.nome} aria-hidden="true">
      {membro.emoji || iniciais(membro.nome)}
    </span>
  );
}

/** Rostinhos empilhados de quem está num item; "+3" quando passa do limite. */
export function PilhaAvatares({ membros, limite = 4 }: { membros: Pessoa[]; limite?: number }) {
  const visiveis = membros.slice(0, limite);
  const resto = membros.length - visiveis.length;
  return (
    <span className="pilha-avatares" aria-label={membros.map((m) => m.nome).join(', ')}>
      {visiveis.map((m, i) => (
        <Avatar key={i} membro={m} tam={24} />
      ))}
      {resto > 0 && (
        <span className="avatar" style={{ ['--h' as string]: 30, ['--tam' as string]: '24px' }}>
          +{resto}
        </span>
      )}
    </span>
  );
}
