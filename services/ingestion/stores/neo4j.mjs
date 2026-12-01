import neo4j from 'neo4j-driver';

// Graph projection: (:Position)-[:MOVE {uci, played, known, n, w, d, b}]->(:Position) daily
// aggregates and (:Game)-[:REACHED {ply}]->(:Position) ordered occurrences. Rebuildable
// from PostgreSQL game records; receives the same batch deltas.
const CONSTRAINTS = [
  'CREATE CONSTRAINT position_key IF NOT EXISTS FOR (p:Position) REQUIRE p.key IS UNIQUE',
  'CREATE CONSTRAINT game_id IF NOT EXISTS FOR (g:Game) REQUIRE g.id IS UNIQUE',
];

export class Neo4jStore {
  constructor(driver) { this.driver = driver; }

  static async connect({ url, user, password }) {
    const store = new Neo4jStore(neo4j.driver(url, neo4j.auth.basic(user, password), { disableLosslessIntegers: true }));
    await store.driver.verifyConnectivity();
    for (const statement of CONSTRAINTS) await store.run(statement);
    await store.run('CALL db.awaitIndexes(300)');
    return store;
  }

  async run(query, params = {}) {
    const session = this.driver.session();
    try { return (await session.run(query, params)).records; } finally { await session.close(); }
  }

  async reset() {
    // Relationships first, in batches: detaching a high-degree position (the start position
    // touches every game) in one transaction exceeds the transaction memory limit.
    await this.run('MATCH ()-[r]->() CALL { WITH r DELETE r } IN TRANSACTIONS OF 20000 ROWS');
    await this.run('MATCH (n) CALL { WITH n DELETE n } IN TRANSACTIONS OF 20000 ROWS');
  }

  async close() { await this.driver.close(); }

  async apply({ records, replaced, change }) {
    const session = this.driver.session();
    try {
      await session.executeWrite(async tx => {
        const positions = [...change.positions].map(([key, fen]) => [key, fen]);
        const collision = await tx.run(`UNWIND $positions AS p MERGE (x:Position {key: p[0]}) ON CREATE SET x.fen = p[1]
          WITH x, p WHERE x.fen <> p[1] RETURN x.key AS key LIMIT 1`, { positions });
        if (collision.records.length) throw new Error(`Position hash collision: ${collision.records[0].get('key')}`);
        if (replaced.length) await tx.run('UNWIND $ids AS id MATCH (:Game {id: id})-[r:REACHED]->() DELETE r', { ids: replaced });
        await tx.run(`UNWIND $games AS g MERGE (n:Game {id: g.id})
          SET n.played = date(g.date), n.known = date(g.known), n.result = g.result, n.hash = g.hash, n.source = g.source`, { games: records });
        await tx.run(`UNWIND $games AS g MATCH (n:Game {id: g.id}) UNWIND g.rows AS r MATCH (p:Position {key: r[1]})
          CREATE (n)-[:REACHED {ply: r[0]}]->(p)`, { games: change.occurrences.map(o => ({ id: o.gameId, rows: o.rows })) });
        await tx.run(`UNWIND $edges AS e MATCH (a:Position {key: e.from}) MATCH (b:Position {key: e.to})
          MERGE (a)-[m:MOVE {uci: e.uci, played: date(e.day), known: date(e.known)}]->(b)
          ON CREATE SET m.san = e.san, m.n = 0, m.w = 0, m.d = 0, m.b = 0
          SET m.n = m.n + e.n, m.w = m.w + e.w, m.d = m.d + e.d, m.b = m.b + e.b`, { edges: change.edges });
        const shrunk = [...new Set(change.edges.filter(e => e.n < 0).map(e => e.from))];
        if (shrunk.length) await tx.run('UNWIND $keys AS k MATCH (:Position {key: k})-[m:MOVE]->() WHERE m.n <= 0 DELETE m', { keys: shrunk });
        if (change.orphans?.length) await tx.run('UNWIND $keys AS k MATCH (p:Position {key: k}) WHERE NOT (p)<-[:REACHED]-() DETACH DELETE p', { keys: change.orphans });
      });
    } finally {
      await session.close();
    }
  }

  async nextMoves(key, cutoff, perspective = 'as_known_then') {
    const field = perspective === 'as_known_then' ? 'known' : 'played';
    const rows = await this.run(`MATCH (:Position {key: $key})-[m:MOVE]->() WHERE m.${field} < date($cutoff)
      WITH m.uci AS uci, min(m.san) AS san, sum(m.n) AS n, sum(m.w) AS w, sum(m.d) AS d, sum(m.b) AS b
      RETURN uci, san, n, w, d, b ORDER BY n DESC, uci`, { key, cutoff });
    return rows.map(r => r.toObject());
  }

  async recentGames(key, cutoff, perspective = 'as_known_then', limit = 20) {
    const extra = perspective === 'as_known_then' ? 'AND g.known < date($cutoff)' : '';
    const rows = await this.run(`MATCH (:Position {key: $key})<-[r:REACHED]-(g:Game) WHERE g.played < date($cutoff) ${extra}
      RETURN g.id AS gameId, r.ply AS ply, toString(g.played) AS date ORDER BY g.played DESC, gameId, ply LIMIT $limit`, { key, cutoff, limit: neo4j.int(limit) });
    return rows.map(r => r.toObject());
  }

  async fen(key) {
    const [row] = await this.run('MATCH (p:Position {key: $key}) RETURN p.fen AS fen', { key });
    return row?.get('fen') ?? null;
  }

  async counts() {
    const one = async query => (await this.run(query))[0].get(0);
    return {
      games: await one('MATCH (g:Game) RETURN count(g)'), positions: await one('MATCH (p:Position) RETURN count(p)'),
      occurrences: await one('MATCH ()-[r:REACHED]->() RETURN count(r)'), moveRows: await one('MATCH ()-[m:MOVE]->() RETURN count(m)'),
      moveCount: await one('MATCH ()-[m:MOVE]->() RETURN coalesce(sum(m.n), 0)'),
    };
  }
}
