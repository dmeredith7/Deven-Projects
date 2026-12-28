import { Pool, type PoolClient, type QueryResultRow } from "pg";

const SCHEMA = `
create table if not exists users (
  id serial primary key,
  username text not null unique,
  name text not null,
  password_hash text not null,
  time_zone text not null,
  is_owner boolean not null default false,
  sync_code text not null unique,
  last_sync timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists steps (
  user_id integer not null references users(id) on delete cascade,
  day date not null,
  steps integer not null check (steps >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);
create table if not exists photos (
  user_id integer primary key references users(id) on delete cascade,
  image bytea not null,
  updated_at timestamptz not null default now()
);
create table if not exists sessions (
  token_hash text primary key,
  user_id integer not null references users(id) on delete cascade,
  expires_at timestamptz not null
);
create table if not exists password_resets (
  token_hash text primary key,
  user_id integer not null references users(id) on delete cascade,
  expires_at timestamptz not null
);
create table if not exists login_failures (
  username text not null,
  at timestamptz not null default now()
);
create index if not exists login_failures_idx on login_failures (username, at);
create table if not exists settings (key text primary key, value text not null);
`;

// Any fixed numbers: they name the locks that keep parallel requests from colliding.
const SCHEMA_LOCK = 80001;
export const SIGNUP_LOCK = 80002;

const store = globalThis as unknown as { pool?: Pool; ready?: Promise<void> };

function pool(): Pool {
  if (!store.pool) {
    const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!connectionString) throw new Error("DATABASE_URL is not set. Connect a Postgres database (see README).");
    store.pool = new Pool({ connectionString, max: 5 });
    store.pool.on("error", (e) => console.error("Idle database connection failed", e));
  }
  return store.pool;
}

async function run<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool().connect();
  try {
    await c.query("begin");
    const result = await fn(c);
    await c.query("commit");
    return result;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

/** Creates the tables on first use, so there is no separate migration step to run. */
function ready(): Promise<void> {
  store.ready ??= run(async (c) => {
    await c.query("select pg_advisory_xact_lock($1)", [SCHEMA_LOCK]);
    await c.query(SCHEMA);
  }).catch((e) => {
    store.ready = undefined;
    throw e;
  });
  return store.ready;
}

export async function transaction<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  await ready();
  return run(fn);
}

export async function query<T extends QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
  await ready();
  return (await pool().query<T>(sql, params)).rows;
}
