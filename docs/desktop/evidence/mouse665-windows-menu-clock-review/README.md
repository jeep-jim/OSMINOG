# Windows65 native-menu clock review — isolated two-file handoff

This is an ADD-ONLY evidence package. It is not a source activation, native run, publication, or an edit of the active owner worktree. The receiving review branch retains its complete base tree; every new Git entry is under this evidence prefix.

## Current candidate and exact preimages

The only code to hand off is:

| Relative source path | Exact f051 preimage SHA-256 | Candidate SHA-256 |
| --- | --- | --- |
| `tools/mouse665-windows-native-menu-capture-evidence.py` | `d0c25ea9b8b7ede1925764b12949a0d04fe7647fc2d39447e110f8360a9a210a` | `41c6f2a80a3b1d06517c299cd48a0edc14963fb9c5b8007352fa78d60b385363` |
| `tools/test_mouse665_windows_native_menu_capture_evidence.py` | `e8cc64aca6376d3ad8c17fbe3b689ff1b945f71af36d32a386cae09b96bb9864` | `7bf072213b78918bdee8bd8303e2ca65c6a7a5f374a9f02c174ac2ba9b53e701` |

Both preimages are the exact committed files at `f05127bc09e717dc520ef25541aa970b6e00fbe7`. Before applying `candidate.patch`, reread those two current owner files and require the preimages above. Apply only these two paths or copy their `candidate/` counterparts. Verify the two resulting full byte hashes. If the owner already has an equivalent correction or different target bytes, review that delta instead of overwriting it.

Preserve all unrelated owner changes, especially the evolving `desktop/mouse-global-capture.cjs`. Do not copy the whole `before/` snapshot into the owner source, reset its worktree/index/HEAD, or apply the superseded broad schema draft. The historical GlobalCapture bytes in this package are evidence, not proposed product changes.

## What the correction changes

Owner f051 already closes the old two-row/flat-shortcut mismatch: the actual native menu contract has four positive cases and three negative acknowledged key sequences. The isolated follow-up changes only three directed round-to-floor timestamp comparisons inside `acknowledged_input`:

- Python rounded phase `after.at` may be at most one integer millisecond above JS floored `checkedAt`.
- Python rounded S `postedAt` may be at most one integer millisecond above C++ floored `queuedAt`.
- Python rounded final `done.at` may be at most one integer millisecond above JS floored `closedObservedAt`.

Python internal and inter-phase order, JS acknowledgement order, JS-to-Python acknowledgement order, `closedObservedAt <= completedAt`, and the 60000ms deadline stay exact. The relaxed-edge operands are strictly integer. Two milliseconds is refused. All owner/PID/HWND/UI-thread, raw scalar/NDJSON/hash binding, keyboard effect, capture-count, negative no-capture, native ownership, source/frozen PNG and pixel limits remain unchanged. The other18 reader functions and original19 test methods are byte-identical to f051.

## Actual observed validation

The independent original-reader counterexample exercised the owner's actual portable fixture and full reader. The unchanged fixture passed; all three +1ms cases and all three +2ms cases were refused at their exact respective original guards. The real driver's default Python clock was executed. C++ floor arithmetic is bound to its actual source expression and modeled, not compiled or run natively.

The first counterexample attempt stopped because its harness exact expected error omitted the existing `capture preservation:` prefix. That original script, stdout and runtime record remain intact. Corrected attempt2 changed only that expected prefix and completed. This is not described as one counterexample execution.

The candidate affected suite was executed once: **23/23 PASS**, Python3.12.16, unittest9.953s. Original stdout, command, interpreter identity and wall duration are retained. The suite comprises original19 tests plus four new clock controls. Generated observations and PNGs are portable models; no installed Windows/native acceptance is claimed.

Root independently reviewed source and applied this exact patch once in its own clean two-file copy; both resulting full candidate hashes matched. Independent root/release review records are under `peer/`; neither repeats the runtime suite.

## Contents and provenance

- `before/`: the exact21 tested input files, one copy each, with source-relative paths. The two targets are committed f051 bytes; other dependencies are a contemporaneous hash-bound WIP snapshot, not an assertion that every input exists in or equals f051.
- `candidate/`: exactly two changed files. To reconstruct the isolated test tree, copy `before/` to a new scratch directory then overlay these two files. Recorded historical commands retain their original absolute author paths.
- `candidate.patch`, original `manifest.json`, `report.json`, `preimages.json`, `closing-inputs.json`, and original run scripts/logs/records retain their exact bytes.
- `source-inventory.json` closes the21-file source snapshot; `source-locations.json` corrects historical line-number metadata in the preserved report. The actual tested code hashes, expressions and test results were already correct.
- `history/early-schema/` preserves the old finding and plan. `unfinished-reader-SUPERSEDED.py` was unfinished, never tested and superseded by owner f051. It is never an acceptable patch or native proof.
- `history/wip-adoption/` records the early runtime linkage, exact two-palette adoption and three qualified Rect types, with opening/closing hashes and explicit WIP limits. It is not a whole-source PASS.
- `closing-owner/` records the observed concurrent GlobalCapture error-path change, excluded from the candidate. Later independent review can observe further owner drift; that does not rewrite the original author's historical closing record.
- `closed-manifest.json` lists every payload leaf except itself with exact byte count, SHA-256 and Git blob SHA-1. Its own identity and the complete request identity are recorded outside the payload to avoid a self-hash cycle.

No production source path, workflow, spec, pin, CI trigger or publication gate is written by this evidence-only handoff. No original native log or archive was fetched for this package.
