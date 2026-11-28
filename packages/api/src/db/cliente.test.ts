import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { abrirBanco, type ConexaoBanco } from './cliente';
import { CONFIG_GRUPO_PADRAO, grupos, lancamentos, membros } from './schema';

describe('banco', () => {
  let conexao: ConexaoBanco;
  beforeAll(async () => {
    conexao = await abrirBanco({ databaseUrl: null, pastaDados: ':memory:' });
  });
  afterAll(() => conexao.fechar());

  it('aplica as migrações e grava um grupo', async () => {
    const [g] = await conexao.db
      .insert(grupos)
      .values({ slug: 'abc123', nome: 'Quinta', pinHash: 'x', config: CONFIG_GRUPO_PADRAO })
      .returning();
    expect(g!.id).toMatch(/[0-9a-f-]{36}/);
  });

  it('o livro recusa lançamento de alguém para si mesmo e valor inválido', async () => {
    const [g] = await conexao.db.select().from(grupos).limit(1);
    const [a, b] = await conexao.db
      .insert(membros)
      .values([
        { grupoId: g!.id, nome: 'Ana' },
        { grupoId: g!.id, nome: 'Bia' },
      ])
      .returning();
    await expect(
      conexao.db.insert(lancamentos).values({ grupoId: g!.id, tipo: 'consumo', devedorId: a!.id, credorId: a!.id, valorCentavos: 100 }),
    ).rejects.toThrow();
    await expect(
      conexao.db.insert(lancamentos).values({ grupoId: g!.id, tipo: 'pagamento', devedorId: a!.id, credorId: b!.id, valorCentavos: -100 }),
    ).rejects.toThrow();
    await conexao.db.insert(lancamentos).values({ grupoId: g!.id, tipo: 'ajuste', devedorId: a!.id, credorId: b!.id, valorCentavos: -100 });
    const r = await conexao.db.execute(sql`select count(*)::int as n from lancamentos`);
    expect((r as unknown as { rows: { n: number }[] }).rows[0]!.n).toBe(1);
  });
});
