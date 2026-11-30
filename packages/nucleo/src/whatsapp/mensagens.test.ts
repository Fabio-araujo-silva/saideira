import { describe, expect, it } from 'vitest';
import { Fracao } from '../dinheiro/fracao';
import type { LinhaParte } from '../divisao/tipos';
import {
  dataCurta,
  descreverLinha,
  extratoParte,
  fracaoLegivel,
  mensagemAcumulado,
  mensagemCobranca,
  mensagemMaquininha,
  mensagemQuitado,
  resumoParaGrupo,
} from './mensagens';

const linha = (descricao: string, unidades: Fracao, valor: number, dividiuCom = 1): LinhaParte => ({
  itemId: descricao,
  descricao,
  tipo: 'consumo',
  unidades,
  fracaoDoItem: Fracao.UM,
  valorExato: Fracao.de(valor),
  dividiuCom,
});

const parte = {
  linhas: [linha('Chopp', Fracao.de(3), 3000), linha('Porção de fritas', Fracao.de(1, 3), 1200, 3)],
  servicoCentavos: 420,
  descontoCentavos: 0,
  totalCentavos: 4620,
};
const role = { nome: 'Quinta no Zé', data: '2026-11-27T01:30:00Z' };

describe('mensagemCobranca', () => {
  it('Mercado Pago: valor em negrito, link e copia-e-cola no fim', () => {
    const m = mensagemCobranca({
      nomeDevedor: 'João Pedro',
      nomeCredor: 'Fabio',
      role,
      parte,
      composicao: [{ rotulo: 'Este rolê', valorCentavos: 4620 }],
      valorCobrancaCentavos: 4620,
      pagamento: { tipo: 'mercadopago', linkPagamento: 'https://mpago.la/x', copiaECola: '000201PIX' },
      linkPagina: 'https://saideira.app/p/abc',
    });
    expect(m.startsWith('Fala, João! 🍻')).toBe(true);
    expect(m).toContain('*R$ 46,20*');
    expect(m).toContain('• 3× Chopp — R$ 30,00');
    expect(m).toContain('• ⅓ Porção de fritas — R$ 12,00');
    expect(m).toContain('• Serviço — R$ 4,20');
    expect(m).toContain('https://mpago.la/x');
    expect(m.endsWith('000201PIX')).toBe(true);
  });

  it('chave Pix e composição com saldo anterior e abatimento', () => {
    const m = mensagemCobranca({
      nomeDevedor: 'Ana',
      nomeCredor: 'Bia',
      role,
      parte,
      composicao: [
        { rotulo: 'Este rolê', valorCentavos: 4620 },
        { rotulo: 'Já devia de antes', valorCentavos: 800 },
        { rotulo: 'Abatido do que te devem', valorCentavos: -1000 },
      ],
      valorCobrancaCentavos: 4420,
      pagamento: { tipo: 'chave', chaveExibicao: '(16) 99123-4567', tipoChave: 'celular', nomeRecebedor: 'Bia Souza', copiaECola: null },
    });
    expect(m).toContain('Sua parte hoje: R$ 46,20');
    expect(m).toContain('Já devia de antes: +R$ 8,00');
    expect(m).toContain('Abatido do que te devem: -R$ 10,00');
    expect(m).toContain('Chave (celular): (16) 99123-4567');
    expect(m).not.toContain('copia e cola');
  });
});

describe('outras mensagens', () => {
  it('acumulado explica o mínimo', () => {
    const m = mensagemAcumulado({ nomeDevedor: 'Caio', nomeCredor: 'Fabio', role, parte: { ...parte, totalCentavos: 750 }, acumuladoCentavos: 1150, minimoCentavos: 1500 });
    expect(m).toContain('não chegou em R$ 15,00');
    expect(m).toContain('Total anotado até agora: R$ 11,50');
  });

  it('maquininha', () => {
    expect(mensagemMaquininha({ nomeDevedor: 'Ana', role, parte })).toContain('passar esse valor na maquininha');
  });

  it('quitado com crédito', () => {
    const m = mensagemQuitado({ nomeDevedor: 'Ana', nomeCredor: 'Fabio', role, parte, saldoFinalCentavos: -500 });
    expect(m).toContain('sobra *R$ 5,00*');
  });

  it('resumo para o grupo ordena do maior para o menor', () => {
    const m = resumoParaGrupo({
      role,
      totalContaCentavos: 10000,
      nomePagador: 'Fabio',
      partes: [
        { nome: 'Ana', totalCentavos: 3000 },
        { nome: 'Fabio', totalCentavos: 5000, situacao: 'pagou' },
        { nome: 'Bia', totalCentavos: 2000 },
      ],
    });
    const linhas = m.split('\n').filter((l) => l.startsWith('•'));
    expect(linhas).toEqual(['• Fabio: R$ 50,00 (pagou)', '• Ana: R$ 30,00', '• Bia: R$ 20,00']);
    expect(m).not.toContain('privado');
    expect(m.endsWith('Saúde! 🍻')).toBe(true);
    expect(m).not.toContain('Pix');
  });

  it('resumo para o grupo leva o Pix de quem pagou, logo abaixo do nome', () => {
    const m = resumoParaGrupo({
      role,
      totalContaCentavos: 10000,
      nomePagador: 'Fabio',
      pixPagador: { tipo: 'telefone', exibicao: '(16) 99123-4567', titular: 'Fabio Araujo' },
      partes: [{ nome: 'Ana', totalCentavos: 3000 }],
    });
    const linhas = m.split('\n');
    expect(linhas[linhas.indexOf('Quem pagou: Fabio') + 1]).toBe('Pix (celular): (16) 99123-4567 · Fabio Araujo');
  });

  it('sem quem pagou, sem Pix no resumo', () => {
    const m = resumoParaGrupo({ role, totalContaCentavos: 100, nomePagador: null, pixPagador: { tipo: 'email', exibicao: 'a@b.com' }, partes: [] });
    expect(m).not.toContain('Pix');
  });
});

describe('formatação', () => {
  it('frações legíveis', () => {
    expect(fracaoLegivel(Fracao.de(1, 3))).toBe('⅓');
    expect(fracaoLegivel(Fracao.de(7, 3))).toBe('2⅓');
    expect(fracaoLegivel(Fracao.de(5, 7))).toBe('5/7');
    expect(fracaoLegivel(Fracao.de(12, 7))).toBe('1 5/7');
    expect(fracaoLegivel(Fracao.de(1))).toBe('1');
    expect(fracaoLegivel(Fracao.de(3))).toBe('3');
  });

  it('descreve linhas', () => {
    expect(descreverLinha({ descricao: 'Pizza', unidades: Fracao.UM, dividiuCom: 1 })).toBe('Pizza');
    expect(descreverLinha({ descricao: 'Chopp', unidades: Fracao.de(2), dividiuCom: 1 })).toBe('2× Chopp');
  });

  it('extrato agrupa o excesso de itens', () => {
    const muitas = Array.from({ length: 11 }, (_, i) => linha(`Item ${i}`, Fracao.UM, 100 + i));
    const e = extratoParte({ linhas: muitas, servicoCentavos: 0, descontoCentavos: 0, totalCentavos: 0 });
    expect(e).toHaveLength(9);
    expect(e[8]).toBe('• +3 itens — R$ 3,03');
  });

  it('data curta no fuso de São Paulo', () => {
    // 01:30 UTC de sexta = 22:30 de quinta em SP
    expect(dataCurta('2026-11-27T01:30:00Z')).toBe('qui, 26/11');
  });
});
