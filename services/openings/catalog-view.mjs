// A bounded view is a set of complete legal routes, never disconnected sampled nodes.
export const PAGE_SIZE=20;
// Representative openings: led with on the overview and always labeled in every view.
export const FEATURED_OPENINGS=['Italian Game','Ruy Lopez','Sicilian Defense','Sicilian Defense: Najdorf Variation','French Defense','Caro-Kann Defense',"Queen's Gambit",'English Opening','Réti Opening','London System',"King's Indian Defense",'Nimzo-Indian Defense'];
const SAN=/^(?:[kqrbn]?[a-h]?[1-8]?x?[a-h][1-8](?:=?[qrbn])?|o-o(?:-o)?|0-0(?:-0)?)[+#!?]*$/;
/** Lower-case SAN tokens without move numbers: "1. e4 c5 2.Nf3" -> ["e4","c5","nf3"]. */
export function moveTokens(text){return text.toLocaleLowerCase().replace(/\d+\.(\.\.)?/g,' ').replace(/0-0/g,'o-o').replace(/[+#!?]/g,'').split(/\s+/).filter(Boolean);}
/** A query made only of moves ("e4 c5 Nf3", "1.d4 Nf6") searches move order; anything else searches names and ECO codes. */
export function moveQuery(q){const tokens=moveTokens(q);return tokens.length&&tokens.every(t=>SAN.test(t))?tokens:null;}
export function selectCatalogView(catalog,{q='',family='',page=0}={}){
 const query=q.trim().toLocaleLowerCase(),moves=moveQuery(query);
 const openings=catalog.lines.filter(l=>l.kind==='opening');
 const families=[...new Set(openings.map(l=>l.name.split(':')[0]))].sort();
 // Move search is a prefix ("e4 c5" finds every line that begins 1.e4 c5). If nothing
 // begins that way, the sequence may appear anywhere ("Bb5" finds lines that play it).
 const inFamily=l=>!family||l.name.split(':')[0]===family;
 const at=(l,offset)=>{const line=moveTokens(l.pgn);return moves.every((m,i)=>line[offset+i]===m);};
 const anywhere=l=>{const line=moveTokens(l.pgn);for(let i=0;i+moves.length<=line.length;i++)if(moves.every((m,j)=>line[i+j]===m))return true;return false;};
 let search=moves?'moves':query?'name':'none';
 let matches=catalog.lines.filter(l=>inFamily(l)&&(!query||(moves?at(l,0):`${l.name} ${l.eco??''}`.toLocaleLowerCase().includes(query))));
 if(moves&&!matches.length){matches=catalog.lines.filter(l=>inFamily(l)&&anywhere(l));search='moves-anywhere';}
 const hasOverview=!query&&!family;
 const pages=Math.max(1,Math.ceil(matches.length/PAGE_SIZE)+(hasOverview?1:0));
 const selectedPage=Math.min(Math.max(0,page),pages-1);
 // Start with representative short openings plus the gold landmarks, not twenty A00 variants.
 const overview=!query&&!family&&selectedPage===0;
 const supplements=catalog.lines.filter(l=>l.kind!=='opening');
 const featured=FEATURED_OPENINGS.map(name=>openings.find(l=>l.name===name)).filter(Boolean);
 const overviewLines=[...featured,...supplements,...openings.filter(l=>!l.name.includes(':')).sort((a,b)=>a.pgn.length-b.pgn.length)];
 const lines=overview?[...new Map(overviewLines.map(l=>[l.id,l])).values()].slice(0,PAGE_SIZE):matches.slice((selectedPage-(hasOverview?1:0))*PAGE_SIZE,(selectedPage-(hasOverview?1:0)+1)*PAGE_SIZE);
 return {lines,coverage:{totalLines:catalog.lines.length,namedLines:openings.length,matchedLines:matches.length,page:selectedPage,pages,pageSize:PAGE_SIZE,overview,families,featured:FEATURED_OPENINGS,search}};
}
