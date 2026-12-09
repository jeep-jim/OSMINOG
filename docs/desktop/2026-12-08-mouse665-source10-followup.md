# Mouse65 Source10: actual renderer result and pending installed diagnostics

Source10 `0c753d7e9733641aabef85fc6e19a45bbb0ccee5`,
[run47991225353/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47991225353),
failed its capture-preservation renderer scenario before the Mac job could run.
Public readiness passed; the portable contract steps passed; the renderer job
failed and the installed job was skipped. This remains an original failure.
The publisher pin is NOT_READY.

The complete renderer artifact16137332962 was downloaded and independently
checked:31723965 bytes, SHA256
`3c06b8eb8704234ef5dde9421bdb2a22b127c91ab0285b55ddb378054a6e7693`,
all275 ZIP members passed CRC. [Exact result and subset receipts](evidence/mouse665-source10-local/evidence.json)
retain their original source binding and explicitly distinguish renderer from
installed evidence.

The new-tab component passed all five actual Chromium size/theme cases; its
independent reader checked the shipped stylesheet chain, the real Google SVG
and its four colors in the PNG, search geometry and interactions. The room
driver reported20 cases; the independent capacity reader checked16 placement
transitions including1–12 placed,13th outside, an empty12th slot and pins. The
first four Settings/RoomTabs capture cases preserved identical decoded source
and editor pixels, source focus/workspace on cancel, and ordinary dismissal.

The failing case is `darwin/nora/dark/button`: the capture editor did not open
within 12000ms after the physical footer screenshot click. The raw stack points
to `MouseTest.capture.isOpen()` at line 53 of the
[exact Source10 driver](https://github.com/jeep-jim/OSMINOG/blob/0c753d7e9733641aabef85fc6e19a45bbb0ccee5/tools/mouse665-capture-preservation-ui-check.cjs#L51-L53).
The preceding Nora `.open && !hidden` wait at line 51 had completed before the
footer click at line 52. The original failure JSON has no stage or input-target
ledger; its final screenshot shows Nora already dismissed. These records do
not establish why the footer press failed to open the editor. The earlier
description of a timeout while opening Nora was incorrect and is corrected
here without changing the original failure or its release eligibility.

The successor adds a bounded passive status/pointer/DOM ledger and actual
settled-Nora observation to both renderer and installed drivers. It does not
manufacture panel state or relax the source/pixel tests.

The successor also carries the independently reviewed retry of failed favicons
after connectivity returns and the own-process AppKit menu screenshot path.
That path preserves the native menu until an actual OS frame exists and then
opens the editor. Permission refusal preserves the menu and reports status;
it grants no permission and opens no consent picker over the source. The new
native menu implementation and explicit historical-workspace restoration still
need actual installed acceptance.

## Diagnostic execution and unchanged release eligibility

The successor workflow records `portable_ready` only after all existing portable
contract steps succeed. If those contracts and public readiness passed, a later
renderer failure may still run the existing installed diagnostic job, unless
the workflow was cancelled. The renderer job remains failed, so the whole
source run remains failed. No assertion, test step, source job or publisher
acceptance requirement is removed or changed to continue-on-error.

The reviewed pin freezer and publisher still independently require the exact
whole source run and all three named source jobs to have succeeded. The actual
failed Source10 metadata was passed to the unchanged freezer; it refused with
`Whole exact source run must have succeeded before pinning` and wrote no pin.
The negative receipt is included with the Source10 evidence. Source11 diagnostic
native execution cannot make a failed renderer source publishable.

GitHub's documented job dependency and status-expression semantics:
[workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax)
and [status functions](https://docs.github.com/en/actions/reference/workflows-and-actions/expressions).
