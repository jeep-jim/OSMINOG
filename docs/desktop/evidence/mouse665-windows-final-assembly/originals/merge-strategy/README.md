# Windows integration strategy — read-only audit

## Decision

Use the reviewed Windows tree `590ffcef4426a73d904ca66beedc3ec12a19218f` as the platform foundation, add separately reviewed Windows proof/ports, then connect the **actually accepted** Mac source as a real additional Git parent. This is a proposed integration route, not an accepted candidate. Mac `4d664d3677bb49662e9d2eeecb906164f7aa5b69` was still undergoing native acceptance when this review was requested.

No checkout, index, existing branch/ref, CI or publisher was changed by this audit. `merge-tree --write-tree` wrote disposable Git objects only. Both resulting trees are diagnostic and unsuitable for adoption without explicit resolutions.

## Exact ancestry and active branch

The single read-only GitHub GET at **2026-12-08 14:20:21 UTC** found `refs/heads/mouse/windows65-session-continuity` at `71abc086ce584a3b3da14e8fed21038137f3bc4e`. That exact commit is an ancestor of prepared590; divergence is **0 active-only /83 prepared-only commits** and the merge-base is71abc itself. Prepared590 therefore retains all changes reachable from that observed live Windows ref. Before future activation, re-read the live ref and use its exact expected-SHA lease without force.

Prepared590 tree: `96103092b6877a24a781d5657bb4ab994871d3ad`. Mac4d tree: `09ccc9ca14f5e29d01e07505234a053a117533c6`, byte-exact to the local Mac2f tree reviewed by Glass. Their merge-base is actual Mac17 `3be3fd9179bef4f51c083b4a8d33d51bbf9208d8`; divergence is128 Windows /2 Mac commits.

The historical precedent is `be635cb0b72256fbcf297798f06feb115f4deb5d`: first parent `83ab96ff5770e1bb976314e34b3ad7611ac7be2e`, second parent actualMac17 `3be3fd9179bef4f51c083b4a8d33d51bbf9208d8`, tree `8955f292eae903cc4a058969d5623016604b0b5c`. Its tree equals the first-parent reviewed Windows tree exactly, with zero changed paths. The source6 applicability record explicitly permits this resolved-tree ancestry connection. This precedent establishes a graph/resolution method, not native release acceptance.

## Merge results and review hazards

| Audit | Exit | Conflicts | Provisional tree |
|---|---:|---:|---|
| Default rename detection |1|39|`2c6b1eb6ef79bd26efde2a481d8504adb2303e31`|
| `-Xno-renames` |1|41:29 modify/delete +12 same-path|`cca4fb1df9789de69d6916643f86edf0a66687a8`|

Default rename detection treats Mac installed helpers/readers as predecessors of Windows adapters. It silently modifies the Windows fullscreen helper and fullscreen reader without a conflict. Those changes overlap Owner's deliberate Windows drawer port. The no-renames result retains both exact590 files and exposes the platform boundary clearly.

Two additional same-path automatic merges are unsafe to adopt unchecked. `capture-priority-napi.h` becomes a hybrid that includes the new passive Mac observer but removes Mac `clock`/`observedAt`/`pid` status fields. `mouse-room-tabs.test.cjs` pulls in Mac-only installed fixture paths absent from the Windows tree. Full raw outputs, staged blobs, diffs and exact resolutions for all41 conflicts are retained in `resolution-map.json`, the two full `path-inventory.json` files and `implicit-rename-ports.json`.

## Platform/source contract

Windows source and installed acceptance explicitly use `mouse/windows65-session-continuity`, package `Mouse-Browser-6.0.65-Windows-x64.exe`, full own source fingerprints and `mouse-platform.node`. The package inspector rejects the four Mac native addon payloads. Mac Keychain/CGEvent/AppKit producers cannot serve as User32/DPAPI proof merely because Git inferred a rename.

The historical classifier explicitly retained Windows native contracts and classified Mac-only source/acceptance paths; the actual Mac parent records their history. Do not indiscriminately delete all Mac-named utilities: Windows still imports an older shared PNG/retired-runtime utility. Exact contract files, hashes and source paths are retained under `contract-sources/` and `source-contracts.json`. The accepted-Mac prerequisite remains a separate release requirement; a parent edge alone does not prove it.

## Preservation of current product changes

The independent37-path matrix is bound to Mac2f's whole tree, which equals actualMac4d. The default Google Translate backend/descriptor/pinned CRX are already exact in590. Extensions UI/styles/store-manager are exact after explicitly recorded platform selectors. Start-page code is already exact or platform-adapted. The6 same-room runtime dependencies are exact590 bytes. Additional browser/desktops comparisons record only explicit Windows admissions and the intentional Windows address-hints clipping policy.

Two integration items remain separate: reviewed same-room installed proof `80c234a6...` → `d7f009d0...` → `c270bf3543abe9863277e0d9625c29d5b7b82cf3`, and Owner's not-yet-frozen Windows drawer port. All4 gesture proof paths in590 match original80's parent exactly. Do not replace shared tests/drivers wholesale with either platform snapshot; retain Windows cases and union only the approved new Windows observations and strict paired readers.

## Complete inventory and history

Both inventories retain all1940 changed paths, including1274 docs. There are no documentation conflicts. Of the changed docs,951 are present in the no-renames provisional tree and each is exact to a head;323 were removed in the Windows lineage and unchanged in Mac. They remain reachable in the Git history and are cataloged explicitly. This report does not claim every historical original remains present at HEAD. Preserve existing original failure records, source refs and all relevant new Mac/Windows evidence without rewriting them.

## Concrete future recipe

1. Complete actual Mac native acceptance; use4d only if it is the accepted source. If a successor is required, review its new applicability delta before selecting the second parent.
2. Continue the isolated Windows590 chain, preserving the complete observed71abc ancestry. Integrate the reviewed Windows same-room proof chain and the separately frozen/reviewed drawer port with explicit shared-file unions. Preserve all native inputs, deadlines, pixel/identity/page-ledger predicates and Windows-specific runtime adapters.
3. Classify every incoming Mac path using the retained inventories. Keep Mac-only adapters out of the Windows source topology where already classified, preserve shared product features via exact/normalized comparisons and reviewed ports, and retain original evidence/history. Do not adopt either merge-tree output or Git's rename pairing as product truth.
4. Freeze and review the resulting Windows tree, exact source/package inventory and all paired readers. Record a resolution manifest. Establish a real two-parent connection to the actually accepted Mac commit while retaining that reviewed Windows tree, following the be635 precedent. The first parent must retain the full Windows lineage.
5. Root alone performs any future fresh remote read, leased non-force ref update, required Windows portable/renderer/native/source checks and publisher/public checks. None is authorized or performed by this receipt. Publication remains Mac first.

## Limits

This is a bounded read-only source/history strategy review. No suite was repeated, no installed Windows action was executed, no Mac4d acceptance inferred and no candidate/ref/CI/publication was created. The exact live-ref observation is historical and must be refreshed before activation. The pending drawer port must receive its own frozen review.
