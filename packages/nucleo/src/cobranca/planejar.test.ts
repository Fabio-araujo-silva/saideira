import { describe, expect, it } from 'vitest';
import type { Lancamento, TipoLancamento } from '../livro/tipos';
import {
  cobrancasDevidas,
  proporCobrancaAvulsa,
  proporFechamento,
  resolverDecisao,
  type CobrancaAberta,
  type ConfigCobranca,
} from './planejar';

let n = 0;
const l = (tipo: TipoLancamento, devedorId: string, credorId: string, valorCentavos: number, criadoEm = '2026-11-20T22:00:00Z'): Lancamento => ({
  id: `l${++n}`,
  tipo,
  devedorId,
  credorId,
  valorCentavos,
  criadoEm,
});
const cobranca = (devedorId: string, credorId: string, valorCentavos: number): CobrancaAberta => ({
  id: `c${++n}`,
  devedorId,
  credorId,
  valorCentavos,
  criadaEm: '2026-11-20T23:00:00Z',
});

const config: ConfigCobranca = { valorMinimoCentavos: 1000, cobrarAposDias: 30 };
const agora = new Date('2026-11-28T23:00:00Z');

function propor(novas: [string, number][], lancamentos: Lancamento[] = [], abertas: CobrancaAberta[] = [], cfg = config) {
  return proporFechamento({
    credorId: 'eu',
    novasDividas: novas.map(([devedorId, valorCentavos]) => ({ devedorId, valorCentavos })),
    lancamentos,
    cobrancasAbertas: abertas,
    config: cfg,
    agora,
  });
}

describe('proporFechamento — sugestões padrão', () => {
  it('caso simples: cobra o valor do rolê', () => {
    const [p] = propor([['joao', 4500]]);
    expect(p!.sugestao).toEqual({ devedorId: 'joao', acao: 'cobrar', juncao: 'separar', compensar: false });
    const r = resolverDecisao(p!, p!.sugestao);
    expect(r.desfecho).toBe('cobrar');
    expect(r.valorCobrancaCentavos).toBe(4500);
  });

  it('o credor nunca cobra de si mesmo', () => {
    expect(propor([['eu', 3000], ['joao', 3000]])).toHaveLength(1);
  });

  it('abaixo do mínimo acumula', () => {
    const [p] = propor([['joao', 750]]);
    expect(p!.sugestao.acao).toBe('acumular');
    expect(p!.motivos).toContain('abaixo_do_minimo');
    expect(resolverDecisao(p!, p!.sugestao).desfecho).toBe('acumular');
  });

  it('acumulado de antes + rolê novo passa do mínimo e cobra tudo', () => {
    const livro = [l('consumo', 'joao', 'eu', 700)];
    const [p] = propor([['joao', 600]], livro);
    expect(p!.motivos).toContain('acumulado_de_antes');
    expect(p!.sugestao.acao).toBe('cobrar');
    expect(resolverDecisao(p!, p!.sugestao).valorCobrancaCentavos).toBe(1300);
  });

  it('abaixo do mínimo mas vencido por tempo cobra mesmo assim', () => {
    const livro = [l('consumo', 'joao', 'eu', 400, '2026-10-01T22:00:00Z')];
    const [p] = propor([['joao', 300]], livro);
    expect(p!.idadeDiasDividaMaisAntiga).toBe(58);
    expect(p!.motivos).toContain('vencido_por_tempo');
    expect(p!.sugestao.acao).toBe('cobrar');
  });

  it('cobrarAposDias null nunca força', () => {
    const livro = [l('consumo', 'joao', 'eu', 400, '2025-01-01T22:00:00Z')];
    const [p] = propor([['joao', 300]], livro, [], { valorMinimoCentavos: 1000, cobrarAposDias: null });
    expect(p!.sugestao.acao).toBe('acumular');
  });

  it('mínimo zero sempre cobra', () => {
    const [p] = propor([['joao', 1]], [], [], { valorMinimoCentavos: 0, cobrarAposDias: null });
    expect(p!.sugestao.acao).toBe('cobrar');
  });
});

describe('proporFechamento — cobrança aberta com o mesmo credor', () => {
  const livro = [l('consumo', 'joao', 'eu', 3000)];

  it('sugere juntar e substitui a antiga', () => {
    const aberta = cobranca('joao', 'eu', 3000);
    const [p] = propor([['joao', 2500]], livro, [aberta]);
    expect(p!.sugestao.juncao).toBe('juntar');
    const r = resolverDecisao(p!, p!.sugestao);
    expect(r.valorCobrancaCentavos).toBe(5500);
    expect(r.substituirCobrancas).toEqual([aberta.id]);
  });

  it('separar mantém a antiga e cobra só o novo', () => {
    const aberta = cobranca('joao', 'eu', 3000);
    const [p] = propor([['joao', 2500]], livro, [aberta]);
    const r = resolverDecisao(p!, { ...p!.sugestao, juncao: 'separar' });
    expect(r.valorCobrancaCentavos).toBe(2500);
    expect(r.substituirCobrancas).toEqual([]);
  });

  it('cobrança aberta de OUTRO credor não entra na conta', () => {
    const livro2 = [l('consumo', 'joao', 'maria', 2000)];
    const [p] = propor([['joao', 2500]], livro2, [cobranca('joao', 'maria', 2000)]);
    expect(p!.cobrancasAbertas).toHaveLength(0);
    expect(p!.outrasDividas).toEqual([{ credorId: 'maria', valorCentavos: 2000 }]);
    expect(p!.motivos).toContain('deve_para_outros');
    expect(resolverDecisao(p!, p!.sugestao).valorCobrancaCentavos).toBe(2500);
  });
});

describe('proporFechamento — credor também deve ao devedor', () => {
  it('abate por padrão', () => {
    const livro = [l('consumo', 'eu', 'joao', 1500)];
    const [p] = propor([['joao', 4000]], livro);
    expect(p!.credorDeveCentavos).toBe(1500);
    expect(p!.sugestao.compensar).toBe(true);
    const r = resolverDecisao(p!, p!.sugestao);
    expect(r.compensacaoCentavos).toBe(1500);
    expect(r.valorCobrancaCentavos).toBe(2500);
  });

  it('abater cancela a cobrança aberta na direção contrária', () => {
    const livro = [l('consumo', 'eu', 'joao', 1500)];
    const reversa = cobranca('eu', 'joao', 1500);
    const [p] = propor([['joao', 4000]], livro, [reversa]);
    expect(p!.cobrancasReversas).toEqual([reversa]);
    const r = resolverDecisao(p!, p!.sugestao);
    expect(r.cancelarCobrancasReversas).toEqual([reversa.id]);
    expect(r.reversoRestanteCentavos).toBe(0);
    expect(resolverDecisao(p!, { ...p!.sugestao, compensar: false }).cancelarCobrancasReversas).toEqual([]);
  });

  it('abatimento parcial deixa o resto do reverso para acumular', () => {
    const livro = [l('consumo', 'eu', 'joao', 5000)];
    const [p] = propor([['joao', 2000]], livro, [cobranca('eu', 'joao', 5000)]);
    const r = resolverDecisao(p!, p!.sugestao);
    expect(r.compensacaoCentavos).toBe(2000);
    expect(r.reversoRestanteCentavos).toBe(3000);
    expect(r.cancelarCobrancasReversas).toHaveLength(1);
  });

  it('sem abater, as duas dívidas seguem', () => {
    const livro = [l('consumo', 'eu', 'joao', 1500)];
    const [p] = propor([['joao', 4000]], livro);
    const r = resolverDecisao(p!, { ...p!.sugestao, compensar: false });
    expect(r.compensacaoCentavos).toBe(0);
    expect(r.valorCobrancaCentavos).toBe(4000);
  });

  it('compensação que cobre tudo quita e não gera cobrança', () => {
    const livro = [l('consumo', 'eu', 'joao', 5000)];
    const [p] = propor([['joao', 4000]], livro);
    const r = resolverDecisao(p!, p!.sugestao);
    expect(r.desfecho).toBe('quitado');
    expect(r.compensacaoCentavos).toBe(4000);
    expect(r.valorCobrancaCentavos).toBe(0);
  });

  it('compensação que "come" a cobrança aberta força juntar', () => {
    const livro = [l('consumo', 'joao', 'eu', 3000), l('consumo', 'eu', 'joao', 2500)];
    const aberta = cobranca('joao', 'eu', 3000);
    const [p] = propor([['joao', 1000]], livro, [aberta]);
    const r = resolverDecisao(p!, { ...p!.sugestao, juncao: 'separar' });
    // saldo 4000 − 2500 compensados = 1500 < 3000 já cobrados ⇒ reemite
    expect(r.valorCobrancaCentavos).toBe(1500);
    expect(r.substituirCobrancas).toEqual([aberta.id]);
  });
});

describe('crédito do devedor', () => {
  it('crédito anterior abate o rolê novo', () => {
    const livro = [l('consumo', 'joao', 'eu', 1000), l('pagamento', 'joao', 'eu', 3000)];
    const [p] = propor([['joao', 1500]], livro);
    expect(p!.motivos).toContain('tinha_credito');
    const r = resolverDecisao(p!, p!.sugestao);
    expect(r.desfecho).toBe('credito');
    expect(r.saldoFinalCentavos).toBe(-500);
  });
});

describe('cobrança avulsa e devidas', () => {
  it('cobrança avulsa cobra o acumulado', () => {
    const livro = [l('consumo', 'joao', 'eu', 1800)];
    const p = proporCobrancaAvulsa({ credorId: 'eu', devedorId: 'joao', lancamentos: livro, cobrancasAbertas: [], config, agora });
    expect(resolverDecisao(p, p.sugestao).valorCobrancaCentavos).toBe(1800);
  });

  it('lista quem está devendo e ainda não foi cobrado', () => {
    const livro = [
      l('consumo', 'joao', 'eu', 1800),
      l('consumo', 'ana', 'eu', 500),
      l('consumo', 'bia', 'eu', 300, '2026-09-01T22:00:00Z'),
      l('consumo', 'caio', 'eu', 2000),
    ];
    const devidas = cobrancasDevidas(livro, [cobranca('caio', 'eu', 2000)], config, agora);
    expect(devidas.map((d) => d.devedorId)).toEqual(['joao', 'bia']);
    expect(devidas.find((d) => d.devedorId === 'bia')!.vencido).toBe(true);
  });
});
