import type Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it, vi } from 'vitest';
import { criarServicoIA, paraComandaLida, paraResultadoAtribuicao } from './ia';

const leituraBase = {
  legivel: true,
  estabelecimento: 'Bar do Zé',
  itens: [
    { descricao: 'Chopp 300ml', emoji: '🍺', quantidade: 3, valor_unitario: 9.9, valor_total: 29.7, tipo: 'consumo' as const, incide_servico: true },
    { descricao: 'Porção de fritas', emoji: 'fritas', quantidade: 1, valor_unitario: 32, valor_total: 32, tipo: 'consumo' as const, incide_servico: true },
    { descricao: 'Couvert', emoji: '🎸', quantidade: 2, valor_unitario: 15, valor_total: 30, tipo: 'couvert' as const, incide_servico: true },
    { descricao: 'Cortesia', emoji: '', quantidade: 1, valor_unitario: null, valor_total: 5, tipo: 'desconto' as const, incide_servico: true },
  ],
  subtotal: 86.7,
  servico_percentual: 10,
  servico_valor: 6.17,
  total: 92.87,
  observacoes: [],
};

describe('paraComandaLida', () => {
  it('converte reais para centavos e normaliza descontos e couvert', () => {
    const r = paraComandaLida(leituraBase);
    expect(r.itens[0]).toMatchObject({ totalCentavos: 2970, valorUnitarioCentavos: 990, incideServico: true });
    expect(r.itens[2]).toMatchObject({ tipo: 'couvert', incideServico: false });
    expect(r.itens[3]).toMatchObject({ tipo: 'desconto', totalCentavos: -500, incideServico: false });
    expect(r.servicoCentavos).toBe(617);
    expect(r.problemas).toEqual([]);
  });

  it('usa o emoji da IA e, se ela mandar texto ou vazio, escolhe pelo nome', () => {
    const r = paraComandaLida(leituraBase);
    expect(r.itens.map((i) => i.emoji)).toEqual(['🍺', '🍟', '🎸', '🏷️']);
  });

  it('aponta quando a soma não fecha com o impresso', () => {
    const r = paraComandaLida({ ...leituraBase, subtotal: 99 });
    expect(r.problemas.map((p) => p.codigo)).toContain('subtotal_diverge');
  });

  it('foto sem itens não é legível', () => {
    expect(paraComandaLida({ ...leituraBase, itens: [] }).legivel).toBe(false);
  });
});

describe('paraResultadoAtribuicao', () => {
  const itens = [{ id: 'i1', descricao: 'Chopp', quantidade: 6, totalCentavos: 6000, porcoes: [] }];
  const pessoas = [
    { id: 'p1', nome: 'Fabio', souEu: true },
    { id: 'p2', nome: 'João' },
  ];

  it('descarta ids desconhecidos e limita à quantidade do item', () => {
    const r = paraResultadoAtribuicao(
      {
        atribuicoes: [
          {
            item_id: 'i1',
            porcoes: [
              { quantidade: 4, todos: false, pessoas: ['p2', 'fantasma'] },
              { quantidade: 4, todos: true, pessoas: [] },
            ],
            confianca: 'alta',
            motivo: null,
          },
          { item_id: 'nao-existe', porcoes: [{ quantidade: 1, todos: true, pessoas: [] }], confianca: 'baixa', motivo: null },
        ],
        duvidas: [],
      },
      itens,
      pessoas,
    );
    expect(r.atribuicoes).toHaveLength(1);
    expect(r.atribuicoes[0]!.porcoes).toEqual([
      { quantidade: 4, alvo: { tipo: 'pessoas', ids: ['p2'] } },
      { quantidade: 2, alvo: { tipo: 'todos' } },
    ]);
  });
});

describe('criarServicoIA.lerComanda', () => {
  function clienteFalso(respostas: unknown[]) {
    const parse = vi.fn();
    for (const saida of respostas) {
      parse.mockResolvedValueOnce({
        stop_reason: 'end_turn',
        parsed_output: saida,
        content: [{ type: 'text', text: JSON.stringify(saida) }],
        model: 'claude-opus-5-5',
        usage: { input_tokens: 1000, output_tokens: 200 },
      });
    }
    return { cliente: { beta: { messages: { parse } } } as unknown as Anthropic, parse };
  }

  it('pede uma conferência quando a soma diverge e usa a segunda leitura', async () => {
    const { cliente, parse } = clienteFalso([{ ...leituraBase, subtotal: 99 }, leituraBase]);
    const ia = criarServicoIA({ apiKey: 'x', modelo: 'claude-opus-5-5', cliente });
    const r = await ia.lerComanda([{ base64: 'AAAA', tipoMidia: 'image/jpeg' }]);
    expect(parse).toHaveBeenCalledTimes(2);
    expect(r.uso.tentativas).toBe(2);
    expect(r.problemas).toEqual([]);
    const segunda = parse.mock.calls[1]![0] as { messages: { role: string; content: unknown }[] };
    expect(segunda.messages).toHaveLength(3);
    expect(String(segunda.messages[2]!.content)).toContain('subtotal impresso é R$ 99.00');
  });

  it('manda o modelo, o fallback e o formato estruturado', async () => {
    const { cliente, parse } = clienteFalso([leituraBase]);
    const ia = criarServicoIA({ apiKey: 'x', modelo: 'claude-opus-5-5', cliente });
    await ia.lerComanda([{ base64: 'AAAA', tipoMidia: 'image/jpeg' }]);
    const params = parse.mock.calls[0]![0] as Record<string, unknown>;
    expect(params.model).toBe('claude-opus-5-5');
    expect(params.fallbacks).toBe('default');
    expect(params.betas).toEqual(['server-side-fallback-2026-07-01']);
    expect((params.output_config as { format: unknown }).format).toBeDefined();
  });

  it('recusa vira erro amigável', async () => {
    const parse = vi.fn().mockResolvedValue({ stop_reason: 'refusal', parsed_output: null, content: [], usage: {} });
    const ia = criarServicoIA({ apiKey: 'x', modelo: 'm', cliente: { beta: { messages: { parse } } } as unknown as Anthropic });
    await expect(ia.lerComanda([{ base64: 'A', tipoMidia: 'image/png' }])).rejects.toMatchObject({ codigo: 'ia_recusou' });
  });
});
