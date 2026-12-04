// Server only: credentials and the complete catalog never enter the client bundle.
import {createDriver,OpeningStore} from '../../../../services/openings/neo4j.mjs';
import {compileCatalog} from '../../../../services/openings/model.mjs';
import {selectCatalogView} from '../../../../services/openings/catalog-view.mjs';
import complete from '../../../../data/openings/complete.json';
import starter from '../../../../data/openings/catalog.json';
const state=globalThis as typeof globalThis & {openingDriver?:ReturnType<typeof createDriver>};
export function store(){state.openingDriver??=createDriver();return new OpeningStore(state.openingDriver,process.env.NEO4J_DATABASE||'neo4j');}
export async function openingData(options:{q?:string;family?:string;page?:number}={}){
 const catalog=process.env.OPENING_CATALOG_ID===starter.id?starter:complete;
 const {lines,coverage}=selectCatalogView(catalog,options);
 const backend=process.env.OPENING_GRAPH_BACKEND||'neo4j';
 const data=backend==='catalog'?(lines.length?compileCatalog({...catalog,lines}):{graph:{nodes:[],edges:[],games:[],maxPly:40},annotations:{},repertoireSides:{},collection:catalog.name}):backend==='neo4j'?await store().readCatalog(catalog.id,lines.map((l:{id:string})=>l.id)):null;
 if(!data)throw new Error('Invalid opening graph backend');
 const lanes=new Map(data.graph.games.map((g:{id:string},i:number)=>[g.id,i]));
 for(const node of data.graph.nodes){const lane=node.games.reduce((sum:number,id:string)=>sum+Number(lanes.get(id)??0),0)/Math.max(1,node.games.length),angle=lane/Math.max(1,lanes.size)*Math.PI*2,spread=Math.min(node.depth/5,1)*210;node.y=Math.sin(angle)*spread;node.z=Math.cos(angle)*spread;}

 return {...data,coverage,storage:'storage' in data?data.storage:{backend:'catalog',revision:'local-preview'}};
}
