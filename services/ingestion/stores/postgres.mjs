import pg from 'pg';

// DATE columns as plain 'YYYY-MM-DD' strings, not local-midnight Date objects.
pg.types.setTypeParser(1082, value => value);

// Canonical game records plus a relational projection used to compare against Neo4j.
// Position keys are SHA-256 of normalized FEN, stored as 32-byte bytea; the FEN is
// kept and compared on write, so a key collision fails the transaction.
const SCHEMA = `
create table if not exists players (id text primary key, name text not null, fide_id text);
create table if not exists games (
  id text primary key, played date not null, known date not null, result text not null,
  white_id text, black_id text, source text not null, synthetic boolean not null,
  moves text not null, content_hash text not null, evidence_id text, event_id text, title text);
create table if not exists positions (key bytea primary key, fen text not null);
create table if not exists occurrences (
  game_id text not null references games(id) on delete cascade, ply smallint not null,
  position_key bytea not null, played date not null, known date not null, uci text, san text,
  primary key (game_id, ply));
create index if not exists occurrences_by_position on occurrences (position_key, played desc);
create table if not exists move_daily (
  from_key bytea not null, uci text not null, played date not null, known date not null,
  to_key bytea not null, san text not null, n int not null, w int not null, d int not null, b int not null,
  primary key (from_key, uci, played, known));`;

const hexKeys = 'select decode(k, \'hex\') from unnest($1::text[]) k';

export class PostgresStore {
  constructor(pool) { this.pool = pool; }

  /** Create the database if it does not exist (app, test, and spike data stay separate). */
  static async ensureDatabase(config) {
    if (!/^[a-z_][a-z0-9_]*$/.test(config.database)) throw new Error(`Unsupported database name: ${config.database}`);
    const admin = new pg.Client({ ...config, database: 'postgres' });
    await admin.connect();
    try {
      const { rowCount } = await admin.query('select 1 from pg_database where datname = $1', [config.database]);
      if (!rowCount) await admin.query(`create database ${config.database}`);
    } finally {
      await admin.end();
    }
  }

  static async connect(config) {
    await PostgresStore.ensureDatabase(config);
    const store = new PostgresStore(new pg.Pool({ ...config, max: 4 }));
    await store.pool.query(SCHEMA);
    return store;
  }

  async reset() {
    await this.pool.query('drop table if exists move_monthly_known, move_daily, occurrences, positions, games, players cascade');
    await this.pool.query(SCHEMA);
  }

  async close() { await this.pool.end(); }

  async upsertPlayers(players) {
    await this.pool.query(`insert into players (id, name, fide_id) select * from unnest($1::text[], $2::text[], $3::text[])
      on conflict (id) do update set name = excluded.name, fide_id = excluded.fide_id`, [players.map(p => p.id), players.map(p => p.name), players.map(p => p.fideId ?? null)]);
  }

  /** Stored canonical records for these IDs, keyed by ID. */
  async existing(ids) {
    const { rows } = await this.pool.query('select id, played, known, result, white_id, black_id, source, synthetic, moves, content_hash, evidence_id, event_id, title from games where id = any($1)', [ids]);
    return new Map(rows.map(r => [r.id, { id: r.id, date: r.played, known: r.known, result: r.result, whiteId: r.white_id, blackId: r.black_id, source: r.source, synthetic: r.synthetic, moves: r.moves, hash: r.content_hash, evidenceId: r.evidence_id, eventId: r.event_id, title: r.title }]));
  }

  /** Apply one batch delta in a single transaction: records, positions, occurrences, aggregates. */
  async apply({ records, replaced, change }) {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      const keys = [...change.positions.keys()];
      // The select sees only rows that existed before this statement (CTE inserts are not
      // visible to it), so any mismatch is an existing key with a different FEN.
      const collision = await client.query(`with input as (select decode(k, 'hex') as key, f as fen from unnest($1::text[], $2::text[]) as t(k, f)),
        inserted as (insert into positions (key, fen) select key, fen from input on conflict (key) do nothing)
        select encode(p.key, 'hex') as key from positions p join input i on p.key = i.key where p.fen <> i.fen limit 1`, [keys, keys.map(k => change.positions.get(k))]);
      if (collision.rowCount) throw new Error(`Position hash collision: ${collision.rows[0].key}`);
      if (replaced.length) await client.query('delete from occurrences where game_id = any($1)', [replaced]);
      await client.query(`insert into games (id, played, known, result, white_id, black_id, source, synthetic, moves, content_hash, evidence_id, event_id, title)
        select * from unnest($1::text[], $2::date[], $3::date[], $4::text[], $5::text[], $6::text[], $7::text[], $8::boolean[], $9::text[], $10::text[], $11::text[], $12::text[], $13::text[])
        on conflict (id) do update set played = excluded.played, known = excluded.known, result = excluded.result, white_id = excluded.white_id,
          black_id = excluded.black_id, source = excluded.source, synthetic = excluded.synthetic, moves = excluded.moves, content_hash = excluded.content_hash,
          evidence_id = excluded.evidence_id, event_id = excluded.event_id, title = excluded.title`,
        ['id', 'date', 'known', 'result', 'whiteId', 'blackId', 'source', 'synthetic', 'moves', 'hash', 'evidenceId', 'eventId', 'title'].map(field => records.map(r => r[field] ?? null)));
      const occ = change.occurrences.flatMap(game => game.rows.map(([ply, key, uci, san]) => [game.gameId, ply, key, game.date, game.known, uci, san]));
      if (occ.length) await client.query(`insert into occurrences (game_id, ply, position_key, played, known, uci, san)
        select g, p, decode(k, 'hex'), d, kn, u, s from unnest($1::text[], $2::int[], $3::text[], $4::date[], $5::date[], $6::text[], $7::text[]) as t(g, p, k, d, kn, u, s)`, columns(occ, 7));
      const edges = change.edges.map(e => [e.from, e.uci, e.day, e.known, e.to, e.san, e.n, e.w, e.d, e.b]);
      if (edges.length) {
        await client.query(`insert into move_daily (from_key, uci, played, known, to_key, san, n, w, d, b)
          select decode(f, 'hex'), u, pl, kn, decode(t, 'hex'), s, n, w, d, b
          from unnest($1::text[], $2::text[], $3::date[], $4::date[], $5::text[], $6::text[], $7::int[], $8::int[], $9::int[], $10::int[]) as x(f, u, pl, kn, t, s, n, w, d, b)
          on conflict (from_key, uci, played, known) do update set n = move_daily.n + excluded.n, w = move_daily.w + excluded.w, d = move_daily.d + excluded.d, b = move_daily.b + excluded.b`, columns(edges, 10));
        if (change.edges.some(e => e.n < 0)) await client.query(`delete from move_daily where n <= 0 and from_key in (${hexKeys})`, [[...new Set(change.edges.filter(e => e.n < 0).map(e => e.from))]]);
      }
      if (change.orphans?.length) await client.query(`delete from positions p where p.key in (${hexKeys})
        and not exists (select 1 from occurrences o where o.position_key = p.key)`, [change.orphans]);
      await client.query('commit');
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  /** Next-move counts before an exclusive cutoff. `as_known_then` filters on first-known date. */
  async nextMoves(key, cutoff, perspective = 'as_known_then') {
    const column = perspective === 'as_known_then' ? 'known' : 'played';
    const { rows } = await this.pool.query(`select uci, min(san) as san, sum(n)::int as n, sum(w)::int as w, sum(d)::int as d, sum(b)::int as b
      from move_daily where from_key = decode($1, 'hex') and ${column} < $2 group by uci order by n desc, uci collate "C"`, [key, cutoff]);
    return rows;
  }

  /**
   * Spike alternative to scanning daily rows: monthly rollups by first-known month plus an
   * exact within-month correction from daily rows. Rebuilt in bulk here; a production
   * design would maintain it in apply(). Returns the build time and the extra bytes used.
   */
  async refreshRollups() {
    const started = performance.now();
    await this.pool.query(`drop table if exists move_monthly_known;
      create table move_monthly_known as select from_key, date_trunc('month', known)::date as month, uci, min(san) as san,
        sum(n)::int as n, sum(w)::int as w, sum(d)::int as d, sum(b)::int as b from move_daily group by 1, 2, 3;
      alter table move_monthly_known add primary key (from_key, month, uci);
      create index if not exists move_daily_by_known on move_daily (from_key, known) include (uci, san, n, w, d, b);
      analyze move_monthly_known; analyze move_daily;`);
    const { rows: [size] } = await this.pool.query(`select pg_total_relation_size('move_monthly_known')::bigint as rollup, pg_relation_size('move_daily_by_known')::bigint as "correctionIndex",
      (select count(*) from move_monthly_known)::bigint as "rollupRows"`);
    return { ms: Math.round(performance.now() - started), ...Object.fromEntries(Object.entries(size).map(([k, v]) => [k, Number(v)])) };
  }

  /** As-known-then next moves from the monthly rollup plus the cutoff month's daily rows. */
  async nextMovesRollup(key, cutoff) {
    const { rows } = await this.pool.query(`select uci, min(san) as san, sum(n)::int as n, sum(w)::int as w, sum(d)::int as d, sum(b)::int as b from (
        select uci, san, n, w, d, b from move_monthly_known where from_key = decode($1, 'hex') and month < date_trunc('month', $2::date)
        union all
        select uci, san, n, w, d, b from move_daily where from_key = decode($1, 'hex') and known >= date_trunc('month', $2::date) and known < $2::date
      ) parts group by uci order by n desc, uci collate "C"`, [key, cutoff]);
    return rows;
  }

  /** Most recent eligible games that reached a position (repeated visits listed once per ply). */
  async recentGames(key, cutoff, perspective = 'as_known_then', limit = 20) {
    const extra = perspective === 'as_known_then' ? 'and known < $2' : '';
    const { rows } = await this.pool.query(`select game_id, ply, played from occurrences
      where position_key = decode($1, 'hex') and played < $2 ${extra} order by played desc, game_id collate "C", ply limit $3`, [key, cutoff, limit]);
    return rows.map(r => ({ gameId: r.game_id, ply: r.ply, date: r.played }));
  }

  async fen(key) {
    const { rows } = await this.pool.query('select fen from positions where key = decode($1, \'hex\')', [key]);
    return rows[0]?.fen ?? null;
  }

  async counts() {
    const { rows: [row] } = await this.pool.query(`select (select count(*) from games)::int as games, (select count(*) from positions)::int as positions,
      (select count(*) from occurrences)::int as occurrences, (select count(*) from move_daily)::int as "moveRows", (select coalesce(sum(n), 0) from move_daily)::int as "moveCount"`);
    return row;
  }

  async sizes() {
    const { rows } = await this.pool.query(`select relname as name, pg_total_relation_size(oid)::bigint as bytes from pg_class
      where relname in ('games', 'positions', 'occurrences', 'move_daily') union all select 'database', pg_database_size(current_database())`);
    return Object.fromEntries(rows.map(r => [r.name, Number(r.bytes)]));
  }
}

const columns = (rows, width) => Array.from({ length: width }, (_, i) => rows.map(row => row[i]));
