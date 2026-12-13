import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

export type SqlParam = string | number | null;

export interface ExecuteResult {
  changes: number;
}

export interface D1Driver {
  readonly mode: 'cloudflare-d1' | 'local-sqlite';
  query<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T[]>;
  queryOne<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T | null>;
  execute(sql: string, params?: SqlParam[]): Promise<ExecuteResult>;
}

interface CloudflareD1ApiResponse<T> {
  success: boolean;
  errors?: Array<{ code?: number; message?: string }>;
  result?: Array<{
    success?: boolean;
    results?: T[];
    meta?: { changes?: number };
  }>;
}

interface NodeSqliteStatement {
  all: (...params: SqlParam[]) => unknown[];
  get: (...params: SqlParam[]) => unknown;
  run: (...params: SqlParam[]) => { changes?: number | bigint };
}

interface NodeSqliteDatabase {
  exec: (sql: string) => void;
  prepare: (sql: string) => NodeSqliteStatement;
}

const SAFE_CF_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

class CloudflareD1HttpDriver implements D1Driver {
  readonly mode = 'cloudflare-d1' as const;
  private readonly endpointUrl: string;
  private readonly apiToken: string;

  constructor(accountId: string, databaseId: string, apiToken: string) {
    if (!SAFE_CF_ID_REGEX.test(accountId) || !SAFE_CF_ID_REGEX.test(databaseId)) {
      throw new Error('Invalid CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_D1_DATABASE_ID format.');
    }
    this.endpointUrl = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/d1/database/${encodeURIComponent(databaseId)}/query`;
    this.apiToken = apiToken;
  }

  private async runStatement<T>(
    sql: string,
    params: SqlParam[] = []
  ): Promise<{ results: T[]; changes: number }> {
    const response = await fetch(this.endpointUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sql,
        params: params.map((p) => (p === undefined ? null : p)),
      }),
    });

    const body = (await response.json().catch(() => null)) as CloudflareD1ApiResponse<T> | null;

    if (!response.ok || !body || !body.success) {
      const msg =
        body?.errors?.map((e) => e.message).filter(Boolean).join('; ') ||
        `Cloudflare D1 request failed with status ${response.status}`;
      throw new Error(msg);
    }

    const first = body.result?.[0];
    return {
      results: (first?.results ?? []) as T[],
      changes: Number(first?.meta?.changes ?? 0),
    };
  }

  async query<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
    const { results } = await this.runStatement<T>(sql, params);
    return results;
  }

  async queryOne<T = Record<string, unknown>>(
    sql: string,
    params: SqlParam[] = []
  ): Promise<T | null> {
    const { results } = await this.runStatement<T>(sql, params);
    return results[0] ?? null;
  }

  async execute(sql: string, params: SqlParam[] = []): Promise<ExecuteResult> {
    const { changes } = await this.runStatement<never>(sql, params);
    return { changes };
  }
}

class LocalSqliteD1Driver implements D1Driver {
  readonly mode = 'local-sqlite' as const;
  private readonly db: NodeSqliteDatabase;

  constructor(sqlitePath: string) {
    fs.mkdirSync(path.dirname(sqlitePath), { recursive: true });
    const require = createRequire(import.meta.url);
    const sqliteModule = require('node:sqlite') as {
      DatabaseSync: new (filename: string) => NodeSqliteDatabase;
    };
    this.db = new sqliteModule.DatabaseSync(sqlitePath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA journal_mode = WAL;');
  }

  async query<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
    const stmt = this.db.prepare(sql);
    const rows = stmt.all(...params);
    return rows as T[];
  }

  async queryOne<T = Record<string, unknown>>(
    sql: string,
    params: SqlParam[] = []
  ): Promise<T | null> {
    const stmt = this.db.prepare(sql);
    const row = stmt.get(...params);
    return (row ?? null) as T | null;
  }

  async execute(sql: string, params: SqlParam[] = []): Promise<ExecuteResult> {
    const stmt = this.db.prepare(sql);
    const info = stmt.run(...params);
    return { changes: Number(info?.changes ?? 0) };
  }
}

let cachedDriver: D1Driver | null = null;

export function getD1(): D1Driver {
  if (cachedDriver) return cachedDriver;

  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const databaseId = process.env.CLOUDFLARE_D1_DATABASE_ID?.trim();
  const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim();

  if (accountId && databaseId && apiToken) {
    cachedDriver = new CloudflareD1HttpDriver(accountId, databaseId, apiToken);
    console.log('Database mode: Cloudflare D1 (remote REST API)');
    return cachedDriver;
  }

  const localPath = path.resolve(process.cwd(), '.data', 'plan-manager-d1.sqlite');
  cachedDriver = new LocalSqliteD1Driver(localPath);
  console.log('Database mode: Local D1-compatible SQLite (.data/plan-manager-d1.sqlite)');
  return cachedDriver;
}
