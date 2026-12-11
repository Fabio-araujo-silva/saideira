import type { EscolhasRodada, ItemCardapio, LinhaPedido } from '@saideira/nucleo';
import type { RoleCompleto } from '../../api/tipos';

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
  | { etapa: 'pronto'; tipo?: 'cardapio'; novos: number; total: number; estado: EstadoPedido }
  | { etapa: 'erro'; mensagem: string };

/** Foto única do rolê: a IA vê se é comanda ou cardápio e segue pelo caminho certo. */
export type EventoFoto =
  | EventoLeitura
  | { etapa: 'vendo' }
  | { etapa: 'tipo'; tipo: 'comanda' | 'cardapio' | 'outro' }
  | { etapa: 'pronto'; tipo: 'comanda'; role: RoleCompleto & { leitura?: { itensLidos: number } } };

export const chavePedido = (slug: string, roleId: string) => ['pedido', slug, roleId] as const;
