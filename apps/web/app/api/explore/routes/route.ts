import {store} from '../../../lib/opening-store';
import {positionKey} from '../../../../../../services/openings/model.mjs';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export async function GET(request:Request){
 const fen=new URL(request.url).searchParams.get('fen');
 if(!fen||fen.length>150)return Response.json({detail:'A valid FEN is required.'},{status:400});
 try{positionKey(fen);}catch{return Response.json({detail:'Invalid FEN.'},{status:400});}
 if(process.env.OPENING_GRAPH_BACKEND!=='relate')return Response.json({detail:'Verified route comparison requires the Relate backend.'},{status:503});
 try{const graph=await store();if(!('routesTo' in graph))throw new Error('Unsupported backend');return Response.json(await graph.routesTo(fen,process.env.OPENING_CATALOG_ID||'continuum-complete'),{headers:{'Cache-Control':'no-store'}});}
 catch{return Response.json({detail:'Verified routes are unavailable. Check the Relate store.'},{status:503});}
}
