/** Record-based editorial chapters. Prefix guards withdraw a chapter if the source changes. */
export const featuredRound = 'OZYNuhhF';
const line = 'e4 e6 d4 d5 exd5 exd5 Nf3 Nc6 Nc3 Nge7 h3 Ng6 a3 Bf5 Bd3 Qd7 Qe2+ Be7 Be3 O-O-O O-O-O h5 Bxf5 Qxf5 Qd3 Qd7 Kb1 h4 Rde1 Bf6 Nh2 Nf8 Ng4 Be7 f4 f5 Ne5 Nxe5 fxe5 g6 Ne2 Qc6 Reg1 Qc4 Qxc4 dxc4 g4 hxg3'.split(' ');
const chapters = [
  {ply:8, label:'Where the lines diverge', title:'The lines diverge at Black’s fourth move.', body:'Both games reach the identical position after 1.e4 e6 2.d4 d5 3.exd5 exd5 4.Nf3. They then diverge: this game continues 4…Nc6, while Gukesh–Ding, Game 5 of 2024, continued 4…Nf6. The two boards shown are different positions.', takeaway:'The shared position is before Black’s fourth move, not after it. A common opening family does not establish the same continuation, a transposition, shared preparation, or a novelty.', squares:['b8','c6'], historicalId:'57VhOk8z', historicalPly:8},
  {ply:21, label:'Kings on the same wing', title:'Both kings choose the queenside.', body:'Black castled queenside on move 10; White follows on move 11. Both kings now sit on c-files, with the castling rooks on d-files.', takeaway:'Look at c1 and c8 for the kings, and d1 and d8 for the rooks. Castling moves two pieces in one turn.', squares:['c1','d1','c8','d8']},
  {ply:46, label:'Queens leave the board', title:'A queen exchange changes the material.', body:'White plays 23.Qxc4 and Black replies 23…dxc4. Both queens are now gone, and Black’s pawn from d5 has arrived on c4.', takeaway:'Compare the position before and after the exchange. The remaining pieces must play without queen support; this alone does not tell us who is better.', squares:['c4','d5']},
  {ply:48, label:'The unusual capture', title:'The pawn that captures an empty square.', body:'White’s g-pawn has just advanced from g2 to g4. Black’s h4-pawn replies 24…hxg3 en passant: it lands on g3 and removes the white pawn from g4.', takeaway:'En passant is available only immediately after the opposing pawn’s two-square advance. Watch g4 empty while the black pawn appears on g3.', squares:['h4','g4','g3']},
];
export function storyChapters(round: {id:string;positions:{san:string|null}[]}) {
  if(round.id!==featuredRound)return [];
  return chapters.filter(c=>round.positions.length>c.ply && line.slice(0,c.ply).every((san,i)=>round.positions[i+1]?.san===san));
}
