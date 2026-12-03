"use client";

const symbols: Record<string, string> = { K: "♚", Q: "♛", R: "♜", B: "♝", N: "♞", P: "♟", k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
const names: Record<string, string> = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };

export function Board({ fen, lastMove, small = false, flipped = false, highlights = [] }: { fen: string; lastMove?: string | null; small?: boolean; flipped?: boolean; highlights?: string[] }) {
  const squares = fen.split(" ")[0].split("/").flatMap(row => [...row].flatMap(c => /\d/.test(c) ? Array(Number(c)).fill("") as string[] : [c]));
  const indexed = squares.map((piece, index) => ({ piece, index }));
  if (flipped) indexed.reverse();
  return <div className={`chessboard ${small ? "small-board" : ""}`} role="img" aria-label={`Chess position. ${fen.split(" ")[1] === "w" ? "White" : "Black"} to move. FEN: ${fen}`}>
    {indexed.map(({ piece, index }, displayIndex) => {
      const file = String.fromCharCode(97 + index % 8);
      const rank = 8 - Math.floor(index / 8);
      const coordinate = `${file}${rank}`;
      const isWhite = piece && piece === piece.toUpperCase();
      const highlighted = lastMove?.slice(0, 2) === coordinate || lastMove?.slice(2, 4) === coordinate;
      return <div key={coordinate} className={`square ${(Math.floor(index / 8) + index % 8) % 2 ? "dark-square" : "light-square"} ${highlighted ? "last-move" : ""} ${highlights.includes(coordinate) ? "story-square" : ""}`} title={`${coordinate}${piece ? `: ${isWhite ? "white" : "black"} ${names[piece.toLowerCase()]}` : ""}`}>
        {displayIndex % 8 === 0 && <span className="rank-label">{rank}</span>}
        {displayIndex >= 56 && <span className="file-label">{file}</span>}
        {piece && <span className={`piece ${isWhite ? "white-piece" : "black-piece"}`} aria-hidden="true">{symbols[piece]}</span>}
      </div>;
    })}
  </div>;
}
