# Windows single-grid proof: complete prefixes and retained input suffix

This narrow successor is based on `d7f009d0d56248060166698b7795d2bd4d7ea5e7`, whose code parent is `80c234a6dbcadcae319e8167ab5ee4f2de2bef8f`. It changes only the existing independent reader and its existing test file. The producer, native input, runtime, geometry, pixels, quiet thresholds, deadlines and workflow remain unchanged.

## Original refusal gap

The independent review of the frozen proposal found two accepted invalid ledgers. An additional correctly mapped, owned wheel input could be inserted between the two new cases; only the second case's indices needed to move. An additional adjacent-room request could similarly occupy an unclaimed request position between cases. Within-case ordering was checked, but the complete prefix was not.

The original HOLD, its source-line correction, the exact counterexample output and the inspection records are retained unchanged. The three original JSON inputs are explicitly synthetic. They are stored losslessly as `.json.gz`; their compressed and uncompressed hashes are in `receipt.json`. No fixture is an installed Windows receipt. The prior author's evidence and prior peer approval remain in the parent commit.

## Reader change

The first case now starts at native-input index zero. Each later calibration immediately follows the previous case's complete input range. The consumed positions must equal the full prefix. Main-process request ranges likewise start at zero and remain contiguous.

The first input after that prefix must exactly match the existing `pageGesture.calibrationInput` on the original first page, after the measured grid observation. Later request records must occur after this retained old input begins. This also rejects an undeclared event moved just beyond the second case.

The old generic reader still enforces **25–300 total inputs** with exactly the same code. The retained old suffix separately requires at least **25 inputs**, preserving the original minimum for the scenario to which it previously applied. Added preparation events cannot satisfy that minimum. The global upper bound remains **300**.

## Focused verification

Three selected methods in the existing `SingleGridGestureContracts` family passed. They cover the complete positive input, prefix/middle/post-prefix gaps, the old suffix floor, the exact first retained input, its grid timestamp and the unchanged global cap. The original captured output is `focused-reader.log`; no broad suite or native run was performed.

`before-after-readers.json` records an additional direct comparison of the exact old and new reader predicates. Both accept the valid baseline. The old reader accepts both original middle-gap mutations; the successor rejects them. For this comparison, the identical 25-row synthetic old suffix and its first calibration were appended to all three original prefix-only inputs. Their original proof and mutation rows remain unchanged, so the new rejection does not merely result from an absent old suffix.

`source-closure.json` binds the two changed files, confirms that they are already covered by the Windows source inventory, and records the unchanged producer and all other reader functions. The original `inputs()` and full `verify()` remain byte-identical to the parent.

## Remaining boundary

The four-file installed proof proposal still requires the separately frozen `04250a0bad604209093cf79b36da5da895583319` runtime or an independently reviewed compatible successor. This change does not supply or modify that runtime. Actual installed Windows scheduling, native events, HWND geometry and PNG acceptance remain pending. Source acceptance and publication are not claimed.
