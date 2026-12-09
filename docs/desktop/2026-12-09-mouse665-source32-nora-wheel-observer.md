# Mouse 6.0.65: preserve Source31 failure and observe Nora wheel delivery

This is preparation for a new complete source run. It does not accept Source31 or activate either desktop publication.

## Preserved exact Source31 result

- Source: `5c557b653fcd24565b7b22662bc3369d1db48212`.
- Original [run 48244428695, attempt 1](https://github.com/jeep-jim/OSMINOG/actions/runs/48244428695): completed **FAILURE**; native job 148103735041 failed only functional step 18. Public readiness and the complete portable/UI job succeeded.
- Installed native notebook/picker/extensions step 14, document/Finder step 16, actual published64 upgrade/Update step 20, and signed-in64/v1-vault migration step 21 all succeeded in that attempt. Candidate binding/upload was skipped. No source candidate was produced.
- Original native verification ZIP: artifact 16258301601, 44,274,017 bytes, SHA256 `050105a6c9c9dd0db5f78aa951f111245d6b26a0dce3e985f97aae2a56487487`; 437 members / 156,790,826 expanded bytes were read and CRC/SHA checked.
- Dedicated owner diagnostics: artifact 16258261028, 2,287,093 bytes, SHA256 `d620597af542bfbdf6a0308eda35a5bf193473506dd36637d5dfa473120c4f20`; all 60 members were read and CRC/SHA checked.
- Original `mouse665-gestures.json`: 5,005,959 bytes, SHA256 `006c4b205f364610f6d52abecf8b8ec00afda15b9dd2675655d6c6656bbe26ef`. Original completed native job log: 315,889 bytes, SHA256 `5fb387c62f00c0f39d8ba44e22c477ad230ad1e9c34df6fd489cb17ef362ef00`.
- Original public readiness and UI ZIPs remain unchanged. The failed build artifact 16258132132 has recorded API identity; it was not downloaded again or promoted to candidate.

## Observed opening and the later refusal

The original trusted click occurred at document-monotonic 294487.8999999999ms; the first recorded moving frame occurred at 294586.69999999995ms. Their difference is 98.80000000004657ms, reported as 98.8ms. The raw trace contains 23 frames, 18 moving frames. Opening completion has raw wall time 1796799687801; the four actual page capture calls start 12, 13, 33, 36ms after that recorded completion. The recorded native page layout remained equal through opening, and closing restored the preceding native state. These are observations from a failed whole scenario, not a whole owner acceptance.

The exact refusal occurs later: `Mouse631 665-gestures timeout: trusted Nora wheel`, in the existing ordinary-wheel calibration after opening/closing Nora. The single calibration uses an original CGEvent `(0,2)` with phase/momentum `none/none`; its recorded native serial changes 56→57 in NSWindow 366. The shell target is WebContents 2 and the measured local point `(508,541)` plus content origin `(4,35)` gives screen point `(512,576)`. The input is recorded as posted. The failed receipt has no saved post-input DOM wheel ledger, so those native facts do not establish that this particular event reached the DOM/product handler. Privacy was not reached.

A separate replay of the unmodified Source31 `opening(nora,facts)` reader against the unchanged failed report refused missing top-level `completedAt`. No timestamp, pass flag or successful receipt was substituted. The observed opening metrics above are not an independent full reader PASS.

## Code defect and bounded correction

The Source31 smoke helper installs its Nora wheel listener on `window` in the bubbling phase. The actual `desktop/mouse/desktop-gesture.js` product handler listens on the ancestor content element and calls `stopPropagation()` for accepted trusted Nora wheel events, including calibration below its switching threshold. The two behaviours are incompatible for observing a normally handled wheel. This is a code-level defect; it does not manufacture historical DOM-delivery evidence.

The prepared correction observes wheel input earlier with a passive capture listener. Original CGEvent delivery, trusted-event predicates, timing bounds, real adjacent-room selection and live-page preservation remain required. The product handler and native backend are outside the correction. Every stored event remains an observation; portable event-dispatch controls do not assert native acceptance.

## Frozen implementation and review

Only two code/test files change from Source31:

| Path | Bytes | SHA256 |
|---|---:|---|
| `desktop/mouse-665-gesture-smoke.cjs` | 60,524 | `cefbb25575a7ef2b6d3e0ba2e992f1f5f8336749cd4b71d8898d51d3455fc1b2` |
| `desktop/mouse-gesture.test.cjs` | 69,047 | `7c7f49e6c2c38a94f4ce42186b0c69981cee69dcd995cf3cf5edcc3b1b96c50c` |

The exact patch is 16,109 bytes, SHA256 `34dca217bb01b73cb7fdf994bde830b0fc8f54008f511ebe5fb6aea829b2bdda`; preparation SHA256 `37100366fb1ddd9835ab925780a80bdcf1202706aeea6b7d025d32f9f3897e4b`. The two-file prepared tree is `8de5d93ff194e5673524679990641e98d8ade8c3` before adding this note.

The observer stores the first 64 original-shaped events with explicit total/dropped counts. A scoped finally removes the exact capture listener and retains the observed ledger on success or failure. A failed cleanup readback records uncertainty and retains the original stage error; it does not claim removal. Additional observation diagnostics do not replace the existing independent native-input, trusted-event, actual-room, live-slide, capture and retention checks.

The full gesture test file passed 58 tests with zero skips. Its 54 previous tests remain present; four new tests exercise the actual product handler and actual observer helper, capture/bubble phase ordering, unchanged trusted/nonzero calibration, bounded original events, and success/failure/lost-response cleanup. The explicit replay of the original Source31 registration string and unchanged product handler reproduces the missing bubble sample and observes the event in capture. This is a controlled portable phase harness, not browser or macOS input delivery. Replay receipt SHA256: `d81902be5a6ceb69b4ab9c690e0e8dd60c8c2250769d506d6f17c502e409557d`.

Independent review ran the four focused tests with zero skips and verified their exact frozen bytes, the retained 54 tests, the original registration replay, source/index bindings, unchanged input geometry/deadlines/native/product/readers and source/package inclusion. Review receipt: 11,648 bytes, SHA256 `26114608597007cba46a438f1aeeba3d14d542145d9ab64c32e98c00f8c14994`.

The unchanged support inventory has 518 owned files. The owner reader's source hashes cover 527 files: those 518 plus nine existing identity-service files. The packaged-source inventory remains 227 files and includes the changed runtime smoke driver. These are different inventories, not nine added source files.

A separate read-only review found no demonstrated producer/reader inconsistency in the later lock/privacy path. Its 13 reviewed files match Source31 exactly; receipt SHA256 `497eab2ca00f56d5cc71d3839d85011848d8ace8cc65a2ce0ef85ffe53961aa4`. The failed native run did not reach those gates, so they still need actual native verification.

## Release state

A new complete run of this exact source is required. The Mac publisher remains NOT_READY. No source candidate or publication is accepted from Source31; Mac publication still precedes Windows native activation. Original failed reports, archive bytes, timestamps and pass fields remain unchanged.
