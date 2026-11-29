import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import { api } from '../api/cliente';
import { sessoes } from '../api/sessoes';
import type { Grupo, Membro } from '../api/tipos';
import { TecladoSenha } from '../componentes/TecladoSenha';

/** Entrar no grupo pelo link do grupo (pra quem vai ajudar a administrar). */
export function EntrarGrupo({ slug, aoEntrar }: { slug: string; aoEntrar: () => void }) {
  const info = useQuery({ queryKey: ['acesso', slug], queryFn: () => api<{ nome: string; travadoAte: string | null }>('GET', `/api/acesso/${slug}`), retry: false });

  const tentar = useCallback(
    async (pin: string) => {
      const r = await api<{ token: string; grupo: Grupo; membros: Membro[] }>('POST', `/api/acesso/${slug}`, { corpo: { pin } });
      sessoes.salvar({ slug, token: r.token, nomeGrupo: r.grupo.nome, membroId: null });
      aoEntrar();
    },
    [slug, aoEntrar],
  );

  if (info.isError) {
    return (
      <main className="pagina">
        <div className="vazio">
          <p className="letreiro" style={{ fontSize: '1.6rem' }}>Grupo não encontrado</p>
          <p className="discreto">Confere se o link está completo.</p>
        </div>
      </main>
    );
  }

  return <TecladoSenha sobre="entrar no grupo" titulo={info.data?.nome ?? '…'} dica="qual é o PIN do grupo?" tentar={tentar} />;
}
