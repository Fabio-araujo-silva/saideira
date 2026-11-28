import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/**
 * AES-256-GCM para guardar tokens do Mercado Pago. A chave sai do
 * SAIDEIRA_SEGREDO; formato: v1.<iv>.<tag>.<cifrado> em base64url.
 */
export function criarCofre(segredo: string) {
  const chave = createHash('sha256').update(`saideira:cofre:${segredo}`).digest();

  return {
    cifrar(texto: string): string {
      const iv = randomBytes(12);
      const cifra = createCipheriv('aes-256-gcm', chave, iv);
      const dados = Buffer.concat([cifra.update(texto, 'utf8'), cifra.final()]);
      const tag = cifra.getAuthTag();
      return ['v1', iv.toString('base64url'), tag.toString('base64url'), dados.toString('base64url')].join('.');
    },
    decifrar(pacote: string): string {
      const [versao, iv, tag, dados] = pacote.split('.');
      if (versao !== 'v1' || !iv || !tag || !dados) throw new Error('Formato cifrado desconhecido');
      const decifra = createDecipheriv('aes-256-gcm', chave, Buffer.from(iv, 'base64url'));
      decifra.setAuthTag(Buffer.from(tag, 'base64url'));
      return Buffer.concat([decifra.update(Buffer.from(dados, 'base64url')), decifra.final()]).toString('utf8');
    },
  };
}

export type Cofre = ReturnType<typeof criarCofre>;
