import { conta } from './conta';
import { sessoes } from './sessoes';

export class ErroApi extends Error {
  constructor(
    readonly status: number,
    readonly codigo: string,
    mensagem: string,
    readonly detalhes?: unknown,
  ) {
    super(mensagem);
  }
}

/**
 * Chama a API. Com `slug`, manda o token daquele grupo; se o servidor
 * disser que a sessão não vale mais, esquece o token e avisa o app.
 */
export async function api<T>(
  metodo: string,
  caminho: string,
  opcoes: { slug?: string; token?: string | null; corpo?: unknown; sinal?: AbortSignal } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (opcoes.corpo !== undefined) headers['Content-Type'] = 'application/json';
  const token = opcoes.token ?? (opcoes.slug ? sessoes.de(opcoes.slug)?.token : null);
  if (token) headers.Authorization = `Bearer ${token}`;
  const minhaConta = conta.ler();
  if (minhaConta) headers['X-Saideira-Conta'] = minhaConta.token;

  let resposta: Response;
  try {
    resposta = await fetch(caminho, {
      method: metodo,
      headers,
      body: opcoes.corpo === undefined ? undefined : JSON.stringify(opcoes.corpo),
      signal: opcoes.sinal,
    });
  } catch (erro) {
    if ((erro as Error).name === 'AbortError') throw erro;
    throw new ErroApi(0, 'sem_rede', 'Sem conexão. Confere a internet e tenta de novo.');
  }

  const texto = await resposta.text();
  let corpo: unknown = null;
  try {
    corpo = texto ? JSON.parse(texto) : null;
  } catch {
    corpo = null;
  }

  if (!resposta.ok) {
    const c = (corpo ?? {}) as { erro?: string; mensagem?: string; detalhes?: unknown };
    // beta fechado: sem conta válida (ou número tirado da lista) volta pra tela do número
    if (c.erro === 'conta_necessaria' || (c.erro === 'nao_liberado' && minhaConta)) {
      conta.esquecer(c.erro === 'nao_liberado' ? c.mensagem : undefined);
    }
    if (resposta.status === 401 && c.erro === 'nao_autenticado' && opcoes.slug) {
      sessoes.remover(opcoes.slug);
      window.dispatchEvent(new CustomEvent('saideira:saiu', { detail: opcoes.slug }));
    }
    throw new ErroApi(resposta.status, c.erro ?? 'erro', c.mensagem ?? 'Algo deu errado.', c.detalhes);
  }
  return corpo as T;
}

export function mensagemDeErro(erro: unknown): string {
  if (erro instanceof ErroApi) return erro.message;
  if (erro instanceof Error) return erro.message;
  return 'Algo deu errado.';
}

/**
 * Chamada com resposta ao vivo (NDJSON): cada linha é um acontecimento e
 * chega em `aoEvento` assim que o servidor manda (leitura do cardápio).
 */
export async function apiAoVivo<E>(caminho: string, opcoes: { slug: string; corpo: unknown; aoEvento: (e: E) => void; sinal?: AbortSignal }): Promise<void> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = sessoes.de(opcoes.slug)?.token;
  if (token) headers.Authorization = `Bearer ${token}`;
  const minhaConta = conta.ler();
  if (minhaConta) headers['X-Saideira-Conta'] = minhaConta.token;

  let resposta: Response;
  try {
    resposta = await fetch(caminho, { method: 'POST', headers, body: JSON.stringify(opcoes.corpo), signal: opcoes.sinal });
  } catch (erro) {
    if ((erro as Error).name === 'AbortError') throw erro;
    throw new ErroApi(0, 'sem_rede', 'Sem conexão. Confere a internet e tenta de novo.');
  }
  if (!resposta.ok || !resposta.body) {
    const c = (await resposta.json().catch(() => ({}))) as { erro?: string; mensagem?: string };
    if (c.erro === 'conta_necessaria') conta.esquecer();
    throw new ErroApi(resposta.status, c.erro ?? 'erro', c.mensagem ?? 'Algo deu errado.');
  }
  const leitor = resposta.body.getReader();
  const decodificador = new TextDecoder();
  let pendente = '';
  for (;;) {
    const { value, done } = await leitor.read();
    if (value) pendente += decodificador.decode(value, { stream: true });
    let quebra = pendente.indexOf('\n');
    while (quebra >= 0) {
      const linha = pendente.slice(0, quebra).trim();
      pendente = pendente.slice(quebra + 1);
      if (linha) opcoes.aoEvento(JSON.parse(linha) as E);
      quebra = pendente.indexOf('\n');
    }
    if (done) break;
  }
  if (pendente.trim()) opcoes.aoEvento(JSON.parse(pendente) as E);
}

/** Baixa um arquivo da API (ex.: a foto da comanda) com o token do grupo. */
export async function apiBlob(caminho: string, opcoes: { slug: string; sinal?: AbortSignal }): Promise<Blob> {
  const headers: Record<string, string> = {};
  const token = sessoes.de(opcoes.slug)?.token;
  if (token) headers.Authorization = `Bearer ${token}`;
  const minhaConta = conta.ler();
  if (minhaConta) headers['X-Saideira-Conta'] = minhaConta.token;
  let resposta: Response;
  try {
    resposta = await fetch(caminho, { headers, signal: opcoes.sinal });
  } catch (erro) {
    if ((erro as Error).name === 'AbortError') throw erro;
    throw new ErroApi(0, 'sem_rede', 'Sem conexão. Confere a internet e tenta de novo.');
  }
  if (!resposta.ok) throw new ErroApi(resposta.status, 'erro', 'Não deu pra abrir a foto.');
  return resposta.blob();
}
