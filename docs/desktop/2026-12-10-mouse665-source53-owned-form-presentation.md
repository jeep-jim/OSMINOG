# Source53: signed-upgrade form presentation boundary

## Original failure

Source52 `cc6f2129c7e677ffd003c0672c4824b02c0a40be`, [run 48475044493/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48475044493), completed with FAILURE. Public and renderer jobs passed. Native job 148912682789 passed UI/Connections, notebook, documents, owner/Nora and the published64 update checks; only step 21, the signed-in64/v1-vault upgrade, failed. No Source52 pin or publication is accepted.

The original current65 report stopped at `read:save-while-locked`, then `await-focused-form`: `trusted owned form focus accepted by password manager (not ready)`. Its final DOM sample was complete, visible and focused, with hit-testable controls, but no active username field and no PasswordManager form context. Its existing events list recorded input/submit only. It does not identify the recipient or focus state at the earlier pointer press. The later `owned-process-exit-unverified` cleanup error remains a separate failed guard.

Original verification artifact 16369319896 is 49,050,359 bytes, SHA256 `9add32839f26686e4bc84b38d8cf499ebf68b896fe8878564fd24e93a38c0235`; all 531 safe ZIP members passed CRC. Original `account-upgrade65.json` is 12,862 bytes, SHA256 `cd6ba23d90ca59e397c808339732ca9cefcb89244d8e90e2b7ed61ce814730f0`, preserved as Git blob `b6a8b951f38317ae98b9c254dda5f182c58d2463`. The complete native log is 319,665 bytes, SHA256 `831075e5e8643a74edfebbf51706554e84c742f9cf0df0299a9e9d63ff53ded6`, blob `96366bf0c0904acb46b2cfecd9bc3af2caeb5985`. Original bytes and failed conclusions are unchanged.

## Proven readiness gap and scoped correction

`MouseTest.openPage()` awaits `showClassic()`. That path selects the tab and renders the shell, then schedules `requestLayout()`; it does not await the native layout acknowledgement. The former driver predicate joined DOM visibility/hit tests to `classicTabId`, but neither native view placement nor window/page focus. This is a concrete readiness gap in the fixture; the original report does not prove that it caused the Source52 failure.

The current65 signed-upgrade driver now awaits the existing `layoutNow()` through the existing test-only `MouseTest` surface. A dedicated, gated main-process observation checks the actual ordinary tab, active account/room, exact loopback login URL, native view attachment, visibility, selection and bounds. The driver joins those bounds to the current shell slot and page viewport, then performs one ordinary window/page focus preparation. A fresh observation must confirm window/page focus before the original single CDP press/release. The target point and native clip are rechecked immediately before that press.

The main operation requires the existing test profile, `CI=true`, Darwin, app version 6.0.65, the exact signed-upgrade probe argument, and a trusted shell frame. It refuses private/transition/locked/closing state, other accounts, providers, side pages, wrong rooms and nonfixture URLs. Geometry must be finite and positive before its single focus preparation can be consumed. Its receipt contains identifiers, boolean state and bounds; no form values or credentials.

All preparation uses the existing 20-second form/candidate deadline. An expired awaited layout or final pointer guard cannot issue a late press. No additional pointer click, DOM field focus, submit, retry, deadline increase, permission request or product password-policy change is introduced. The immutable64 path does not call the new operation. Existing PasswordManager visibility/nonce/form checks and all vault/cleanup assertions remain in force.

At most 32 pointer/focus observations for the three owned fixture controls are retained separately from the existing input/submit ledger. They record trusted-event flags, timestamps, coordinates, fixed control IDs and focus state. Native view/keyboard-focus introspection and trusted CDP events do not establish physical user interaction on a Mac.

## Validation

The actual existing `node --test tools/mouse665-account-upgrade.test.cjs` suite passed 49/49 tests (1.424 seconds wall time). It executes the actual driver, main-process presentation helper, pointer dispatcher, password-page/manager functions and existing renderer subscription with controlled OS boundaries. The installed65 positive case observes one layout acknowledgement, one focus preparation, the original three page click pairs, two credential insertions and one submitted candidate. Controlled late layout, missing presentation/focus, expired pointer dispatch and changed process/account/selection/bounds/focus refuse before credential input. The existing64 cases retain their prior path; their adapter refuses any call to the new65 operation.

An isolated copy with the exact Source52 driver and the same final test reproduces the old form-focus timeout: zero layout acknowledgements, zero focus preparations, one mousePressed/mouseReleased pair at model time0, zero credential insertions and zero submits. The current main helper remains available in that controlled oracle, but the old driver never calls it; the failure is the original premature input behavior, not a missing symbol. Original focused and parent logs have SHA256 `1049282edb0766638a5a6dec2c8c3a0cea9819fbafe01ddce176f7edd6ce2b35` and `28bed73023e1cb866c6dca105a115f19aad23e77a33571c06f1d347314109788` respectively.

The existing whole source workflow already executes this suite. Full installed source and publisher verification remain required; local tests do not establish native acceptance or publication.
