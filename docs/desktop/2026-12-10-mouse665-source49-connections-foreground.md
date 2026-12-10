# Mouse65 Source49: foreground before the native Connections click

## Original refusal

Source48 `a47785217ea47e6eed45077920563384b0c00981`, run
[48449382238/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48449382238), native
job `148825665791`, failed aggregate step12. The original installed-write and
installed-read UI reports both have `pass: true`; the later Connections write
process stopped in `flash-completed-receipt` with
`Account fixture timeout: account trusted native click #library-close`.

The exact original `connections-write.json` is Git blob
`8ef972fc7528773cca81089cd12694be108f0b30`, 330,023 bytes, SHA256
`f3797b849cd4afa43e4c3cc5fc4a0fc3890797cedaa216d0e0052faa83a0b1f0`.
Its independent native window observer records this sequence (Date.now ms):

| Observation | Time |
| --- | ---: |
| Matching trusted DOM pointermove | 1796867409074 |
| Native main-window blur, focused=false | 1796867409259 |
| Earlier pointermove accepted as ready | 1796867409264 |
| Native main-window focus returns | 1796867409417 |

The one posted click produced neither native down/up nor a matching trusted DOM
click. The button was visible, `pointer-events:auto`, `app-region:no-drag`, with
unchanged geometry; the two visible native page rectangles did not cover its
point. The real Downloads “Open folder” action preceded this sequence, but the
receipt does not identify the external event receiver or prove which process
caused the blur. The original native hit-view diagnostic was unavailable in this
Connections process. No retrospective native PASS is assigned.

## Scoped change

Only the current65 Mac Connections fixture changes. Its new wrapper continues to
use the unchanged `postNativeClick`, `nativeClickPresentation`, passive observers
and native input functions. It reads the actual application, parent window and
owned WebContents focus after every presentation await. A blur cannot be excused
by a still-visible DOM or a previously delivered pointermove. At most one bounded
recovery uses the existing owned-surface focus routine. The same enclosing
12-second deadline covers readiness, recovery and the single native click; it is
never renewed. A synchronous `beforePost` check refuses a new blur immediately
before either native post. The genuine trusted click and unchanged target,
presentation, coordinate, delivery and identity predicates remain required.

The report retains bounded first/last foreground observations, the first lost
foreground sample, recovery count and post-check count. The original failed
Source48 receipts are unchanged. Production code, native input dispatch, shared
input driver, sampler, workflow and independent acceptance readers are unchanged.

## Actual local validation and remaining requirement

Node v24.22.3 executed the existing
`node --test --test-reporter=tap desktop/mouse-645-account-click-trace.test.cjs`
suite: **32 tests, 32 PASS**. Five appended groups execute the actual Connections
click/focus source and shared native click driver. They cover a blur during the
post-pointer renderer await, one-click recovery, the final synchronous refusal,
missing focus, the unchanged deadline, missing click delivery, hidden presentation
and late completion of an abandoned focus wait without later input.

An isolated exact Source48 driver with the same positive regression fails at the
original trusted-click timeout. This is an actual Node parent negative control,
not a missing-export failure. Local log SHA256 values:

- Current 32-test log: `1e2c8884aeb02cb70b479000b450bf87e012ed0c5b5b2b02ba7061c7e2128936`.
- Exact-parent RED log: `9566f16280b73207ff938d2fd35f165ffb5eebf148f1c8e6c44b6d453f874f11`.

These controlled tests do not prove macOS event routing or installed acceptance.
Source49 still requires its actual complete native run. The separate Source48
sampler refusal is not addressed or declared resolved by this fixture change.
