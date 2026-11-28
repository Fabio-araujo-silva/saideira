import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

const ALFABETO = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Código legível sem caracteres ambíguos (sem 0/O, 1/l/I). Com 10
 * caracteres são ~57 bits: inviável de adivinhar, e o PIN vem por cima.
 */
export function gerarSlug(tamanho = 10): string {
  let s = '';
  for (let i = 0; i < tamanho; i++) s += ALFABETO[randomInt(ALFABETO.length)];
  return s;
}

/** Token de sessão / página pública: 32 bytes em base64url. */
export function gerarToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function iguaisEmTempoConstante(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}
