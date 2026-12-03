import type { ContextCard, Evidence, Perspective } from "../../../../packages/contracts";

// v3 stores the exact source metadata shown when a card was saved.
export const STORAGE_KEY = "continuum.creator.v3";
export const LEGACY_STORAGE_KEY = "continuum.creator.v2";
export const TIMELINE_KEY = "continuum.timeline.v1";
export interface SavedCard { card: ContextCard; title: string; body: string; gameId: string; perspective: Perspective; asOf: string; evidence: Evidence[] }
/** Publication is scoped to one game, perspective, cutoff, and moment. */
export interface CreatorState { saved: SavedCard[]; publishedKey: string | null }
export interface TimelineState { gameId: string; ply: number; perspective: Perspective; asOf: string }
export const emptyCreator: CreatorState = { saved: [], publishedKey: null };

export const savedKey = (item: Pick<SavedCard, "gameId" | "card" | "perspective" | "asOf">) => `${item.gameId}|${item.perspective}|${item.asOf}|${item.card.id}`;
const legacyKey = (item: SavedCard) => `${item.perspective}|${item.asOf}|${item.card.id}`;
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const stringList = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === "string");
const validDate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

export function isEvidence(value: unknown): value is Evidence {
  return record(value) && ["id", "title", "source", "description"].every(key => typeof value[key] === "string" && !!value[key]) && value.kind === "authored_fixture" && value.synthetic === true && validDate(value.publishedAt);
}

/** Copy only referenced, unambiguous valid records. Missing data remains missing, never fetched from a newer fixture. */
export function snapshotEvidence(ids: readonly string[], evidence: unknown): Evidence[] {
  if (!Array.isArray(evidence)) return [];
  const wanted = new Set(ids);
  const counts = new Map<string, number>();
  for (const item of evidence) if (record(item) && typeof item.id === "string") counts.set(item.id, (counts.get(item.id) ?? 0) + 1);
  return evidence.filter((item): item is Evidence => isEvidence(item) && wanted.has(item.id) && counts.get(item.id) === 1).map(item => ({ id: item.id, title: item.title, kind: item.kind, source: item.source, publishedAt: item.publishedAt, description: item.description, synthetic: true }));
}

export function createSavedCard(card: ContextCard, timeline: TimelineState, evidence: unknown): SavedCard {
  return { card: structuredClone(card), title: card.title, body: card.body, gameId: timeline.gameId, perspective: timeline.perspective, asOf: timeline.asOf, evidence: snapshotEvidence(card.evidenceIds, evidence) };
}

/** Pure restoration, also used to migrate v2 drafts without inventing their original sources. */
export function restoreCreator(value: unknown, legacy = false): CreatorState {
  if (!record(value) || !Array.isArray(value.saved)) return { saved: [], publishedKey: null };
  const saved: SavedCard[] = [];
  for (const candidate of value.saved) {
    if (!record(candidate) || typeof candidate.title !== "string" || typeof candidate.body !== "string" || typeof candidate.gameId !== "string" || !candidate.gameId || !validDate(candidate.asOf) || !["as_known_then", "retrospective"].includes(candidate.perspective as string)) continue;
    const card = candidate.card;
    if (!record(card) || typeof card.id !== "string" || !Number.isInteger(card.triggerPly) || (card.triggerPly as number) < 0 || !stringList(card.evidenceIds) || typeof card.title !== "string" || typeof card.body !== "string" || typeof card.relevance !== "string" || card.synthetic !== true || !["history", "player_history", "connection", "novelty"].includes(card.category as string) || !["transposition", "departure", "novelty"].includes(card.trigger as string)) continue;
    const item: SavedCard = { card: structuredClone(card) as unknown as ContextCard, title: candidate.title, body: candidate.body, gameId: candidate.gameId, perspective: candidate.perspective as Perspective, asOf: candidate.asOf, evidence: legacy ? [] : snapshotEvidence(card.evidenceIds, candidate.evidence) };
    if (!saved.some(existing => savedKey(existing) === savedKey(item))) saved.push(item);
  }
  const selected = typeof value.publishedKey === "string" ? saved.find(item => (legacy ? legacyKey(item) : savedKey(item)) === value.publishedKey) : undefined;
  return { saved, publishedKey: selected ? savedKey(selected) : null };
}

export function readCreator(): CreatorState {
  try {
    const current = localStorage.getItem(STORAGE_KEY);
    if (current !== null) return restoreCreator(JSON.parse(current));
    return restoreCreator(JSON.parse(localStorage.getItem(LEGACY_STORAGE_KEY) || "null"), true);
  } catch { return { saved: [], publishedKey: null }; }
}

export function eligibleCard(item: SavedCard, timeline: TimelineState) {
  return item.gameId === timeline.gameId && item.card.triggerPly <= timeline.ply && item.perspective === timeline.perspective && item.asOf === timeline.asOf;
}

/** The overlay shows a card only when the creator selected it and the viewer's timeline has reached it. */
export function publishedCard(state: CreatorState, timeline: TimelineState): SavedCard | null {
  return state.saved.find(item => savedKey(item) === state.publishedKey && eligibleCard(item, timeline)) ?? null;
}
