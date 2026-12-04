import {chooseBotMove} from './practice-bot';
self.onmessage=(event:MessageEvent<{fen:string;level:'casual'|'thoughtful'}>)=>{try{self.postMessage({move:chooseBotMove(event.data.fen,event.data.level)});}catch{self.postMessage({error:'The practice bot could not choose a move.'});}};
