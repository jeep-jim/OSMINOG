# Mouse65 Source29 — bounded native observations and fixture initialization

## Original Source28 remains a failed run

Source28 is `e87f47e271b3ded82bad8f6df3315b05e418c503`, tree `8b3e2500144999950ec9b3769630e8fe17d3601d`, [run48218218056/attempt1](https://github.com/jeep-jim/OSMINOG/actions/runs/48218218056). Public readiness job148011394195 and portable/renderer job148011394454 succeeded. Native job148016465973 failed steps14,18,21. Candidate binding and publication did not run.

The native job completed compilation and callable-export checks, DMG/ZIP packaging, architecture/signature verification, Flash transfer/resume, avatar first use, installed UI/profile restart, document drops/byte preservation, and the actual published64 upgrade/Update scenarios. These successful steps do not turn the failed whole run into an accepted candidate.

The original job log records macOS26.7.2/build25G332, image `macos-26-arm64` version `20261130.0538.1`, runner2.338.2. Its321501 UTF8 bytes have SHA256 `6537169a759d782e09e80e8b8326791208803bd26ad365a4544d3b586a8edcf9`.

| Original archive | Artifact | Bytes | SHA256 |
| --- | ---: | ---: | --- |
| Public readiness | 16244601168 | 687 | `70221afb201a2a949fd379b3af075a9dd80838bbb0d0774a3cd539ab6c051985` |
| Portable/renderer | 16245261610 | 39604615 | `c8a3ea7da06698a925cc6340f8e3ddc79557db64a7f80a1027b2ac59932efc54` |
| Notebook failure | 16244039604 | 15246370 | `7e7254c4323689c139da423a80310ac8c46e9052d763db4f57903d80d3a16a6a` |
| Owner failure | 16246101650 | 1928771 | `9a90bb58ae2d08dfabe1d314cebede82779f950f83c177f938d276f78c646c50` |
| Complete native verification | 16246735675 | 35195757 | `bce1be31f45d11accdacb7fdbf7b25b578eff52f4d0e278690e013690f23ca23` |

All362 members of the complete native archive were read with CRC/hash verification. A local extraction hit ENOSPC; the incomplete extracted copy was removed only after every stored byte was checked against its original archive member. The original ZIP and independently verified selected account files remain. That local extraction error is separate from the three original native test failures.

## Sampler: the released object and the remaining helper are distinct facts

Dark selection and cancellation passed the actual reader. Light selection passed. Light cancellation request4 returned the genuine cancelled result after the one original Escape, but the same helper remained visible at the15-second boundary and subsequent failure capture: PID37748, window260, alpha1, onScreen true, bounds27,132,122,122. The pointer readback was8,113. Mouse's own window, Settings, page and selected color returned to their previous states.

At both the callback observation and failure observation, the new bounded lifetime receipt records callbackEntered/releaseQueued/releaseTurnReached true and activeReferencePresent/weakAlive false. The native completion marker is written during the queued release phase; its12.431ms interval from Escape is not a callback-return measurement. The final native probe began at14990.636ms, while its JS wrapper finished at15002ms; it was not accepted as a timely pass. The failure PNG still contains the circular loupe (12828 bytes, SHA256 `86f0dc804da3e87d3496355bca7a3d0cbd78534d9b066341437f51a3ccb1b138`).

These observations establish that the observed client sampler was no longer retained. They do not establish an AppKit defect or the remote helper's internal teardown ordering. Apple's [show documentation](https://developer.apple.com/documentation/appkit/nscolorsampler/show(selectionhandler:).md) specifies the application's main thread and asynchronous return. Its [WWDC21 example](https://developer.apple.com/videos/play/wwdc2021/10054/) uses a temporary sampler. Neither source supplies a requirement to add retention or a release delay. Source29 must not claim that changing ownership repairs this failure.

The next diagnostic is scoped to the original Escape and actual Mouse/helper processes, using public [per-PID taps](https://developer.apple.com/documentation/coregraphics/cgevent/tapcreateforpid(pid:place:options:eventsofinterest:callback:userinfo:).md) in listen-only mode. Apple's [callback documentation](https://developer.apple.com/documentation/coregraphics/cgeventtapcallback.md) states that passive listeners do not affect the event stream. Raw [source PID](https://developer.apple.com/documentation/coregraphics/cgeventfield/eventsourceunixprocessid.md), [target PID](https://developer.apple.com/documentation/coregraphics/cgeventfield/eventtargetunixprocessid.md) and [user data](https://developer.apple.com/documentation/coregraphics/cgeventfield/eventsourceuserdata.md) are diagnostic fields; an unknown value must never be replaced with an expected PID. A tap observation is not proof of internal AppKit handler completion.

## Owner: grid delivery passed; the later Nora animation did not

The exact version65 grid-delivery reader accepts the original pageGesture/nativeInputs: four trusted page wheel events, no shell wheel events, and exactly the two guarded physical Changed forwards. The old adjacent-room timeout boundary was passed. The failed receipt lacks top-level completedAt, so it cannot be promoted into whole gesture acceptance.

The later Nora click produced request(to1, immediate false) followed by completion about2.7ms later, without a moving frame/player creation. The original receipt does not record the relevant reduced-motion preference or animate capability. A particular immediate branch is not established. The animation acceptance therefore needs an explicit normal-motion precondition and exact restoration, while retaining its first-frame, timing, frame-count, input and live-page checks. This conditions the intended test scenario; it does not relabel the original failure as success or claim that reduced motion was its proven cause.

## Signed account: immutable64 initialization failed before migration

The first failure is register:close-avatar in the unchanged published64 process. Its startup log records mouse:settings-overlay rejecting with Settings document is navigating before MOUSE_READY6.0.64. The exact published64 source sets its one-shot avatarPrompted flag before the asynchronous open; failed acquisition hides the picker and leaves the pending choice unresolved. Both observations within the new20-second initialization gate show pending true, no avatar, and a closed/nonmodal picker. No Skip input occurred. Registration, password writing and65 migration were not reached.

Source65 already has a committed-document readiness queue. The predecessor package must remain byte-identical. A valid predecessor setup must use its existing visible UI and record the selected avatar choice, allowing only those expected profile fields to change. A closed pending picker cannot be treated as completion, and the fixture must not force a modal open or write profile storage directly. The keychain cleanup refusal remains part of the original failure; an empty diagnostic scan does not replace the required successful lifecycle evidence.

## Prepared Source29 changes and local review

The source starts from the exact Source28 commit. Three independently prepared patches are integrated, without overlapping files:

| Change | Files | Frozen patch SHA256 |
| --- | ---: | --- |
| Nora normal-motion scope, strict v2 reader | 4 | `a72af95f78ad8e52349b3da3937997f59e7a592a7b28fc4f8304517c3ed318d0` |
| Visible immutable64 avatar initialization | 4 | `17f5a95037c6f4302f6c09ccf7e856f6ce953b2d6ebec0a905ad811d816e559c` |
| Original Escape passive process-route observer v2 | 11 | `4565c17a9641c2c34f27f94be97a8a4dd0690411a7da02968bbdb5ba3061eac7` |

The Nora fixture reads the actual shell media preference and animation capability, applies `prefers-reduced-motion: no-preference` through its own CDP debugger for this existing opening scenario, then clears the override, detaches and verifies the inherited preference. Cleanup also runs on failure. The original click, first moving frame within 150 ms, at least three moving frames, capture ordering and live-page retention checks remain. The reader binds all three preference observations to the same shell document, exact owner and motion generations; boolean aliases for numeric identities are rejected. No product motion policy changes.

The account initializer retains the existing visible first-run Skip path. Its alternate path is restricted to immutable64 and requires the currently owned process's original bounded log prefix, exact startup rejection/frame and later readiness marker, complete document and closed pending picker. It makes one deliberate sequence of six guest or seven signed visible-control clicks to choose an existing common unlocked avatar and close Settings. Every click requires its actual trusted DOM acknowledgment. The original 20-second absolute deadline, unchanged unrelated-profile hash, explicit avatar persistence through registration and cold65 migration are independently checked. No manual path is available to65. Registration, password save/reveal, process lifecycle, native Keychain isolation and cleanup code remain unchanged.

The sampler observation uses two public listen-only per-PID taps, bound to Mouse and the exact currently visible helper whose executable is resolved from AppKit. It tags only the original two Escape objects through the existing post hook. There are no additional inputs, retries, sleeps, permission requests, helper manipulation, sampler ownership changes or functional acceptance substitutions. The two posts, up to eight observations per tap and three existing lifecycle checkpoints are bounded. Raw zero/unset source or target PIDs remain unknown; positive unrelated identities yield refusal counters only. Fullscreen and sampler observers reject simultaneous activation in both orders. Partial setup, disabled taps, missing observations and failure cleanup are recorded. Route observation does not prove internal helper handling. The original 15-second functional deadline and independent acceptance reader remain unchanged.

Root execution on the integrated source passed the following focused suites, with zero failures and skips:

| Suite | Passed | Original root log SHA256 |
| --- | ---: | --- |
| Editing tools, actual native-key harness, sampler success/failure and fullscreen evidence | 205 | `040cc88cae979ad80384a55d0f3ddb9cc29b54167da2f895a71fe7ca319ab927` |
| Nora native-input and motion Node contracts | 49 | `553816652d81da3de62e47ae263fedceea75b08895472e44fdb064d778cc6189` |
| Nora independent Python reader | 30 | `374c46aa11b59494cad20d62871fc78f80035d5db67c2614bd01831792e99362` |
| Account initialization Node contracts | 41 | `f5ad7ab135f7958466a514d426d4485cc34775fae935855aa72ddad7eb41c951` |
| Account independent reader and lifecycle wrappers | 35 | `7ca3c4e5c5580732b5431d7d8abe7204908c60dc91bf48b892859221844454a2` |

All 19 changed code/test files are included in the actual 513-file Mac source fingerprint. Both modified runtime smoke files are packaged. The two native headers are compile inputs, excluded from runtime ASAR only; the resulting native addon is separately hashed. These local tests do not compile AppKit or establish installed macOS acceptance. The next complete native run must do both.

The analogous Windows Nora correction is independently reviewed and prepared in tree `49e3c5c9c1a01daf8b8831560158561d0a05f658`. Its focused root execution passed 50 Node and 20 Python tests, and all 4114 indexed files match the prepared bytes. This tree is staged remotely without a new Windows commit, active ref or run. Windows native acceptance remains pending until after actual Mac publication.

Publication order remains macOS65, then Windows65. Acceptance requires a new complete successful source run and its original archives, followed by the fresh publisher gates. No Source29 native success, READY pin or publication is claimed by this preparation document. Public Mac64/Windows56 and unrelated channels remain unchanged. Mac remains ad-hoc; no personal physical-device acceptance is claimed.
