# Windows65 single-view return to the same room grid

## Frozen proposal and scope

Code commit: `80c234a6dbcadcae319e8167ab5ee4f2de2bef8f`.
Tree: `e190cc59f6393855391451291a73124cd4ba87e4`.
Sole parent: `e0fbd757925a6efc433fb8212f8b53219c975efe`.
Authoring claim: `400d194897a6b517d6afbad404a8ebc68fe23121`.

The code proposal changes four paths: the installed Windows gesture producer,
its independent reader, and their two existing mandatory test files. It adds
required observations for both horizontal directions from one visible native
page back to the saved four-page grid in the same room. The other room exists
in both cases, so keeping the current room has a real counterfactual.

The added raw binds actual main-process requests, renderer context/return
acknowledgements, pre-input native geometry, selected-page User32 receipts,
trusted WheelEvents, the continued event stream and the observed quiet period.
All eight fixture pages and all pre-existing native Page/WebContents identities
remain required. The old grid-to-neighbor proof runs afterward, followed by the
unchanged Nora, privacy, lock, PNG/pixel and cleanup checks.

The reader requires the new two-case proof. The first native pre-input state
must be classic; after the measured native grid is observed it cannot return
to classic. Wrong room, stale object/epoch, changed saved layout, undeclared
input, missing request/ack, wrong actual target and incomplete trusted tail
are refusals. New raw is attached before assertions.

## Runtime dependency and test boundary

The code proposal remains based on e0. The own validation copy supplies exactly
the following six frozen runtime files from
`04250a0bad604209093cf79b36da5da895583319`:

- `desktop/mouse-gesture-feedback.cjs`
- `desktop/mouse-gesture.cjs`
- `desktop/mouse-gesture.test.cjs`
- `desktop/mouse/browser.js`
- `desktop/mouse/desktop-gesture.js`
- `desktop/mouse/desktops.js`

Those six files belong to the continuation runtime owner and are not authored
or changed by this four-file proposal. Their exact test inputs are retained
under `runtime-04250a0/` and pinned by `pre-test-manifest.json`. Integration must
supply that frozen runtime or an independently verified compatible successor.

The unchanged Windows workflow includes the Node owner test explicitly and
discovers `test_mouse665_windows*.py`. No workflow, source ref, CI activation,
publisher, native input driver, product code or foreign worktree was changed.

## Actual portable execution

There was one focused execution attempt. `validation-attempt1.json` retains
its exact commands, working directories, Node v24.22.3 / Python 3.12.16 versions,
exit codes and original stream hashes. The original Node result is 5/5 PASS
(four new tests plus the existing owned-wheel test). The original Python result
is 4/4 PASS. Both exit codes are zero. The before/after inventories of all 2149
validation input files are byte-identical.

The logs are original captured streams, not reconstructed output. No healthy
suite was rerun. `author-report-assembly-attempt1.json` separately records a
failed metadata-only prefix assumption: the Node additions are appended, while
the Python additions precede the unchanged final `unittest.main` call. Exact
additive reversal recovers both original files. That inspection error did not
run tests or alter the tested code.

Node exercises actual installed guard/entry code and the frozen actual
main/renderer/browser return path through controlled host boundaries. Python
executes the actual new complete verifier plus existing input/identity/grid
predicates against an explicitly synthetic ledger. The old native retention
fragment and old grid predicates are bounded counterexamples; no historical
native event has been fabricated.

## Limits

This is portable verification. No installed Windows app, HWND pixels or real
User32 input was executed here. Native scheduling, per-post measurement and
continuous trusted-event timing still require the installed workflow. The
original 240000 ms fixture deadline, 300-input cap, native/pixel tolerances and
three PNG captures are unchanged. `physical=false` is retained: ordinary
User32 wheel input and wheel quiet do not prove touchpad contact or physical
finger release.

Source acceptance, native acceptance and publication permission remain false.
The final manifest and independent peer record describe exactly what was
reviewed; prior author metadata remains an original, dated preparation record.
