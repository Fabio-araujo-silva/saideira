import { describe, expect, it } from 'vitest';
import { criarCofre } from './cripto';
import { calcularTrava, conferirPin, hashPin } from './pin';
import { gerarSlug, gerarToken, hashToken } from './tokens';

describe('pin', () => {
  it('confere o PIN certo e recusa o errado', async () => {
    const h = await hashPin('4821');
    expect(await conferirPin('4821', h)).toBe(true);
    expect(await conferirPin('4822', h)).toBe(false);
    expect(await conferirPin('abc', h)).toBe(false);
  });

  it('não aceita PIN fora do formato', async () => {
    await expect(hashPin('123')).rejects.toThrow();
  });
});

describe('calcularTrava', () => {
  const agora = new Date('2026-11-28T22:00:00Z');
  const erro = (minAtras: number) => ({ sucesso: false, criadoEm: new Date(agora.getTime() - minAtras * 60_000) });

  it('menos de 5 erros não trava', () => {
    expect(calcularTrava([erro(1), erro(2), erro(3), erro(4)], agora)).toBeNull();
  });

  it('5 erros em 15 minutos travam por 5 minutos', () => {
    const ate = calcularTrava([erro(1), erro(2), erro(3), erro(4), erro(5)], agora);
    expect(ate!.getTime() - agora.getTime()).toBe(5 * 60_000);
  });

  it('a trava dobra a cada rodada de erros', () => {
    const tentativas = Array.from({ length: 10 }, (_, i) => erro(i + 1));
    expect(calcularTrava(tentativas, agora)!.getTime() - agora.getTime()).toBe(10 * 60_000);
  });

  it('um acerto zera a contagem', () => {
    expect(calcularTrava([erro(1), erro(2), { sucesso: true, criadoEm: agora }, erro(4), erro(5), erro(6)], agora)).toBeNull();
  });
});

describe('cofre', () => {
  it('cifra e decifra; outro segredo não abre', () => {
    const cofre = criarCofre('segredo-de-teste-com-mais-de-32-caracteres');
    const pacote = cofre.cifrar('APP_USR-123');
    expect(pacote).not.toContain('APP_USR');
    expect(cofre.decifrar(pacote)).toBe('APP_USR-123');
    expect(() => criarCofre('outro-segredo-qualquer-com-32-caracteres!').decifrar(pacote)).toThrow();
  });
});

describe('tokens', () => {
  it('slug sem caracteres ambíguos', () => {
    for (let i = 0; i < 50; i++) expect(gerarSlug()).toMatch(/^[a-km-zA-HJ-NP-Z2-9]{10}$/);
  });
  it('tokens aleatórios e hash estável', () => {
    expect(gerarToken()).not.toBe(gerarToken());
    expect(hashToken('x')).toBe(hashToken('x'));
  });
});
