import { describe, expect, it } from 'vitest';
import { brCodeValido, gerarBrCode, lerCamposBrCode } from './brcode';
import { cnpjValido, cpfValido, normalizarChavePix } from './chave';
import { crc16 } from './crc16';

describe('crc16', () => {
  it('valor de verificação padrão do CRC-16/CCITT-FALSE', () => {
    expect(crc16('123456789')).toBe('29B1');
  });

  it('bate com o exemplo do manual do BR Code do Banco Central', () => {
    const semCrc =
      '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304';
    expect(crc16(semCrc)).toBe('1D3D');
  });
});

describe('gerarBrCode', () => {
  it('reproduz o exemplo do manual (sem valor)', () => {
    const codigo = gerarBrCode({
      chave: '123e4567-e12b-12d1-a456-426655440000',
      nome: 'Fulano de Tal',
      cidade: 'BRASILIA',
    });
    expect(codigo).toBe(
      '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D',
    );
  });

  it('inclui o valor e passa na validação', () => {
    const codigo = gerarBrCode({ chave: '+5511987654321', nome: 'João Araújo', cidade: 'São Carlos', valorCentavos: 4250, txid: 'SAIDEIRA123' });
    const campos = lerCamposBrCode(codigo);
    expect(campos.get('54')).toBe('42.50');
    expect(campos.get('59')).toBe('Joao Araujo');
    expect(campos.get('60')).toBe('Sao Carlos');
    expect(brCodeValido(codigo)).toBe(true);
  });

  it('corta nome e cidade nos limites do padrão', () => {
    const codigo = gerarBrCode({ chave: 'a@b.co', nome: 'Um Nome Extremamente Comprido Demais', cidade: 'Cidade Comprida Demais' });
    const campos = lerCamposBrCode(codigo);
    expect(campos.get('59')!.length).toBeLessThanOrEqual(25);
    expect(campos.get('60')!.length).toBeLessThanOrEqual(15);
  });

  it('descrição entra no campo 26 sem estourar', () => {
    const codigo = gerarBrCode({ chave: 'a@b.co', nome: 'Ana', cidade: 'SP', descricao: 'Rolê de quinta no bar da esquina 🍺' });
    expect(brCodeValido(codigo)).toBe(true);
    expect(lerCamposBrCode(codigo).get('26')).toContain('Role de quinta');
  });

  it('detecta código adulterado', () => {
    const codigo = gerarBrCode({ chave: 'a@b.co', nome: 'Ana', cidade: 'SP', valorCentavos: 1000 });
    expect(brCodeValido(codigo.replace('10.00', '99.00'))).toBe(false);
  });
});

describe('normalizarChavePix', () => {
  it('reconhece CPF válido', () => {
    expect(normalizarChavePix('529.982.247-25')).toEqual({ tipo: 'cpf', valor: '52998224725', exibicao: '529.982.247-25' });
  });

  it('11 dígitos que não são CPF viram celular', () => {
    expect(normalizarChavePix('(11) 98765-4321')).toMatchObject({ tipo: 'telefone', valor: '+5511987654321' });
  });

  it('respeita o tipo preferido quando é ambíguo', () => {
    expect(normalizarChavePix('52998224725', 'telefone')).toMatchObject({ tipo: 'telefone' });
  });

  it('telefone com +55', () => {
    expect(normalizarChavePix('+55 16 99123-4567')).toMatchObject({ tipo: 'telefone', valor: '+5516991234567', exibicao: '(16) 99123-4567' });
  });

  it('e-mail e aleatória', () => {
    expect(normalizarChavePix('Fulano@Exemplo.com')).toMatchObject({ tipo: 'email', valor: 'fulano@exemplo.com' });
    expect(normalizarChavePix('123E4567-E12B-12D1-A456-426655440000')).toMatchObject({ tipo: 'aleatoria' });
  });

  it('CNPJ', () => {
    expect(normalizarChavePix('11.222.333/0001-81')).toMatchObject({ tipo: 'cnpj', valor: '11222333000181' });
  });

  it('lixo devolve null', () => {
    expect(normalizarChavePix('')).toBeNull();
    expect(normalizarChavePix('123')).toBeNull();
  });
});

describe('dígitos verificadores', () => {
  it('cpf', () => {
    expect(cpfValido('52998224725')).toBe(true);
    expect(cpfValido('52998224726')).toBe(false);
    expect(cpfValido('11111111111')).toBe(false);
  });
  it('cnpj', () => {
    expect(cnpjValido('11222333000181')).toBe(true);
    expect(cnpjValido('11222333000182')).toBe(false);
  });
});
