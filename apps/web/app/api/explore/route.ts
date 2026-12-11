import {openingData} from '../../lib/opening-store';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export async function GET(request:Request){
 const params=new URL(request.url).searchParams,q=params.get('q')||'',family=params.get('family')||'',raw=params.get('page')||'0';
 if(q.length>120||family.length>160||!/^\d{1,6}$/.test(raw))return Response.json({detail:'Invalid search or page.'},{status:400});
 try{return Response.json(await openingData({q,family,page:Number(raw)}),{headers:{'Cache-Control':'no-store'}});}
 catch{return Response.json({detail:'The opening graph is unavailable. Check the configured database and import its opening catalog.'},{status:503});}
}
