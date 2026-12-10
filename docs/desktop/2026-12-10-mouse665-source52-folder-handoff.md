# Mouse65 Source52 — observe the owned folder handoff before the next native input

## Original Source51 evidence

Actual Mac Source51 is `74d2facb781dd7f5337223f9f1a3792f7d5cc09e`, [source run48471142290/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48471142290). Public and renderer jobs passed. Native job148899922986 step12 failed at04:38:15Z in the retained connections check. The original installed-write and installed-read receipts both passed; the failed connections-write report has stage `flash-completed-receipt` and error `Account fixture timeout: account trusted native pointer #library-close`. This failed source is not accepted for publication.

The original UI artifact16366982287 was retrieved once:17,523,003 bytes, SHA-256 `577fe16dc4a413c666af45fa5811684d51a7b74b06464c8c05d3d1bb23ad2627`,175 safe members, all CRCs valid. Original binding/diagnosis receipt is OSMINOG blob `149043df30ab9c89a94bca15358de2cdbdefb873`. Raw connections report is blob `1e5c3eef938c3b74a7c739b0636a2375df7a1164` (347826 bytes, SHA-256 `d43b2bc861445bac73532b0c38aa5b0c46453b5187f0fa41da21bf9003716c01`).

The previous trusted action requested the real Downloads row folder reveal. The next pointer was posted at1796877479686 to screen(993,113), client(993,83), with successful warp and post access. A native blur followed at1796877480023; the foreground readiness sample at1796877480049 observed app/window/contents inactive. The only later native mouse witness was mouseLeave. No trusted matching pointer move arrived during the original12-second deadline, and no click was posted. Geometry remained inside the work area, the DOM hit target was current and no-drag, and visible page views did not cover this point.

The report does not identify the app that became foreground. Attribution of the original blur to Finder is therefore a hypothesis, not an established observation. The concrete fixture defect is narrower: `history()` considers the synchronous `shell.showItemInFolder` call record sufficient, then proceeds to screenshot and the next Mouse click. That return does not establish completion of the external foreground transition. The completed-receipt `shell.openPath` route likewise waits for its operation result without observing the external foreground state.

## Scoped correction

The existing CI-only native probe gains one passive public AppKit readback, `testWorkspaceFrontmost()`. It requires the existing native-input permission gate and the main UI thread. One current `NSWorkspace.frontmostApplication` sample returns only a time and three booleans: the application is active, the foreground process is this process, and the foreground application is Finder. It emits no other application's name, identifier, PID, window title or file path. It installs no observer and does not activate, terminate, click, or change another application.

Only the existing owned-downloads folder calls use this boundary. Immediately before delegating to the unchanged real shell operation, the fixture records and validates its current own foreground state. Its existing folder-action wait then requires an observed Finder foreground state before any later Mouse focus or native input. The wait retains its original deadline and polling mechanism. The real operation is called once. Receipt data is stored separately from the persistent download history, preserving the existing write/read equality, file identity, content hash and durable receipt checks.

The native click driver, number of inputs, pointer/click evidence, timing limits, independent readers and full source/publisher workflows are unchanged. There is no repeated input, fixed sleep, synthetic DOM success, ignored rejection or OS helper termination. Source51's original failure is retained.

## Verification scope

The existing Node native-click fixture suite passes36/36. Four added groups execute the actual current fixture functions and shell-wrapper registration: delayed Finder presentation prevents the following close, both real folder routes remain single-call, unrelated paths and failures preserve delegation, and foreground observations remain strict. The same regression against immutable Source51 fails specifically because its actual history function reaches the library close while Finder is still pending; it does not fail from a missing helper export. Exact logs and byte/peer review are recorded with the final integration receipt. Local Linux checks cannot compile or execute AppKit. A fresh complete Mac source run must compile the native module and exercise both actual folder routes and the later close action; the unchanged publisher must then repeat installed acceptance before publication. No future native success or publication is asserted by this document.

## Primary API references

- [Electron shell API](https://www.electronjs.org/docs/latest/api/shell/): `showItemInFolder` performs the file-manager reveal; `openPath` returns its operation result.
- [Apple NSWorkspace.frontmostApplication](https://developer.apple.com/documentation/appkit/nsworkspace/frontmostapplication): current foreground application.
- [Apple NSRunningApplication.bundleIdentifier](https://developer.apple.com/documentation/appkit/nsrunningapplication/bundleidentifier): used internally only to classify Finder.
