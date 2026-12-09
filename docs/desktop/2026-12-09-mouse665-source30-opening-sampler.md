# Mouse65 Source30: live opening, paired clocks and window sampler experiment

Prepared 09.12.2026. Parent: Source29 `831a5c61c2d0af456e7dc69f6f389fa04e30af7e`.
This document records preparation, not native acceptance or publication. The
owner's authorized order remains Mac65, then Windows65, with the complete
[original task](2026-12-08-mouse665-session-vault-fullscreen.md) preserved.
Source29's [preparation and observer constraints](2026-12-09-mouse665-source29-native-observers.md)
remain part of the history. Existing public Mac64/Windows56 bytes are unchanged.

## Source29 original result

[Run48227056689, attempt1](https://github.com/jeep-jim/OSMINOG/actions/runs/48227056689)
ended FAILURE. Public148041287403 and portable148041287027 succeeded;
native148045347378 failed steps14 and18. No candidate artifact was produced.
Native compilation, packaging/signature, Flash, avatars, installed UI/profile,
documents, actual64 upgrade/Update and signed-account/v1-password upgrade passed.
Those successful steps do not make the whole run acceptable.

The original native ZIP is artifact16248963002, 34,842,206 bytes,
SHA256 `261f3a1ded9b22d82b10fe38d9f4b85b0ebf1cb4f721356590cb2018e9fb0e57`.
All367 members were checked. The original native job log is318,011 bytes,
SHA256 `93395a2cb695e4d10d0f19d7e857e43783d09323c9ccd958c4a0ca311c5d0159`.
Original reports, failure images and unsuccessful archives remain unchanged.

### System color selection

Dark selection and dark Escape completed; light selection returned the actual
color `#397AC5`, restored settings and cleared Mouse's active sampler ownership,
but the visible AppKit ColorSampler helper PID39054/window266 remained through
the original15-second observation. This is a selection failure, not another
Escape failure. A saved display PNG also contains the loupe.

The dark Escape observer had already released its resources7,678.318ms before
the light-selection baseline. Its raw pre-post timestamp0 and later nonzero
tap timestamps retain the `original-fields-differ` classification. These earlier
observations do not establish the internal cause of the later selection failure.

### Nora first motion

The actual trusted click was273336.6 on the renderer's monotonic clock.
Motion request arrived65.5ms later, pause readiness at75.2ms, and two preparation
RAFs postponed play request until143.8ms. The first moving frame was170.4ms after
the click, exceeding the unchanged150ms limit. Seventeen of25 saved frames moved;
the300ms animation completed. Later Nora cases were not reached and are not
invented as successful records.

The normal-motion override was applied and restored. Across80 original paired
wall/performance observations, wall time minus `timeOrigin + performance.now()`
ranged47.7–48.7ms. This offset did not cause the producer's170.4ms result, which
uses one monotonic clock. It would independently invalidate the old reader's
assumption that the two clock epochs agree within5ms. Its underlying OS cause is
unknown. [W3C High Resolution Time](https://www.w3.org/TR/hr-time-3/#sec-time-origin)
explicitly distinguishes the monotonic epoch estimate from `Date.now()`.

### Account migration independently verified

The unchanged Source29 account reader was rerun against the actual original
DMG and original account files and passed. It verified the distinct process
lifecycles, retained cold pages/cookies/drafts, unchanged old v1 ciphertext during
locked save, explicit unlock, authorized reveals and actual consent/keychain
restoration. Review SHA256
`e3dc86f14bf4f35f1fa34e461bf7776d03696c6360676927d3ec733ff531cffb`.

Both64 initializers used their first-run Skip route;65 was already initialized.
No selected avatar/manual Settings fallback was exercised in this native run.
The independent PASS applies to that recorded scenario only.

## Prepared changes

### Live Nora opening

The existing live-presentation decision is passed to the motion controller.
A live closed-to-open transition can start pending browser play after both
paused players and the existing strict paint acknowledgement are ready. It no
longer adds two preparation RAFs after the native hierarchy acknowledgement.
Snapshot openings and every fresh close retain those two frames. The browser
still determines startTime; duration, easing, reversal, cancellation, reduced
motion, native page ownership and preview-after-completion behavior are retained.

Patch24,230 bytes, SHA256
`b21dc4e9428eb9235bfd6748c25c7c0b05094a8de95ab605f5424a91af48e263`.
Focused controller tests38 PASS/0 skips. The new targeted regression fails
against the exact original Source29 product. Actual native latency is pending.

### Actual paired clock observations

The installed shell anchor, UI/media readbacks, trusted click, every RAF and
actual motion completion retain `performanceBefore → Date.now → performanceAfter`
readings from their own document. No timestamp is adjusted or filled in later.
The reader binds the original fields to these observations and their exact
shell/timeOrigin, limits each synchronous bracket to5ms, rejects overlapping
sequences, and compares observed clock-offset intervals with a5ms separation
bound, including integer wall-clock precision. It does not assume a zero offset.

Host/native intervals and capture ordering use observed wall times. First-motion
latency and frame order use the same document's monotonic clock. Completion must
lie after the last moving frame and before the first settled frame. Missing or
foreign observations, impossible overlaps, unstable clock correspondence,
early captures and151ms first motion remain rejected. Limits150ms, three moving
frames and the existing2ms capture tolerance are unchanged.

Clock patch53,461 bytes, SHA256
`26281a724962154f2ccd1e49760a972da039d2f435036377439e42be2457e70c`.
Clock-specific Node21 and reader40 tests pass. The patch depends on the actual
completion clock observation in the Nora product patch; old reports are not
retrofitted to this evidence format.

Private entry and return reload the shell document. The existing two toggles and
readiness waits now record separate actual anchors after those navigations,
bound to the same native shell ID and three distinct document timeOrigins. Only
private/restored readbacks use their matching fresh anchor; preceding gestures
and Nora keep the original anchor. No monotonic values are compared across
documents, and guest Page/WebContents retention remains mandatory. The initial
clock v1 patch was held during review for this case and was never activated;
its original preparation and counterexample are preserved.

### Bounded window-owned sampler experiment

One strong sampler cache belongs to the exact installed window, held weakly.
The request/block keeps its separate existing ownership through callback and
the next main-queue turn. Closing/replacing the window clears only the cache;
active completion, TSFN delivery and concurrent-request refusal remain intact.
Old observer tokens are removed on reinstall, and a stale close cannot clear
the replacement window. Optional CI observations expose instance/reuse/owner
and cache release facts without making them acceptance predicates.

Patch27,675 bytes, SHA256
`fdaeba759e44b6ef886a36a229827bf792571f91371eacab209446ef8258eab0`.
Editing193, selection/native-input27 and controls-reader21 tests passed without
skips. Independent ownership review SHA256
`485ebb1e4f58e12e16986c0b9efb25d43d7da3bb50a5d069b6b71337649c8241`.

This is an experiment, not a demonstrated AppKit fix. The cache-release receipt
means Mouse cleared a reference; it does not claim helper teardown. Original
inputs, callback order, Escape observations,15-second deadline and actual
visible-helper disappearance checks are unchanged. No helper is killed, hidden
or otherwise controlled, and no additional key, click, timer or retry is added.

## Integrated verification and next gate

Integrated focused Node71/71 and independent reader61/61 passed, zero skips.
Node log SHA256 `56dfca5e30f12caccad789e5ab8943aaf9be1918be2b39a6d30e63f7f2ebeb3d`;
reader log SHA256 `7407075c65d87f27dbbdbcee1150861345f1fe832ab7decedaf7a9d1d5650f9d`.
All ten changed code/test files are included in the actual513-file Mac source
fingerprint. All three changed runtime JS files are among226 packaged source
inputs; native source/header are compile inputs, with the compiled addon separately
bound. The workflow, functional notebook driver/reader, native inputs, migration,
consent, account profile rules, publisher and public channels are unchanged.

The next gate is one complete exact-source full macOS workflow, with original
archives and independent readers. Publication still requires the separate whole
publisher run and exact public bytes/site/feed verification. Windows parity may
be prepared while macOS runs, but Windows native activation follows actual Mac
publication. Concurrent Android work and every other published channel remain
outside this change. No physical-device acceptance is claimed by local tests or CI.
