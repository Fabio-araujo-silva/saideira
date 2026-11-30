import { saldoDirecionado } from '@saideira/nucleo';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cobrancas } from '../db/schema';
import { livroDoGrupo } from '../dominio/carregar';
import { salvarContaMercadoPago } from '../dominio/contaMp';
import { criarAmbienteTeste, type AmbienteTeste } from '../testes/apoio';

let t: AmbienteTeste;
beforeEach(async () => {
  t = await criarAmbienteTeste();
});
afterEach(() => t.fechar());

type Grupo = Awaited<ReturnType<AmbienteTeste['grupoPronto']>>;

/** Rolê com um item comum de `valor` centavos, sem serviço. */
async function roleComum(g: Grupo, valor: number, opcoes: { participantes?: string[]; pagador?: string; extra?: Record<string, unknown> } = {}) {
  const role = (await t.chamar('POST', `${g.base}/roles`, opcoes.participantes ? { participantes: opcoes.participantes } : {}, g.token)).json.role;
  const rb = `${g.base}/roles/${role.id}`;
  await t.chamar('PATCH', rb, { servico: { modo: 'nenhum' }, ...(opcoes.pagador ? { pagadorId: opcoes.pagador } : {}), ...(opcoes.extra ?? {}) }, g.token);
  await t.chamar('POST', `${rb}/itens`, { descricao: 'Rodada', totalCentavos: valor }, g.token);
  await t.chamar('POST', `${rb}/resto-comum`, {}, g.token);
  return rb;
}

async function grupoId(g: Grupo) {
  return (await t.chamar('GET', g.base, undefined, g.token)).json.grupo.id as string;
}

describe('fechar com alguém pagando (chave Pix)', () => {
  it('lança as dívidas, gera Pix copia-e-cola e as mensagens do zap', async () => {
    const g = await t.grupoPronto();
    const rb = await roleComum(g, 12000); // 4 pessoas × R$ 30
    const plano = await t.chamar('GET', `${rb}/plano`, undefined, g.token);
    expect(plano.json.bloqueios).toEqual([]);
    expect(plano.json.metodoEfetivo).toBe('chave');
    expect(plano.json.propostas).toHaveLength(3);
    expect(plano.json.avisos.map((a: { codigo: string }) => a.codigo)).toContain('pagador_sem_mp');

    const r = await t.chamar('POST', `${rb}/fechar`, { decisoes: [] }, g.token);
    expect(r.status).toBe(200);
    expect(r.json.envios).toHaveLength(3);
    const joao = r.json.envios.find((e: { nome: string }) => e.nome === 'João');
    expect(joao.tipo).toBe('cobranca');
    expect(joao.valorCentavos).toBe(3000);
    expect(joao.texto).toContain('*R$ 30,00*');
    expect(joao.texto).toContain('Chave (e-mail): fabio@exemplo.com');
    expect(joao.texto).toMatch(/000201.*6304[0-9A-F]{4}$/s);
    expect(joao.linkWhatsapp.startsWith('https://wa.me/5516991230001?text=')).toBe(true);
    expect(r.json.resumoGrupo).toContain('Quem pagou: Fabio');
    expect(r.json.resumoGrupo).toContain('Pix (e-mail): fabio@exemplo.com');

    const livro = await livroDoGrupo(t.deps.db, await grupoId(g));
    expect(saldoDirecionado(livro, g.ids.João!, g.ids.Fabio!)).toBe(3000);

    const rolê = await t.chamar('GET', rb, undefined, g.token);
    expect(rolê.json.role.status).toBe('fechado');
    expect((await t.chamar('POST', `${rb}/fechar`, {}, g.token)).status).toBe(409);
  });

  it('não fecha com item sem dono', async () => {
    const g = await t.grupoPronto();
    const role = (await t.chamar('POST', `${g.base}/roles`, {}, g.token)).json.role;
    const rb = `${g.base}/roles/${role.id}`;
    await t.chamar('POST', `${rb}/itens`, { descricao: 'Pizza', totalCentavos: 5000 }, g.token);
    const r = await t.chamar('POST', `${rb}/fechar`, {}, g.token);
    expect(r.status).toBe(409);
    expect(r.json.erro).toBe('nao_da_para_fechar');
  });

  it('quem pagou direto na maquininha não fica devendo', async () => {
    const g = await t.grupoPronto();
    const rb = await roleComum(g, 12000);
    await t.chamar('PATCH', `${rb}/participantes/${g.ids.Maria}`, { pagouDireto: true }, g.token);
    const r = await t.chamar('POST', `${rb}/fechar`, {}, g.token);
    const maria = r.json.envios.find((e: { nome: string }) => e.nome === 'Maria');
    expect(maria.tipo).toBe('maquininha');
    const livro = await livroDoGrupo(t.deps.db, await grupoId(g));
    expect(saldoDirecionado(livro, g.ids.Maria!, g.ids.Fabio!)).toBe(0);
  });
});

describe('valor mínimo e acúmulo', () => {
  it('abaixo do mínimo acumula; no rolê seguinte cobra tudo junto', async () => {
    const g = await t.grupoPronto();
    const r1 = await t.chamar('POST', `${await roleComum(g, 2800)}/fechar`, {}, g.token); // R$ 7 cada
    const joao1 = r1.json.envios.find((e: { nome: string }) => e.nome === 'João');
    expect(joao1.tipo).toBe('acumulado');
    expect(joao1.texto).toContain('não chegou em R$ 10,00');
    const gid = await grupoId(g);
    expect(await t.deps.db.select().from(cobrancas)).toHaveLength(0);

    t.avancar(7 * 86_400_000);
    const r2 = await t.chamar('POST', `${await roleComum(g, 2000)}/fechar`, {}, g.token); // + R$ 5
    const joao2 = r2.json.envios.find((e: { nome: string }) => e.nome === 'João');
    expect(joao2.tipo).toBe('cobranca');
    expect(joao2.valorCentavos).toBe(1200);
    expect(joao2.texto).toContain('Já devia de antes: +R$ 7,00');
    void gid;
  });

  it('dá para forçar a cobrança abaixo do mínimo', async () => {
    const g = await t.grupoPronto();
    const rb = await roleComum(g, 2800);
    const r = await t.chamar(
      'POST',
      `${rb}/fechar`,
      { decisoes: [{ devedorId: g.ids.João, acao: 'cobrar', juncao: 'separar', compensar: true }] },
      g.token,
    );
    expect(r.json.envios.find((e: { nome: string }) => e.nome === 'João').tipo).toBe('cobranca');
    expect(r.json.envios.find((e: { nome: string }) => e.nome === 'Maria').tipo).toBe('acumulado');
  });
});

describe('cobrança aberta com o mesmo credor', () => {
  it('junta por padrão (substitui a antiga) e separa quando pedido', async () => {
    const g = await t.grupoPronto();
    await t.chamar('POST', `${await roleComum(g, 12000)}/fechar`, {}, g.token); // 30 cada
    const rb2 = await roleComum(g, 8000); // 20 cada
    const plano = await t.chamar('GET', `${rb2}/plano`, undefined, g.token);
    const pJoao = plano.json.propostas.find((p: { devedorId: string }) => p.devedorId === g.ids.João);
    expect(pJoao.sugestao.juncao).toBe('juntar');
    expect(pJoao.previa.valorCobrancaCentavos).toBe(5000);

    const r = await t.chamar(
      'POST',
      `${rb2}/fechar`,
      { decisoes: [{ devedorId: g.ids.Maria, acao: 'cobrar', juncao: 'separar', compensar: true }] },
      g.token,
    );
    const valor = (nome: string) => r.json.envios.find((e: { nome: string }) => e.nome === nome).valorCentavos;
    expect(valor('João')).toBe(5000);
    expect(valor('Maria')).toBe(2000);
    const todas = await t.deps.db.select().from(cobrancas);
    const deJoao = todas.filter((x) => x.devedorId === g.ids.João);
    expect(deJoao.map((x) => x.status).sort()).toEqual(['pendente', 'substituida']);
    expect(todas.filter((x) => x.devedorId === g.ids.Maria && x.status === 'pendente')).toHaveLength(2);
  });
});

describe('o credor também devia', () => {
  it('abate o que o pagador devia ao devedor', async () => {
    const g = await t.grupoPronto(['João']);
    // 1º rolê: João paga, Fabio fica devendo R$ 15
    await t.chamar('POST', `${await roleComum(g, 3000, { pagador: g.ids.João })}/fechar`, {}, g.token);
    // 2º rolê: Fabio paga, João deve R$ 40
    const rb = await roleComum(g, 8000);
    const plano = await t.chamar('GET', `${rb}/plano`, undefined, g.token);
    expect(plano.json.propostas[0].credorDeveCentavos).toBe(1500);
    const r = await t.chamar('POST', `${rb}/fechar`, {}, g.token);
    expect(r.json.envios[0].valorCentavos).toBe(2500);
    expect(r.json.envios[0].texto).toContain('Abatido do que te devem: -R$ 15,00');
    const livro = await livroDoGrupo(t.deps.db, await grupoId(g));
    expect(saldoDirecionado(livro, g.ids.Fabio!, g.ids.João!)).toBe(0);
    expect(saldoDirecionado(livro, g.ids.João!, g.ids.Fabio!)).toBe(2500);
    // a cobrança antiga (Fabio → João) ficou com valor errado e foi cancelada
    const antigas = (await t.deps.db.select().from(cobrancas)).filter((x) => x.devedorId === g.ids.Fabio);
    expect(antigas.map((x) => x.status)).toEqual(['cancelada']);
  });
});

describe('Mercado Pago', () => {
  it('pagador conectado: Pix sai na conta dele com link e copia-e-cola', async () => {
    const g = await t.grupoPronto();
    await salvarContaMercadoPago(t.deps, g.ids.Fabio!, { accessToken: 'APP_USR-fabio', refreshToken: null, expiraEm: null, userId: '1', origem: 'manual' });
    const rb = await roleComum(g, 12000);
    const r = await t.chamar('POST', `${rb}/fechar`, {}, g.token);
    expect(r.json.avisos).toEqual([]);
    const joao = r.json.envios.find((e: { nome: string }) => e.nome === 'João');
    expect(joao.texto).toContain('https://mpago.la/');
    expect(joao.texto).toContain('00020126MP');
    const chamada = (t.mp.servico.criarPix as unknown as { mock: { calls: [{ accessToken: string; valorCentavos: number; urlNotificacao: string | null }][] } }).mock.calls[0]![0];
    expect(chamada.accessToken).toBe('APP_USR-fabio');
    expect(chamada.valorCentavos).toBe(3000);
    expect(chamada.urlNotificacao).toBe('https://saideira.teste/api/mp/webhook');
  });

  it('juntar cancela o Pix antigo no Mercado Pago', async () => {
    const g = await t.grupoPronto();
    await salvarContaMercadoPago(t.deps, g.ids.Fabio!, { accessToken: 'APP_USR-fabio', refreshToken: null, expiraEm: null, userId: '1', origem: 'manual' });
    await t.chamar('POST', `${await roleComum(g, 12000)}/fechar`, {}, g.token);
    await t.chamar('POST', `${await roleComum(g, 8000)}/fechar`, {}, g.token);
    expect(t.mp.servico.cancelarPagamento).toHaveBeenCalledTimes(3);
  });

  it('se o Mercado Pago cair, a cobrança sai pela chave Pix com aviso', async () => {
    const g = await t.grupoPronto();
    await salvarContaMercadoPago(t.deps, g.ids.Fabio!, { accessToken: 'APP_USR-fabio', refreshToken: null, expiraEm: null, userId: '1', origem: 'manual' });
    (t.mp.servico.criarPix as unknown as { mockRejectedValue: (e: Error) => void }).mockRejectedValue(new Error('fora do ar'));
    const r = await t.chamar('POST', `${await roleComum(g, 12000)}/fechar`, {}, g.token);
    expect(r.json.avisos).toHaveLength(3);
    expect(r.json.envios[0].texto).toContain('Chave (e-mail)');
  });
});

describe('cada um na maquininha', () => {
  it('só informa o valor; ninguém fica devendo', async () => {
    const g = await t.grupoPronto();
    const rb = await roleComum(g, 12000, { extra: { modoPagamento: 'maquininha' } });
    const r = await t.chamar('POST', `${rb}/fechar`, {}, g.token);
    expect(r.json.envios.map((e: { tipo: string }) => e.tipo)).toEqual(['maquininha', 'maquininha', 'maquininha']);
    expect(r.json.envios[0].texto).toContain('passar esse valor na maquininha');
    expect(await livroDoGrupo(t.deps.db, await grupoId(g))).toHaveLength(0);
  });
});

describe('reabrir', () => {
  it('estorna o livro, cancela as cobranças e deixa editar de novo', async () => {
    const g = await t.grupoPronto();
    const rb = await roleComum(g, 12000);
    await t.chamar('POST', `${rb}/fechar`, {}, g.token);
    const r = await t.chamar('POST', `${rb}/reabrir`, {}, g.token);
    expect(r.json.cobrancasCanceladas).toBe(3);
    const livro = await livroDoGrupo(t.deps.db, await grupoId(g));
    expect(saldoDirecionado(livro, g.ids.João!, g.ids.Fabio!)).toBe(0);
    expect((await t.chamar('GET', rb, undefined, g.token)).json.role.status).toBe('aberto');
    // fecha de novo sem duplicar nada
    await t.chamar('POST', `${rb}/fechar`, {}, g.token);
    const depois = await livroDoGrupo(t.deps.db, await grupoId(g));
    expect(saldoDirecionado(depois, g.ids.João!, g.ids.Fabio!)).toBe(3000);
  });

  it('a fila de envio marca quem já recebeu', async () => {
    const g = await t.grupoPronto();
    const rb = await roleComum(g, 12000);
    const f = await t.chamar('POST', `${rb}/fechar`, {}, g.token);
    await t.chamar('POST', `${rb}/envios/${f.json.envios[0].id}/enviado`, {}, g.token);
    const lista = await t.chamar('GET', `${rb}/envios`, undefined, g.token);
    expect(lista.json.envios.filter((e: { enviadoEm: string | null }) => e.enviadoEm)).toHaveLength(1);
    expect(lista.json.envios[0].statusCobranca).toBe('pendente');
  });
});
