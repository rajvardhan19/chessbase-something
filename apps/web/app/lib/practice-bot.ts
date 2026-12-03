import {Chess,type Move} from 'chess.js';
const values:Record<string,number>={p:100,n:320,b:335,r:500,q:900,k:0};
function evaluate(chess:Chess){let total=0;for(const row of chess.board())for(const p of row){if(!p)continue;const file=p.square.charCodeAt(0)-97,rank=Number(p.square[1])-1;const center=(3.5-Math.abs(file-3.5))+(3.5-Math.abs(rank-3.5));const bonus=p.type==='p'?(p.color==='w'?rank:7-rank)*6:p.type==='n'||p.type==='b'?center*8:0;total+=(p.color===chess.turn()?1:-1)*(values[p.type]+bonus);}return total;}
const order=(a:Move,b:Move)=>(values[b.captured??'k']*10-values[b.piece]+(b.promotion?800:0))-(values[a.captured??'k']*10-values[a.piece]+(a.promotion?800:0));
/** Small local practice opponent, not an Elo-rated engine. Strict work budget keeps it responsive. */
export function chooseBotMove(fen:string,level:'casual'|'thoughtful'='casual',budgetMs=400){const chess=new Chess(fen);if(chess.isGameOver())return null;const root=chess.moves({verbose:true}).sort(order);if(!root.length)return null;let best=root[0].san;const deadline=Date.now()+budgetMs;let visited=0;
 function search(depth:number,alpha:number,beta:number):number{if(++visited>18000||Date.now()>deadline)throw new Error('budget');if(chess.isCheckmate())return -100000-depth;if(chess.isDraw())return 0;if(!depth)return evaluate(chess);let score=-Infinity;for(const move of chess.moves({verbose:true}).sort(order)){chess.move(move);let result:number;try{result=-search(depth-1,-beta,-alpha);}finally{chess.undo();}score=Math.max(score,result);alpha=Math.max(alpha,result);if(alpha>=beta)break;}return score;}
 for(let depth=1;depth<=(level==='thoughtful'?3:1);depth++){let candidate=best,score=-Infinity;try{for(const move of root){chess.move(move);let result:number;try{result=-search(depth-1,-Infinity,Infinity);}finally{chess.undo();}if(result>score){score=result;candidate=move.san;}}best=candidate;}catch{break;}}
 return best;
}
