# Windows65 site-accent release notes and new frozen review chain

The Windows65 release-note template now describes the actual active-tab site color, with the previous neutral fade retained as fallback. Exactly `changes[3]` changed; the other 11 notes and every other pin field are unchanged. The note is backed by Windows24/Mac49 shared `desktop/mouse/tab-accent.js` blob `26bb1146d3243fffdc4137828662f9044463bb9f` and `.css` blob `641985ca9bd961faff6c0a394d33e4b857481420`: eligible active tabs select theme color, then favicon palette, with contrasting text/buttons; the CSS explicitly covers both Darwin and Windows.

The source reviewer copies notes from its frozen publisher template. It does not import newer Mac notes. Publication review requires the activated pin to equal the independently accepted pin. Therefore this correction uses new immutable preparation revisions, preserving the original strict checks.

## New authorities for subsequent activation

| Stage | Immutable commit | Separate inactive preparation branch |
| --- | --- | --- |
| P: publisher template | `7797a1eefdf693ff06edc2ff018c7efc873eb3c5` | `fix/mouse65-windows-site-accent-publisher-20261210` |
| R: source review | `1330c9e882a566a165348a75bb90c9aab1ca7ce7` | `fix/mouse65-windows-site-accent-source-review-20261210` |
| Q: publication review | `0128e38490cedac9c48f3379f035b4a77dd0e5c0` | `fix/mouse65-windows-site-accent-publication-review-20261210` |
| T: final audit | `21c3f0fb04983574ed540259545ac7d9178c8bce` | `fix/mouse65-windows-site-accent-final-audit-20261210` |

Repository: [jeep-jim/OSMINOG-Releases](https://github.com/jeep-jim/OSMINOG-Releases). Parentage is old T4 `98a35bc900708e041860475a60822389dc2b5028` -> new P -> R -> Q -> T. The old P08109/Rb7c88/Q688fc/T98 chain remains historical and must not be selected for this corrected-note activation. The new preparation refs do not themselves activate a publisher or accept a source.

P changes one JSON string. R updates only the P reference, the derived source-helper hash and corresponding strict test expectation. Q updates P/R references and derived helper/workflow/wrapper hashes. T updates the final authority/hash bindings, corresponding test expectation/documentation, and a freshly executed controlled-test receipt. Publisher implementation, publisher workflow, site helper, source/native readers, predicates, protected-feed guards and acceptance semantics remain unchanged. Product source and native runs were not changed for this text correction.

Independent peer/root review covered the exact changed blobs and parent chain. Existing portable controls passed: R 4/4, combined R/Q 10/10, final assembler 92/92. The last receipt records Node v24.22.3 and exact file inputs. These are synthetic implementation controls, not native or publication acceptance.

## Activation order and unchanged prerequisites

1. Finish the final Mac65 source and publisher first. Require whole successful runs and original verified archives, final release/tag/feed/package and public-site bytes, including owner continuity, actual64 update and signed-in64/v1-vault migration. Fill the existing Mac prerequisite with that real `macosPublished` anchor and current protected-feed blobs.
2. Select a whole-success Windows65 source containing the final published Mac source as an ancestor. Require all 4 source jobs and all 5 original source archives: candidate, primary Windows, modern Windows, renderer and public readiness. A later final Mac source may require a Windows successor for ancestry; the note-only change does not require a product rebuild on its own.
3. Activate source-review code from new R on `mouse/review65-windows-source`, filling only the existing source/run/attempt spec and Mac prerequisite. It must use frozen P above. The repository publisher template stays `NOT_READY`; only actual whole-success source review may emit `accepted-pin.json` and its bound originals.
4. Activate the publisher on `mouse/publish65-windows-session` with unchanged new-P publisher bytes and exactly that accepted pin. Require fresh Windows installation of the same EXE, all native/profile/update/owner/migration gates, protected channels, whole publisher success and public package verification. Do not edit accepted notes after source review.
5. Activate new-Q review code on `mouse/review65-windows-publication` with the actual source-review/publisher run and artifact identities. Keep its exact P/R and helper/workflow hashes. After whole-success independent publication review, use new T to assemble original bound evidence and separate anonymous GitHub/website full-stream receipts. No synthetic receipt or partial run can become final acceptance.

Before any activation, re-read current refs, source ancestry and live API state; preserve concurrent work with the existing compare-and-swap procedure. The CI source/publisher and final-audit physical-device/full-acceptance flags remain false; separate physical-device observations cannot rewrite those receipts.

## Current Mac blocker retained

[Mac49 run 48455324203](https://github.com/jeep-jim/OSMINOG/actions/runs/48455324203), source `a2ad1a85c0f88794b55380ee954dfb46ddbd0f29`, has a failed native notebook step 14. Original log: `Tools64 timeout: native sampled color restored settings and released its visible helper`. The original notebook archive is artifact 16359082820, 14976481 bytes, SHA256 `238adb1d85ac6e554b08082058b55bf2c1eda43e902f20fc3a697fdc38a75014`; all 86 members passed CRC. Sampler/selection diagnosis remains open. This failed step prevents whole-source acceptance even if other native phases pass. Keep its original failure evidence and do not activate this preparation against that incomplete source.

## Read-only transport preparation for the current authorities

Commit [`0137bc110f0ee5965aec88defdc3a9c1ede18c05`](https://github.com/jeep-jim/OSMINOG-Releases/commit/0137bc110f0ee5965aec88defdc3a9c1ede18c05), branch `mouse/prepare65-windows-transports-21c`, preserves the exact seven-file preparation as a child of T. [Exact activation plan, paths, blobs and byte hashes](https://github.com/jeep-jim/OSMINOG-Releases/blob/0137bc110f0ee5965aec88defdc3a9c1ede18c05/docs/evidence/mouse65-new-windows-authorities-transport-preparation.json).

The Mac publication-prerequisite collector uses R/P above; the final Windows audit collector loads T and the unchanged decoder, with the current frozen assembler/contract hashes. Only dependency constants and checkout refs changed. The original verification functions, limits, source/publication verdicts and serialized-original-byte transport remain unchanged. Both execution specs contain null placeholders; this preparation cannot stand in for actual successful runs. Exact root/peer readback confirmed the seven paths, single T parent and branch head; no push workflow matches the preparation branch and the first actual workflow listing was empty.

For subsequent collector activation use these prepared bytes and fill only the real successful execution specification. Source review, publisher and publication review still use separate children of R/P/Q as described above. Re-read live refs before activation and adopt an already valid concurrent execution instead of replacing it. The Mac source-pin freezer remains in `jeep-jim/OSMINOG`, branch `mouse/read-only-mac65-source-pin`; the two prepared collectors are in `jeep-jim/OSMINOG-Releases`.

## Optional local file-observation route

[The exact optional successor T](2026-12-10-windows65-final-observation-compatibility.md), Releases `90a0ed63fd468dbdcf4efaa9a5765e021519d8ba`, records authentic connector responses or original Q-transport Contents records without manufacturing REST envelopes. The existing hosted collector and frozen T remain valid; P/R/Q and all native/publication gates are unchanged. Select one appropriate final route after actual successful publication review; this preparation activates no release.
