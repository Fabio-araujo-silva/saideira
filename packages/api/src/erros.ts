import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { z } from 'zod';

/**
 * Erro com mensagem pronta para mostrar ao usuário (em português) e um
 * código estável para o app reagir.
 */
export class ErroApi extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly codigo: string,
    mensagem: string,
    readonly detalhes?: unknown,
  ) {
    super(mensagem);
  }
}

export const naoEncontrado = (o_que = 'Recurso') => new ErroApi(404, 'nao_encontrado', `${o_que} não encontrado.`);
export const proibido = (mensagem = 'Você não tem acesso a isso.') => new ErroApi(403, 'proibido', mensagem);
export const naoAutenticado = () => new ErroApi(401, 'nao_autenticado', 'Entre no grupo com o PIN de novo.');
export const conflito = (codigo: string, mensagem: string, detalhes?: unknown) => new ErroApi(409, codigo, mensagem, detalhes);
export const invalido = (mensagem: string, detalhes?: unknown) => new ErroApi(400, 'invalido', mensagem, detalhes);

export function corpoDoErro(erro: unknown): { status: ContentfulStatusCode; corpo: Record<string, unknown> } {
  if (erro instanceof ErroApi) {
    return { status: erro.status, corpo: { erro: erro.codigo, mensagem: erro.message, detalhes: erro.detalhes } };
  }
  if (erro instanceof z.ZodError) {
    return {
      status: 400,
      corpo: {
        erro: 'invalido',
        mensagem: 'Algum campo veio errado.',
        detalhes: erro.issues.map((i) => ({ campo: i.path.join('.'), problema: i.message })),
      },
    };
  }
  return { status: 500, corpo: { erro: 'interno', mensagem: 'Deu ruim aqui do nosso lado. Tenta de novo?' } };
}
