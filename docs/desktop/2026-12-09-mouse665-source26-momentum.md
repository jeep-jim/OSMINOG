# Mac65 Source26: native momentum sequence

## Original installed observation

[Source25 run 48203310803/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48203310803)
passed fullscreen and keyless password saving. Its first leftward, page-owned
gesture returned the single tab to its own room's grid with exactly one request.
The original 2,400 ms held pause and three trusted continuation events also
passed. The physical end advanced the observed AppKit serial to 8.

The next input was the first inertia event, but the fixture posted momentum
`changed` without a preceding momentum `began`. It also inserted 350 ms of sleep
after the end observations: actual post timestamps differ by 406 ms. AppKit
observed this input at serial 9, while the page's event cursor stayed at 7 with
no new event until the existing 10-second observation deadline expired.

The original owner archive is artifact `16238842091`, 1,484,841 bytes, SHA256
`c3bf85c454facdc96e89bcaa26c981d3ebe71cc6759098182393af3c4bc313d2`.
Its `mouse665-gestures.json` is 704,628 bytes, SHA256
`6243a6cf932058a88d12971ce75e47939df54d115ebb6d3cbbca216b5a59c696`.
These original bytes are preserved; no failed observation is replaced.

## Pinned upstream protocol

The pinned [Electron 44.5.0 dependencies](https://github.com/electron/electron/blob/v44.5.0/DEPS)
select Chromium 152.0.7977.130. That version's
[wheel phase handler](https://github.com/chromium/chromium/blob/152.0.7977.130/content/browser/renderer_host/input/mouse_wheel_phase_handler.cc)
delays a physical wheel end while waiting for momentum to begin. A momentum
`began` event cancels that pending end. Its
[declared handoff interval](https://github.com/chromium/chromium/blob/152.0.7977.130/content/browser/renderer_host/input/mouse_wheel_phase_handler.h)
is 100 ms. The corresponding
[input router](https://github.com/chromium/chromium/blob/152.0.7977.130/components/input/render_widget_host_input_event_router.cc)
clears its wheel target when it receives an end.

The fixture's missing beginning and delayed first inertia input violate this
protocol. The observed missing page delivery is consistent with that mechanism;
the original run did not capture an internal Chromium branch trace.

## Correction and acceptance boundary

The fixture must hand off promptly from its actually observed physical end to
the first momentum `began`, retain the same native gesture, window and release
timestamp, and prove the interval with the actual AppKit timestamps. The three
subsequent nonzero inertia inputs retain their 350 ms spacing, followed by the
existing momentum end and quiet observation. All four nonzero inertia inputs,
trusted page events, room retention, identities and original deadlines remain
required. The later grid gesture uses the same valid beginning before its
existing release and fade observations.

Only the physical end's ordinary disk flush and two-frame scheduling wait are
deferred or omitted during this tight handoff. Its actual native acknowledgement,
zero-delta DOM read, cursor, UI/native snapshots and retention checks still finish
before the next input. The terminal momentum end retains its two-frame wait.
The first momentum saves the retained observations; failure catch/finally also
continues to save the complete facts. Native timing remains strictly positive
and below 100 ms; comparing integer `Date.now` with fractional native wall time
uses the existing one-millisecond lower rounding allowance only for post time.

The exact original missing-beginning sequence is rejected by both new guards.
Changing only its phase while keeping its original late timing is also rejected.
The actual installed producer functions are exercised with controlled scheduling,
including a slow disk flush. Node passes 13/13 and the independent Python reader
passes 23/23. Independent review approved the exact four-file correction for
native validation. These local results do not establish native Source26 success.

The Source25 ordinary published64 upgrade, native Update and signed-in64
account/vault upgrade passed. Its three old/new/old reveals each recorded their
own authorization acknowledgement after one explicit unlock. Those successes
do not override its failed whole run. A complete new Source26 run and exact
same-attempt artifacts remain mandatory before publication.
