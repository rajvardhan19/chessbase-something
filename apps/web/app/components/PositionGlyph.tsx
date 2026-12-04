const symbols:Record<string,string>={k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'};
/** An actual board from this node's FEN, never a decorative chess position. */
export function PositionGlyph({fen,size,gold}:{fen:string;size:number;gold:boolean}){
 const squares=fen.split(' ')[0].split('/').flatMap(row=>[...row].flatMap(c=>/\d/.test(c)?Array(Number(c)).fill(''):[c]));const cell=size/8;
 return <g className="position-glyph" pointerEvents="none" aria-hidden="true" transform={`translate(${-size/2},${-size/2})`}>
  <rect x="-3" y="-3" width={size+6} height={size+6} rx="2" fill="#0c141d" stroke={gold?'#e1bd76':'#89989e'} strokeWidth=".8"/>
  {squares.map((piece,i)=><g key={i}><rect x={(i%8)*cell} y={Math.floor(i/8)*cell} width={cell} height={cell} fill={(Math.floor(i/8)+i%8)%2?'#344550':'#a5a89e'}/>{piece&&<text x={(i%8+.5)*cell} y={(Math.floor(i/8)+.81)*cell} textAnchor="middle" fontSize={cell*.95} fontFamily="Arial Unicode MS, Apple Symbols, serif" fill={piece===piece.toUpperCase()?'#fff9e9':'#111a21'} stroke={piece===piece.toUpperCase()?'#263139':'none'} strokeWidth=".12">{symbols[piece.toLowerCase()]}</text>}</g>)}
 </g>;
}
