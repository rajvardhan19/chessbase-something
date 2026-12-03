import {createUniverse} from '../../lib/opening-universe';
export const dynamic='force-static';
export function GET(){return Response.json(createUniverse());}
