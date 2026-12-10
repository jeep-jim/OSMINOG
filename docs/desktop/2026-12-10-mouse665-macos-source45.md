# Mouse 6.0.65 macOS — Source45: foreground before document fixture transitions

Parent: `2081114d5e70cd8e1d226aee16820bc936084219` (Source44).

## Original failure

Publisher5 `fb43847310af624e9f730bdc9628cb257c5513fe`, run `48432585792/1`, fresh-macos job `148768038275`, documents step 11 failed. Its original report is 212007 bytes, SHA256 `e99215bbbb30d56cd3503851b0e98eb4aa0f437d8244d79388382ffca001b605` (durable evidence blob `af9151d5670af3b7360475d54fbcfa2de41fb52a` in OSMINOG-Releases).

All six viewer/drop/close cases and the room-change cancellation completed. Before the navigation cancellation, `restore-fixture-room` called `MouseTest.switchDesktop("desk-3")`; the existing live transition rejected because its two real animation-frame callbacks did not complete within 1500 ms. The room and native page bounds had already changed. Original evidence does not contain shell visibility, native focus or `MouseDesktopSlide.last`; it does not prove occlusion or scheduler causation.

## Change

Only the current Mac65 document fixture changes. Its existing startup, pre-drop and post-Finder focus calls now wait for actual native foreground and visible shell DOM within the existing 18-second polling budget. One app/window activation is requested; shell keyboard focus is requested once after native foreground acknowledgement. Native focus is reread after the awaited renderer observation. Keyboard-focus values are diagnostic, not an additional gate.

Bounded before/first/last foreground observations and actual slide state are retained for future failure diagnosis. Existing drop delivery, file identities, cancellation, native geometry, viewer checks, cleanup, production desktop transition, two-frame/1500-ms requirement and background-throttling policy remain unchanged.

## Validation status

Four focused groups were added to the existing document-drop test file. Controlled V8 execution of the actual helper and existing until/showGuest code passed all four; the exact parent failed the premature-switch assertion. This is not a Node, Python or native acceptance result. Native Source45 and publication remain pending; the original Publisher5 attempt remains failed.
