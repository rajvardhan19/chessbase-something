import {readFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createDriver,OpeningStore} from '../services/openings/neo4j.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
if(existsSync(root+'.env'))process.loadEnvFile(root+'.env');
const catalog=JSON.parse(readFileSync(process.argv[2]||root+'data/openings/complete.json','utf8'));
const driver=createDriver();
try{const store=new OpeningStore(driver,process.env.NEO4J_DATABASE||'neo4j');console.log(JSON.stringify(await store.importCatalog(catalog),null,2));}
catch(error){console.error('Opening import failed:',error.code||error.message);process.exitCode=1;}
finally{await driver.close();}
