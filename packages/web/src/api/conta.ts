/**
 * A conta do aparelho (beta fechado): entrou com um número da allowlist.
 * O token só existe aqui; o servidor guarda o hash.
 */
export interface ContaAparelho {
  token: string;
  telefone: string;
  telefoneExibicao: string;
  nome: string | null;
}

const CHAVE = 'saideira:conta';
export const EVENTO_SEM_CONTA = 'saideira:sem-conta';

export const conta = {
  ler(): ContaAparelho | null {
    try {
      return JSON.parse(localStorage.getItem(CHAVE) ?? 'null') as ContaAparelho | null;
    } catch {
      return null;
    }
  },
  salvar(c: ContaAparelho) {
    localStorage.setItem(CHAVE, JSON.stringify(c));
    window.dispatchEvent(new Event(EVENTO_SEM_CONTA));
  },
  esquecer(motivo?: string) {
    localStorage.removeItem(CHAVE);
    window.dispatchEvent(new CustomEvent(EVENTO_SEM_CONTA, { detail: motivo }));
  },
};
