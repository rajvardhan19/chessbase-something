import { existsSync, readFileSync } from 'node:fs';

// Local-only settings for the optional M0 database spike. Reads the repository's
// gitignored .env (see .env.example) and lets real environment variables override it.
export function storeConfig() {
  const file = new URL('../../../.env', import.meta.url);
  const env = existsSync(file) ? Object.fromEntries(readFileSync(file, 'utf8').split('\n').map(line => line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)).filter(Boolean).map(m => [m[1], m[2]])) : {};
  const get = (name, fallback) => process.env[name] ?? env[name] ?? fallback;
  return {
    postgres: { host: get('POSTGRES_HOST', '127.0.0.1'), port: Number(get('POSTGRES_PORT', 5432)), user: get('POSTGRES_USER', 'chess'), password: get('POSTGRES_PASSWORD'), database: get('POSTGRES_DB', 'chess_intelligence') },
    neo4j: { url: get('NEO4J_URL', 'bolt://127.0.0.1:7687'), user: get('NEO4J_USER', 'neo4j'), password: get('NEO4J_PASSWORD') },
  };
}
