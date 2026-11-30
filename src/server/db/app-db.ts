import { AsyncLocalStorage } from "node:async_hooks";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import postgres, { type Sql, type TransactionSql } from "postgres";

export type SqlValue = string | number | boolean | null;

export type SqlRow = {
  id?: SqlValue;
  username?: SqlValue;
  password_hash?: SqlValue;
  n?: SqlValue;
  value?: SqlValue;
  level_rank?: SqlValue;
  season_id?: SqlValue;
  table_name?: SqlValue;
  event?: SqlValue;
  row_json?: SqlValue;
  name?: SqlValue;
  [key: string]: SqlValue | undefined;
};

export interface Stmt {
  get(...params: SqlValue[]): Promise<SqlRow | undefined>;
  all(...params: SqlValue[]): Promise<SqlRow[]>;
  run(...params: SqlValue[]): Promise<void>;
}

export interface AppDb {
  kind: "sqlite" | "postgres";
  exec(sql: string): Promise<void>;
  prepare(sql: string): Stmt;
  transaction<T>(fn: () => Promise<T>): Promise<T>;
}

function cell(value: unknown): SqlValue | undefined {
  if (value == null) return null;
  if (typeof value === "bigint") return Number(value);
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  return null;
}

function rowOf(raw: Record<string, unknown> | undefined): SqlRow | undefined {
  if (!raw) return undefined;
  const row: SqlRow = {};
  for (const [key, value] of Object.entries(raw)) row[key] = cell(value);
  return row;
}

export function openSqlite(file: string): AppDb {
  const db = new DatabaseSync(file);
  let queue = Promise.resolve();
  let depth = 0;

  const enqueue = <T>(fn: () => Promise<T> | T): Promise<T> => {
    const run = queue.then(fn, fn);
    queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };

  const runStmt = async <T>(fn: () => T): Promise<T> => {
    if (depth > 0) return fn();
    return enqueue(() => fn());
  };

  return {
    kind: "sqlite",
    async exec(sql) {
      await runStmt(() => {
        db.exec(sql);
      });
    },
    prepare(sql) {
      const stmt = db.prepare(sql);
      return {
        get: (...params) => runStmt(() => rowOf(stmt.get(...(params as SQLInputValue[])) as Record<string, unknown> | undefined)),
        all: (...params) =>
          runStmt(() => (stmt.all(...(params as SQLInputValue[])) as Record<string, unknown>[]).map((row) => rowOf(row) as SqlRow)),
        run: (...params) =>
          runStmt(() => {
            stmt.run(...(params as SQLInputValue[]));
          }),
      };
    },
    transaction(fn) {
      return enqueue(async () => {
        depth += 1;
        db.exec("BEGIN IMMEDIATE");
        try {
          const value = await fn();
          db.exec("COMMIT");
          return value;
        } catch (error) {
          db.exec("ROLLBACK");
          throw error;
        } finally {
          depth -= 1;
        }
      });
    },
  };
}

function toPg(sql: string) {
  let index = 0;
  return sql.replace(/\?/g, () => {
    index += 1;
    return `$${index}`;
  });
}

function statementsOf(sql: string) {
  return sql
    .split(/;\s*(?:\r?\n|$)/)
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0 && !statement.startsWith("--"));
}

export function openPostgres(url: string): AppDb {
  const sql = postgres(url, {
    max: 5,
    idle_timeout: 10,
    connect_timeout: 10,
    prepare: true,
    ssl: url.includes("render.com") ? "require" : false,
    types: {
      date: {
        to: 1082,
        from: [1082],
        serialize: (value: string) => value,
        parse: (value: string) => value,
      },
      timestamptz: {
        to: 1184,
        from: [1184],
        serialize: (value: string) => value,
        parse: (value: string) => new Date(value).toISOString(),
      },
    },
  });
  const store = new AsyncLocalStorage<TransactionSql>();
  const runner = (): Sql | TransactionSql => store.getStore() ?? sql;

  const query = async (text: string, params: SqlValue[]) => {
    const rows = await runner().unsafe(toPg(text), params as never[]);
    return rows as unknown as Record<string, unknown>[];
  };

  return {
    kind: "postgres",
    async exec(script) {
      for (const statement of statementsOf(script)) await query(statement, []);
    },
    prepare(text) {
      return {
        async get(...params) {
          const rows = await query(text, params);
          return rowOf(rows[0]);
        },
        async all(...params) {
          const rows = await query(text, params);
          return rows.map((row) => rowOf(row) as SqlRow);
        },
        async run(...params) {
          await query(text, params);
        },
      };
    },
    transaction(fn) {
      return sql.begin(async (tx) => store.run(tx, fn)) as Promise<Awaited<ReturnType<typeof fn>>>;
    },
  };
}
