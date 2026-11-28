import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt) as (senha: string, sal: Buffer, tamanho: number) => Promise<Buffer>;

export function pinValido(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

/**
 * Um PIN de 4 dígitos tem só 10 mil combinações: o hash lento (scrypt)
 * protege um vazamento do banco, e a trava de tentativas protege o login.
 */
export async function hashPin(pin: string): Promise<string> {
  if (!pinValido(pin)) throw new Error('PIN precisa ter 4 dígitos');
  const sal = randomBytes(16);
  const hash = await scryptAsync(pin, sal, 32);
  return `${sal.toString('hex')}:${hash.toString('hex')}`;
}

export async function conferirPin(pin: string, guardado: string): Promise<boolean> {
  const [salHex, hashHex] = guardado.split(':');
  if (!salHex || !hashHex || !pinValido(pin)) return false;
  const hash = await scryptAsync(pin, Buffer.from(salHex, 'hex'), 32);
  const esperado = Buffer.from(hashHex, 'hex');
  return esperado.length === hash.length && timingSafeEqual(esperado, hash);
}

export interface PoliticaTrava {
  /** Erros permitidos dentro da janela antes de travar. */
  errosPermitidos: number;
  janelaMinutos: number;
  /** Trava base; dobra a cada nova rodada de erros (até o teto). */
  travaBaseMinutos: number;
  travaMaximaMinutos: number;
}

export const POLITICA_TRAVA_PADRAO: PoliticaTrava = {
  errosPermitidos: 5,
  janelaMinutos: 15,
  travaBaseMinutos: 5,
  travaMaximaMinutos: 24 * 60,
};

/**
 * Depois de quantos erros seguidos (sem acerto no meio) travar, e por
 * quanto tempo. Recebe as tentativas recentes, da mais nova para a mais velha.
 */
export function calcularTrava(
  tentativas: { sucesso: boolean; criadoEm: Date }[],
  agora: Date,
  politica: PoliticaTrava = POLITICA_TRAVA_PADRAO,
): Date | null {
  let errosSeguidos = 0;
  let errosNaJanela = 0;
  const limiteJanela = agora.getTime() - politica.janelaMinutos * 60_000;
  for (const t of tentativas) {
    if (t.sucesso) break;
    errosSeguidos++;
    if (t.criadoEm.getTime() >= limiteJanela) errosNaJanela++;
  }
  if (errosNaJanela < politica.errosPermitidos) return null;
  const rodadas = Math.floor(errosSeguidos / politica.errosPermitidos);
  const minutos = Math.min(politica.travaMaximaMinutos, politica.travaBaseMinutos * 2 ** (rodadas - 1));
  return new Date(agora.getTime() + minutos * 60_000);
}
