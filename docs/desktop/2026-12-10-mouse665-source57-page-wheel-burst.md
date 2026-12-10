# Mouse 6.0.65 — Source57: save the page-wheel evidence after the room acknowledgement

## Source56 remains a failure

[Source56 `547e8e2717a98d6a9f2ae21b62a8de90b60ebe04`, run 48499323193/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48499323193/attempts/1) failed the installed owner phase at [`mouse-665-gesture-smoke.cjs:343`](https://github.com/jeep-jim/OSMINOG/blob/547e8e2717a98d6a9f2ae21b62a8de90b60ebe04/desktop/mouse-665-gesture-smoke.cjs#L343): `Mouse631 665-gestures timeout: one adjacent room selected`. The subsequent Nora opening measurement was not reached. The original `mouse665-gestures.json` is 3,262,129 bytes, SHA-256 `3d1440e6aa08153e3a9ee07d88e8b58b7900b93cd3282a363984d5bdeb8a88db` (artifact `16381757035`).

- `pageGesture.delivery.failure` shows four trusted page events (`-2, 8, 56, 56`) on WebContents 109, zero shell wheels. The final two page timestamps differ by 153 ms (`1796891267218 − 1796891267065`). Their native observations are serials 51 and 52, gesture 5, owner serial 49, both held and forwarded.
- The final `feedback-5` packets show progress `0.571428… → 1` and `lastInputAt` values 287 ms apart (`1796891267352 − 1796891267065`). `swipeRequests` contains only the four preceding returns to grid; there is no fifth request for `desk-1 → desk-2`.
- [`desktop-wheel.js:40–50`](https://github.com/jeep-jim/OSMINOG/blob/547e8e2717a98d6a9f2ae21b62a8de90b60ebe04/desktop/mouse/desktop-wheel.js#L40-L50) resets the burst after more than 280 ms; the horizontal threshold is 112 over at least two events. [Physical feedback](https://github.com/jeep-jim/OSMINOG/blob/547e8e2717a98d6a9f2ae21b62a8de90b60ebe04/desktop/mouse-gesture-feedback.cjs#L43-L63) can remain held across such a pause. The raw report records neither the exact `intent.push` times nor time spent in report serialization. These observations do not establish which operation accounted for the 287 ms interval.

## Scope

The installed gesture driver previously serialized the full report and awaited a file write after each of the two `changed` posts, including while the main process could still be receiving page IPC. Both calls now use the existing deferred-save flag. The driver still records each original post and waits for its AppKit observation before continuing. It saves the complete report once after the unchanged adjacent-room predicate. The original failure handler records the error, reads the existing delivery observers and saves the in-memory inputs even if the second post or a wait fails. Cleanup also retains its original final save.

The only additional permitted deferral is horizontal `changed` input of magnitude 56 with zero vertical delta and no momentum. Ordinary calls still save by default. The earlier physical-end/momentum handoff, input sequence, coordinates, timing limits, product recognizer and feedback, Nora animation and independent evidence readers are unchanged. No input retry or extra wait was added.

## Verification scope

`node --test --test-reporter=spec desktop/mouse-gesture.test.cjs` on Node 24.22.3: **61/61 passed**. The new controlled regression executes the driver's `scroll`, two-post block, failure handler and original `until` with the real gesture controller and accumulator. It models 287 ms per full persistence operation, including a case where the second page delivery is pending after native acknowledgement. It checks one actual request (`distance=112`, `count=2`), saves only after the selected-room predicate, and verifies native/room timeouts, first-error preservation and ordinary save behavior.

The identical positive regression against the unchanged Source56 driver failed with the original room-selection timeout: two acknowledged posts, zero requests, room unchanged. This demonstrates the producer hazard under controlled scheduling. It is not a measurement of the original write delay, an installed Mac pass, physical-device evidence or publication approval.
