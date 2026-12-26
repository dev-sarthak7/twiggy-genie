import { mkdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { migrate as migratePg } from 'drizzle-orm/node-postgres/migrator';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { Pool } from 'pg';
import { env } from '../env';
import * as schema from './schema';

/** Driver-agnostic handle: services accept a database or an open transaction. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

interface Connection {
  db: Db;
  migrate: () => Promise<void>;
  close: () => Promise<void>;
}

const migrationsFolder = 'drizzle';

export function connectPglite(dataDir?: string): Connection {
  const client = new PGlite(dataDir);
  const db = drizzlePglite(client, { schema });
  return {
    db,
    migrate: () => migratePglite(db, { migrationsFolder }),
    close: () => client.close(),
  };
}

/**
 * Neon's connection strings say `sslmode=require`. `pg` checks the server's certificate for that
 * today, but warns that a later version will not. Asking for the check by name keeps it for good.
 */
export const withVerifiedTls = (connectionString: string) =>
  connectionString.replace(/([?&]sslmode=)(?:prefer|require|verify-ca)(?=&|$)/, '$1verify-full');

function connectPostgres(url: string): Connection {
  // Serverless instances each hold a pool, so keep it small and use Neon's pooled URL.
  const pool = new Pool({ connectionString: withVerifiedTls(url), max: 5 });
  const db = drizzlePg(pool, { schema });
  return { db, migrate: () => migratePg(db, { migrationsFolder }), close: () => pool.end() };
}

export function connect(): Connection {
  if (env.DATABASE_URL) return connectPostgres(env.DATABASE_URL);
  if (process.env.VERCEL) throw new Error('DATABASE_URL must be set in deployed environments');
  mkdirSync('.data', { recursive: true });
  return connectPglite('.data/pglite');
}

// Next.js re-evaluates modules on hot reload; reuse one connection across reloads.
const globalStore = globalThis as { twiggyConnection?: Connection };

export function getDb(): Db {
  globalStore.twiggyConnection ??= connect();
  return globalStore.twiggyConnection.db;
}
