import { centavosParaTextoPix, type Centavos } from '../dinheiro/centavos';
import { crc16 } from './crc16';

export interface DadosBrCode {
  /** Chave já normalizada (ver normalizarChavePix). */
  chave: string;
  /** Nome de quem recebe (até 25 caracteres, sem acento). */
  nome: string;
  /** Cidade de quem recebe (até 15 caracteres, sem acento). */
  cidade: string;
  valorCentavos?: Centavos | null;
  /** Identificador da transação (até 25 alfanuméricos). "***" = sem id. */
  txid?: string;
  /** Mensagem que aparece no app do banco de quem paga. */
  descricao?: string;
}

/**
 * Gera o "Pix copia e cola" estático (BR Code, padrão EMV QRCPS-MPM do
 * Banco Central) já com o valor. Não depende de nenhuma API: funciona
 * com a chave Pix de qualquer pessoa. A confirmação do pagamento, nesse
 * caso, é manual.
 */
export function gerarBrCode(dados: DadosBrCode): string {
  const nome = limparTexto(dados.nome, 25) || 'RECEBEDOR';
  const cidade = limparTexto(dados.cidade, 15) || 'BRASIL';
  const txid = (dados.txid ?? '***').replace(/[^A-Za-z0-9*]/g, '').slice(0, 25) || '***';

  const gui = campo('00', 'br.gov.bcb.pix');
  const chave = campo('01', dados.chave);
  // A descrição divide os 99 caracteres do campo 26 com o GUI e a chave.
  const espacoDescricao = 99 - gui.length - chave.length - 4;
  const descricao = dados.descricao ? limparTexto(dados.descricao, Math.max(0, espacoDescricao), true) : '';
  const contaMerchant = gui + chave + (descricao ? campo('02', descricao) : '');

  let payload =
    campo('00', '01') +
    campo('26', contaMerchant) +
    campo('52', '0000') +
    campo('53', '986') +
    (dados.valorCentavos && dados.valorCentavos > 0 ? campo('54', centavosParaTextoPix(dados.valorCentavos)) : '') +
    campo('58', 'BR') +
    campo('59', nome) +
    campo('60', cidade) +
    campo('62', campo('05', txid));
  payload += '6304';
  return payload + crc16(payload);
}

/** Confere estrutura e CRC de um BR Code (útil para validar o que veio de fora). */
export function brCodeValido(codigo: string): boolean {
  if (codigo.length < 8 || !codigo.startsWith('000201')) return false;
  const corpo = codigo.slice(0, -4);
  if (!corpo.endsWith('6304')) return false;
  return crc16(corpo) === codigo.slice(-4).toUpperCase();
}

/** Lê os campos de primeiro nível (id → valor). */
export function lerCamposBrCode(codigo: string): Map<string, string> {
  const campos = new Map<string, string>();
  let i = 0;
  while (i + 4 <= codigo.length) {
    const id = codigo.slice(i, i + 2);
    const tamanho = Number(codigo.slice(i + 2, i + 4));
    if (!Number.isFinite(tamanho)) break;
    campos.set(id, codigo.slice(i + 4, i + 4 + tamanho));
    i += 4 + tamanho;
  }
  return campos;
}

function campo(id: string, valor: string): string {
  const tamanho = new TextEncoder().encode(valor).length;
  if (tamanho > 99) throw new RangeError(`Campo ${id} do BR Code passou de 99 caracteres`);
  return `${id}${tamanho.toString().padStart(2, '0')}${valor}`;
}

/** Remove acentos e caracteres fora do ASCII imprimível; corta no limite. */
function limparTexto(texto: string, limite: number, permitirPontuacao = false): string {
  const semAcento = texto.normalize('NFD').replace(/[̀-ͯ]/g, '');
  const filtro = permitirPontuacao ? /[^\x20-\x7E]/g : /[^A-Za-z0-9 .-]/g;
  return semAcento.replace(filtro, '').replace(/\s+/g, ' ').trim().slice(0, limite).trim();
}
