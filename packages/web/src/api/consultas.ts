import { keepPreviousData, QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './cliente';
import type { Cobranca, Envio, PlanoFechamento, RespostaGrupo, RoleCompleto, RoleResumo, Saldos } from './tipos';

export const clienteConsultas = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      retry: (falhas, erro) => falhas < 2 && (erro as { status?: number }).status !== 401 && (erro as { status?: number }).status !== 404,
      refetchOnWindowFocus: true,
    },
  },
});

export const chaves = {
  grupo: (slug: string) => ['grupo', slug] as const,
  roles: (slug: string) => ['roles', slug] as const,
  role: (slug: string, id: string) => ['role', slug, id] as const,
  plano: (slug: string, id: string) => ['plano', slug, id] as const,
  envios: (slug: string, id: string) => ['envios', slug, id] as const,
  saldos: (slug: string) => ['saldos', slug] as const,
  cobrancas: (slug: string) => ['cobrancas', slug] as const,
};

export function useGrupo(slug: string) {
  return useQuery({ queryKey: chaves.grupo(slug), queryFn: () => api<RespostaGrupo>('GET', `/api/grupos/${slug}`, { slug }) });
}

export function useRoles(slug: string) {
  return useQuery({ queryKey: chaves.roles(slug), queryFn: () => api<{ roles: RoleResumo[] }>('GET', `/api/grupos/${slug}/roles`, { slug }) });
}

/**
 * Rolê com atualização ao vivo: a cada 4 s pergunta só "mudou?" pela
 * versão (resposta minúscula) e só baixa tudo quando mudou — assim duas
 * pessoas atribuindo ao mesmo tempo se veem quase na hora.
 */
export function useRole(slug: string, roleId: string, opcoes: { aoVivo?: boolean } = {}) {
  const cliente = useQueryClient();
  return useQuery({
    queryKey: chaves.role(slug, roleId),
    queryFn: async ({ signal }) => {
      const atual = cliente.getQueryData<RoleCompleto>(chaves.role(slug, roleId));
      const sufixo = atual ? `?seMudouDe=${atual.role.versao}` : '';
      const r = await api<RoleCompleto | { mudou: false }>('GET', `/api/grupos/${slug}/roles/${roleId}${sufixo}`, { slug, sinal: signal });
      return 'mudou' in r ? atual! : r;
    },
    refetchInterval: opcoes.aoVivo ? 4000 : false,
    refetchIntervalInBackground: false,
  });
}

export function usePlano(slug: string, roleId: string, versao: number | undefined) {
  return useQuery({
    queryKey: [...chaves.plano(slug, roleId), versao],
    queryFn: () => api<PlanoFechamento>('GET', `/api/grupos/${slug}/roles/${roleId}/plano`, { slug }),
    enabled: versao != null,
    staleTime: 0,
    // ao mexer numa opção a versão muda: mantém a tela enquanto o plano novo chega
    placeholderData: keepPreviousData,
  });
}

export function useEnvios(slug: string, roleId: string) {
  return useQuery({
    queryKey: chaves.envios(slug, roleId),
    queryFn: () => api<{ envios: Envio[]; resumoGrupo?: string | null }>('GET', `/api/grupos/${slug}/roles/${roleId}/envios`, { slug }),
    refetchInterval: 8000,
  });
}

export function useSaldos(slug: string) {
  return useQuery({ queryKey: chaves.saldos(slug), queryFn: () => api<Saldos>('GET', `/api/grupos/${slug}/saldos`, { slug }), refetchInterval: 20_000 });
}

export function useCobrancas(slug: string) {
  return useQuery({ queryKey: chaves.cobrancas(slug), queryFn: () => api<{ cobrancas: Cobranca[] }>('GET', `/api/grupos/${slug}/cobrancas`, { slug }) });
}

/**
 * Ação que devolve o rolê completo: atualiza o cache direto com a resposta
 * (sem precisar baixar de novo).
 */
export function useAcaoRole(slug: string, roleId: string) {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: (p: { metodo: string; caminho: string; corpo?: unknown }) =>
      api<RoleCompleto>(p.metodo, `/api/grupos/${slug}/roles/${roleId}${p.caminho}`, { slug, corpo: p.corpo }),
    onSuccess: (r) => {
      if (r && 'role' in r) cliente.setQueryData(chaves.role(slug, roleId), r);
    },
  });
}

/** Depois de mexer em dinheiro, tudo que mostra saldo fica velho. */
export function invalidarDinheiro(cliente: QueryClient, slug: string) {
  void cliente.invalidateQueries({ queryKey: chaves.saldos(slug) });
  void cliente.invalidateQueries({ queryKey: chaves.cobrancas(slug) });
  void cliente.invalidateQueries({ queryKey: chaves.roles(slug) });
}
