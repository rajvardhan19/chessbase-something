# Initial source review

Checked 2026-11-30. This review supports M0 task P01 and the initial synthetic demonstration; it does not mark the full M0 gate complete.

## Recommended initial decision

Build the fixture demonstration with authored games and fictional players. Generate and validate moves with chess.js, whose BSD-2-Clause license is recorded in [the license register](LICENSES.md). Keep the fixture corpus clearly distinct from future professional-game imports. This allows correctness work to proceed without inventing historical facts or relying on unresolved permissions.

## Findings that affect the implementation

1. **TWIC needs a source decision.** Its [homepage](https://theweekinchess.com/) expressly requests contact for online projects. Do not silently use its free downloads as a product database. No contact has been made and no bulk file has been downloaded.
2. **Lichess offers a viable historical source with specific obligations.** The [official broadcast exports](https://database.lichess.org/#broadcasts) are CC BY-SA 4.0, not the general CC0 license shown elsewhere on the database site. Before ingesting them, define attribution, export notices, and the treatment of adapted datasets. This is a candidate source, not a source already integrated.
3. **FIDE reuse remains unresolved.** The attempted download/terms pages were unavailable to the review tool. Preserve nullable FIDE IDs and source-qualified identities; do not guess or prevent fixture development while waiting for a later data-source decision.
4. **The proposed Python chess package is GPL.** Using chess.js for fixture generation avoids settling the application's eventual GPL distribution posture during the first spike. Production ingestion architecture remains an explicit later decision, not a hidden rewrite of the plan.
5. **Database server and driver licenses differ.** Neo4j Community is GPLv3; its Python driver declares Apache-2.0 and Python-2.0 portions. PostgreSQL is permissively licensed; Psycopg 3 is LGPLv3. Keep server, driver, and bundled-binary decisions separate.
6. **Video is embed-only.** YouTube integration should preserve the player and branding, handle disabled embeds, and never download or restream recordings. Delay the board and its related UI; do not modify video content to implement delay.

## Follow-up tasks

| Task | Owner | Completion evidence |
| --- | --- | --- |
| Pin and inspect actually installed dependencies | Integrator | Lockfiles plus installed license/notice inventory |
| Decide whether to adopt official Lichess broadcast archives | Product owner and integrator | Recorded source choice and implemented attribution/export policy |
| Resolve TWIC online-project permission if still wanted | Product owner | Written permission or documented adequate basis |
| Read applicable FIDE download terms | Data agent | Exact terms URL and approved field/use scope |
| Decide GPL/LGPL deployment and distribution boundaries | Integrator with owner for material commitments | Decision record for each selected component |
| Verify live endpoint behavior and rate limits | Backend agent | Endpoint contract, retry tests, explicit identifying User-Agent |
| Review YouTube integration before enabling it | Frontend/integrator | Player compliance checks and disabled-embed fallback test |

P01 is complete as an initial inventory with explicitly unresolved sources. No conclusion here establishes professional corpus coverage, operational performance, exact historical knowledge reconstruction, or live-feed correctness.
