import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {importRelateCatalog} from '../services/openings/relate.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const args=process.argv.slice(2);
if(args.includes('--help')) {
  console.log('Usage: npm run openings:import:relate -- [catalog.json] [database-directory]\nDefaults: data/openings/complete.json and .runtime/relate/openings\nRELATE_DATABASE_PATH overrides the default destination. Existing different stores are never replaced.');
} else {
  try {
    if(args.length>2)throw new Error('Expected at most a catalog path and database directory');
    const catalog=JSON.parse(readFileSync(args[0]||resolve(root,'data/openings/complete.json'),'utf8'));
    const path=args[1]||process.env.RELATE_DATABASE_PATH||resolve(root,'.runtime/relate/openings');
    console.log(JSON.stringify(importRelateCatalog(catalog,path),null,2));
  } catch(error) {console.error('Relate import failed:',error.message);process.exitCode=1;}
}
