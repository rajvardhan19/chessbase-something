// Server only: credentials and the complete catalog never enter the client bundle.
import {createDriver,OpeningStore} from '../../../../services/openings/neo4j.mjs';
import {resolve} from 'node:path';
import {snapshotId,compileCatalog} from '../../../../services/openings/model.mjs';
import {selectCatalogView} from '../../../../services/openings/catalog-view.mjs';
import {buildUniverse,LAYOUT_VERSION} from '../../../../services/openings/universe.mjs';
import complete from '../../../../data/openings/complete.json';
import starter from '../../../../data/openings/catalog.json';
const state=globalThis as typeof globalThis & {openingDriver?:ReturnType<typeof createDriver>;openingUniverse?:{key:string;payload:object}};
const relateState=globalThis as typeof globalThis & {relateOpeningStore?:{key:string;store:import('../../../../services/openings/relate-store.mjs').RelateOpeningStore}};
export async function store(){
 if(process.env.OPENING_GRAPH_BACKEND==='relate'){
  const catalog=process.env.OPENING_CATALOG_ID===starter.id?starter:complete;
  if(!process.env.RELATE_DATABASE_PATH)throw new Error('Set RELATE_DATABASE_PATH to the imported directory');
  const path=resolve(/* turbopackIgnore: true */ process.env.RELATE_DATABASE_PATH);
  const revision=snapshotId(catalog),key=path+':'+revision;
  if(relateState.relateOpeningStore?.key!==key){
   const {RelateOpeningStore}=await import('../../../../services/openings/relate-store.mjs');
   relateState.relateOpeningStore?.store.close();
   relateState.relateOpeningStore={key,store:new RelateOpeningStore(path,revision)};
  }
  return relateState.relateOpeningStore.store;
 }
 if((process.env.OPENING_GRAPH_BACKEND||'neo4j')!=='neo4j')throw new Error('Graph queries require a database backend');
 state.openingDriver??=createDriver();return new OpeningStore(state.openingDriver,process.env.NEO4J_DATABASE||'neo4j');
}
export async function openingData(options:{q?:string;family?:string;page?:number}={}){
 const catalog=process.env.OPENING_CATALOG_ID===starter.id?starter:complete;
 const {lines,coverage}=selectCatalogView(catalog,options);
 const backend=process.env.OPENING_GRAPH_BACKEND||'neo4j';
 const data=backend==='catalog'?(lines.length?compileCatalog({...catalog,lines}):{graph:{nodes:[],edges:[],games:[],maxPly:40},annotations:{},repertoireSides:{},collection:catalog.name}):(backend==='neo4j'||backend==='relate')?await (await store()).readCatalog(catalog.id,lines.map((l:{id:string})=>l.id)):null;
 if(!data)throw new Error('Invalid opening graph backend');
 const lanes=new Map(data.graph.games.map((g:{id:string},i:number)=>[g.id,i]));
 for(const node of data.graph.nodes){const lane=node.games.reduce((sum:number,id:string)=>sum+Number(lanes.get(id)??0),0)/Math.max(1,node.games.length),angle=lane/Math.max(1,lanes.size)*Math.PI*2,spread=Math.min(node.depth/5,1)*210;node.y=Math.sin(angle)*spread;node.z=Math.cos(angle)*spread;}

 return {...data,coverage,storage:'storage' in data?data.storage:{backend:'catalog',revision:'local-preview'}};
}

// Opening name -> ECO codes, from the same server-local catalog index used for search.
function ecoIndex(catalog:{lines:{kind:string;name:string;eco?:string}[]}){const eco:Record<string,string[]>={};for(const l of catalog.lines)if(l.kind==='opening'&&l.eco)(eco[l.name]??=[]).includes(l.eco)||eco[l.name].push(l.eco);return eco;}

/** Every position of the active catalog at once, laid out for the canvas universe view. Cached per revision. */
export async function openingUniverse(){
 const catalog=process.env.OPENING_CATALOG_ID===starter.id?starter:complete;
 const backend=process.env.OPENING_GRAPH_BACKEND||'neo4j';
 if(backend==='neo4j'||backend==='relate'){
  const graphStore=await store(),revision=await graphStore.activeRevision(catalog.id);
  if(state.openingUniverse?.key!==`${backend}:${process.env.RELATE_DATABASE_PATH||''}:${revision}:${LAYOUT_VERSION}`){const raw=await graphStore.universe(catalog.id);state.openingUniverse={key:`${backend}:${process.env.RELATE_DATABASE_PATH||''}:${raw.revision}:${LAYOUT_VERSION}`,payload:{...buildUniverse({...raw,eco:ecoIndex(catalog)}),storage:{backend,revision:raw.revision}}};}
  return state.openingUniverse!.payload;
 }
 if(backend==='catalog'){
  const key=`catalog:${catalog.id}:${LAYOUT_VERSION}`;
  if(state.openingUniverse?.key!==key){const data=compileCatalog(catalog);state.openingUniverse={key,payload:{...buildUniverse({revision:'local-preview',nodes:data.graph.nodes.map((n:{id:string;depth:number})=>({id:n.id,depth:n.depth})),edges:data.graph.edges.map((e:{from:string;to:string;move:string})=>({from:e.from,to:e.to,san:e.move})),annotations:data.annotations as Parameters<typeof buildUniverse>[0]['annotations'],eco:ecoIndex(catalog)}),storage:{backend:'catalog',revision:'local-preview'}}};}
  return state.openingUniverse!.payload;
 }
 throw new Error('Invalid opening graph backend');
}
