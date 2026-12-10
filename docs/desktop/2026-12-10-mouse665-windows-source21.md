# Mouse 6.0.65 Windows Source21 — new-tab search placement

Source21 is prepared as a genuine merge with ordered parents Windows20 `337aad1b290492244534fecc10e7d7c3e4fad348` and actual macOS Source46 `fd99a2ea1555281d8a14da04c6e559c000841617`. The final source commit is assigned by the release coordinator after this reviewed integration; no execution result is implied by the merge.

## Original Source20 result

Original push run [48430282115, attempt 1](https://github.com/jeep-jim/OSMINOG/actions/runs/48430282115) completed with overall FAILURE. Public and renderer jobs succeeded. Primary job `148762344876` failed in installed step 11; the modern Windows job was skipped.

The completed original job log records the installed x64 verification marker at `2026-12-10T00:03:33.1535392Z`. The retained645 update scenario reached its WRITE, NATIVE and UI_ACCEPTANCE pass markers. The later fatal assertion was retained643 stage `native-new-tab-provider-suggestions`, at driver line 216:462, logged at `2026-12-10T00:04:38.2373766Z`.

Its saved baseline had `active: p1` and two original pane owners. The actual grid after the ordinary new tab and search retained those owners and added the new tab in `p3`, with `active: p3` and the corresponding split:

- Original p1: `70473a1e-3309-4515-903d-dd5454428552`.
- Original p2: `f2fe8008-b4bd-4290-a426-d97493fee8e0`.
- New p3: `6792a138-3b77-4422-8875-8dbdc0afbc3a`.

The Source20 producer captured `savedGrid` before the real `#new-tab` click, then compared the post-search grid to that pre-creation baseline. Current Windows65 intentionally places an ordinary new tab into the room. The new-tab operation and subsequent search therefore require separate observations.

The complete original log is preserved as OSMINOG Git blob `bcff995e1d77435e0c53daf73a49c7210d9b13b9` (137403 UTF-8 bytes). Original final run, attempt, jobs and artifacts responses are preserved in blob `272a83eaf5b49490692c35e17c42646a412a1d2c` (40936 bytes). The original native artifact is `16349932114`, 140024062 bytes, API SHA256 `e2e5cee6ed2d9f86a30a669a69e0d3f5a1fdc862c93ca7fb5793cfc675d0719e`. This diagnosis did not download that archive. Source20 remains a failed source execution.

## Bounded verification correction

Only the exact Windows `6.0.65` path records the pre-creation room and both original live page identities, the existing native creation click, the resulting room, and the independently read post-creation/pre-submit pane state.

The producer reuses the existing retained625 pre-submit helper and room-capacity transition assertion. The independent Python reader reuses the existing independent room-capacity transition algorithm. It binds the proof to the same room and snapshot epoch, original p1/p2 owners, exactly one new tab, exact expected p3 placement, active pane, tree, slots, and ordinary classic selection. The recorded creation input must belong to the existing native input ledger.

The saved search baseline is the independently observed post-new-tab grid. The original final exact grid comparison, original live page identity checks, provider/typed query/suggestion/load checks, native input, PNG and pixel checks remain in place. Missing proof, extra tabs, moved original owners, changed tree/active pane or any search-time grid change are refused. The historical reader's two-pane predicate is preserved verbatim for its prior scope. Product runtime, layouts, timing limits, workflows and publisher authorities are unchanged.

## Actual macOS Source45–46 integration

The incoming document verification driver is retained from actual Mac45. Its existing test file also has Windows-specific content, so the merge preserves the entire Windows20 `desktop/mouse-document-drop.test.cjs` prefix and appends exactly the new foreground helper and four regression cases, including Mac46's four source-file reads resolved through the test's own directory. The merged blob is `f081221b1722ab6ec7bc870b0e29132db3d4a908`; the exact prefix/suffix resolution receipt is `1619100c35af37dc71c018cf9d0be25d78869c44`. No Windows-specific test section is replaced by the macOS prefix. Fresh source CI must execute the combined tree.

## Regression evidence and remaining execution

The existing `tools/test_mouse665_windows_native_contracts.py` gains two focused methods and updates its existing current-Windows home-mark positives to provide the complete new placement proof. Its bridge uses the existing room-capacity test harness to execute the actual production `openPage`, actual room readback and transition helper, actual retained625 helper, the installed643 pre-submit boundary and its unchanged final grid predicate.

A controlled V8 execution of that bridge accepted the corrected boundary and reproduced the immutable Source20 boundary's assertion failure on the real two-to-three-pane production transition. The historical branch retained its old baseline and refusal. DOM boxes, native replies/input and page identity records in this execution were explicit test adapters; this was not Node, Python or installed native execution.

The added Python controls exercise the independent reader against missing or foreign placement, stale epoch, extra/lost tabs, moved owners, changed tree/active selection, malformed declared result, wrong pre-submit state, changed native identity and invalid creation input. Their Node/Python execution is pending the existing CI gate; no PASS is asserted here. Controlled replay details are preserved in Git blob `40a64e84a45b7b8f8a6739a25f2e7ef59522960e`.

Fresh acceptance still requires the complete new source run, including all four required Windows source jobs. No result in this document substitutes for that execution.
