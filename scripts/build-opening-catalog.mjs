import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const root=new URL('../data/openings/',import.meta.url);
const revision='48a8c0e733facfdc9a3723fe882e51ec28014074';
const lines=[],files={};
for(const volume of ['a','b','c','d','e']){
 const file=volume+'.tsv',raw=readFileSync(new URL('lichess/'+file,root),'utf8');
 files[file]=createHash('sha256').update(raw).digest('hex');
 const [header,...rows]=raw.trim().split(/\r?\n/);
 if(header!=='eco\tname\tpgn')throw new Error('Unexpected TSV schema: '+file);
 for(const row of rows){const [eco,name,pgn]=row.split('\t');if(!eco||!name||!pgn)throw new Error('Incomplete row');
 const hash=createHash('sha256').update(row).digest('hex').slice(0,16);
 lines.push({id:'opening-'+hash,eco,name,pgn,kind:'opening',source:`https://github.com/lichess-org/chess-openings/blob/${revision}/${file}`,license:'CC0-1.0'});
 }
}
const starter=JSON.parse(readFileSync(new URL('catalog.json',root),'utf8'));
// Iconic positions to try (famous games and opening traps), sourced and verified: data/openings/landmarks.json.
const landmarks=JSON.parse(readFileSync(new URL('landmarks.json',root),'utf8'));
const catalog={id:'continuum-complete',name:'Lichess named openings, historic landmarks and opening traps',provenance:{repository:'https://github.com/lichess-org/chess-openings',revision,files},lines:[...lines,...starter.lines.filter(l=>l.kind!=='opening'),...landmarks.lines]};
writeFileSync(new URL('complete.json',root),JSON.stringify(catalog,null,2)+'\n');
console.log(`${lines.length} named lines; ${catalog.lines.length} total lines`);
