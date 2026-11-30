import { api } from './cliente';
import { sessoes } from './sessoes';

/**
 * O número é o login: busca no servidor os grupos do número e guarda
 * neste aparelho os que ainda faltam (já como o membro certo, sem PIN).
 * Chamadas ao mesmo tempo viram uma só.
 */
let emAndamento: Promise<void> | null = null;

export function sincronizarGrupos(): Promise<void> {
  emAndamento ??= (async () => {
    try {
      const tenho = sessoes.todas().map((s) => s.slug);
      const r = await api<{ grupos: { slug: string; nomeGrupo: string; membroId: string | null; token: string | null }[] }>('POST', '/api/conta/grupos', {
        corpo: { tenho },
      });
      for (const g of r.grupos) {
        if (g.token) sessoes.salvar({ slug: g.slug, token: g.token, nomeGrupo: g.nomeGrupo, membroId: g.membroId });
        else sessoes.atualizar(g.slug, { nomeGrupo: g.nomeGrupo });
      }
    } finally {
      emAndamento = null;
    }
  })();
  return emAndamento;
}
