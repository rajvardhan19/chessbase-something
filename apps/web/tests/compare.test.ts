// Run with `npm run test:web` (Node strips the TypeScript types; no build step).
import test from "node:test";
import assert from "node:assert/strict";
import type { Game, Match, Position } from "../../../packages/contracts";
import { divergence } from "../app/lib/compare.ts";

const line = (id: string, moves: string[]): Game => ({
  id, eventId: "e", title: id, date: "2025-01-01", result: "*", timing: "synthetic", synthetic: true, evidenceId: `e-${id}`,
  white: { id: "w", name: "W", fideId: null }, black: { id: "b", name: "B", fideId: null },
  positions: [null, ...moves].map((uci, ply): Position => ({ ply, uci, san: uci && uci.toUpperCase(), fen: `${ply}`, key: `${ply}`, elapsedMs: 0 })),
});
const match = (currentPly: number, matchedPly: number): Match => ({ gameId: "past", currentPly, matchedPly, type: "transposition", firstDivergencePly: null, relationshipId: null, evidenceIds: [] });

const current = line("now", ["a", "b", "c", "d", "x", "y"]);
const past = line("past", ["q", "r", "c", "d", "z"]);

test("nothing to compare until the current game moves past the match", () => {
  assert.deepEqual(divergence(current, 2, match(2, 2), past), { kind: "pending" });
});

test("identical continuations are reported as following", () => {
  assert.deepEqual(divergence(current, 4, match(2, 2), past), { kind: "following", moves: 2 });
});

test("first differing move is reported once visible", () => {
  assert.deepEqual(divergence(current, 6, match(2, 2), past), { kind: "diverged", currentPly: 5, historicalPly: 5, currentSan: "X", historicalSan: "Z" });
});

test("never reads a current move beyond the visible ply", () => {
  const leaky = { ...current, positions: current.positions.map((p, i) => i > 4 ? new Proxy(p, { get: () => { throw new Error(`read future ply ${i}`); } }) : p) };
  assert.deepEqual(divergence(leaky, 4, match(2, 2), past), { kind: "following", moves: 2 });
});

test("historical record ending is explicit, not a divergence", () => {
  const short = line("past", ["q", "r", "c"]);
  assert.deepEqual(divergence(current, 5, match(3, 3), short), { kind: "historical_ended", historicalPly: 3 });
});

test("different alignment between the two games is respected", () => {
  const offset = line("past", ["m", "n", "o", "p", "d", "x"]);
  assert.deepEqual(divergence(current, 5, match(4, 5), offset), { kind: "following", moves: 1 });
  assert.deepEqual(divergence(current, 6, match(4, 5), offset), { kind: "historical_ended", historicalPly: 6 });
});
