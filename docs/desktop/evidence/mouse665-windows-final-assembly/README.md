# Windows65: reviewed source integration, acceptance pending

This record freezes the combination of the reviewed cumulative Windows tree and
the separately approved Windows gesture and drawer proofs. It does not record a
Windows build, Chromium run, installed native pass, accepted Mac parent, CI
activation or publication. The root will review this frozen result before any
whole portable preflight.

## Exact integration

| Role | Commit |
|---|---|
| Cumulative Windows product foundation | `590ffcef4426a73d904ca66beedc3ec12a19218f` |
| Approved same-room proof and completeness successor | `80c234a6dbcadcae319e8167ab5ee4f2de2bef8f` → `d7f009d0d56248060166698b7795d2bd4d7ea5e7` → `c270bf3543abe9863277e0d9625c29d5b7b82cf3` |
| Root-prepared Windows chain before this task | `bea613d2dca69c4c2ae55c7c0b315132f2f23bb9` |
| Independently reviewed Windows drawer port | `3add68e1b90515f41b6977bd1b5699eb2d1a64f7` |
| Integrated code checkpoint | `ca70d01324d00ce8849a9d10a3988052fd564f1f` |

The drawer was applied with `git cherry-pick -x` and no conflict. Only
`tools/test_mouse665_windows_owner_evidence.py` required Git's automatic
same-path union. Independent reconstruction verified that the result is exactly
the c270 file plus the two literal 3add insertion blocks, containing 24 and 32
lines. All 28 existing c270 functions/methods and all 21 functions/methods in the
drawer version remain exact. Their combined set has 30 unique names. No existing
test was rewritten, and no duplicate qualified name was introduced.

The other three gesture-proof files are exact c270. The other eight drawer files
are exact 3add. All six previously reviewed 04250 runtime dependencies remain
exact Windows590 and exact to their preserved 04250 bytes. These are 12 changed
code paths relative to 590, with the shared test counted once. Every other 590
code path remains unchanged. The source topology contains no deleted 590 path.

The whole source inventory is 2202 paths, the packaged inventory 622 and the
renderer inventory 309. Both renderer source maps and both `EXTRA_SOURCES` lists
match. All 12 changed code paths are covered by the existing source inventory.
The Windows native build contract and workflow remain unchanged.

## What was checked here

`integration-closure.json`, `approved-path-bindings.json` and the three source
maps retain the byte identities. `shared-test-union.json` records the only
same-path union. `before.json` and the original cherry-pick stdout/stderr record
the admission and actual application outcome. `verify-integration.py` records
the exact bounded source verification performed at the code checkpoint.

No suite was executed during this integration. The clean source application and
exact additive union introduced no unresolved conflict requiring a repeated
test. The earlier authored portable executions and independent synthetic
controls retain their original scope and remain readable in the preserved
receipts. They are not counted as new integration test runs.

The accepted drawer scope retains all 20 renderer room cases, the Windows header
right-gap range 125.5…134, the four native fullscreen transitions, eight native
frames, original User32 operations, PNG predicates and deadlines. The gesture
scope retains c270's exact input/request prefixes and the old Windows suffix
floor 25/global cap 300. These claims are source preservation, not a native pass.

## Preserved original reviews

`original-manifest.json` binds 77 exact files totaling 4,062,023 bytes, copied with
before/after byte comparison from the four independently owned review
directories:

- `originals/port-matrix/`: Mac18→19 applicability, normalized Windows ports and
  the six runtime dependency identities.
- `originals/single-grid-peer/`: original 80 binding and the c270 independent
  completeness review/counterexamples.
- `originals/merge-strategy/`: actual ancestry, original diagnostic merge-tree
  outputs, all conflict/path inventories, source contracts and the reviewed
  Windows-tree strategy.
- `originals/drawer-peer/`: frozen 3add independent review, source/evidence maps
  and two positive/two refusal component calls.

The previously integrated single-grid and drawer author evidence is unchanged
in its original in-tree directories; `retained-prior-evidence.json` binds it.
All historical failure, pending and approval statements in the copied originals
remain verbatim. The current state in this README does not rewrite them. The
earlier Windows Source35 `43de3ed4` / run 47977373021 typing-code failure remains
historical; this integration makes no claim that it passed or was published.

## Open follow-ups and release boundary

During assembly, the Mac owner reported an actual post-close lifetime failure
in its new native run and identified the analogous source expression in the
approved Windows helper. The current Windows code obtains `target` before the
native close click, then reads `target.view.webContents.isDestroyed()` after the
awaited click. That expression is present in the preserved 3add bytes. No Windows
execution or Windows occurrence of that failure is claimed. This assembly
deliberately retains the approved bytes; the separately frozen fix requires
root review and an explicit Windows applicability decision.

No new Mac parent has been attached. Mac19 is not treated as accepted. The
preserved strategy's proposed additional-parent step is conditional on an
actually accepted Mac source; neither its historical merge-tree nor a Git
ancestry edge can establish native acceptance. No automatic Mac merge or
Mac-to-Windows rename transplant was performed.

The Windows product lineage, adapters, package identity and source gates remain
intact. Future root work must resolve the concrete lifetime follow-up, review any
new Mac applicability delta, freeze the final tree, and complete the required
Windows portable/Chromium/installed/package gates. The release/publisher pin
remains **NOT_READY**. No remote source ref, CI run, publisher pin, public package
or user data was changed by this task.
