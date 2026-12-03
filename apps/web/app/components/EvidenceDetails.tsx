import type { Evidence } from "../../../../packages/contracts";

export function EvidenceDetails({ ids, evidence, saved = false }: { ids: string[]; evidence: Evidence[]; saved?: boolean }) {
  return <details className="evidence"><summary>View evidence <span>{ids.length}</span></summary><div>{saved && <p className="evidence-snapshot-note">Saved source snapshot. Later source updates do not change this card.</p>}{ids.map(id => {
    const item = evidence.find(e => e.id === id);
    return item ? <div className="evidence-item" key={id}><strong>{item.title}</strong><p>{item.description}</p><small>Authored fiction · Published {item.publishedAt}</small><code>{item.source}</code></div> : <p key={id}>Evidence metadata unavailable for {id}.{saved ? " This draft has no valid saved snapshot for this reference; it has not been replaced with newer source data." : " No source details were returned for this reference."}</p>;
  })}</div></details>;
}
