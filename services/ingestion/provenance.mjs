// Provenance is imported independently from game projections. A publication-date
// change for an already imported game requires a future atomic aggregate rebuild.
const requiredText = (value, field) => {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`Required provenance metadata: ${field}`);
};

export function validateProvenance(sources, evidence) {
  if (!Array.isArray(sources) || !Array.isArray(evidence)) throw new Error('Provenance sources and evidence must be arrays');
  for (const [name, records, fields] of [
    ['source', sources, ['id', 'title', 'uri', 'license']],
    ['evidence', evidence, ['id', 'sourceId', 'title', 'kind', 'source', 'publishedAt', 'description']],
  ]) {
    const ids = new Set();
    for (const record of records) {
      if (!record || typeof record !== 'object') throw new Error(`Invalid ${name} record`);
      for (const field of fields) requiredText(record[field], `${name}.${field}`);
      if (ids.has(record.id)) throw new Error(`Duplicate ${name} ID: ${record.id}`);
      ids.add(record.id);
      if (typeof record.synthetic !== 'boolean') throw new Error(`Required provenance metadata: ${name}.synthetic`);
      if (name === 'evidence') {
        const day = record.publishedAt;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day.startsWith('0000-') || !Number.isFinite(Date.parse(`${day}T00:00:00Z`)) || new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) !== day) {
          throw new Error(`Invalid evidence publication date: ${day}`);
        }
      }
    }
  }
}

export function fixtureProvenance(fixture) {
  if (!Array.isArray(fixture?.evidence)) throw new Error('Fixture evidence must be an array');
  const sources = [{
    id: 'authored-fixture', title: 'Project-authored synthetic chess fixture',
    uri: 'data/fixtures/source.json', license: 'project-authored; no public license assigned', synthetic: true,
  }];
  const evidence = fixture.evidence.map(item => ({ ...item, sourceId: 'authored-fixture' }));
  validateProvenance(sources, evidence);
  if (evidence.some(item => !item.synthetic || item.kind !== 'authored_fixture')) throw new Error('Fixture provenance must be authored synthetic evidence');
  return { sources, evidence };
}
