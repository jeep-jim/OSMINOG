# Mouse65 Windows Source18 — settled live Nora verification and Mac42 integration

## Source17 result and original evidence

Windows Source17 is still **FAILURE**: source `f440a1f716d2103edd5d08ddd574119b16cd2d02`, run `48396993406/1`. The public and renderer jobs succeeded; primary native job `148644318973` failed at step11 and modern Windows job `148660508273` was skipped. Its first stopping error was:

`Mouse628 progress timeout: live Nora opens over the same progress panes`

The immutable original native artifact is `16335275908` (`mouse65-windows-x64-verification-1`), 117,827,615 bytes, SHA256 `1e96bf2e8d6581bfcfcc540665626f5119fec19a910a44e426772768536c7ccf`. The current report member is `mouse65-native/retained/mouse-628-progress.json`.

A separate read-only diagnostic execution validated that exact run, job and artifact, checked the full archive size and digest, and extracted the original report bytes. Diagnostic source `d8610bb0e1311cbbc204fc19ba43785167b253a6`, run `48406249535/1`, job `148669204734`, completed successfully. Its raw diagnostic artifact `16335197364` (`mouse65-windows-failure-readonly-1`) is 47,521 bytes, SHA256 `10722bf575229ef71c152efff75a8f32147a96f689a10b539fa0cc077835af8a`.

The original report's last opening observation and failure snapshot both show `active=true`, `goal=1`, `settled=true`, `open=true`, `preparing=false`. The live overlay is present, the native shell is topmost, pages remain visible and attached, and there are no held surfaces, floating snapshots or backdrop images. The platform/version/presentation hashes remain identical to the initial verified closed phase. The sole mismatch in the original readiness predicate is its expectation that active must be false.

Original completed source-job log blob: `d1b59cf9a21fdf361c730e2d4a7b5c5bcab1cd9a`.
Completed diagnostic-job log blob: `13cb38884662ee0341b97646696302fbadb8cacb`.
Detailed diagnosis receipt blob: `9354821e00d0d84b1825560c7a22400f6147ec7c`.

## Bounded correction

The retained628 Windows65 verification now requires `motion.active === open`. Production `burrow-motion.js` keeps active true while Nora's visible layers are retained, including after opening has settled; release makes it false. The independent goal, settled, preparation, overlay, snapshot, native identity, attachment, geometry and shell-order checks stay in place.

The Windows-specific correction changes only `desktop/mouse-628-progress-smoke.cjs` and `desktop/mouse-progress-pane.test.cjs`. It changes no runtime, native input, timing budget, Windows evidence reader, source workflow or publisher authority. The legacy snapshot branch remains unchanged. The separate incoming Mac42 verification changes are recorded below.

The tests now model the same open-layer lifecycle. An added regression reuses the existing controller fixture to execute the shipped production burrow-motion controller through open, completion and release while running the actual retained Nora segment. Refusal controls include unsettled state, an incorrect goal, absent overlay and missing active open layers, alongside the existing ownership, geometry and stale-progress refusals.

Prepared driver blob: `352fffa6a6ddfd6cb3731ed1152ad42e02872a6b` (37,381 bytes).
Prepared test blob: `280547d88211df236aaf4ee55160efa08fb3af3b` (61,271 bytes).

## Validation and integration state

The exact code and original-report diagnosis were reviewed. The new tests have **not been executed locally** because the executor is unavailable. Their execution is pending the existing source CI; no local PASS or newly executed parent RED is claimed.

The original Source17 run remains failed. Its later live progress update and closing phases were not reached, so this diagnosis does not accept those phases or the whole candidate. Final acceptance still requires all four original source jobs to succeed.

## Genuine Mac42 integration

The Source18 integration uses the actual ordered parents Windows17 `f440a1f716d2103edd5d08ddd574119b16cd2d02` and Mac42 `82e2abb5e2b64d9bc829f401987898fc243c47e4`. The Windows-specific driver and test blobs listed above remain exact. The incoming Mac42 files are:

- `desktop/mouse-665-home-smoke.cjs`
- `tools/mouse665-macos-core.py`
- `desktop/mouse-659-home-rooms.test.cjs`
- `tools/test_mouse665_home_presentation.py`
- `docs/desktop/2026-12-10-mouse665-source42-home-drag-capture.md`

`desktop/mouse-659-home-rooms.test.cjs` has changes on both parents. The integration preserves the complete Windows17 version, including its Windows locale and twelve-provider search/private-state regressions, and adds the final Mac42 Home pointer regression section. The other three incoming Mac code files and its task document retain their exact Mac42 blobs. The combined Home regression file is blob `7c2a26e3cd99363db575df5b05caf0e20166a7b6` (36,039 bytes): the original 24,069-byte Windows17 file, one separator newline and the exact 11,969-byte final Mac42 Home pointer section.

Mac42 corrects the Home drag verifier and its independent reader using the already recorded pointer-capture lifecycle. The original threshold-crossing move can retain its actual DOM hit before the product requests capture; later captured moves and the release remain bound to the actual pointer, source owner, native path and destination. The incoming regression controls are verification changes; they do not alter product drag behavior.

This document is included with the integration. The activation receipt separately records the final Windows commit, tree, ordered parents and exact branch readback. Windows Source18 has no accepted native result at preparation: all four original source jobs must still complete successfully, and publication remains ordered after the actual completed Mac publication.
