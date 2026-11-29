/**
 * Sessões guardadas no aparelho: um token por grupo (dá para estar em
 * vários grupos). O token em si só existe aqui; o servidor guarda o hash.
 */
export interface SessaoGrupo {
  slug: string;
  token: string;
  nomeGrupo: string;
  membroId: string | null;
  entrouEm: string;
}

const CHAVE = 'saideira:sessoes';

function ler(): Record<string, SessaoGrupo> {
  try {
    return JSON.parse(localStorage.getItem(CHAVE) ?? '{}') as Record<string, SessaoGrupo>;
  } catch {
    return {};
  }
}

function gravar(todas: Record<string, SessaoGrupo>) {
  localStorage.setItem(CHAVE, JSON.stringify(todas));
  window.dispatchEvent(new Event('saideira:sessoes'));
}

export const sessoes = {
  todas(): SessaoGrupo[] {
    return Object.values(ler()).sort((a, b) => b.entrouEm.localeCompare(a.entrouEm));
  },
  de(slug: string): SessaoGrupo | null {
    return ler()[slug] ?? null;
  },
  salvar(s: Omit<SessaoGrupo, 'entrouEm'> & { entrouEm?: string }) {
    const todas = ler();
    todas[s.slug] = { ...todas[s.slug], ...s, entrouEm: s.entrouEm ?? todas[s.slug]?.entrouEm ?? new Date().toISOString() };
    gravar(todas);
  },
  atualizar(slug: string, parcial: Partial<SessaoGrupo>) {
    const todas = ler();
    if (!todas[slug]) return;
    todas[slug] = { ...todas[slug], ...parcial };
    gravar(todas);
  },
  remover(slug: string) {
    const todas = ler();
    delete todas[slug];
    gravar(todas);
  },
};

/**
 * Acessos pelo link de um rolê (/c/<codigo>): um token por rolê, separado
 * dos grupos — quem recebeu o link não vira membro do grupo.
 */
const CHAVE_CONVITES = 'saideira:convites';

function lerConvites(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_CONVITES) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

export const convites = {
  token(codigo: string): string | null {
    return lerConvites()[codigo] ?? null;
  },
  salvar(codigo: string, token: string) {
    localStorage.setItem(CHAVE_CONVITES, JSON.stringify({ ...lerConvites(), [codigo]: token }));
  },
  remover(codigo: string) {
    const todos = lerConvites();
    delete todos[codigo];
    localStorage.setItem(CHAVE_CONVITES, JSON.stringify(todos));
  },
};
