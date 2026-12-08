# Source18 retained new-tab VM dependency

The original full portable attempt on `4ade95b88a961eb7b6b983cc641b6a213c9d3d5c` remains failed. Its first block passed; the second stopped at the two-file room-capacity command with 27 tests, 26 passes and one `roomTabsUI is not defined` error. Later blocks were not run. The original failing log is copied without changes and bound to the original full-preflight manifest/receipt in `receipt.json`.

The real browser declares and initializes `roomTabsUI`; the legacy VM test omitted this dependency and `MouseTabOrder` after the real boundary-placement call was added. Only that existing test is changed. The VM uses a presence marker for the room UI (the extracted action reads only its truthiness) and the actual unmodified production boundary/placement modules. A retained outside tab makes the new assertions distinguish boundary insertion from merely appending or skipping the call. The persisted order, slot map, header partition, IPC waits, active Home mount and original polling interval are checked.

The exact mandatory `node --test mouse-614.test.cjs mouse-665-room-capacity.test.cjs` command ran once from this isolated worktree's desktop directory and passed all 27 tests with no skips. Full original output and exact command/return code are retained. Actual imported Mac65 `OWNED_FILES` already contains the changed test exactly once (487 total); no fingerprint edit is necessary.

No product, smoke predicate, wait, workflow or gate was weakened. No full portable rerun, Chromium or installed native test was performed here. Root owns the subsequent whole four-block run in a fresh output directory.
