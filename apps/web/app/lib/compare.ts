import type { Game, Match } from "../../../../packages/contracts";

export type Divergence =
  | { kind: "pending" }
  | { kind: "following"; moves: number }
  | { kind: "diverged"; currentPly: number; historicalPly: number; currentSan: string; historicalSan: string }
  | { kind: "historical_ended"; historicalPly: number };

/**
 * Compare the current game's continuation after a matched position with the historical game's.
 * Only current-game plies up to `visiblePly` are read, so the result never reveals a future move.
 */
export function divergence(current: Game, visiblePly: number, match: Match, historical: Game): Divergence {
  let step = 1;
  for (; match.currentPly + step <= visiblePly; step++) {
    const played = current.positions[match.currentPly + step];
    const earlier = historical.positions[match.matchedPly + step];
    if (!played) break;
    if (!earlier) return { kind: "historical_ended", historicalPly: match.matchedPly + step - 1 };
    if (played.uci !== earlier.uci) {
      return { kind: "diverged", currentPly: played.ply, historicalPly: earlier.ply, currentSan: played.san ?? "", historicalSan: earlier.san ?? "" };
    }
  }
  return step === 1 ? { kind: "pending" } : { kind: "following", moves: step - 1 };
}

export const moveLabel = (ply: number) => ply ? `${Math.ceil(ply / 2)}${ply % 2 ? "." : "…"}` : "Start";
