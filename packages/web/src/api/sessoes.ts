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

/** Preferência visual: modo leve (sem desfoque) para aparelhos mais fracos. */
export const preferencias = {
  modoLeve(): boolean {
    const salvo = localStorage.getItem('saideira:leve');
    if (salvo != null) return salvo === '1';
    // Heurística: poucos núcleos ou pouca memória → começa leve.
    const nav = navigator as Navigator & { deviceMemory?: number };
    return (navigator.hardwareConcurrency ?? 8) <= 2 || (nav.deviceMemory ?? 8) <= 2;
  },
  definirModoLeve(ligado: boolean) {
    localStorage.setItem('saideira:leve', ligado ? '1' : '0');
    document.documentElement.classList.toggle('leve', ligado);
  },
};
