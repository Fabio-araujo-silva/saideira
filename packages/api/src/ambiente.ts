import type { Context } from 'hono';
import type { z } from 'zod';
import type { Configuracao } from './config';
import type { Banco } from './db/cliente';
import type { grupos, membros, sessoes } from './db/schema';
import { invalido } from './erros';
import type { Cofre } from './seguranca/cripto';
import type { ServicoIA } from './servicos/ia';
import type { ServicoMercadoPago } from './servicos/mercadopago';
import type { ServicoTranscricao } from './servicos/transcricao';

/** Tudo que a API usa de fora — injetado para os testes trocarem por falsos. */
export interface Dependencias {
  db: Banco;
  config: Configuracao;
  cofre: Cofre;
  /** null quando não há chave da Anthropic: leitura da comanda desligada. */
  ia: ServicoIA | null;
  /** null sem chave da ElevenLabs: o app usa o ditado do navegador. */
  transcricao: ServicoTranscricao | null;
  mp: ServicoMercadoPago;
  agora: () => Date;
}

export type Grupo = typeof grupos.$inferSelect;
export type Membro = typeof membros.$inferSelect;
export type Sessao = typeof sessoes.$inferSelect;

export interface Ambiente {
  Variables: {
    deps: Dependencias;
    grupo: Grupo;
    sessao: Sessao;
    /** Membro vinculado ao aparelho (pode faltar logo depois do PIN). */
    membro: Membro | null;
    /** Aparelho que entrou com um número da allowlist (beta fechado). */
    conta: { id: string; telefone: string; acesso: 'autorizado' | 'visitante' | 'barrado' } | undefined;
  };
}

export type Ctx = Context<Ambiente>;

/** Lê e valida o JSON do corpo; erro de parse vira 400 amigável. */
export async function lerCorpo<T extends z.ZodType>(c: Ctx, esquema: T): Promise<z.infer<T>> {
  let bruto: unknown;
  try {
    bruto = await c.req.json();
  } catch {
    throw invalido('O corpo da requisição não é um JSON válido.');
  }
  return esquema.parse(bruto);
}

/** Exige que o aparelho já tenha dito quem é. */
export function membroObrigatorio(c: Ctx): Membro {
  const membro = c.get('membro');
  if (!membro) throw invalido('Diga quem você é no grupo antes de continuar.');
  return membro;
}
