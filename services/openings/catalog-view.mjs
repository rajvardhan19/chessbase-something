// A bounded view is a set of complete legal routes, never disconnected sampled nodes.
export const PAGE_SIZE=20;
export function selectCatalogView(catalog,{q='',family='',page=0}={}){
 const query=q.trim().toLocaleLowerCase();
 const openings=catalog.lines.filter(l=>l.kind==='opening');
 const families=[...new Set(openings.map(l=>l.name.split(':')[0]))].sort();
 const matches=catalog.lines.filter(l=>(!family||l.name.split(':')[0]===family)&&(!query||`${l.name} ${l.eco??''}`.toLocaleLowerCase().includes(query)));
 const hasOverview=!query&&!family;
 const pages=Math.max(1,Math.ceil(matches.length/PAGE_SIZE)+(hasOverview?1:0));
 const selectedPage=Math.min(Math.max(0,page),pages-1);
 // Start with representative short openings plus the gold landmarks, not twenty A00 variants.
 const overview=!query&&!family&&selectedPage===0;
 const featuredNames=['Italian Game','Ruy Lopez','Sicilian Defense','Sicilian Defense: Najdorf Variation','French Defense','Caro-Kann Defense',"Queen's Gambit",'English Opening','Réti Opening','London System',"King's Indian Defense",'Nimzo-Indian Defense'];
 const supplements=catalog.lines.filter(l=>l.kind!=='opening');
 const featured=featuredNames.map(name=>openings.find(l=>l.name===name)).filter(Boolean);
 const overviewLines=[...supplements,...featured,...openings.filter(l=>!l.name.includes(':')).sort((a,b)=>a.pgn.length-b.pgn.length)];
 const lines=overview?[...new Map(overviewLines.map(l=>[l.id,l])).values()].slice(0,PAGE_SIZE):matches.slice((selectedPage-(hasOverview?1:0))*PAGE_SIZE,(selectedPage-(hasOverview?1:0)+1)*PAGE_SIZE);
 return {lines,coverage:{totalLines:catalog.lines.length,namedLines:openings.length,matchedLines:matches.length,page:selectedPage,pages,pageSize:PAGE_SIZE,overview,families}};
}
