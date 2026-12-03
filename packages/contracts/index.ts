/** Replay manifest/frame v2; context and internal fixture v1. Fictional demo only. */
export type Perspective = "as_known_then" | "retrospective";
export type ViewLevel = "simple" | "standard" | "deep";
export interface Player { id: string; name: string; fideId: string | null }
/** `elapsedMs` is null when timing is unknown (historical games served from the database). `fen` may omit move counters. */
export interface Position { ply: number; san: string | null; uci: string | null; fen: string; key: string; elapsedMs: number | null }
export interface Game { id: string; eventId: string | null; title: string | null; date: string; white: Player; black: Player; result: string; positions: Position[]; timing: "synthetic" | "unknown"; synthetic: boolean; evidenceId: string }
export interface Evidence { id: string; title: string; kind: "authored_fixture"; source: string; publishedAt: string; description: string; synthetic: true }
export interface Relationship { id: string; playerIds: [string,string]; kind: string; validFrom: string; validTo: string | null; knownFrom: string; confidence: "confirmed" | "reported" | "inferred"; evidenceId: string; synthetic: true }
export interface Fixture { version: 1; event: {id: string; name: string; startDate: string; site: string; synthetic: true}; currentGameId: string; games: Game[]; evidence: Evidence[]; relationships: Relationship[]; coverage: string }
/** Public bootstrap: no raw corpus, positions, result, or evidence registry. */
export interface ReplayManifest { version: 2; currentGameId: string; event: Fixture["event"]; asOf: string; maxPly: number; initialPly: number; stepMs: number; coverage: string; game: Omit<Game, "positions" | "result" | "evidenceId"> }
/** Only positions through visiblePly are returned; result is '*' until complete. */
export interface ReplayFrame { version: 2; gameId: string; visiblePly: number; asOf: string; perspective: Perspective; complete: boolean; game: Game }
/** `firstDivergencePly` is the current-game ply whose move left the historical line; null until that move is visible. */
export interface Match { gameId: string; matchedPly: number; currentPly: number; type: "exact_position" | "transposition"; firstDivergencePly: number | null; relationshipId: string | null; evidenceIds: string[] }
/** `player_history`: a current participant played the historical game. `connection`: a documented relationship links the games' players. */
export type CardCategory = "history" | "player_history" | "connection" | "novelty";
/** `transposition`: a historical game reaches this position by another move order. `departure`: this game leaves a historical game's line. */
export type CardTrigger = "transposition" | "departure" | "novelty";
export interface ContextCard { id: string; category: CardCategory; trigger: CardTrigger; triggerPly: number; title: string; body: string; relevance: string; evidenceIds: string[]; match: Match | null; synthetic: true }
export interface MoveStat { san: string; uci: string; games: number; white: number; draws: number; black: number }
export interface ContextResponse { version: 1; gameId: string; visiblePly: number; asOf: string; perspective: Perspective; position: Position; cards: ContextCard[]; matches: Match[]; evidence: Evidence[]; nextMoves: MoveStat[]; sampleSize: number; coverage: string; playerSurprise: {status: "insufficient_history"; label: string} }
