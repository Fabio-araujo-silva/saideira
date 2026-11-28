import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { criarAmbienteTeste, type AmbienteTeste } from '../testes/apoio';

let t: AmbienteTeste;
beforeEach(async () => {
  t = await criarAmbienteTeste();
});
afterEach(() => t.fechar());

type Grupo = Awaited<ReturnType<AmbienteTeste['grupoPronto']>>;

async function fecharComum(g: Grupo, valor: number, pagador?: string, participantes?: string[]) {
  const role = (await t.chamar('POST', `${g.base}/roles`, participantes ? { participantes } : {}, g.token)).json.role;
  const rb = `${g.base}/roles/${role.id}`;
  await t.chamar('PATCH', rb, { servico: { modo: 'nenhum' }, ...(pagador ? { pagadorId: pagador } : {}) }, g.token);
  await t.chamar('POST', `${rb}/itens`, { descricao: 'Rodada', totalCentavos: valor }, g.token);
  await t.chamar('POST', `${rb}/resto-comum`, {}, g.token);
  return (await t.chamar('POST', `${rb}/fechar`, {}, g.token)).json;
}

describe('saldos', () => {
  it('mostra quem me deve, o que eu devo e as cobranças abertas', async () => {
    const g = await t.grupoPronto();
    await fecharComum(g, 12000);
    const s = await t.chamar('GET', `${g.base}/saldos`, undefined, g.token);
    expect(s.json.meu.totalMeDevem).toBe(9000);
    expect(s.json.meu.totalDevo).toBe(0);
    expect(s.json.cobrancasAbertas).toHaveLength(3);
    expect(s.json.posicoes[g.ids.Fabio!]).toBe(9000);
    expect(s.json.paraCobrar).toEqual([]);
  });

  it('extrato do membro lista o consumo com o nome do rolê', async () => {
    const g = await t.grupoPronto();
    await fecharComum(g, 12000);
    const e = await t.chamar('GET', `${g.base}/membros/${g.ids.João}/extrato`, undefined, g.token);
    expect(e.json.lancamentos[0]).toMatchObject({ tipo: 'consumo', valorCentavos: 3000, roleNome: 'Rolê de quinta' });
  });
});

describe('pagamentos', () => {
  it('marcar paga zera o saldo; parcial deixa pendente', async () => {
    const g = await t.grupoPronto();
    await fecharComum(g, 12000);
    const s = await t.chamar('GET', `${g.base}/saldos`, undefined, g.token);
    const doJoao = s.json.cobrancasAbertas.find((x: { devedorId: string }) => x.devedorId === g.ids.João);
    const parcial = await t.chamar('POST', `${g.base}/cobrancas/${doJoao.id}/pagamento`, { valorCentavos: 1000, meio: 'dinheiro' }, g.token);
    expect(parcial.json.cobranca).toMatchObject({ status: 'pendente', pagoCentavos: 1000 });
    const resto = await t.chamar('POST', `${g.base}/cobrancas/${doJoao.id}/pagamento`, {}, g.token);
    expect(resto.json.cobranca.status).toBe('paga');
    const depois = await t.chamar('GET', `${g.base}/saldos`, undefined, g.token);
    expect(depois.json.meu.meDevem.find((x: { devedorId: string }) => x.devedorId === g.ids.João)).toBeUndefined();
  });

  it('pagamento de Pix já substituído vale e desatualiza a cobrança nova', async () => {
    const g = await t.grupoPronto(['João']);
    await fecharComum(g, 6000); // João deve 30
    const antiga = (await t.chamar('GET', `${g.base}/cobrancas`, undefined, g.token)).json.cobrancas[0];
    await fecharComum(g, 4000); // + 20, junta em 50
    await t.chamar('POST', `${g.base}/cobrancas/${antiga.id}/pagamento`, {}, g.token);
    const lista = (await t.chamar('GET', `${g.base}/cobrancas?status=pendente`, undefined, g.token)).json.cobrancas;
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ valorCentavos: 5000, desatualizada: true });
    const s = await t.chamar('GET', `${g.base}/saldos`, undefined, g.token);
    expect(s.json.meu.totalMeDevem).toBe(2000);
  });

  it('pagamento avulso e perdão abatem o saldo', async () => {
    const g = await t.grupoPronto(['João']);
    await fecharComum(g, 6000);
    await t.chamar('POST', `${g.base}/pagamentos`, { devedorId: g.ids.João, credorId: g.ids.Fabio, valorCentavos: 2000, meio: 'dinheiro' }, g.token);
    await t.chamar('POST', `${g.base}/pagamentos`, { devedorId: g.ids.João, credorId: g.ids.Fabio, valorCentavos: 1000, tipo: 'perdao' }, g.token);
    const s = await t.chamar('GET', `${g.base}/saldos`, undefined, g.token);
    expect(s.json.meu.totalMeDevem).toBe(0);
    expect(s.json.cobrancasAbertas[0].desatualizada).toBe(true);
  });
});

describe('cobrança avulsa e lembrete', () => {
  it('reemite o acumulado juntando com o que está aberto', async () => {
    const g = await t.grupoPronto(['João']);
    await fecharComum(g, 1200); // R$ 6: abaixo do mínimo, acumula
    const r = await t.chamar('POST', `${g.base}/cobrancas`, { devedorId: g.ids.João, metodo: 'chave' }, g.token);
    expect(r.status).toBe(201);
    expect(r.json.cobranca.valorCentavos).toBe(600);
    expect(r.json.texto).toContain('*R$ 6,00*');
    expect(r.json.linkWhatsapp).toContain('wa.me/5516991230001');
  });

  it('sem dívida não cobra', async () => {
    const g = await t.grupoPronto(['João']);
    const r = await t.chamar('POST', `${g.base}/cobrancas`, { devedorId: g.ids.João }, g.token);
    expect(r.status).toBe(409);
  });

  it('lembrete monta a mensagem com os dias em aberto', async () => {
    const g = await t.grupoPronto(['João']);
    await fecharComum(g, 6000);
    t.avancar(5 * 86_400_000);
    const cob = (await t.chamar('GET', `${g.base}/cobrancas`, undefined, g.token)).json.cobrancas[0];
    const r = await t.chamar('POST', `${g.base}/cobrancas/${cob.id}/lembrete`, {}, g.token);
    expect(r.json.texto).toContain('aberto há 5 dias');
  });
});

describe('simplificar dívidas', () => {
  it('A→B e B→C vira A→C e cancela as cobranças abertas', async () => {
    const g = await t.grupoPronto(['João', 'Maria']);
    // João deve 20 ao Fabio, e o Fabio deve 20 à Maria
    await fecharComum(g, 4000, undefined, [g.ids.Fabio!, g.ids.João!]);
    await fecharComum(g, 4000, g.ids.Maria, [g.ids.Fabio!, g.ids.Maria!]);
    const plano = await t.chamar('GET', `${g.base}/simplificar`, undefined, g.token);
    expect(plano.json.economizaTransferencias).toBeGreaterThan(0);
    const r = await t.chamar('POST', `${g.base}/simplificar`, {}, g.token);
    expect(r.status).toBe(200);
    const s = await t.chamar('GET', `${g.base}/saldos`, undefined, g.token);
    expect(s.json.pares).toEqual([{ devedorId: g.ids.João, credorId: g.ids.Maria, valorCentavos: 2000 }]);
    expect(s.json.cobrancasAbertas).toEqual([]);
  });
});
