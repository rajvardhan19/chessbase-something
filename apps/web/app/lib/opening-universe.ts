import {Chess} from 'chess.js';
import catalog from './data/opening-lines.json' with {type:'json'};
import {buildConnectionGraph,positionIdentity} from './connection-graph.ts';
import type {ChampionshipRound} from './championship';
export interface HistoricStory {id:string;title:string;players:string;year:string;place:string;description:string;source:string;ply:number;positions:ChampionshipRound['positions']}
export function replayLine(line:string){const chess=new Chess();const positions:ChampionshipRound['positions']=[{ply:0,san:null,uci:null,fen:chess.fen()}];for(const san of line.replace(/\d+\.(\.\.)?/g,'').trim().split(/\s+/)){const move=chess.move(san);positions.push({ply:positions.length,san:move.san,uci:move.from+move.to+(move.promotion??''),fen:chess.fen()});}return positions;}
const historical=[
 {id:'opera-1858',title:'The Opera Game',players:'Paul Morphy vs Duke of Brunswick & Count Isouard',year:'1858',place:'Paris',description:'A famous consultation game played at a Paris opera house. Take Morphy’s side just before White’s tenth move, and explore how development can become an attack.',source:'https://en.wikipedia.org/wiki/Opera_Game',ply:18,line:'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#'},
 {id:'evergreen-1852',title:'The Evergreen Game',players:'Adolf Anderssen vs Jean Dufresne',year:'1852',place:'Traditionally placed in Berlin',description:'An Evans Gambit remembered for its attacking combination. Explore the position before White’s nineteenth move. Historical fame is not a claim that every move was objectively best.',source:'https://en.wikipedia.org/wiki/Evergreen_Game',ply:36,line:'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O d3 Qb3 Qf6 e5 Qg6 Re1 Nge7 Ba3 b5 Qxb5 Rb8 Qa4 Bb6 Nbd2 Bb7 Ne4 Qf5 Bxd3 Qh5 Nf6+ gxf6 exf6 Rg8 Rad1 Qxf3 Rxe7+ Nxe7 Qxd7+ Kxd7 Bf5+ Ke8 Bd7+ Kf8 Bxe7#'},
];
export function createUniverse(){
 const repertoireSides:Record<string,'white'|'black'>={};
 const annotations:Record<string,{names:string[];stories:HistoricStory[]}>= {};
 const annotate=(fen:string)=>annotations[positionIdentity(fen)]??(annotations[positionIdentity(fen)]={names:[],stories:[]});
 const record=(id:string,name:string,positions:ChampionshipRound['positions'],source:string):ChampionshipRound=>({id,name,positions,source,scheduledAt:null,reportedDate:'',observedAt:'',issues:[],white:{name:'Illustrative opening line',fideId:''},black:{name:'Not a played game',fideId:''},finished:false,result:'*',attribution:{name:'Lichess opening catalog',url:source,license:'https://creativecommons.org/publicdomain/zero/1.0/',changes:'Selected opening lines, legally replayed and merged by position.'}});
 const records=catalog.lines.map((line,i)=>{repertoireSides['opening-'+i]=line.repertoireSide as 'white'|'black';const positions=replayLine(line.pgn);annotate(positions.at(-1)!.fen).names.push(line.name);return record('opening-'+i,line.name,positions,line.source);});
 // Explicit legal route examples. These are not attributed to real players or games.
 const examples=[
  ['Queen’s Gambit route A','d4 d5 c4 e6 Nf3 Nf6'],['Queen’s Gambit route B','Nf3 d5 d4 Nf6 c4 e6'],
  ['Four Knights route A','e4 e5 Nf3 Nc6 Nc3 Nf6'],['Four Knights route B','e4 e5 Nc3 Nc6 Nf3 Nf6'],
  ['English to queen’s-pawn route','c4 e6 Nc3 d5 d4 Nf6'],['Queen’s-pawn to English position','d4 d5 c4 e6 Nc3 Nf6'],
 ];
 for(const [name,line] of examples)records.push(record('route-'+records.length,name,replayLine(line),'https://github.com/lichess-org/chess-openings'));
 for(const h of historical){const positions=replayLine(h.line);const story:HistoricStory={id:h.id,title:h.title,players:h.players,year:h.year,place:h.place,description:h.description,source:h.source,ply:h.ply,positions};annotate(positions[h.ply].fen).stories.push(story);const r=record(h.id,h.title,positions.slice(0,h.ply+1),h.source);r.white.name=h.players.split(' vs ')[0];r.black.name=h.players.split(' vs ')[1];r.reportedDate=h.year;r.attribution={name:'Historical game score',url:h.source,license:h.source,changes:'Published move score replayed with chess.js; independently written summary.'};records.push(r);}
 const graph=buildConnectionGraph(records,40);
 // Keep the navigable space bounded even for longer historical branches.
 for(const n of graph.nodes)n.x=(Math.sqrt(n.depth/40)-.5)*720;
 return {graph,annotations,repertoireSides,collection:'Opening lines & historic landmarks',players:[],encounters:[]};
}
export type OpeningUniverse=ReturnType<typeof createUniverse>;
