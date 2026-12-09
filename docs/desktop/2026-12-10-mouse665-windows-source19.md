# Mouse Windows 6.0.65 — Source19 preparation

## Parent and original failure

The prepared Windows changes are based on Source18
`537626fc46291393a578614f85d65e92ec638da1`.
The final merge is prepared with ordered parents Windows Source18 above and
actual macOS Source44 `2081114d5e70cd8e1d226aee16820bc936084219` (tree
`fa550394d629345d5a980af18a6adca43ad52721`). Source44 is a child of the
actual Source43 `1d896ce64bdc9be81e29ca5962a4ed007736cfc9`; the incoming
runtime and sampler diagnostic changes retain that genuine ancestry.

Windows-specific Nora/overlay behavior, causal preview observations and
existing per-platform test cases are preserved. The Source44 correction adds
only missing scalar platform collaborators to the existing extracted native
callback test harness, with its point/button/focus regression controls. It does
not change the product or any native timing criterion.

Original Windows push run `48411795730`, attempt `1`, completed **failure**.
The public and renderer jobs succeeded. Primary native job `148696864539`
failed in step11; the dependent modern Windows job was skipped. This remains
a failed whole-source execution.

The first exception was `Nora geometry remains stationary`, in
`verifyGestureAndSlide` in
`desktop/mouse-665-windows-retained-628-ui-smoke.cjs`.
This occurred in `noraMotionPaletteAndWheel`, after the earlier per-pane
progress case. The exact original completed primary log is retained in
OSMINOG Git blob `d73c9baa94b096142c8217e887129898cec38a1e`; original final
run/attempt/jobs/artifacts responses are retained in
`f1268a8d0134ca2ed7cc965c5100a28df45993a5`.

## Original report extraction and its limit

The read-only collector at `20ceb5108225e778167cbc8b86a90dc02cd70d72` ran as
`48418911719/1`, job `148714498046`, and succeeded. It checked the original
native artifact `16341660244`, 131,253,707 bytes, SHA-256
`f5baefac6ac04ee5484725e42582c57f7ee873a2d9ec4feba6e47209d2e943c8`,
then retained the selected report bytes. This extraction does not turn the
source execution into a success.

The original installed-write report records `perPaneProgress.ok = true`
(14,525 ms). Its Nora proof is complete and restored: `active = true` while
open with goal1, settled/live overlay and the shell on top; `active = false`
after closing. The prior readiness correction therefore reached its native
completion in this execution.

The transition report contains zero completed transitions. The tutorial
records show a visible, unlearned first-use hint before the first light/+1
wheel. The failure statement follows the actual completed-switch and
hidden-hint assertions. The original driver appended transition data only
after its assertions, then removed its in-memory observer in `finally`.
The failed frame geometry is absent and is not reconstructed.

The exact collector job log is blob
`71045dc63277e1e074e0cbad9117ee6f7d9cbcf2`; its full API/projection receipt is
`548e2620aa21f45809d503ee275cdbea52621604`. Derived artifact `16340702791`
contains the selected original bytes, 246,644 bytes, SHA-256
`7da634b827746612188247f527a8c6338afbe505be9528d04e450608405eab57`.

## Bounded verification correction

Production `desktop-gesture.js` waits for the real desktop switch and its
completion receipt before marking the first-use hint learned and hiding it.
The hint participates in normal content flow; Nora follows its content size.

The Windows fixture now records actual gesture/model/slide phase fields
alongside every observed geometry sample. Its one-pixel stationary bound
continues through the active switch and completion acknowledgement. Only the
same completed first-use packet may produce the subsequent measured
content-fit shrink. Horizontal position, width and footer anchor remain
fixed. The completed phase cannot regress, and already-trained switches keep
the full stationary check. Open/modal/native page identity and existing OS
pixel checks remain required.

Pending observations are saved before assertions. A failure retains its
observed states before cleanup, including the original error. No runtime,
native input adapter, timing budget, workflow or publication authority is
changed by these two Windows files.

## Validation status

Both draft files compile as JavaScript in the available V8 environment.
A controlled V8 replay executes the exact production renderer gesture
controller and the new readback/verifier. The old Source18 loop rejects the
same controlled first-use reflow; the new verifier accepts it and rejects
14 early-motion, phase, receipt, geometry and missing-evidence mutations.
The initial replay receipt is `e51f6f821f4c976f74bfea3fd402c8196f776c58`.
A final fitted-box join also rejects a coherent second post-completion resize
followed by a return to the final box. The final controlled-verification and
peer-review receipt is `315dcddcb3afeaf9e3ded9343b69f330ec690c9d`.

The replay's 543-to-455 height change is controlled fixture geometry, not an
observed native failure delta. It does not execute Node, Electron, CSS layout
or an operating-system compositor.

Three focused regression groups are added to the existing
`mouse-gesture.test.cjs` suite and execute its production gesture controller
and paint path. The local executor is unavailable, so these Node tests and
the new full native execution are **pending CI**. Final source acceptance
still requires all four original Windows source jobs to succeed, followed
by the existing publication chain after the actual macOS release.
