# Mouse65 Windows Source8 — site controls and Nora phases

Base: Windows Source7 `9ccffe7d1da81c7e99999b363b508199ff7cc737`, tree
`9a6ec9756c259d66eb0143a6a5c605052c3651bd`.

The shared Windows/macOS neutral header rule has higher selector specificity
than the active site-accent rule. A Chromium reproduction using the complete
Windows stylesheet order confirmed that neutral hover paint displaced the
colored active tab's close-control paint. The existing contrast predicate
correctly rejects the affected combination.

Both neutral idle and hover selectors now exclude only direct close/mute
children of an active tab with `data-site-accent`. Other toolbar/footer controls
and inactive or neutral tabs retain their existing selectors and treatment.
The site palette, foreground choice and contrast predicates are unchanged.

The installed site-accent driver also retains the final rejected observation
when an existing color await times out. It stores bounded metadata for at most
three visible tabs and two model records; it omits favicon bytes and preserves
the original timeout. Successful waits do not retain intermediate failures.
The same helper serves the existing matrix, return-selection and same-origin
navigation checks. Native inputs, own-HWND capture, native-first ordering,
12 cases/24 PNGs, contrast limits and deadlines remain unchanged.

The approved Nora renderer fix keeps the room-card render after the live native
ACK while suppressing its second native workspace layout during that opening.
The cards still receive fresh room state and their own geometry. Ordinary
metadata/room renders keep their layout work; the existing first-moving-frame
150 ms requirement and post-animation thumbnail refresh remain unchanged.

Source7 run `48302118680` attempt 1 completed with failure. Both published56
upgrade paths passed. Its retained636 raw report is `ok:true`, stage `complete`,
and its original log records `MOUSE_634_CAPTURE_CORNERS_PASS` and
`MOUSE_636_RETAINED_OWNER_FEEDBACK_PASS`. The candidate subsequently failed in
retained631 after five 20-page room switches: the old assertion required zero
guest capture calls throughout 650 ms with Nora open, but observed four.
The product refreshes visible-page thumbnails after motion completion; the
current65 gesture contract already distinguishes that phase. Source7 did not
record the four calls' timestamps, so their phase is not retrospectively
accepted. Its 50-page workload and the new65 color matrix were not reached.

Retained631 now records every guest capture in that interval in a bounded
64-entry ledger, with exact counters, paired clocks, page identity, native
visibility and original passive capture arguments. A fresh request/completion
generation binds the interval to the actual animation. Capture timestamps must
be greater than or equal to the observed completion timestamp: no early-call
allowance is used. The independent reader joins each native owner to the
measured HTTP document identity. It rejects an early, foreign, hidden, missing,
truncated or differently scoped call. Native bounds/order, ongoing streams,
surface-readback refusal and exact restoration still apply. Failure evidence
is attached before assertions. The downstream637 comparison uses this complete
proof only for the65 Windows candidate; the published56 snapshot contract and
all switch latency criteria stay unchanged.

The original Source7 native artifact is `16285643129`, 50862420 bytes, SHA256
`0eaa35d5861e20db8ecf36422b6cf0d7eacdada3712ddeef8eaab01a3534ef2e`.
The original candidate stress raw SHA256 is
`c2fedde1f980ab468acfc1e1f4d24980c51167dc3d1f0ea11e4d109f7d31fb81`.
It remains `ok:false` and is refused by the current reader.

Local verification: 17 palette/site-accent Node tests, 42 burrow Node tests,
4 focused retained631/637 Node tests, 5 independent phase-reader tests and the
4 existing Windows performance test groups (47 controlled cases) passed.
Sandboxed Chromium checks used all 58 actual stylesheets: all six Windows
theme/color combinations retained the colored close/mute hover and keyboard
focus paint, while neutral/inactive controls matched the original styles.
The shared 12-case reproduction report SHA256 is
`7711f7366e34c89eb03454c47e8e0518c973347ddc92895d9880c011ea0aac34`.
Syntax and whitespace checks passed. These portable results do not establish
installed Windows acceptance; Source7 remains failed and requires a successor
native run. No JSON/PNG/archive bound or workflow is changed.
