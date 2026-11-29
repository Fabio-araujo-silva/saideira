import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ExtractTablesWithRelations } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT, PgTransaction } from 'drizzle-orm/pg-core';
import * as schema from './schema';

export type Esquema = typeof schema;
export type Banco = PgDatabase<PgQueryResultHKT, Esquema>;
export type Transacao = PgTransaction<PgQueryResultHKT, Esquema, ExtractTablesWithRelations<Esquema>>;
/** Banco ou transação: as funções de domínio aceitam qualquer um. */
export type Executor = Banco | Transacao;

export interface ConexaoBanco {
  db: Banco;
  fechar: () => Promise<void>;
  tipo: 'postgres' | 'pglite';
}

/** Na função da Vercel o código vem empacotado: lá a pasta é informada por SAIDEIRA_MIGRACOES. */
const pastaMigracoesPadrao = () => process.env.SAIDEIRA_MIGRACOES ?? resolve(dirname(fileURLToPath(import.meta.url)), '../../migracoes');

/**
 * Abre o banco e aplica as migrações pendentes.
 * - `postgres://…` → Postgres de verdade (produção);
 * - caminho de pasta → PGlite persistido em disco (desenvolvimento);
 * - `:memory:` → PGlite em memória (testes).
 */
export async function abrirBanco(opcoes: { databaseUrl: string | null; pastaDados: string }): Promise<ConexaoBanco> {
  if (opcoes.databaseUrl) {
    const { Pool } = await import('pg');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const pool = new Pool({ connectionString: opcoes.databaseUrl, max: 5 });
    const db = drizzle(pool, { schema }) as unknown as Banco;
    await migrate(db as never, { migrationsFolder: pastaMigracoesPadrao() });
    return { db, fechar: () => pool.end(), tipo: 'postgres' };
  }

  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const { migrate } = await import('drizzle-orm/pglite/migrator');
  const emMemoria = opcoes.pastaDados === ':memory:';
  if (!emMemoria) mkdirSync(opcoes.pastaDados, { recursive: true });
  const cliente = emMemoria ? new PGlite() : new PGlite(opcoes.pastaDados);
  const db = drizzle(cliente, { schema }) as unknown as Banco;
  await migrate(db as never, { migrationsFolder: pastaMigracoesPadrao() });
  return { db, fechar: () => cliente.close(), tipo: 'pglite' };
}
