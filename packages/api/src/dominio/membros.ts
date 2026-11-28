import { normalizarChavePix, normalizarWhatsapp, type TipoChavePix } from '@saideira/nucleo';
import { z } from 'zod';
import { invalido } from '../erros';

export const EsquemaDadosMembro = z.object({
  nome: z.string().trim().min(1, 'Coloca um nome').max(40),
  telefone: z.string().trim().max(30).nullish(),
  chavePix: z.string().trim().max(120).nullish(),
  tipoChavePix: z.enum(['cpf', 'cnpj', 'email', 'telefone', 'aleatoria']).nullish(),
  nomePix: z.string().trim().max(60).nullish(),
  email: z.email('E-mail inválido').nullish().or(z.literal('')),
  emoji: z.string().trim().max(8).nullish(),
});

export type DadosMembro = z.infer<typeof EsquemaDadosMembro>;

/**
 * Normaliza telefone e chave Pix antes de gravar. Campo ausente fica como
 * está; `null`/'' apaga.
 */
export function normalizarDadosMembro(d: Partial<DadosMembro>) {
  const saida: Record<string, string | null> = {};
  if (d.nome !== undefined) saida.nome = d.nome;
  if (d.telefone !== undefined) {
    if (!d.telefone) saida.telefone = null;
    else {
      const tel = normalizarWhatsapp(d.telefone);
      if (!tel) throw invalido('Esse WhatsApp não parece um número válido. Use DDD + número.');
      saida.telefone = tel;
    }
  }
  if (d.chavePix !== undefined) {
    if (!d.chavePix) {
      saida.chavePix = null;
      saida.tipoChavePix = null;
    } else {
      const chave = normalizarChavePix(d.chavePix, (d.tipoChavePix as TipoChavePix | null) ?? undefined);
      if (!chave) throw invalido('Não reconheci essa chave Pix (CPF, CNPJ, celular, e-mail ou aleatória).');
      saida.chavePix = chave.valor;
      saida.tipoChavePix = chave.tipo;
    }
  }
  if (d.nomePix !== undefined) saida.nomePix = d.nomePix || null;
  if (d.email !== undefined) saida.email = d.email ? d.email.toLowerCase() : null;
  if (d.emoji !== undefined) saida.emoji = d.emoji || null;
  return saida;
}
