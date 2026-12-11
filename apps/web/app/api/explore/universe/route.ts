import {openingUniverse} from '../../../lib/opening-store';
export const dynamic='force-dynamic';
export const runtime='nodejs';
// Whole-catalog layout for the universe view. Same backend rules as /api/explore: a failed
// database read is an explicit 503, never a silent switch to the bundled catalog.
export async function GET(){
 try{return Response.json(await openingUniverse(),{headers:{'Cache-Control':'no-store'}});}
 catch(error){console.error('Opening universe unavailable:',error instanceof Error?error.message:error);return Response.json({detail:'The opening graph is unavailable. Check the configured database and import its opening catalog.'},{status:503});}
}
