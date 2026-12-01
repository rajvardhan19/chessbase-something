# Source and dependency license register

Checked: 2026-11-30, America/New_York. This is an engineering inventory of primary-source terms, not a completed release compliance review. Upstream branch licenses below must also be checked against each installed, pinned version and its bundled dependencies before distribution. No project-wide license is assigned by this document.

## Initial build scope

Use project-authored synthetic games and fictional player relationships for the first deterministic fixture. Label them as synthetic in the data and UI. No external game database, player biography, photo, piece artwork, or video recording is incorporated by this review.

The initial implementation can use the permissive dependencies below while retaining their notices. GPL/LGPL components and external data integrations have explicit review states; reading their terms does not install them or authorize a new distribution model.

## Software

| Component | Verified upstream license | Engineering consequence and status | Primary source read |
| --- | --- | --- | --- |
| Next.js | MIT | Suitable for initial app; preserve copyright and permission notices. | [License](https://raw.githubusercontent.com/vercel/next.js/canary/license.md) |
| React | MIT | Suitable for initial app; retain notices. | [License](https://raw.githubusercontent.com/facebook/react/main/LICENSE) |
| TypeScript | Apache-2.0 | Suitable for build tooling; retain license and applicable notices, identify modified upstream files. | [License](https://raw.githubusercontent.com/microsoft/TypeScript/main/LICENSE.txt) |
| Playwright (`@playwright/test`, `playwright`, `playwright-core` 1.65.1) | Apache-2.0 (verified in installed package LICENSE files) | Development-only e2e test runner; not shipped with the app. Browser binaries it downloads carry their own licenses. | Installed `node_modules/@playwright/test/LICENSE` |
| chess.js | BSD-2-Clause | Suitable for rules and authored fixture generation; source and binary distributions retain required notices/disclaimer. This does not license unrelated board artwork. | [License](https://raw.githubusercontent.com/jhlywa/chess.js/master/LICENSE) |
| FastAPI | MIT | Suitable for initial API; retain notices. | [License](https://raw.githubusercontent.com/fastapi/fastapi/master/LICENSE) |
| Uvicorn | BSD-3-Clause | Suitable for local API server; retain notices and do not imply upstream endorsement. | [License](https://raw.githubusercontent.com/encode/uvicorn/master/LICENSE.md) |
| PostgreSQL | PostgreSQL License | Suitable for intended operational database; preserve required license notices. | [License](https://www.postgresql.org/about/licence/) |
| neo4j-driver (JavaScript) 6.3.2 | Apache-2.0 (npm metadata; dependencies rxjs Apache-2.0, buffer/base64-js/string_decoder MIT, tslib 0BSD) | Used by the M0 storage spike from Node. Chosen over the Python driver for the spike so ingestion stays on chess.js and avoids the python-chess GPL decision. | npm registry metadata, installed package.json |
| pg (node-postgres) 8.23.1 | MIT (with pg-pool, pg-protocol, pg-types, pgpass MIT) | Used by the M0 storage spike. Avoids the Psycopg LGPL decision for now. | npm registry metadata, installed package.json |
| pg8000 1.31.7 (Python), with scramp 1.5.0, asn1crypto 1.5.1, python-dateutil 4.0.0, tzdata 2026.6 | pg8000 BSD-3-Clause; scramp MIT-0; asn1crypto MIT; python-dateutil BSD-3-Clause; tzdata Apache-2.0 (PyPI metadata and installed distribution metadata) | API connection to PostgreSQL for `HISTORY_BACKEND=postgres` (D013). Pinned in `services/api/requirements.lock.txt`. | PyPI JSON API, installed `.dist-info` metadata |
| Neo4j Python driver | Apache-2.0 with portions under Python-2.0 | Driver is distinct from database server licensing. Preserve both applicable licenses/notices; verify the selected wheel. | [License declaration](https://raw.githubusercontent.com/neo4j/neo4j-python-driver/6.x/LICENSE.txt), [Apache text](https://raw.githubusercontent.com/neo4j/neo4j-python-driver/6.x/LICENSE.APACHE2.txt) |
| Neo4j Community server | GPLv3 | Intended standalone graph service. Record exact edition/version and deployment/distribution boundaries before including server binaries in a deliverable. Do not substitute Enterprise/Desktop terms for Community terms. | [Official open-source page](https://neo4j.com/open-source-project/), [Legal terms index](https://neo4j.com/legal-terms/) |
| Psycopg 3 | LGPLv3 license text | Deferred pending dependency decision. Distribution of combined works has notice/relinking obligations; binary extras bundle further libraries requiring inspection. LGPL is not the same as GPL. | [License](https://raw.githubusercontent.com/psycopg/psycopg/master/LICENSE.txt), [Installation and binary variants](https://www.psycopg.org/psycopg3/docs/basic/install.html) |
| python-chess | GPL-3.0-or-later | Optional, not required for the permissive fixture generator. Record intended application distribution before adopting; do not assume this is permissively licensed merely because it is a Python package. | [README license statement](https://raw.githubusercontent.com/niklasf/python-chess/master/README.rst), [License](https://raw.githubusercontent.com/niklasf/python-chess/master/LICENSE.txt) |
| Stockfish | GPLv3 | Deferred engine worker. Upstream requires corresponding source or a source pointer for the exact distributed binary, including modifications. A later service-only integration needs its own recorded boundary. | [Official licensing explanation](https://stockfishchess.org/about/) |

Lockfile scan, 2026-11-30: all runtime npm dependencies are MIT, Apache-2.0, BSD, ISC, or 0BSD except two pre-existing transitive items from Next.js. Its optional image library `sharp` installs platform `@img/sharp-libvips-*` binaries under LGPL-3.0-or-later. `caniuse-lite` data is CC-BY-4.0. The app does not currently use Next.js image optimization. Decide whether to keep `sharp` before any distribution that bundles `node_modules`; LGPL relinking/notice obligations apply as noted for Psycopg.

The Neo4j driver declaration was readable; the separate Python-license raw file returned a retrieval failure during review. Inspect the installed distribution's complete license files before packaging. This table is not an inventory of transitive dependencies; generate that inventory from lockfiles at the release gate.

## Data and services

| Source | Verified terms or limitation | Allowed implementation path now | Pending gate |
| --- | --- | --- | --- |
| Authored synthetic fixtures | Created for this repository; contain no claimed real match or real relationship | Local storage, fixture display, testing, generated position statistics; preserve synthetic labeling | Do not present fixture frequency as professional-game frequency |
| TWIC | Homepage asks online projects to contact the publisher; no clear online redistribution permission was established | Store the source URL and review status only | Obtain/record permission or other adequate basis before importing into the product, showing full games, or exporting TWIC-derived PGN |
| Lichess official broadcast exports | Specific broadcast section states CC BY-SA 4.0; this overrides treating the whole page as CC0 | Candidate historical source after attribution and ShareAlike handling is implemented | Record exact export, attribution, changes, license link, and derived-dataset treatment before use |
| Lichess live/API services | Terms permit personal/commercial services subject to applicable licenses; API documents identifying User-Agent, serial requests, and rate-limit backoff | Implement adapters against authored fixtures now | Verify selected endpoint/content terms, authentication, and attribution before live connection |
| FIDE rating downloads | Download and terms pages could not be read successfully in this review | Keep FIDE IDs nullable and identity resolution explicit | Read applicable terms and establish permitted caching/display/redistribution before bulk import |
| YouTube | IFrame API provides supported embeds; developer policies govern playback, branding, data, and commercial use | Design an embed adapter and external-link fallback | Implement compliant player behavior and review full applicable terms before enabling a real video |

Primary sources read:

- [TWIC homepage](https://theweekinchess.com/): online-project contact requirement; a free weekly download is not treated as a redistribution grant.
- [Lichess database broadcast section](https://database.lichess.org/#broadcasts): broadcast-specific CC BY-SA 4.0 declaration. The page's general CC0 statement is not the broadcast license.
- [CC BY-SA 4.0 summary](https://creativecommons.org/licenses/by-sa/4.0/): sharing/adaptation allowed with attribution, license link, change notices, ShareAlike for adaptations, and no added legal restrictions. Read the linked legal code for the release implementation.
- [Lichess Terms of Service](https://lichess.org/terms-of-service): service access and component/content-specific licensing; user content remains subject to its own rights.
- [Lichess API specification](https://raw.githubusercontent.com/lichess-org/api/master/doc/specs/lichess-api.yaml): identify the app in User-Agent, make one request at a time, and reduce request frequency after 429; generally wait at least a minute, with longer waits when needed. Endpoint-specific limits still apply.
- [YouTube developer policies](https://developers.google.com/youtube/terms/developer-policies): do not download/cache audiovisual content, obscure attribution, block player functionality/ads, or charge for viewing the embedded content. Place chess cards beside the player rather than covering its controls.
- [YouTube IFrame API reference](https://developers.google.com/youtube/iframe_api_reference): embed error codes 101/150 indicate owner-disabled embedding; 153 indicates missing client identification. Provide an external watch link and appropriate referrer behavior.

Attempted but unresolved: [FIDE downloads](https://ratings.fide.com/download.phtml), [alternate download page](https://ratings.fide.com/download_lists.phtml), and [FIDE terms route](https://www.fide.com/terms-of-service). Retrieval failures are not evidence that reuse is prohibited or permitted.

## Release checklist for each added component

Record exact package/version or source checksum, the reviewed license text, bundled assets and dependencies, notice file location, intended use, distribution status, and any unresolved restrictions. Keep source permissions attached to imported records and exports. Do not send permission-request messages on the owner's behalf without authorization.
