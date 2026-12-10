# Windows65: one clock for native menu evidence

Scope: local successor of detached review runtime `669c5c9ab0428f9b7e5a7327e476c9362aac0340`, whose product base is `35711e857d59302855f4aba506caec1e734bf5f6`. Preserve canonical29/Mac53 ancestry, Windows title prevention and measured footer placement. Installed native acceptance remains pending.

## Original result

The isolated [run48485431087/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48485431087), source `d30b1663d4c57dd9e33a0f195826a50f3e687631`, failed its first button scenario. Original artifact `16373091711`: 9488376 bytes, 87 members, SHA256 `e822a7e520d75c879f296d236398aa5bc3177a432eda0f4fef89caa2533479d1`. ZIP hash, member CRCs and paths were verified. Its unaccepted installer was not downloaded.

The complete popup moved to `(109,497,279,352)`, ending at849 before taskbar860. All six recorded before/after ownership observations for the two reference frames and actual acquisition report `foreignOverlap=0`, `ownedMenuOverlap=1`. The four original reference/source/frozen PNGs independently decode to identical RGBA pixels; the recorded menu mask has 79294 stable pixels and no missing pixels. These partial results do not turn the failed diagnostic into acceptance.

`evidence/notebook/native-menu-capture65.json`, `failure.current`, records native `deliveredAt=1796883442183` but JavaScript acquisition `startedAt=1796883442178`: the unchanged upper-bound assertion fails by5ms. Native completion2641 and JavaScript close2637, on the same1796883440000 epoch base, also invert the reader's completion/close ordering by4ms. Delivery is stamped before the synchronous JavaScript callback; completion is stamped before the adapter closes the popup. No old timestamp is changed by this candidate.

## Pinned source explanation

[Electron44.5.0 main initialization](https://github.com/electron/electron/blob/435b189742416c5a05019b72baf6313b328cdcd6/shell/browser/javascript_environment.cc) uses Node's MultiIsolatePlatform. Its pinned [Node24.21.0 platform](https://github.com/nodejs/node/blob/955266bfdd854cd280dffd47548673914484e4c0/src/node_platform.cc) sends the wall-clock call to V8's platform clock. Pinned [V8 Windows Time::Now](https://github.com/v8/v8/blob/fedd021b538607860f9c56e5c193ad8dcd4f2bb1/src/base/platform/time.cc) interpolates from a `GetSystemTimeAsFileTime` baseline using elapsed TimeTicks, with resynchronization. Main-process `Date.now()` is therefore not the native addon's direct FILETIME sample.

The original native `now()` directly samples `GetSystemTimeAsFileTime`, converts100ns FILETIME units to integer Unix milliseconds, and supplies queued/delivered/completed/menu timestamps. Actual [CPython3.12.10 system-clock code](https://github.com/python/cpython/blob/v3.12.10/Python/pytime.c), used by the Python observer's `time.time_ns()//1000000`, uses the same Win32 API and epoch conversion. Replacing only the native call with `GetSystemTimePreciseAsFileTime` would not establish the same function as the pinned main-process V8 clock.

## Narrow producer correction

Expose a separate read-only `capturePriorityClock()` scalar through the existing Windows addon and main-process adapter. It calls the unchanged native `now()` and follows the existing status API's installed UI-thread restriction. It does not require foreground ownership, mutate snapshots, post input, capture pixels, change serials or affect menu dispatch. The build's existing native-export check requires the new method. No renderer/preload API is added.

The installed layout-menu producer samples this scalar at its14 cross-compared milestones. Existing `observeOwnWindow` and `runKeySequence` accept an optional `wallNow`, defaulting to their previous `Date.now`; the native-menu caller passes the scalar at the original observation/acknowledgement boundaries. Returned Python receipts are kept verbatim.

The existing system-menu producer uses the same provider for10 internal row/acquisition/refusal timestamps and both key-sequence calls. Its already-native menu shown/closed timestamps are unchanged. Its two outer proof timestamps retain the original `Date.now`, as do all three owner entry/completion/process-exit timestamps. The frozen system reader compares this outer proof only with the owner envelope; it does not compare those two fields with internal native rows. The owner reader also orders gesture completion, system proof and theme start in their original JavaScript domain. Preserve that original sequence, `common.ownerStartedAt`, all deadlines, READ/guest modes, account HTTP, fullscreen, gesture and theme producers. The scalar provider is passed only to the WRITE system-menu call.

All frozen Python readers, inequalities, menu/source observers, serial checks, one-input/one-capture rules, thresholds and budgets are unchanged. The existing3500ms monotonic observation duration and6000/8000ms JavaScript polling deadlines keep their original clocks. There is no offset correction, added tolerance, historical timestamp rewrite or global clock replacement.

## Local validation and remaining gate

Regression executes the actual menu producer bodies with the recorded5/4ms skew, including the real passive menu-close wrapper. The old producer fails the delivery and completion ordering assertions; the new producer passes. Two further actual-helper tests verify sampling at the owner-observation and key-acknowledgement boundaries, while preserving monotonic duration and original child output.

The three targeted suites report original15 PASS/7 FAIL and candidate19 PASS/3 FAIL. Four clock regressions change from failure to success. The same three unchanged `captureOriginalScreen` tests remain blocked by this host's missing npm Electron dependency; no replacement Electron module or test bypass was introduced. The focused actual owner forwarding/startup tests report original1 PASS/1 FAIL and candidate2 PASS/0 FAIL. All seven changed JavaScript runtime files pass syntax checks.

The final successor changes only the owner/system outer clock boundary and this scope note relative to detached669; the14 layout-menu samples,10 internal system samples, native scalar and four clock regressions are unchanged. The focused owner forwarding/startup checks were repeated on the final successor:2 PASS/0 FAIL. These checks do not compile or execute the Windows addon. The existing bounded installed diagnostic must verify actual event chronology with the unchanged readers; the eventual full source and publication gates remain mandatory. The original failed run and its acceptance flags remain unchanged.
