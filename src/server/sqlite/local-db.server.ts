import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { ROSTER, ROSTER_VERSION } from "../../lib/futraiz/roster";
import { TEST_ADMIN_PASSWORD, TEST_ADMIN_USERNAME } from "../../lib/futraiz/test-login";
import { openPostgres, openSqlite, type AppDb, type SqlRow, type SqlValue } from "../db/app-db";
import { POSTGRES_SCHEMA } from "../postgres/schema";

const ADMIN_ID = "00000000-0000-0000-0000-0000000000aa";
const DB_PATH = path.resolve(process.cwd(), "data/futraiz.test.db");

const IDENT = /^[a-z_]+$/;

const TABLES: Record<string, { columns: readonly string[]; bools: readonly string[] }> = {
  players: {
    columns: ["id", "name", "nickname", "photo_url", "position", "shirt_number", "level_rank", "active", "created_at", "base_goals", "base_assists", "roster_order"],
    bools: ["active"],
  },
  levels: {
    columns: ["id", "rank", "name", "min_goals", "min_assists", "created_at"],
    bools: [],
  },
  settings: {
    columns: ["id", "goal_points", "assist_points", "updated_at"],
    bools: [],
  },
  seasons: {
    columns: ["id", "name", "started_at", "ended_at", "is_current"],
    bools: ["is_current"],
  },
  matches: {
    columns: ["id", "season_id", "played_at", "team_a_name", "team_b_name", "status", "clock_started_at", "clock_offset_seconds", "winner", "created_at", "finished_at", "day_id"],
    bools: [],
  },
  match_players: {
    columns: ["match_id", "player_id", "team"],
    bools: [],
  },
  match_events: {
    columns: ["id", "match_id", "season_id", "type", "team", "player_id", "assist_player_id", "minute", "created_at"],
    bools: [],
  },
  level_changes: {
    columns: ["id", "player_id", "from_rank", "to_rank", "reason", "created_at"],
    bools: [],
  },
  user_roles: {
    columns: ["id", "user_id", "role"],
    bools: [],
  },
  match_days: {
    columns: ["id", "season_id", "played_on", "status", "created_at", "closed_at"],
    bools: [],
  },
  day_teams: {
    columns: ["id", "day_id", "slot", "name"],
    bools: [],
  },
  day_players: {
    columns: ["day_id", "team_id", "player_id"],
    bools: [],
  },
  login_logs: {
    columns: ["id", "username", "logged_at", "ok", "ip"],
    bools: ["ok"],
  },
};

const SCHEMA = `
CREATE TABLE IF NOT EXISTS admins (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS user_roles (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  UNIQUE (user_id, role)
);
CREATE TABLE IF NOT EXISTS levels (
  id TEXT PRIMARY KEY,
  rank INTEGER NOT NULL UNIQUE,
  name TEXT NOT NULL,
  min_goals INTEGER NOT NULL DEFAULT 0,
  min_assists INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  goal_points INTEGER NOT NULL DEFAULT 3,
  assist_points INTEGER NOT NULL DEFAULT 2,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS seasons (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  is_current INTEGER NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX IF NOT EXISTS seasons_one_current ON seasons (is_current) WHERE is_current = 1;
CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  nickname TEXT NOT NULL,
  photo_url TEXT,
  position TEXT NOT NULL DEFAULT 'meia',
  shirt_number INTEGER,
  level_rank INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  base_goals INTEGER NOT NULL DEFAULT 0,
  base_assists INTEGER NOT NULL DEFAULT 0,
  roster_order INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  season_id TEXT NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  played_at TEXT NOT NULL,
  team_a_name TEXT NOT NULL DEFAULT 'Amarelo',
  team_b_name TEXT NOT NULL DEFAULT 'Verde',
  status TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('live','finished')),
  clock_started_at TEXT,
  clock_offset_seconds INTEGER NOT NULL DEFAULT 0,
  winner TEXT CHECK (winner IN ('A','B','draw')),
  created_at TEXT NOT NULL,
  finished_at TEXT
);
CREATE TABLE IF NOT EXISTS match_players (
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  team TEXT NOT NULL CHECK (team IN ('A','B')),
  PRIMARY KEY (match_id, player_id)
);
CREATE TABLE IF NOT EXISTS match_events (
  id TEXT PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  season_id TEXT REFERENCES seasons(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('goal','own_goal','yellow','red')),
  team TEXT NOT NULL CHECK (team IN ('A','B')),
  player_id TEXT REFERENCES players(id) ON DELETE SET NULL,
  assist_player_id TEXT REFERENCES players(id) ON DELETE SET NULL,
  minute INTEGER,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS match_events_match_idx ON match_events(match_id);
CREATE TABLE IF NOT EXISTS level_changes (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  from_rank INTEGER NOT NULL,
  to_rank INTEGER NOT NULL,
  reason TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS match_days (
  id TEXT PRIMARY KEY,
  season_id TEXT NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  played_on TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('open','closed')),
  created_at TEXT NOT NULL,
  closed_at TEXT
);
CREATE INDEX IF NOT EXISTS match_days_season_idx ON match_days (season_id);
CREATE UNIQUE INDEX IF NOT EXISTS match_days_one_open ON match_days (status) WHERE status = 'open';
CREATE TABLE IF NOT EXISTS day_teams (
  id TEXT PRIMARY KEY,
  day_id TEXT NOT NULL REFERENCES match_days(id) ON DELETE CASCADE,
  slot INTEGER NOT NULL CHECK (slot BETWEEN 1 AND 4),
  name TEXT NOT NULL,
  UNIQUE (day_id, slot)
);
CREATE TABLE IF NOT EXISTS day_players (
  day_id TEXT NOT NULL REFERENCES match_days(id) ON DELETE CASCADE,
  team_id TEXT NOT NULL REFERENCES day_teams(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  PRIMARY KEY (day_id, player_id)
);
CREATE INDEX IF NOT EXISTS day_players_team_idx ON day_players (team_id);
CREATE INDEX IF NOT EXISTS day_players_player_idx ON day_players (player_id);
CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS change_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  revision INTEGER NOT NULL,
  table_name TEXT NOT NULL,
  event TEXT NOT NULL,
  row_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS login_logs (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  logged_at TEXT NOT NULL,
  ok INTEGER NOT NULL,
  ip TEXT
);
CREATE INDEX IF NOT EXISTS login_logs_logged_at_idx ON login_logs (logged_at);
`;

type Row = Record<string, string | number | boolean | null>;
type Draft = {
  id?: unknown;
  position?: unknown;
  level_rank?: unknown;
  active?: unknown;
  created_at?: unknown;
  photo_url?: unknown;
  shirt_number?: unknown;
  played_at?: unknown;
  team_a_name?: unknown;
  team_b_name?: unknown;
  status?: unknown;
  clock_offset_seconds?: unknown;
  clock_started_at?: unknown;
  winner?: unknown;
  finished_at?: unknown;
  season_id?: unknown;
  match_id?: unknown;
  minute?: unknown;
  player_id?: unknown;
  assist_player_id?: unknown;
  reason?: unknown;
  min_goals?: unknown;
  min_assists?: unknown;
  base_goals?: unknown;
  base_assists?: unknown;
  roster_order?: unknown;
  started_at?: unknown;
  is_current?: unknown;
  ended_at?: unknown;
  p_player?: unknown;
  p_rank?: unknown;
  p_reason?: unknown;
  p_new_name?: unknown;
  p_reset?: unknown;
  [key: string]: unknown;
};

type QueryBody = {
  op: "query";
  table: string;
  action: "select" | "insert" | "update" | "delete" | "upsert";
  filters?: { column: string; value: unknown }[];
  order?: { column: string; ascending: boolean } | null;
  payload?: unknown;
  single?: "single" | "maybe" | null;
  returning?: boolean;
  onConflict?: string | null;
};

type Body =
  | { op: "login"; username: string; password: string }
  | { op: "logout" }
  | { op: "me" }
  | { op: "poll"; since: number }
  | { op: "rpc"; fn: string; args?: Record<string, unknown> }
  | QueryBody;

export type LocalResult = {
  status: number;
  setCookie?: string;
  body: {
    data: unknown;
    error: { message: string } | null;
    user?: { id: string; email: string } | null;
    token?: string;
    revision?: number;
    changes?: { table: string; event: string; row: Row }[];
  };
};

let database: AppDb | undefined;
let opening: Promise<AppDb> | undefined;

function getDb() {
  if (!opening) {
    opening = openDb().catch((error) => {
      opening = undefined;
      throw error;
    });
  }
  return opening;
}

async function openDb() {
  const url = process.env["DATABASE_URL"];
  const opened = url ? openPostgres(url) : openSqliteFile();
  if (!url) await opened.exec(SCHEMA);
  await opened.exec(url ? POSTGRES_SCHEMA : "PRAGMA foreign_keys = ON;");
  if (!url) {
    await opened.exec("PRAGMA journal_mode = WAL;");
    await opened.exec("PRAGMA busy_timeout = 5000;");
  }
  await ensureMatchDayColumn(opened);
  try {
    await seed(opened);
    await ensureRoster(opened);
  } catch (error) {
    database = undefined;
    opening = undefined;
    throw error;
  }
  database = opened;
  return opened;
}

function openSqliteFile() {
  mkdirSync(path.dirname(DB_PATH), { recursive: true });
  return openSqlite(DB_PATH);
}

function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 32).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const actual = scryptSync(password, salt, 32);
  const expected = Buffer.from(hash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function quote(name: string) {
  if (!IDENT.test(name)) throw new Error("Campo inválido");
  return `"${name}"`;
}

function toSql(value: unknown): SqlValue {
  if (value === undefined || value === null) return null;
  if (typeof value === "boolean") return process.env["DATABASE_URL"] ? value : value ? 1 : 0;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") return value;
  throw new Error("Valor inválido");
}

function sqlValue(table: string, column: string, value: unknown): SqlValue {
  if (value === undefined || value === null) return null;
  if (!TABLES[table]?.bools.includes(column)) return toSql(value);
  const on = value === true || value === 1 || value === "1" || value === "true";
  return process.env["DATABASE_URL"] ? on : on ? 1 : 0;
}

function rowOut(table: string, row: SqlRow): Row {
  const bools = new Set(TABLES[table]?.bools ?? []);
  const out: Row = {};
  for (const [key, value] of Object.entries(row)) {
    if (bools.has(key)) {
      out[key] = value !== null && Number(value) !== 0;
      continue;
    }
    if (value === null || value === undefined) out[key] = null;
    else if (typeof value === "boolean" || typeof value === "string" || typeof value === "number") out[key] = value;
    else out[key] = null;
  }
  return out;
}

async function revision() {
  const db = await getDb();
  const row = await db.prepare("SELECT value FROM app_meta WHERE key = 'revision'").get();
  return Number(row?.value ?? 0);
}

async function bump(table: string, event: "INSERT" | "UPDATE" | "DELETE", row: Row) {
  const db = await getDb();
  const next = (await revision()) + 1;
  await db.prepare("UPDATE app_meta SET value = ? WHERE key = 'revision'").run(String(next));
  await db.prepare("INSERT INTO change_log (revision, table_name, event, row_json) VALUES (?, ?, ?, ?)").run(next, table, event, JSON.stringify(row));
  await db.prepare("DELETE FROM change_log WHERE id < (SELECT COALESCE(MAX(id), 0) - 400 FROM change_log)").run();
}

async function withTx(fn: () => Promise<void>) {
  const db = await getDb();
  await db.transaction(fn);
}

function tableOf(name: string) {
  const table = TABLES[name];
  if (!table || !IDENT.test(name)) throw new Error("Tabela inválida");
  return table;
}

async function seed(db: AppDb) {
  const settings = await db.prepare("SELECT COUNT(*) AS n FROM settings").get();
  if (Number(settings?.n ?? 0) > 0) {
    await ensureAdmin(db);
    const meta = await db.prepare("SELECT value FROM app_meta WHERE key = 'revision'").get();
    if (!meta) await db.prepare("INSERT INTO app_meta (key, value) VALUES ('revision', '1')").run();
    return;
  }

  const now = new Date().toISOString();
  const season = "00000000-0000-0000-0000-0000000000a1";
  await db.transaction(async () => {
    await ensureAdmin(db);
    await db.prepare("INSERT INTO app_meta (key, value) VALUES ('revision', '1')").run();
    await db.prepare("INSERT INTO settings (id, goal_points, assist_points, updated_at) VALUES (1, 3, 2, ?)").run(now);
    const level = db.prepare("INSERT INTO levels (id, rank, name, min_goals, min_assists, created_at) VALUES (?, ?, ?, ?, ?, ?)");
    const levels: [number, string, number, number][] = [
      [1, "Pereba", 0, 0],
      [2, "Amador", 2, 1],
      [3, "Pelada Fixa", 4, 3],
      [4, "Craque", 8, 6],
      [5, "Fenômeno", 14, 10],
      [6, "Lenda", 22, 16],
    ];
    for (const [rank, name, goals, assists] of levels) await level.run(crypto.randomUUID(), rank, name, goals, assists, now);
    await db.prepare("INSERT INTO seasons (id, name, started_at, ended_at, is_current) VALUES (?, 'Temporada 2026', ?, NULL, TRUE)").run(season, now);
  });
}

async function ensureAdmin(db: AppDb) {
  const existing = await db.prepare("SELECT id FROM admins WHERE username = ?").get(TEST_ADMIN_USERNAME);
  if (existing) return;
  await db.prepare("INSERT INTO admins (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)").run(
    ADMIN_ID,
    TEST_ADMIN_USERNAME,
    hashPassword(TEST_ADMIN_PASSWORD),
    new Date().toISOString(),
  );
  await db.prepare("INSERT INTO user_roles (id, user_id, role) VALUES (?, ?, 'admin')").run(crypto.randomUUID(), ADMIN_ID);
}

async function ensureMatchDayColumn(db: AppDb) {
  if (db.kind === "sqlite") {
    const rows = await db.prepare("PRAGMA table_info(matches)").all();
    const names = new Set(rows.map((row) => String(row["name"] ?? "")));
    if (!names.has("day_id")) await db.exec("ALTER TABLE matches ADD COLUMN day_id TEXT REFERENCES match_days(id) ON DELETE SET NULL");
  } else {
    await db.exec("ALTER TABLE matches ADD COLUMN IF NOT EXISTS day_id uuid REFERENCES match_days(id) ON DELETE SET NULL");
  }
  await db.exec("CREATE INDEX IF NOT EXISTS matches_day_idx ON matches (day_id)");
}

async function ensurePlayerColumns(db: AppDb) {
  if (db.kind !== "sqlite") return;
  const rows = await db.prepare("PRAGMA table_info(players)").all();
  const names = new Set(rows.map((row) => String(row["name"] ?? "")));
  if (!names.has("base_goals")) await db.exec("ALTER TABLE players ADD COLUMN base_goals INTEGER NOT NULL DEFAULT 0");
  if (!names.has("base_assists")) await db.exec("ALTER TABLE players ADD COLUMN base_assists INTEGER NOT NULL DEFAULT 0");
  if (!names.has("roster_order")) await db.exec("ALTER TABLE players ADD COLUMN roster_order INTEGER NOT NULL DEFAULT 0");
}

async function ensureRoster(db: AppDb) {
  await ensurePlayerColumns(db);
  const meta = await db.prepare("SELECT value FROM app_meta WHERE key = 'roster'").get();
  if (meta?.value === ROSTER_VERSION) return;
  const now = new Date().toISOString();
  await db.transaction(async () => {
    await db.prepare("DELETE FROM match_events").run();
    await db.prepare("DELETE FROM match_players").run();
    await db.prepare("DELETE FROM matches").run();
    await db.prepare("DELETE FROM day_players").run();
    await db.prepare("DELETE FROM day_teams").run();
    await db.prepare("DELETE FROM match_days").run();
    await db.prepare("DELETE FROM level_changes").run();
    await db.prepare("DELETE FROM players").run();
    const insert = db.prepare(
      "INSERT INTO players (id, name, nickname, photo_url, position, shirt_number, level_rank, active, created_at, base_goals, base_assists, roster_order) VALUES (?, ?, ?, NULL, 'meia', NULL, ?, TRUE, ?, ?, ?, ?)",
    );
    for (const player of ROSTER) {
      await insert.run(player.id, player.name, player.nickname, player.levelRank, now, player.goals, player.assists, player.order);
    }
    await db.prepare("INSERT INTO app_meta (key, value) VALUES ('roster', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(ROSTER_VERSION);
  });
}

function cookie(token: string | null) {
  if (!token) return "futraiz_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0";
  return `futraiz_session=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}`;
}

function tokenFrom(request: Request) {
  const header = request.headers.get("authorization");
  if (header?.startsWith("Bearer ")) return header.slice("Bearer ".length);
  const raw = request.headers.get("cookie") ?? "";
  const match = raw.split(";").map((part) => part.trim()).find((part) => part.startsWith("futraiz_session="));
  return match ? decodeURIComponent(match.slice("futraiz_session=".length)) : null;
}

async function currentUser(request: Request) {
  const token = tokenFrom(request);
  if (!token) return null;
  const db = await getDb();
  const row = await db
    .prepare("SELECT a.id AS id, a.username AS username FROM sessions s JOIN admins a ON a.id = s.admin_id WHERE s.token = ?")
    .get(token);
  if (!row || typeof row.id !== "string" || typeof row.username !== "string") return null;
  return { id: row.id, email: row.username };
}

function ok(data: unknown, extra: Partial<LocalResult["body"]> = {}, setCookie?: string): LocalResult {
  const result: LocalResult = { status: 200, body: { data, error: null, ...extra } };
  if (setCookie !== undefined) result.setCookie = setCookie;
  return result;
}

function fail(message: string, status = 400): LocalResult {
  return { status, body: { data: null, error: { message } } };
}

function whereOf(table: string, filters: { column: string; value: unknown }[] | undefined) {
  const list = filters ?? [];
  if (list.length === 0) return { sql: "", params: [] as SqlValue[] };
  const parts = list.map((filter) => `${quote(filter.column)} = ?`);
  return { sql: ` WHERE ${parts.join(" AND ")}`, params: list.map((filter) => sqlValue(table, filter.column, filter.value)) };
}

async function selectRows(table: string, filters: QueryBody["filters"], order: QueryBody["order"]) {
  tableOf(table);
  const where = whereOf(table, filters);
  let sql = `SELECT * FROM ${quote(table)}${where.sql}`;
  if (order) sql += ` ORDER BY ${quote(order.column)} ${order.ascending ? "ASC" : "DESC"}`;
  const db = await getDb();
  const rows = await db.prepare(sql).all(...where.params);
  return rows.map((row) => rowOut(table, row));
}

async function prepareInsert(table: string, raw: Draft) {
  const spec = tableOf(table);
  const now = new Date().toISOString();
  const row: Draft = { ...raw };
  if (table !== "match_players" && table !== "settings" && row.id == null) row.id = crypto.randomUUID();
  if (table === "players") {
    row.position ??= "meia";
    row.level_rank ??= 1;
    row.active ??= 1;
    row.created_at ??= now;
    if (!("photo_url" in row)) row.photo_url = null;
    if (!("shirt_number" in row)) row.shirt_number = null;
    row.base_goals ??= 0;
    row.base_assists ??= 0;
    row.roster_order ??= 0;
  }
  if (table === "matches") {
    row.played_at ??= now.slice(0, 10);
    row.team_a_name ??= "Amarelo";
    row.team_b_name ??= "Verde";
    row.status ??= "live";
    row.clock_offset_seconds ??= 0;
    row.created_at ??= now;
    if (!("clock_started_at" in row)) row.clock_started_at = null;
    if (!("winner" in row)) row.winner = null;
    if (!("finished_at" in row)) row.finished_at = null;
  }
  if (table === "match_events") {
    row.created_at ??= now;
    if (row.season_id == null && typeof row.match_id === "string") {
      const db = await getDb();
      const match = await db.prepare("SELECT season_id FROM matches WHERE id = ?").get(row.match_id);
      row.season_id = typeof match?.season_id === "string" ? match.season_id : null;
    }
    if (!("minute" in row)) row.minute = null;
    if (!("player_id" in row)) row.player_id = null;
    if (!("assist_player_id" in row)) row.assist_player_id = null;
  }
  if (table === "level_changes") {
    row.created_at ??= now;
    if (!("reason" in row)) row.reason = null;
  }
  if (table === "levels") {
    row.created_at ??= now;
    row.min_goals ??= 0;
    row.min_assists ??= 0;
  }
  if (table === "seasons") {
    row.started_at ??= now;
    row.is_current ??= 1;
    if (!("ended_at" in row)) row.ended_at = null;
  }
  const allowed = new Set(spec.columns);
  const columns = Object.keys(row).filter((column) => allowed.has(column) && row[column] !== undefined);
  return { columns, values: columns.map((column) => sqlValue(table, column, row[column])) };
}

async function insertOne(table: string, raw: Draft) {
  const prepared = await prepareInsert(table, raw);
  const sql = `INSERT INTO ${quote(table)} (${prepared.columns.map(quote).join(", ")}) VALUES (${prepared.columns.map(() => "?").join(", ")})`;
  const db = await getDb();
  await db.prepare(sql).run(...prepared.values);
  return readBack(table, raw, prepared.columns, prepared.values);
}

async function readBack(table: string, raw: Draft, columns: string[], values: SqlValue[]) {
  const keyColumns = table === "match_players" ? ["match_id", "player_id"] : ["id"];
  const keys = keyColumns.map((column) => {
    const index = columns.indexOf(column);
    const fromInsert = index >= 0 ? values[index] : undefined;
    const fromRaw = raw[column];
    return fromInsert ?? (fromRaw == null ? null : toSql(fromRaw));
  });
  if (keys.some((key) => key == null)) return null;
  const sql = `SELECT * FROM ${quote(table)} WHERE ${keyColumns.map((column) => `${quote(column)} = ?`).join(" AND ")}`;
  const db = await getDb();
  const found = await db.prepare(sql).get(...(keys as SqlValue[]));
  return found ? rowOut(table, found) : null;
}

async function requireAdmin(request: Request) {
  if (!(await currentUser(request))) throw new Error("Sem permissão de admin");
}

function clientIp(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const real = request.headers.get("x-real-ip")?.trim();
  const ip = forwarded || real || "";
  return ip.length > 0 ? ip.slice(0, 80) : null;
}

async function recordLogin(request: Request, username: string, okFlag: boolean) {
  const db = await getDb();
  await db.prepare("INSERT INTO login_logs (id, username, logged_at, ok, ip) VALUES (?, ?, ?, ?, ?)").run(
    crypto.randomUUID(),
    username.slice(0, 80),
    new Date().toISOString(),
    sqlValue("login_logs", "ok", okFlag),
    clientIp(request),
  );
}

async function runQuery(body: QueryBody, request: Request): Promise<LocalResult> {
  const table = body.table;
  tableOf(table);
  if (table === "login_logs") {
    await requireAdmin(request);
    if (body.action !== "select") return fail("O histórico de acesso não muda por aqui");
  }
  const writing = body.action !== "select";
  if (writing) await requireAdmin(request);

  if (body.action === "select") {
    const rows = await selectRows(table, body.filters, body.order);
    if (body.single === "maybe") {
      if (rows.length > 1) return fail("A consulta retornou mais de uma linha");
      return ok(rows[0] ?? null);
    }
    if (body.single === "single") {
      if (rows.length !== 1) return fail(rows.length === 0 ? "Nenhuma linha" : "A consulta retornou mais de uma linha");
      return ok(rows[0] ?? null);
    }
    return ok(rows);
  }

  if (body.action === "insert") {
    const raws = Array.isArray(body.payload) ? body.payload : [body.payload];
    const saved: Row[] = [];
    await withTx(async () => {
      for (const raw of raws) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Registro inválido");
        const row = await insertOne(table, raw as Draft);
        if (row) {
          saved.push(row);
          await bump(table, "INSERT", row);
        }
      }
    });
    if (body.single === "single" || body.single === "maybe") return ok(saved[0] ?? null);
    if (body.returning) return ok(saved);
    return ok(null);
  }

  if (body.action === "update") {
    const filters = body.filters ?? [];
    if (filters.length === 0) return fail("Update sem filtro");
    const raw = body.payload;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return fail("Registro inválido");
    const spec = tableOf(table);
    const allowed = new Set(spec.columns);
    const entries = Object.entries(raw).filter(([column, value]) => allowed.has(column) && value !== undefined);
    if (entries.length === 0) return fail("Nada para atualizar");
    const where = whereOf(table, filters);
    await withTx(async () => {
      const db = await getDb();
      await db
        .prepare(`UPDATE ${quote(table)} SET ${entries.map(([column]) => `${quote(column)} = ?`).join(", ")}${where.sql}`)
        .run(...entries.map(([column, value]) => sqlValue(table, column, value)), ...where.params);
      for (const row of await selectRows(table, filters, null)) await bump(table, "UPDATE", row);
    });
    return ok(null);
  }

  if (body.action === "delete") {
    const filters = body.filters ?? [];
    if (filters.length === 0) return fail("Delete sem filtro");
    const where = whereOf(table, filters);
    await withTx(async () => {
      const rows = await selectRows(table, filters, null);
      const db = await getDb();
      await db.prepare(`DELETE FROM ${quote(table)}${where.sql}`).run(...where.params);
      for (const row of rows) await bump(table, "DELETE", row);
    });
    return ok(null);
  }

  const raw = body.payload;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return fail("Registro inválido");
  const conflict = (body.onConflict ?? "").split(",").map((part) => part.trim()).filter(Boolean);
  if (conflict.length === 0 || conflict.some((column) => !IDENT.test(column))) return fail("Conflito inválido");
  const prepared = await prepareInsert(table, raw as Draft);
  const updates = prepared.columns.filter((column) => !conflict.includes(column));
  const updateSql = updates.length
    ? `DO UPDATE SET ${updates.map((column) => `${quote(column)} = excluded.${quote(column)}`).join(", ")}`
    : "DO NOTHING";
  await withTx(async () => {
    const db = await getDb();
    await db
      .prepare(
        `INSERT INTO ${quote(table)} (${prepared.columns.map(quote).join(", ")}) VALUES (${prepared.columns.map(() => "?").join(", ")}) ON CONFLICT(${conflict.map(quote).join(", ")}) ${updateSql}`,
      )
      .run(...prepared.values);
    const row = await readBack(table, raw as Draft, prepared.columns, prepared.values);
    if (row) await bump(table, "INSERT", row);
  });
  return ok(null);
}

async function closeOpenDays(db: AppDb, now: string) {
  const open = await db.prepare("SELECT * FROM match_days WHERE status = 'open'").all();
  if (open.length === 0) return;
  await db.prepare("UPDATE match_days SET status = 'closed', closed_at = ? WHERE status = 'open'").run(now);
  for (const day of open) {
    const updated = await db.prepare("SELECT * FROM match_days WHERE id = ?").get(String(day.id));
    if (updated) await bump("match_days", "UPDATE", rowOut("match_days", updated));
  }
}

async function finishLiveMatches(db: AppDb, now: string) {
  const live = await db.prepare("SELECT * FROM matches WHERE status = 'live'").all();
  for (const match of live) {
    if (typeof match.id !== "string") continue;
    const events = await db.prepare("SELECT type, team FROM match_events WHERE match_id = ?").all(match.id);
    const score = { A: 0, B: 0 };
    for (const row of events) {
      const type = row["type"];
      const team = row["team"];
      if ((type === "goal" || type === "own_goal") && (team === "A" || team === "B")) score[team] += 1;
    }
    const winner = score.A > score.B ? "A" : score.B > score.A ? "B" : "draw";
    await db.prepare("UPDATE matches SET status = 'finished', winner = COALESCE(winner, ?), finished_at = COALESCE(finished_at, ?), clock_started_at = NULL WHERE id = ?").run(winner, now, match.id);
    const updated = await db.prepare("SELECT * FROM matches WHERE id = ?").get(match.id);
    if (updated) await bump("matches", "UPDATE", rowOut("matches", updated));
  }
}

function dayNames(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length !== 4) return null;
  const names = value.map((item) => (typeof item === "string" ? item.trim() : ""));
  if (names.some((name) => name.length === 0 || name.length > 24)) return null;
  return names;
}

function dayAssignments(value: unknown): { playerId: string; slot: number }[] | null {
  if (!Array.isArray(value)) return null;
  const rows: { playerId: string; slot: number }[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const record = item as Record<string, unknown>;
    const playerId = record["player_id"];
    const slot = Number(record["slot"]);
    if (typeof playerId !== "string" || !Number.isInteger(slot) || slot < 1 || slot > 4) return null;
    rows.push({ playerId, slot });
  }
  return rows;
}

async function runRpc(fn: string, args: Draft, request: Request): Promise<LocalResult> {
  await requireAdmin(request);
  if (fn === "set_player_level") {
    const playerId = args.p_player;
    const rank = Number(args.p_rank);
    const reason = typeof args.p_reason === "string" ? args.p_reason : null;
    if (typeof playerId !== "string" || !Number.isFinite(rank)) return fail("Nível inválido");
    await withTx(async () => {
      const db = await getDb();
      const player = await db.prepare("SELECT level_rank FROM players WHERE id = ?").get(playerId);
      if (!player) throw new Error("Jogador não encontrado");
      const oldRank = Number(player.level_rank);
      if (oldRank === rank) return;
      await db.prepare("UPDATE players SET level_rank = ? WHERE id = ?").run(rank, playerId);
      const updated = await db.prepare("SELECT * FROM players WHERE id = ?").get(playerId);
      if (!updated) return;
      await bump("players", "UPDATE", rowOut("players", updated));
      const changeId = crypto.randomUUID();
      const created = new Date().toISOString();
      await db.prepare("INSERT INTO level_changes (id, player_id, from_rank, to_rank, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(changeId, playerId, oldRank, rank, reason, created);
      const change = await db.prepare("SELECT * FROM level_changes WHERE id = ?").get(changeId);
      if (change) await bump("level_changes", "INSERT", rowOut("level_changes", change));
    });
    return ok(null);
  }

  if (fn === "close_season") {
    const name = typeof args.p_new_name === "string" ? args.p_new_name.trim() : "";
    const reset = args.p_reset === true;
    await withTx(async () => {
      const db = await getDb();
      const current = await db.prepare("SELECT * FROM seasons WHERE is_current = TRUE").get();
      if (!current || typeof current.id !== "string") throw new Error("Nenhuma temporada ativa");
      const now = new Date().toISOString();
      await closeOpenDays(db, now);
      if (reset) {
        const matches = await db.prepare("SELECT * FROM matches WHERE season_id = ?").all(current.id);
        await db.prepare("DELETE FROM matches WHERE season_id = ?").run(current.id);
        for (const match of matches) await bump("matches", "DELETE", rowOut("matches", match));
        const pereba = await db.prepare("SELECT rank FROM levels WHERE lower(name) = 'pereba' ORDER BY rank ASC").get();
        const rank = Number(pereba?.["rank"]);
        const perebaRank = Number.isFinite(rank) ? rank : 1;
        const players = await db.prepare("SELECT id FROM players").all();
        await db.prepare("UPDATE players SET base_goals = 0, base_assists = 0, level_rank = ?").run(perebaRank);
        for (const player of players) {
          const id = player["id"];
          if (typeof id !== "string") continue;
          const updated = await db.prepare("SELECT * FROM players WHERE id = ?").get(id);
          if (updated) await bump("players", "UPDATE", rowOut("players", updated));
        }
        if (name) {
          await db.prepare("UPDATE seasons SET name = ?, started_at = ? WHERE id = ?").run(name, now, current.id);
          const season = await db.prepare("SELECT * FROM seasons WHERE id = ?").get(current.id);
          if (season) await bump("seasons", "UPDATE", rowOut("seasons", season));
        }
        return;
      }
      const live = await db.prepare("SELECT * FROM matches WHERE season_id = ? AND status = 'live'").all(current.id);
      await db.prepare("UPDATE matches SET status = 'finished', finished_at = COALESCE(finished_at, ?), clock_started_at = NULL WHERE season_id = ? AND status = 'live'").run(now, current.id);
      for (const match of live) {
        const updated = await db.prepare("SELECT * FROM matches WHERE id = ?").get(String(match.id));
        if (updated) await bump("matches", "UPDATE", rowOut("matches", updated));
      }
      await db.prepare("UPDATE seasons SET is_current = FALSE, ended_at = ? WHERE id = ?").run(now, current.id);
      const closed = await db.prepare("SELECT * FROM seasons WHERE id = ?").get(current.id);
      if (closed) await bump("seasons", "UPDATE", rowOut("seasons", closed));
      const id = crypto.randomUUID();
      await db.prepare("INSERT INTO seasons (id, name, started_at, ended_at, is_current) VALUES (?, ?, ?, NULL, TRUE)").run(id, name || "Nova temporada", now);
      const created = await db.prepare("SELECT * FROM seasons WHERE id = ?").get(id);
      if (created) await bump("seasons", "INSERT", rowOut("seasons", created));
    });
    return ok(null);
  }

  if (fn === "open_day") {
    const names = dayNames(args["p_names"]);
    const assigned = dayAssignments(args["p_players"]);
    if (!names || !assigned) return fail("Monta os quatro times antes de confirmar");
    const seen = new Set<string>();
    for (const row of assigned) {
      if (seen.has(row.playerId)) return fail("Jogador repetido na escalação");
      seen.add(row.playerId);
    }
    for (let slot = 1; slot <= 4; slot += 1) {
      if (!assigned.some((row) => row.slot === slot)) return fail("Cada time precisa de pelo menos um jogador");
    }
    await withTx(async () => {
      const db = await getDb();
      const season = await db.prepare("SELECT id FROM seasons WHERE is_current = TRUE").get();
      if (!season || typeof season.id !== "string") throw new Error("Nenhuma temporada ativa");
      const already = await db.prepare("SELECT id FROM match_days WHERE status = 'open'").get();
      if (already) throw new Error("Já existe um dia em andamento");
      const now = new Date().toISOString();
      const dayId = crypto.randomUUID();
      await db.prepare("INSERT INTO match_days (id, season_id, played_on, status, created_at, closed_at) VALUES (?, ?, ?, 'open', ?, NULL)").run(dayId, season.id, now.slice(0, 10), now);
      const day = await db.prepare("SELECT * FROM match_days WHERE id = ?").get(dayId);
      if (day) await bump("match_days", "INSERT", rowOut("match_days", day));
      const teamIds: Record<number, string> = {};
      for (let slot = 1; slot <= 4; slot += 1) {
        const teamId = crypto.randomUUID();
        teamIds[slot] = teamId;
        const name = names[slot - 1] ?? `Time ${slot}`;
        await db.prepare("INSERT INTO day_teams (id, day_id, slot, name) VALUES (?, ?, ?, ?)").run(teamId, dayId, slot, name);
        const team = await db.prepare("SELECT * FROM day_teams WHERE id = ?").get(teamId);
        if (team) await bump("day_teams", "INSERT", rowOut("day_teams", team));
      }
      for (const row of assigned) {
        const teamId = teamIds[row.slot];
        if (!teamId) throw new Error("Time inválido");
        await db.prepare("INSERT INTO day_players (day_id, team_id, player_id) VALUES (?, ?, ?)").run(dayId, teamId, row.playerId);
        const saved = await db.prepare("SELECT * FROM day_players WHERE day_id = ? AND player_id = ?").get(dayId, row.playerId);
        if (saved) await bump("day_players", "INSERT", rowOut("day_players", saved));
      }
    });
    return ok(null);
  }

  if (fn === "start_game") {
    const home = args["p_home"];
    const away = args["p_away"];
    if (typeof home !== "string" || typeof away !== "string" || home === away) return fail("Escolhe dois times diferentes");
    await withTx(async () => {
      const db = await getDb();
      const live = await db.prepare("SELECT id FROM matches WHERE status = 'live'").get();
      if (live) throw new Error("Já tem um jogo rolando");
      const day = await db.prepare("SELECT * FROM match_days WHERE status = 'open'").get();
      const playedOn = day?.["played_on"];
      if (!day || typeof day.id !== "string" || typeof playedOn !== "string" || typeof day.season_id !== "string") throw new Error("Monta os times do dia antes do jogo");
      const teamA = await db.prepare("SELECT * FROM day_teams WHERE id = ? AND day_id = ?").get(home, day.id);
      const teamB = await db.prepare("SELECT * FROM day_teams WHERE id = ? AND day_id = ?").get(away, day.id);
      if (!teamA || !teamB || typeof teamA.name !== "string" || typeof teamB.name !== "string" || typeof teamA.id !== "string" || typeof teamB.id !== "string") {
        throw new Error("Time do dia não encontrado");
      }
      const sideA = await db.prepare("SELECT player_id FROM day_players WHERE team_id = ?").all(teamA.id);
      const sideB = await db.prepare("SELECT player_id FROM day_players WHERE team_id = ?").all(teamB.id);
      if (sideA.length === 0 || sideB.length === 0) throw new Error("Time sem jogador");
      const now = new Date().toISOString();
      const matchId = crypto.randomUUID();
      await db
        .prepare("INSERT INTO matches (id, season_id, played_at, team_a_name, team_b_name, status, clock_started_at, clock_offset_seconds, winner, created_at, finished_at, day_id) VALUES (?, ?, ?, ?, ?, 'live', ?, 0, NULL, ?, NULL, ?)")
        .run(matchId, day.season_id, playedOn, teamA.name, teamB.name, now, now, day.id);
      const match = await db.prepare("SELECT * FROM matches WHERE id = ?").get(matchId);
      if (match) await bump("matches", "INSERT", rowOut("matches", match));
      for (const row of sideA) {
        const playerId = row["player_id"];
        if (typeof playerId !== "string") continue;
        await db.prepare("INSERT INTO match_players (match_id, player_id, team) VALUES (?, ?, 'A')").run(matchId, playerId);
        const saved = await db.prepare("SELECT * FROM match_players WHERE match_id = ? AND player_id = ?").get(matchId, playerId);
        if (saved) await bump("match_players", "INSERT", rowOut("match_players", saved));
      }
      for (const row of sideB) {
        const playerId = row["player_id"];
        if (typeof playerId !== "string") continue;
        await db.prepare("INSERT INTO match_players (match_id, player_id, team) VALUES (?, ?, 'B')").run(matchId, playerId);
        const saved = await db.prepare("SELECT * FROM match_players WHERE match_id = ? AND player_id = ?").get(matchId, playerId);
        if (saved) await bump("match_players", "INSERT", rowOut("match_players", saved));
      }
    });
    return ok(null);
  }

  if (fn === "close_day") {
    await withTx(async () => {
      const db = await getDb();
      const day = await db.prepare("SELECT id FROM match_days WHERE status = 'open'").get();
      if (!day) throw new Error("Nenhum dia aberto");
      const now = new Date().toISOString();
      await finishLiveMatches(db, now);
      await closeOpenDays(db, now);
    });
    return ok(null);
  }

  return fail("Função desconhecida");
}

export async function executeLocal(body: Body, request: Request): Promise<LocalResult> {
  await getDb();
  if (body.op === "login") {
    const username = body.username.trim().toLowerCase().slice(0, 80);
    const db = await getDb();
    const row = await db.prepare("SELECT id, username, password_hash FROM admins WHERE lower(username) = ?").get(username);
    const passwordHash = typeof row?.password_hash === "string" ? row.password_hash : null;
    const adminId = typeof row?.id === "string" ? row.id : null;
    const storedName = typeof row?.username === "string" ? row.username : null;
    if (!passwordHash || !adminId || !storedName || !verifyPassword(body.password, passwordHash)) {
      await recordLogin(request, username, false);
      return fail("Invalid login credentials", 401);
    }
    const token = randomBytes(32).toString("hex");
    await db.prepare("INSERT INTO sessions (token, admin_id, created_at) VALUES (?, ?, ?)").run(token, adminId, new Date().toISOString());
    await recordLogin(request, storedName, true);
    return ok(null, { user: { id: adminId, email: storedName }, token }, cookie(token));
  }

  if (body.op === "logout") {
    const token = tokenFrom(request);
    if (token) {
      const db = await getDb();
      await db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
    }
    return ok(null, {}, cookie(null));
  }

  if (body.op === "me") {
    return ok(null, { user: await currentUser(request) });
  }

  if (body.op === "poll") {
    const since = Number(body.since);
    const current = await revision();
    if (!Number.isFinite(since) || since < 0) return ok(null, { revision: current, changes: [] });
    const db = await getDb();
    const rows = await db.prepare("SELECT table_name, event, row_json FROM change_log WHERE revision > ? ORDER BY id ASC").all(since);
    const changes = rows.map((row) => ({
      table: String(row.table_name),
      event: String(row.event),
      row: JSON.parse(String(row.row_json)) as Row,
    }));
    return ok(null, { revision: current, changes });
  }

  if (body.op === "rpc") return runRpc(body.fn, body.args ?? {}, request);
  return runQuery(body, request);
}

export async function handleLocalRequest(request: Request) {
  try {
    const body = (await request.json()) as Body;
    if (!body || typeof body !== "object" || !("op" in body)) return Response.json({ data: null, error: { message: "Pedido inválido" } }, { status: 400 });
    const result = await executeLocal(body, request);
    const headers = new Headers({ "content-type": "application/json" });
    if (result.setCookie) headers.set("set-cookie", result.setCookie);
    return new Response(JSON.stringify(result.body), { status: result.status, headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro no banco";
    return Response.json({ data: null, error: { message } }, { status: 400 });
  }
}
