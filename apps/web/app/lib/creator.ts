import type { ContextCard, Perspective } from "../../../../packages/contracts";

// v2: cards gained `trigger` and stable per-moment IDs; publication is keyed per perspective.
export const STORAGE_KEY = "continuum.creator.v2";
export const TIMELINE_KEY = "continuum.timeline.v1";
export interface SavedCard { card: ContextCard; title: string; body: string; gameId: string; perspective: Perspective; asOf: string }
/** `publishedKey` is a `savedKey`: the same card can be saved separately per perspective, and only the selected copy is published. */
export interface CreatorState { saved: SavedCard[]; publishedKey: string | null }
export interface TimelineState { gameId: string; ply: number; perspective: Perspective; asOf: string }
export const emptyCreator: CreatorState = { saved: [], publishedKey: null };

export const savedKey = (item: Pick<SavedCard, "card" | "perspective" | "asOf">) => `${item.perspective}|${item.asOf}|${item.card.id}`;

export function readCreator(): CreatorState {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (!value || typeof value !== "object") return emptyCreator;
    const data = value as CreatorState;
    if (!Array.isArray(data.saved) || !data.saved.every(item => item && typeof item.title === "string" && typeof item.body === "string" && typeof item.gameId === "string" && typeof item.asOf === "string" && ["as_known_then", "retrospective"].includes(item.perspective) && item.card && typeof item.card.id === "string" && Number.isInteger(item.card.triggerPly) && Array.isArray(item.card.evidenceIds))) return emptyCreator;
    const publishedKey = typeof data.publishedKey === "string" && data.saved.some(item => savedKey(item) === data.publishedKey) ? data.publishedKey : null;
    return { saved: data.saved, publishedKey };
  } catch { return emptyCreator; }
}

export function eligibleCard(item: SavedCard, timeline: TimelineState) {
  return item.gameId === timeline.gameId && item.card.triggerPly <= timeline.ply && item.perspective === timeline.perspective && item.asOf === timeline.asOf;
}

/** The overlay shows a card only when the creator selected it and the viewer's timeline has reached it. */
export function publishedCard(state: CreatorState, timeline: TimelineState): SavedCard | null {
  return state.saved.find(item => savedKey(item) === state.publishedKey && eligibleCard(item, timeline)) ?? null;
}
