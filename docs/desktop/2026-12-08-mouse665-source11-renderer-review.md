# Mouse65 Source11: complete renderer acceptance, public timeout

Source `5b9bc6915fa1c28fcd49e232b1b2ad3db7e2d03f`, tree
`5a41420b5dd58565b86f658a240de13fdeabf1ec`,
[run 47996126315/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47996126315):
renderer/contracts **SUCCESS**, public readiness **FAILURE**, installed macOS
**SKIPPED**. The source is not eligible for publication.

The complete renderer artifact `16139018306` was independently downloaded:
39,534,022 bytes, SHA256
`21deecd9aa60f5c3556a1deada738269c9fbab598f611a13d460eceb70e6d960`.
All 320 ZIP members passed CRC; 48,175,663 uncompressed bytes were inspected
through safe member paths. The exact Source11 `mouse665-renderer-evidence.py`
then exited 0. Its full parsed report equals the original CI reader report.
The independently generated report is 62,542 bytes, SHA256
`9138872eba69bdbd792dc38f4ed110dbe033d7e33a2195941e0e024e90b4ba47`.

[Evidence and raw metadata](evidence/mouse665-source11-local/renderer-review.json)
retain the exact source/run/attempt, job conclusions, full independent reader,
new-tab results and Nora source/editor image identities.

## Capture and new-tab results

All 26 capture-preservation renderer cases passed. The macOS and Windows Nora
footer cases each recorded an actual trusted `pointerdown`, `route=button`,
`target=HTML`. The reader verified unchanged source panel/focus/workspace
through acquisition, exact decoded source/editor pixels and restoration after
cancel. Both Nora keyboard cases also passed. The full-shell macOS source PNG
was visually inspected with Nora still open above the two windows.

All five new-tab size/theme cases passed, including the actual stylesheet
chain, unmodified Google asset colors and search geometry. The three wide
cases additionally verified recovery of a failed provider icon after the
fixture's `online` notification, with the same DOM nodes and focus. This is
actual Chromium behavior with the declared fixture transport, not evidence of
public network recovery on a physical device.

Four new-tab PNGs are byte-identical to the already reviewed Source10 images.
The 240×190 image was compared visually with Source10 and retains the same
layout. It differs in 85 pixels; no historical cause is assigned to those
differences. The strict current-image reader passed without changing its
pixel or geometry requirements.

## Remaining limit

The original public report records `TimeoutError` for website, identity,
broker and STUN, with `ready=false`. It does not establish the underlying
network cause. No installed Mac job ran in this attempt. Renderer success
does not override the failed public gate, replace installed acceptance, or
make this source publishable.
