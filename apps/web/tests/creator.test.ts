import test from "node:test";
import assert from "node:assert/strict";
import type { ContextCard, Evidence } from "../../../packages/contracts";
import { createSavedCard, publishedCard, restoreCreator, savedKey, snapshotEvidence } from "../app/lib/creator.ts";

const evidence: Evidence = { id: "e1", title: "Original source", kind: "authored_fixture", source: "fixture://original", publishedAt: "2025-01-01", description: "Original evidence text", synthetic: true };
const card: ContextCard = { id: "g:8", category: "history", trigger: "transposition", triggerPly: 8, title: "A position", body: "A sourced statement", relevance: "Same position", evidenceIds: ["e1"], match: null, synthetic: true };
const timeline = { gameId: "g", ply: 8, perspective: "as_known_then" as const, asOf: "2026-01-15" };

test("saved card retains the original source and fact payload after API objects change", () => {
  const fact = structuredClone(card), record = { ...evidence };
  const saved = createSavedCard(fact, timeline, [record]);
  fact.body = "Later statement";
  record.description = "Later metadata";
  saved.body = "Creator commentary";
  assert.equal(saved.card.body, card.body);
  assert.equal(saved.evidence[0].description, evidence.description);
  assert.equal(restoreCreator({ saved: [saved], publishedKey: savedKey(saved) }).saved[0].body, "Creator commentary");
});

test("only unambiguous valid referenced evidence enters a snapshot", () => {
  assert.deepEqual(snapshotEvidence(["e1"], [evidence, { ...evidence }]), []);
  assert.deepEqual(snapshotEvidence(["e1"], [{ ...evidence, publishedAt: "2025-02-30" }]), []);
  assert.deepEqual(snapshotEvidence(["e1"], [evidence, { ...evidence, id: "other" }]), [evidence]);
  assert.deepEqual(snapshotEvidence(["e1"], undefined), []);
});

test("legacy drafts migrate without inventing source snapshots", () => {
  const saved = createSavedCard(card, timeline, [evidence]);
  const migrated = restoreCreator({ saved: [saved], publishedKey: `${saved.perspective}|${saved.asOf}|${saved.card.id}` }, true);
  assert.equal(migrated.saved[0].body, card.body);
  assert.deepEqual(migrated.saved[0].evidence, []);
  assert.equal(migrated.publishedKey, savedKey(saved));
});

test("published snapshot respects game, visible ply, perspective, and cutoff", () => {
  const saved = createSavedCard(card, timeline, [evidence]);
  const state = { saved: [saved], publishedKey: savedKey(saved) };
  assert.equal(publishedCard(state, timeline), saved);
  for (const changed of [{ ply: 7 }, { gameId: "other" }, { asOf: "2026-01-14" }, { perspective: "retrospective" as const }]) {
    assert.equal(publishedCard(state, { ...timeline, ...changed }), null);
  }
  assert.equal(restoreCreator({ saved: [saved], publishedKey: "invalid" }).publishedKey, null);
});
