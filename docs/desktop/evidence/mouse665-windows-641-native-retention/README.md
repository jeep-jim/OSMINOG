# Windows65 retained641 native retention followups

This evidence belongs to code commit `f12ee364a946b10fbd7590f2115b5fc08f2fad37`, tree `3d394b27c7f73e6eb29fd2b176069a3c02ef3d6d`, whose sole parent is the frozen combined source `b360f4ec74012c562073057ec0e8082f0173576d`.

## What changed

The existing ordinary-new-tab scenario now attaches its pending placement to the report before the first observation or assertion. Its actual before/after logical inventories, native-map rows, returned scene and cleanup observations remain attached if a later assertion fails. The existing outer failure handler also records the actual thrown message on that pending action before ordinary failure capture/cleanup; the original error remains the reported failure.

The installed producer snapshots every entry of `browser.tabs`, including inactive rooms and other projects. Private Page/WebContents object references remain in the process; the report records their actual equality results plus the native IDs, requested/current URLs, loading flags, navigation epoch, error and complete same-snapshot logical room inventory. The paired reader requires before/after/returned/cleanup observations, the original process/room/profile, the native-input time ordering, all native rows, and the actual two original plus three earlier successful linked-page identities. The new logical `mouse://start` ID is required to remain outside the native Map during these actions.

A main-frame load that was already in progress may finish the exact existing requested target while keeping its Page, WebContents, epoch, room/project and error. Page loading flags may settle independently. A new main-frame load, changed epoch, different target, newly reported error, lost/replaced object or missing/duplicate native row is refused. No wait, retry, native input, timeout, pixel tolerance, product action or old layout/restoration predicate was changed.

## Original failure and scope

The complete original Source5 report is already preserved in the parent at `docs/desktop/evidence/mouse665-windows-source5-641/mouse-641-workspace.json` (56,971 bytes; SHA256 `b496d1193b0c60913b5136935c64bf036d7a82b4653f2bb8a309bb64c782e1d6`). It contains three completed linked-page rows and the earlier failure marker. It does **not** contain the failed new-tab placement row. The tests copy only those three existing native rows; they do not reconstruct that absent observation. The original logical-inventory correction remains intact; these are its two separately claimed followups.

All four changed paths are existing dedicated Windows65 producer/reader/tests. Product code, native input adapters, workflows, PNG names, report filenames, native stage ordering and all later native checks are unchanged. New proof is embedded in the existing workspace report. No source or release branch was activated and no publication was performed.

## Actual portable execution

`validation-attempt2/execution.json` records the exact commands, real runtimes, original streams and eighteen before/after file pins. Node v24.22.3 executed this single affected file once: **15/15 passed**, duration 321.890723 ms. Python 3.12.16 executed this single affected file once: **17/17 passed**, duration 0.059 s. These are thirty-two portable checks, not installed Windows acceptance.

Before those suites, the first validation wrapper stopped while building its input manifest: one generic reader path was misspelled. No Node/unittest process started. `preflight-attempt1/record.json` retains the actual tool chunk identity and exact terminal error excerpt, with an explicit limit that no separate stderr stream was captured at that pre-execution point. Its original runner is preserved. The peer also corrected one unexecuted negative fixture: `DesktopBank.assign` was a no-op for an already assigned page, so the tested fixture now invokes the actual `DesktopBank.move` and verifies its effect. The exact one-line correction is preserved. This is not a claim of a flawless first wrapper attempt.

The five new Node tests execute the actual installed collector/return fragments and guards, with the actual Start owner, DesktopBank and Room placement. Electron/native objects, OS input, geometry and lifecycle changes are explicitly controlled fixtures. The four new Python methods execute the actual complete classic-return reader. Exact old collector and reader bytes establish the previous false-positive boundary. All thirteen original Python test methods remain byte-identical; nine of ten original Node test bodies remain byte-identical and the existing collector test is wired to the added guards.

## Limits and adoption

No native process, display capture, User32 event, loading page or source/publication acceptance is claimed by this portable execution. Existing Source5 native originals stay historical and failed. The independent lifecycle/source audit is included separately. The final peer report and final manifest bind the immutable code to these original executions. Integration should preserve the four exact tested code bytes and run the ordinary required Windows pipeline later; this packet does not substitute for it.

## Independent frozen review

The final independent peer reviewed immutable `f12ee364a946b10fbd7590f2115b5fc08f2fad37` and returned scoped PASS. Its original report is preserved as `independent-peer.json` (15,783 bytes; SHA256 `11d71dc7959b90b0ed044a7b8e7eceac281b3891edbf716a32b5a36462a68b3b`). It rehashed the four tested files, the input records, original Source5 anchors and exact old snippets without rerunning the suites. `code-manifest.json` is the earlier unchanged code-freeze record and still truthfully says the immutable peer was pending at that moment; this final manifest records the later result.
