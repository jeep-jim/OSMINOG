# Mouse65 Source42 — Home drag before pointer capture

10.12.2026 KRAT. This correction changes the two Home evidence validators and their existing regression suites. The product drag implementation, native input driver, page ownership, timing budgets, final destination checks, transfer/layout/profile checks and release workflow remain unchanged.

## Original publisher failure

Source41 `62e599fe693bef070a350a2b5b17ef22aa6c53b5`, run [48381804371/2](https://github.com/jeep-jim/OSMINOG/actions/runs/48381804371/attempts/2), completed all three source jobs successfully. Its pinned publisher `4dc2435227926661c6a6ef6becbc198687be6545`, run [48396079372/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/48396079372), failed in fresh-macos job148636794062, step13, during installed-read. Preflight and prepare succeeded; publish and website were skipped. The failure remains unchanged.

The original native artifact16332513989 is 53,585,601 bytes, SHA256 `ffa3a807fcc5ca525f284c0927e9479ddb3ef9c00e9ac56f726f13f3542a183a`. Its original `mouse65-native/installed-read.json` is 20,854,218 bytes, SHA256 `5264159540d10542120ff774d5a0a1b2d799ff6d0e122ad9d5f194c4d2ebd41d`.

After the local executor failed, isolated read-only diagnostic workflows retained the original report and exposed only bounded diagnostic fields. The exact second drag is in [diagnostic run48407730762/1, job148674519998](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/48407730762/job/148674519998), prefix `MOUSE65_MAC_RAW_DRAG_DETAIL`. These collector successes are not native acceptance runs.

## Proven mismatch

The original failure is the second Home drag, moving an outside window to desk-1. Both theme/capacity views and the first reorder drag had completed. The second drag contains all18 successful native posts and17 trusted pointer observations.

At1796849540129, the first observed pressed move reached (290,368). It was already outside the source select bounds (252.25,339.5,64.125,22), so its real DOM target was a background DIV: source=false and captured=false. The original owner remained current and connected; the mouse pointer and pressed button were unchanged.

The shipped product requests pointer capture inside that first threshold-crossing move handler, after movement reaches6px. The actual gotpointercapture event followed at1796849540134. Every subsequent pressed move and the release targeted the original captured owner. The release at1796849540531 independently hit the current visible desk-1 destination. The following lostpointercapture was at1796849540534. The pre-cleanup observation also recorded the transferred tab in desk-1. Cleanup restored the original workspace.

Both the JavaScript assertion and independent Python reader incorrectly required every pressed move to target the source before capture had been acquired. The original source assertion therefore rejected a valid pre-capture DOM event. This is not an observer listener-order change or a product drag fix.

## Scoped correction

- A trusted down event must still target the original source.
- Pressed observations must retain the current connected owner, connected target, same trusted mouse pointer, left button and exact posted native path.
- An uncaptured move outside the source is accepted only before an actual subsequent owner capture, with its original DOM target equal to the independently observed hit.
- Acquisition must be a trusted event for the same connected owner and pointer, after an observed movement reaches the shipped6px threshold. Capture-state observations must correspond to the actual transition ledger.
- Captured and post-acquisition pressed moves must target the original owner. A release that still reports capture must also target that owner; the existing destination-target branch remains available only when capture is absent. Destination identity, unique/current visible hit, geometry, release coordinates and the separate live transfer/layout/profile checks remain intact.
- Millisecond timestamp ties allow only states actually witnessed at that capture boundary. They cannot supply a missing capture event.
- Post-release lost capture may observe the transferred chip already removed. Acquisition and pre-release ownership remain strict.
- Future Home failures retain a bounded8KiB stack alongside the existing name/message and raw diagnostics.

## Verification status

The existing JavaScript suite now executes the shipped threshold/capture/release handlers together with the actual serialized observer, including a coalesced first move that leaves the source before capture. The independent Python suite covers the matching proof contract. Both include refusals for missing or false capture, foreign pointers, stale owners, untrusted events, changed DOM hits and wrong endpoints, plus valid post-release detachment. Both existing negative groups also reject a release that claims active capture while targeting the destination instead of the original owner.

A bounded V8 diagnostic replay of the exact verifier function against the unchanged original drag rejected it under Source41 and accepted it under this correction. Seven negative mutations remained rejected. That replay used a strict plain-JSON assert adapter and is not a Node, Python or installed native suite result.

Actual Node/Python suites and a new whole source run remain pending at preparation of this document. The source and publisher success gates still apply before publication. Original publisher4 FAILURE is not converted into a successful release by replaying its diagnostic evidence.
