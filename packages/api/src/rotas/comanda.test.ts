import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ComandaLida } from '../servicos/ia';
import { criarAmbienteTeste, type AmbienteTeste } from '../testes/apoio';

let t: AmbienteTeste;
beforeEach(async () => {
  t = await criarAmbienteTeste();
});
afterEach(() => t.fechar());

const leitura: ComandaLida = {
  legivel: true,
  estabelecimento: 'Bar do Zé',
  itens: [
    { descricao: 'Chopp 300ml', quantidade: 4, valorUnitarioCentavos: 990, totalCentavos: 3960, tipo: 'consumo', incideServico: true },
    { descricao: 'Porção de fritas', quantidade: 1, valorUnitarioCentavos: 3200, totalCentavos: 3200, tipo: 'consumo', incideServico: true },
  ],
  subtotalCentavos: 7160,
  servicoPercentual: 10,
  servicoCentavos: 716,
  totalCentavos: 7876,
  observacoes: [],
  problemas: [],
  modelo: 'claude-opus-5-5',
  uso: { entrada: 1500, saida: 300, tentativas: 1 },
};
const foto = { base64: Buffer.from('jpeg-falso-com-bytes-suficientes').toString('base64'), tipoMidia: 'image/jpeg' };

async function roleComComanda() {
  const g = await t.grupoPronto();
  const role = (await t.chamar('POST', `${g.base}/roles`, {}, g.token)).json.role;
  t.ia.lerComanda.mockResolvedValueOnce(leitura);
  const r = await t.chamar('POST', `${g.base}/roles/${role.id}/comandas`, { imagens: [foto] }, g.token);
  return { ...g, rb: `${g.base}/roles/${role.id}`, r };
}

describe('foto da comanda', () => {
  it('vira itens sem dono, guarda serviço, totais e o nome do bar', async () => {
    const { r } = await roleComComanda();
    expect(r.status).toBe(200);
    expect(r.json.itens).toHaveLength(2);
    expect(r.json.itens.every((i: { porcoes: unknown[] }) => i.porcoes.length === 0)).toBe(true);
    expect(r.json.role.local).toBe('Bar do Zé');
    expect(r.json.role.configDivisao.servico.valorFixoCentavos).toBe(716);
    expect(r.json.role.impresso.totalCentavos).toBe(7876);
    expect(r.json.divisao.totalContaCentavos).toBe(7876);
    expect(r.json.divisao.pendenteCentavos).toBe(7876);
    expect(r.json.conferencia).toEqual([]);
    expect(r.json.comandas[0].status).toBe('lida');
  });

  it('cada item vem com emoji: o da IA, ou pelo nome se ela não mandar um válido', async () => {
    const g = await t.grupoPronto();
    const role = (await t.chamar('POST', `${g.base}/roles`, {}, g.token)).json.role;
    t.ia.lerComanda.mockResolvedValueOnce({
      ...leitura,
      itens: [{ ...leitura.itens[0]!, emoji: '🍻' }, { ...leitura.itens[1]!, emoji: null }],
    });
    const r = await t.chamar('POST', `${g.base}/roles/${role.id}/comandas`, { imagens: [foto] }, g.token);
    expect(r.json.itens.map((i: { emoji: string }) => i.emoji)).toEqual(['🍻', '🍟']);
  });

  it('item digitado ganha emoji pelo nome, e renomear troca o emoji', async () => {
    const { rb, token } = await roleComComanda();
    const criado = await t.chamar('POST', `${rb}/itens`, { descricao: 'Água com gás', totalCentavos: 600 }, token);
    const agua = criado.json.itens.find((i: { descricao: string }) => i.descricao === 'Água com gás');
    expect(agua.emoji).toBe('💧');
    const editado = await t.chamar('PATCH', `${rb}/itens/${agua.id}`, { descricao: 'Dose de cachaça' }, token);
    expect(editado.json.itens.find((i: { id: string }) => i.id === agua.id).emoji).toBe('🥃');
  });

  it('a foto fica guardada e só abre com sessão', async () => {
    const { rb, token, r } = await roleComComanda();
    const url = `${rb}/comandas/${r.json.comandas[0].id}/imagem`;
    const ok = await t.app.request(url, { headers: { Authorization: `Bearer ${token}` } });
    expect(ok.headers.get('Content-Type')).toBe('image/jpeg');
    expect(Buffer.from(await ok.arrayBuffer()).toString()).toBe('jpeg-falso-com-bytes-suficientes');
    expect((await t.app.request(url)).status).toBe(401);
  });

  it('foto ilegível responde 422 e não cria itens', async () => {
    const g = await t.grupoPronto();
    const role = (await t.chamar('POST', `${g.base}/roles`, {}, g.token)).json.role;
    t.ia.lerComanda.mockResolvedValueOnce({ ...leitura, legivel: false, itens: [], observacoes: ['foto escura'] });
    const r = await t.chamar('POST', `${g.base}/roles/${role.id}/comandas`, { imagens: [foto] }, g.token);
    expect(r.status).toBe(422);
    expect(r.json.detalhes.observacoes).toEqual(['foto escura']);
    const depois = await t.chamar('GET', `${g.base}/roles/${role.id}`, undefined, g.token);
    expect(depois.json.itens).toHaveLength(0);
    expect(depois.json.comandas[0].status).toBe('erro');
  });

  it('sem IA configurada avisa que dá para digitar', async () => {
    const g = await t.grupoPronto();
    const role = (await t.chamar('POST', `${g.base}/roles`, {}, g.token)).json.role;
    t.deps.ia = null;
    const r = await t.chamar('POST', `${g.base}/roles/${role.id}/comandas`, { imagens: [foto] }, g.token);
    expect(r.status).toBe(503);
    expect(r.json.erro).toBe('ia_desligada');
  });
});

describe('falar quem pediu o quê', () => {
  it('aplica as porções da IA e devolve o "antes" para desfazer', async () => {
    const { rb, token, ids, r } = await roleComComanda();
    const [chopp, fritas] = r.json.itens;
    t.ia.interpretarAtribuicao.mockResolvedValueOnce({
      atribuicoes: [
        { itemId: chopp.id, porcoes: [{ quantidade: 4, alvo: { tipo: 'todos' } }], confianca: 'alta', motivo: null },
        { itemId: fritas.id, porcoes: [{ quantidade: 1, alvo: { tipo: 'pessoas', ids: [ids.Fabio, ids.Maria] } }], confianca: 'alta', motivo: null },
      ],
      duvidas: [],
    });
    const ia = await t.chamar('POST', `${rb}/ia/atribuir`, { texto: 'chopp de todo mundo, fritas minha e da Maria' }, token);
    expect(ia.status).toBe(200);
    expect(ia.json.divisao.fechado).toBe(true);
    expect(ia.json.ia.desfazer).toHaveLength(2);
    const pessoas = t.ia.interpretarAtribuicao.mock.calls[0]![0].pessoas;
    expect(pessoas.find((p: { souEu?: boolean }) => p.souEu).nome).toBe('Fabio');
  });

  it('ignora porções da IA que passam da quantidade', async () => {
    const { rb, token, r } = await roleComComanda();
    t.ia.interpretarAtribuicao.mockResolvedValueOnce({
      atribuicoes: [{ itemId: r.json.itens[1].id, porcoes: [{ quantidade: 3, alvo: { tipo: 'todos' } }], confianca: 'alta', motivo: null }],
      duvidas: ['Qual porção?'],
    });
    const ia = await t.chamar('POST', `${rb}/ia/atribuir`, { texto: 'fritas geral' }, token);
    expect(ia.json.itens[1].porcoes).toEqual([]);
    expect(ia.json.ia.duvidas).toEqual(['Qual porção?']);
  });
});

describe('sugestão do garçom', () => {
  it('sem histórico não chama a IA', async () => {
    const { rb, token } = await roleComComanda();
    const r = await t.chamar('POST', `${rb}/ia/sugerir`, {}, token);
    expect(r.json.ia.semHistorico).toBe(true);
    expect(t.ia.sugerirAtribuicao).not.toHaveBeenCalled();
  });
});

describe('microfone (ElevenLabs)', () => {
  it('transcreve o áudio e devolve o texto', async () => {
    const { rb, token } = await roleComComanda();
    const audio = { base64: Buffer.alloc(400, 7).toString('base64'), tipoMidia: 'audio/webm' };
    const r = await t.chamar('POST', `${rb}/ia/transcrever`, audio, token);
    expect(r.status).toBe(200);
    expect(r.json.texto).toBe('a pizza foi minha e da Ana');
  });

  it('recusa o que não é áudio', async () => {
    const { rb, token } = await roleComComanda();
    const r = await t.chamar('POST', `${rb}/ia/transcrever`, { base64: Buffer.alloc(400).toString('base64'), tipoMidia: 'image/png' }, token);
    expect(r.status).toBe(400);
  });
});

describe('taxa de serviço', () => {
  it('quem não paga serviço tem só a parte dele tirada da conta', async () => {
    const { rb, token, r } = await roleComComanda();
    const todos = await t.chamar('POST', `${rb}/atribuir`, { operacoes: r.json.itens.map((i: { id: string; quantidade: number }) => ({ itemId: i.id, porcoes: [{ quantidade: i.quantidade, alvo: { tipo: 'todos' } }] })) }, token);
    const [a, b] = todos.json.participantes.map((p: { membroId: string }) => p.membroId);
    const antes = todos.json.divisao;
    const servicoB = antes.partes.find((p: { membroId: string }) => p.membroId === b).servicoCentavos;
    const depois = (await t.chamar('PATCH', rb, { servico: { semServico: [b] } }, token)).json;
    expect(depois.role.configDivisao.servico.semServico).toEqual([b]);
    expect(depois.divisao.servicoDispensadoCentavos).toBe(servicoB);
    expect(depois.divisao.totalContaCentavos).toBe(antes.totalContaCentavos - servicoB);
    expect(depois.divisao.partes.find((p: { membroId: string }) => p.membroId === b).servicoCentavos).toBe(0);
    const parteA = (d: typeof antes) => d.partes.find((p: { membroId: string }) => p.membroId === a).totalCentavos;
    expect(parteA(depois.divisao)).toBe(parteA(antes));
  });
});
