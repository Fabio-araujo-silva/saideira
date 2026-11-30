import type { EscolhasRodada, ItemCardapio, LinhaPedido } from '@saideira/nucleo';

export interface RodadaApi {
  id: string;
  numero: number;
  status: 'aberta' | 'fechada';
  escolhas: EscolhasRodada;
  pedido: LinhaPedido[];
  fechadaEm: string | null;
}

export interface EstadoPedido {
  cardapio: ItemCardapio[] | null;
  rodadas: RodadaApi[];
}

/** Acontecimentos da leitura ao vivo do cardápio (NDJSON). */
export type EventoLeitura =
  | { etapa: 'recebido'; fotos: number }
  | { etapa: 'lendo' }
  | { etapa: 'item'; item: ItemCardapio }
  | { etapa: 'pronto'; novos: number; total: number; estado: EstadoPedido }
  | { etapa: 'erro'; mensagem: string };

export const chavePedido = (slug: string, roleId: string) => ['pedido', slug, roleId] as const;
