import {store} from '../../../lib/opening-store';
import {positionKey} from '../../../../../../services/openings/model.mjs';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export async function GET(request:Request){
 const query=new URL(request.url).searchParams,key=query.get('fen');
 if(!key||key.length>150)return Response.json({detail:'A valid FEN is required.'},{status:400});
 try{positionKey(key);}catch{return Response.json({detail:'Invalid FEN.'},{status:400});}
 try{return Response.json({moves:await (await store()).neighbors(key,process.env.OPENING_CATALOG_ID||'continuum-complete')});}
 catch{return Response.json({detail:'The configured opening graph is unavailable.'},{status:503});}
}
