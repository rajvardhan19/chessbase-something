"use client";

import { useEffect, useState } from "react";
import { EvidenceDetails } from "../components/EvidenceDetails";
import { publishedCard, readCreator, TIMELINE_KEY, type SavedCard, type TimelineState } from "../lib/creator";

export default function Overlay() {
  const [card, setCard] = useState<SavedCard | null>(null);
  useEffect(() => {
    function update() {
      try {
        const timeline = JSON.parse(localStorage.getItem(TIMELINE_KEY) || "null") as TimelineState | null;
        if (!timeline || !Number.isInteger(timeline.ply) || !timeline.gameId) { setCard(null); return; }
        setCard(publishedCard(readCreator(), timeline));
      } catch { setCard(null); }
    }
    update();
    window.addEventListener("storage", update);
    return () => window.removeEventListener("storage", update);
  }, []);
  return <main className="standalone-overlay"><div className="overlay-description"><span className="brand">continuum</span><span>Local overlay preview · Keep the replay desk open in this browser.</span></div>{card ? <article className="overlay-card"><span className="eyebrow">CONTINUUM · CREATOR COMMENTARY</span><h1>{card.title}</h1><p>{card.body}</p><small>Fictional demonstration · {card.card.evidenceIds.length} evidence records · Games before {card.asOf}</small><EvidenceDetails ids={card.card.evidenceIds} evidence={card.evidence} saved /></article> : <div className="overlay-waiting"><h1>Your overlay is clear.</h1><p>Select a card in the creator desk. Future cards are hidden when you rewind the replay.</p><a href="/">Open replay desk</a></div>}</main>;
}
