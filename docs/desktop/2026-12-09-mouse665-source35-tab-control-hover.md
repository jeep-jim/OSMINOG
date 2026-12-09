# Mouse 6.0.65 Source35: site-colored control hover

Source34 `aa0954f3cd3d6a0503c70fdb46ef11cde98fd581` failed the installed
site-accent matrix at light/favicon/close-hover: `actual committed site color
and pointer state`. Original installed-write.json SHA256:
`47af48280481f5478af3588b959f84519c34c91479a14392253e98e6580962ed`.
Its preceding green hover painted neutral RGB(220,214,211), despite the
site-hover variable #3BB06D. White foreground on that neutral fill fails the
unchanged close contrast requirement of 3.

The header/footer neutral selectors in mac-workspace-polish.css contain two
ID-specificity terms, through :is and :not. They overrode the one-ID active
site control rules. Windows Source7 has the same rule extended to win32.
Both neutral declarations now exclude only direct close/mute buttons of an
active tab carrying data-site-accent. Inactive and ordinary controls retain
their styles. Runtime color selection, native input, capture ordering,
contrast and pixel thresholds are unchanged.

The existing observation await also retains one bounded last rejected state
and assertion reason on timeout, then throws the original error. It excludes
favicon data and leaves successful proofs and the existing deadline intact.

Validation: 17 targeted Node tests passed. Sandboxed Chromium loaded all 58
shipped stylesheets in order from both platform checkouts and applied the
original Source34 appearance. All 12 before/after cases passed: light, dark,
glass x two site colors x two platforms. Close and mute hover/focus-visible
now use #3BB06D or #A53030, with contrast 7.616920 or 6.850818; neutral control
and ordinary header/footer states compare exactly unchanged.
Renderer report regression.json SHA256:
`7711f7366e34c89eb03454c47e8e0518c973347ddc92895d9880c011ea0aac34`.
This local renderer result is not installed native acceptance. The existing
native matrix and release gates remain required.

## Nora opening

Source34 also failed owner gestures at 158.6 ms from the actual click to the
first moving frame, above the unchanged 150 ms limit. The native live-page
acknowledgement was followed by one room render, whose trailing layout call
queued another full workspace layout into the first animation commit.
Only that acknowledged live-opening render now skips the redundant native
layout. Fresh room cards and their geometry remain synchronous; the initial
native layout/masking ACK, ordinary renders, cancellation and post-animation
thumbnail refresh remain intact. No animation timing or acceptance limit is
changed. The existing regression now executes the actual open and render
functions on both platform paths; the original Source34 fails its redundant
layout assertion. All 91 focused burrow, overlay and settings tests passed.
The next installed run must still establish the measured latency.

Source34 ordinary published64 upgrade and signed-in account/v1 vault upgrade
both completed successfully (steps20/21); the source run remains FAILURE
because UI12 and owner18 failed. Its original diagnostics are retained.
