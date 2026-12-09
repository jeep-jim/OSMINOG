# Windows65: the existing plus is the room boundary

Reviewed code: `2cb366176e839a522788eae35c693253d9ee3aaa` followed by `006d4314fe2fe9c1a5d50941f81db194c7550ca7`, based on integrated Windows `6edbf0608688e59168c2153cc1bd1811f29237e5`. The final code tree is `0fca3bbf0dc75e3b24dff2d4d7b6541438827c8f`.

The 28-path port implements placed tabs, the one existing plus, then outside tabs. New assigned tabs appear immediately before the button; new outside tabs immediately after it. Sticky visibility and reserved width keep both the button and selected tab usable with 100 tabs. Existing page identity, placement, pinned pane, epoch and latest-request guards remain. Windows adapters, HWND capture and canonical d394 exact-source VM loader guard are retained.

The paired native and standalone renderer readers use the same newTab observation as reviewed Mac `3e48e7d8`, whose durable full handoff is remote `4bbc2023565c9db2a4962ae8787a80dd46debb28`. All 28 changed paths are in actual Windows source fingerprints; all 15 runtime paths are in the package-source map. No new workflow or proof family was added.

## Evidence and limits

`receipt.json` binds all original local logs and the independent `peer.json` scoped APPROVE. The first Node command recorded 173 cases: 160 passed and 13 failed. Nine capture test-loader failures were closed, and the final focused capture run passed all 15 cases. A stale fixture coordinate was also corrected after its original failure was retained. The canonical exported-function source inclusion guard and VM execution remain exactly as required by d394.

Four initial failures belong to the optional floating-overlay VM fixture imported by mouse-621.test.cjs: its absent htmlFullscreen fixture global. That fixture and the complete extracted layoutNow are byte-identical to base6ed, and mouse-621.test.cjs is absent from the mandatory Windows workflow command. The original errors are preserved; no baseline rerun, runtime failure conclusion or unrelated product fix is claimed. The affected plus selector assertion itself passed. There are 169 unique observed Node passes after the focused repair, with those four optional errors still recorded, rather than a successful whole initial command. Python passed 20 of 20 existing tests. Syntax and diff checks passed.

These are local source checks, not renderer, installed Windows or whole-source acceptance. The canonical owner will merge the exact code and evidence into its current preparation, preserve actual accepted Mac ancestry, include the owner's separate same-room swipe follow-up, and run the existing whole-source/native gates before publication. No active source, CI, publisher, feed or public package was changed by this handoff.
