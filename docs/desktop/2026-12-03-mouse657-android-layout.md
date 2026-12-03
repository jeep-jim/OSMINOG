# Mouse Home 6.0.57 — Android layout from the owner's center reference

## Scope and source

On 3 December 2026 (Asia/Krasnoyarsk), the owner requested **only the Android interface** to follow the center phone in the supplied screenshots. The second screenshot identifies the icon source as MingCute Icon 3.1.0. Mac/Windows 6.0.56 and Linux 6.0.42 remain unchanged.

Product base: `22c3bb33d13f6a422a8e86e9f80a27cf52e65591` (`mouse/desktop56`). Fresh source `main` was checked at `a5287a100d32593dde29f18ab84eb0a170bc5aad`; it contains subsequent website delivery documentation, but not the Home55/desktop56 implementation. New work is isolated on `mouse/android57-layout`. No existing branch or published package is rewritten.

The current production Android baseline is Home 6.0.55, package `black.mouse.home`, version code655, minimum26/target35. Feed `channels/mouse/home-android.json`, blob `30d840d7abee03e9317d02d4317f6587cc6f956d`. The existing signing certificate SHA-256 is `d0f552cda0525bb67de53c8dabd5452f3ad84afe5f0bc2746d506f310f4497bf`. The real production55 APK is 269916079 bytes, SHA-256 `85c3a52f32391247229a83d643590c52aad4b4afc15ef5a55b0b453034f98bab`.

## Intended behavior

- Five native header controls: Mouse ID/menu, Flash, Home, Port, theme. The caption comes from the authenticated account; the reference's ID2 is never hardcoded. Home is centered and returns to the room overview. The visible Mouse menu exposes account, settings and existing browser commands.
- Five room positions beneath the header. Existing room IDs and custom names are preserved. A missing room is created only after an explicit room tap. Larger text/narrow screens can scroll the room strip.
- Three columns and four portrait rows on the normal portrait viewport. The first slot adds a window; unused positions remain empty. Actual open pages have their own title/favicon/available local preview. Additional windows remain reachable by scrolling; the overview does not delete or cap existing data.
- The address/search field and the original purple pixel glasses sit above Android navigation/keyboard. Google artwork is shown only for the selected Google provider. The existing provider settings remain operative.
- Home is presentation state, not navigation to a new URL. A live Gecko session, form and scroll position survive the round trip through the overview. Searching from Home while a live page is selected creates a new window. Browser presentation grants are disabled while the overview is visible.
- Glasses switch between private and normal windows, returning to the previously selected normal window. Private windows stay memory-only until explicitly closed. Flash/Port/account actions remain unavailable in private mode. The settings, vault, sync, consent, package identity, profile schema and signing key are retained.
- Both light and dark themes, actual Russian/English UI, system insets, keyboard interaction, restored room/window data and normal page navigation remain part of acceptance.

## Assets

The Android-only VectorDrawables use unchanged MingCute Core Regular paths for `usb_flash_disk`, `cast`, `contrast`, `classify_add_2`, pinned to upstream commit `9dc7d3ad074fb16477096a6a8109a6467d0e2fe3`. Apache-2.0 text and conversion attribution are bundled. See [MINGCUTE_ICONS.md](../../desktop/home-android/MINGCUTE_ICONS.md).

The Mouse head and burrow retain the established Mouse artwork. The flat glasses are extracted without altering the desktop toolbar paths/colors. The four-color Google identifier comes from its versioned official SVG. See [HOME_ICON_SOURCES.md](../../desktop/home-android/HOME_ICON_SOURCES.md). These two resources are not tinted like monochrome toolbar icons.

## Verification and release gates

New Android-only CI: `.github/workflows/mouse-android-home57.yml`. The production build is code657/version6.0.57. The isolated, CI-only updater fixture is debug code658/version6.0.58; it cannot become the release artifact. Existing compile/unit/lint, welcome/navigation/credential/file/Port/icons/sharing/update-policy/Flash durability/process death/interop and native updater gates remain enabled. No desktop build is selected.

`HomeLayoutNativeTest` adds three installed-UI groups: reference control order/grid and both themes; actual web form/session preservation across Home, rooms and private mode; narrow screen/larger text with reachable slots and the native keyboard. Existing layout assertions are changed specifically for the owner's new placement; old bottom-burrow/52dp top-address expectations are superseded, not presented as current acceptance.

Local scaffold checks: the 15 updater refusal tests and five bounded-boot helper tests passed; new Python/YAML syntax and scope checks passed. The separate publisher57 scaffold passed 52 refusal tests, including independent raw layout evidence checks. Icon XML, exact source geometry/color, bundled license and `git diff --check` were checked. **These checks do not prove an installed APK.**

Before publishing, record the exact successful source SHA/run/attempt/jobs and every artifact member digest. The publisher pin remains fail-closed until those proofs exist. It must sign the reviewed unsigned artifact with the existing owned key, install the real55 package, complete its existing welcome before seeding, then update55→57 without uninstalling or repeating welcome. Existing IDs, dark/English settings, bookmark, normal windows, HttpOnly cookie, localStorage, app UID and process-death restoration are independently read back. The source's native reference screenshots are also inspected visually.

Only the Android feed may advance. The existing Windows/Mac/Linux feeds and old assets must remain unchanged. Completion requires release metadata, exact signed package/certificate, feed, and full public HTTPS download verification from both release origin and mouse.black. Physical-phone verification remains unclaimed.

## Current checkpoint

The actual57 APK compiles. The sixth native run passes reference themes, live forms, room/private transitions, post-scroll room/raw tile bounds, committed populated-grid capture, popup, retained data and the real debug657→658 system updater. Its only failure is a stale cached keyboard-text observation: the actual pre-cleanup PNG shows the complete query, while the UiAutomator XML still reports an empty field. **No signed57 release or public57 download has been verified.** A new exact-source run must verify the scoped fresh keyboard read below; publication stays closed.

### First source attempt: retained Flash provenance

Source `3f0b1704091588ca5f8fd232c8ec7af1891b3a62`, run [47022765936/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47022765936), build job143968308450 stopped in the existing common suite: 166 passed, one failed. Android compilation and native acceptance did not run. The failure is retained, not relabeled as success.

The bundled Android55 Flash runtime still had its original correct bytes, but Desktop56 changed five desktop-specific Home status sentences and one CSS mode-row rule. The old provenance expected the prior desktop source hashes. The transfer, crypto, home-share protocol and base CSS are byte-identical between those versions.

`tools/home57-flash-bundle.cjs` now derives the same Android55 bytes from the current source through exact-once presentation replacements, then requires each of the six outputs to match its pinned published55 SHA-256. Provenance records the true current source hash, resulting Android hash and exact transformations. `--check` writes nothing. All six runtime assets were independently compared to exact published Android source `6ebc2150562538ef6c60ed49a01ba13c432ef3e0`; they remain unchanged. The original provenance/bridge test stays enabled and passed4/4 locally. The new derivation refused 21 tested mutations/missing/duplicate/unknown inputs.

The next source also separates the native window-ID and URL retention assertions so an ordinary asynchronous title update cannot falsely fail the Home round trip. No profile/navigation assertion is removed.

### Second source attempt: Android-test package boundary

Source `75e50511e5ffa86b12f42f20e967c7f38b180ac0`, run [47023851526/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47023851526), build job143971855880 passed the167 common tests, compiled the actual debug app and ran its unit tests. Compilation of the new instrumentation test then failed because `PortBrowserAccess.snapshot()` is deliberately package-private. Native tests and publication did not run.

The test now reads that Boolean condition through an **androidTest-only**, same-package `HomeLayoutPortProbe`. The production visibility boundary stays unchanged; the assertion still requires both the browser-sharing view and Port grant to be absent on Home. Test count and evidence schema stay the same. This correction requires a new exact-source build.

### Third source attempt: installed reference passes; transition diagnostics

Source `2763daf6f903e2caf056951306dc3b8056027e5a`, run [47024899714/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47024899714): build job143975289626 passed compile, unit/lint,167 common checks and exact package binding. Native job143977407324 failed only `layout` and `home`; the run is not accepted for signing.

Unsigned artifact15681600729:268499667 bytes, ZIP SHA-256 `a2cbca22c1a7a66b5c06b1e0833337a5a8b3a8315a2c2bf263c7ab4796701e1b`, four members independently checked. Its actual code657 APK is269934877 bytes, SHA-256 `5c13e23bbc09651aa7cf4372d41672eba706cea536c017385af7be1bca2af27a`. Failed native artifact15682505508:10067188 bytes, SHA-256 `c62d2192360e0a392d6585460c1c5aa7d3a4b9a4ccc00cb515c7d3cd17d45dd9`; all213 members checked.

The actual reference test passed: normal1080×2400 viewport, density2.625, header72dp, rooms48dp, bottom search72dp, twelve315×376px portrait tiles. Dark/light and Russian compact PNGs were viewed; their XML coordinates match the JSON, centered Home and actual safe insets. Welcome3, credentials3, web files2, Port3, icons3, sharing3, update policy3, Flash durability3/process restart2/interop6 and real debug657→658 updater passed. These successful groups do not override the failed overall result.

The retained-form test passed its Home and room round trips but could not locate the original tile after private→normal. Its normal-window and private-not-persisted assertions had passed. The old failure watcher ran after fixture cleanup, so those screenshots cannot prove the exact state at the failing click. The next test captures the live profile, rooms, all/visible windows, overview and device configuration **before** cleanup; its navigation and assertions remain unchanged. Each room/privacy overview now has its own Compose key, so it cannot inherit another context's lazy viewport or accessibility subtree. This change is not claimed as a proven fix until the same native gate passes.

The popup failure shows the new Gecko host painted and bound to its session but unfocused, while the bottom address editor unexpectedly owns focus and the IME. The new host now receives a single posted focus handoff after layout, guarded by exact active session/view, attached/visible/window-focus state and absence of the overview. Existing-page address editing does not execute this handoff. The popup accessibility assertion remains enabled. The focus contract was read in the exact Gecko161.0.20261118180411 source JAR from Mozilla:898711 bytes, SHA-256 `1bce143ea2e4283993369f7876ab694f063fdf7be744d6099d0070fac9c4b072`.

The narrow fixture's unconditional cleanup Back could close an empty Home, then mask the original failure with a configuration timeout and use a disposed Activity for profile restoration. It now explicitly finishes the Activity before changing size/density/font, verifies actual device settings, and launches a real new Activity. Cleanup restores exact original settings, profile and windows through the live Activity, retaining any primary failure. The three layout tests and successful proof schemas stay unchanged.

### Fourth source attempt: transitions pass; narrow accessibility and updater preparation

Source `4e31cb64bbd86dbb47a3124d0d4249469a19c7da`, run [47028706851/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47028706851): build143987955395 passed. Native143990252284 passed the reference and retained-form/room/private layout tests, all6 ordinary Home tests including the real popup, and normal-window/theme process restart. Credentials, web files, Port, icons, sharing, update policy and all Flash groups also passed. Overall native still failed `layout` and `update-button`, so this source cannot publish.

Unsigned artifact15682334733:268497868 bytes, SHA-256 `1c98b800cd86f7757b3cf6134813cc6694a5b8d6e56afaa80a6e845a075bdf7b`; APK269931869 bytes, SHA-256 `15f3a148259ac3214495576a274e1672e191c4df343f0062ddb0513883575666`. Native artifact15684110454:8624105 bytes, SHA-256 `9517b19694859a3a7b90d2a97f97257ef47d8906d3f9f57d3f9c3f0c29ebcf1c`; all178 members checked.

The new pre-cleanup narrow evidence establishes actual720×1280 pixels,320dpi,font1.3 and the correct retained profile. Its PNG shows the last complete row at y790..1016 (226px high), but XML still lists the initial slots0..8 and no slot11. Four rows require `4×226 + 3×20 = 964px`; the viewport is688px and the actual scroll is276px, exactly matching the PNG. This is an outdated accessibility traversal after a successful physical scroll, not an unreachable row.

The exact Compose BOM2026.09.00 selects UI1.12.1. Its official source JAR SHA-256 is `8ddde80690da97cd840c6f8f59c608701f9e42c245f12f0eabc1434db57e0273`. `onLayoutChange` invalidates the provider's geometry, while the notification enablement predicate deliberately excludes a UiAutomator-only consumer with no enabled accessibility services. This is a source-supported compatibility mechanism; the next evidence records the actual enabled-service count, manager and touch-exploration state. No TalkBack failure is claimed.

The grid now announces a real subtree change through the public View parent API once after scrolling settles at a different position. The callback is guarded by the current coroutine, attached/visible/focused host and unchanged settled position. It changes neither geometry nor scroll nor focus. The same strict native slot/bounds and independent PNG/XML checks remain; the test does not clear its accessibility cache or manufacture nodes.

Updater preparation was still in `idle`: its failure PNG/XML shows a focused retained address editor, native keyboard, visible close-search control and intentionally hidden header. The fixture now clicks that actual close control, then requires IME=false, unfocused address and the visible menu before continuing its unchanged Settings/check/download/system-install route. Candidate657→658 identity, signature and preservation gates remain enabled.


### Fifth source attempt: native test groups pass; independent bounds and updater readback

Source `a7a54c29cf46f5eada522e0c7284d64d0ae4192b`, run [47032094294/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47032094294): build143999162399 passed. Native144001705844 passed all three layout tests, all six ordinary Home tests, normal-window/theme process restart, welcome, credentials, web files, Port, icons, sharing, update policy and every Flash group. The receipt records only `update-button` as failed; the overall source is not accepted for signing.

Unsigned artifact15683234601:268505250 bytes, ZIP SHA-256 `ef12f3d319ecfcdc87a76fab1a88fc841de9855fc80cd29da2cb98fbc40cf4d0`; actual code657 APK269939461 bytes, SHA-256 `b4fa3b9e515b8238d95de57eeb8b709d390158677e005a30fe2587727f033787`. Native artifact15685916290:8161302 bytes, SHA-256 `8cc40935fff0142537286170dcc58f33ddcbdaa1d08cfa2221fb076f65d6be56`; all184 members independently checked against the GitHub artifact record and their complete bytes.

The unchanged narrow acceptance now locates the complete last slot at `[483,790,688,1016]`,226px high, on the actual360dp-wide screen at fontScale1.3. Its native keyboard test also passes: the address row ends at y658, exactly the keyboard top. The final-slot and keyboard PNG/XML coordinates agree with those JSON values. The diagnostic confirms AccessibilityManager enabled, zero enabled accessibility services and touch exploration false. This establishes the UiAutomator-only condition described above; it does not assert a TalkBack defect.

The updater's real `prepareRealUpdate` test passed: Settings/check/download completed, the exact candidate reached verified-ready, and unknown-source permission was initially absent. The host then relaunched the real MainActivity in the same checked process. Its first fresh hierarchy read returned `ERROR: null root node returned by UiTestAutomationBridge`; the deliberately removed output file remained absent, and recovery was not enabled at this boundary. No menu or Install tap occurred. Later final PNG/XML show the normal Home controls with no IME; runtime-errors is empty.

The next source adds only this observed post-instrumentation return to the host's existing bounded readback allowlist: `update-menu-button`,60s. It may retry at most three fresh XML reads within that original deadline, never replay `am start`, menu/Install taps or other actions. PID, package/signature, actual system confirmation, installed-byte and retention assertions remain unchanged. Scoped refusal tests cover the boundary and preserve fail-closed handling for unreviewed stages, unrelated errors, malformed XML and exhausted budgets. This readback correction is test orchestration only; it does not alter updater behavior.


Independent validation of the full Source5 layout artifact found a further real accessibility geometry defect before signing. The narrow JSON records room touch targets before scrolling, when all five are96px/48dp tall. The later XML shows rooms0/2/4 ending at y298 instead of308. The first scrolled row's clickable children retain logical bounds y298..524, while their outer slots and painted content are clipped to the viewport at y328..524. Those three columns cover rooms0/2/4 completely in x and subtract their bottom10px from the reported available accessibility region. The independent publisher reader correctly refuses this mismatch; it is not relaxed.

The exact Compose1.12.1 `NodeCoordinator.touchBoundsInRoot` traverses clipping ancestors with `clipToMinimumTouchTargetSize=true`. Each ancestor uses its own `minimumTouchTargetSize`; the ordinary48dp value permits the child top to protrude by up to24dp. Therefore a plain extra clip is not sufficient by source inspection. The next source explicitly clips the lazy viewport and gives only its layout nodes a zero expansion configuration, while restoring the captured original ViewConfiguration inside every item before its real tile nodes. Tile and child controls keep the original minimum touch targets; the viewport's clipping step restricts their exposed region to the visible grid.

The native test repeats the full header/room48dp geometry assertions **after** scrolling, immediately before recording the final narrow screenshot/XML, and verifies the visible tile controls stay inside the actual scroll viewport. The twelfth-slot, keyboard, data-preservation assertions and independent reader remain required. This correction must pass on a new real native run before it is described as fixed.

Visual review also found that Source5 `home57-populated-grid.png` and `home57-preserved-form.png` are identical89850-byte frames, SHA-256 `d022182a664cda8d85e512b0942319f06e32aa471f8eeaa7800f13b6d06f2e0e`, although the populated XML already contains the correct real window tile. Capture took the preceding rendered frame during the Home transition. The next test must await the actual visible grid/window and a committed rendered frame before taking the screenshot. No prior image is edited or relabeled as a passed populated-grid proof.


### Sixth source attempt: viewport and updater verified; keyboard observer cache

Source `25616f03def0a9c38879943a4f5c3b78b9a5f54c`, run [47035543358/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47035543358): build144010691958 passed all compile/unit/lint and host gates. Native144012945765 passed all groups except `layout`. Layout tests01 and02 passed; test03 passed post-scroll geometry and keyboard placement, then failed its immediate selector for the exact focused query.

Unsigned artifact15685443430:268502692 bytes, SHA-256 `6e3abb64e1c217669145e0a7cff3501bc909e5b84941505ba985b7d11d7b14ce`; actual657 APK269938825 bytes, SHA-256 `d696f2724fafc0437994ed951c2f2e2f59fab3758e27c3e330eab23f702fe31c`. Native artifact15687440046:9643273 bytes, SHA-256 `bc4617253c93799ff9bf2031113298ed94b26f8c22f8b33cd00d0a336f36e65c`; all228 members checked. This failed overall run is not accepted for signing.

All five scrolled room nodes now retain y212..308,96px/48dp height. The first visible row's clickable nodes now start at y328, matching their actual viewport, and every native empty-tile target lies inside it. The populated PNG now shows the real grid and retained window tile; it differs from the prior live form capture. These results confirm the viewport-only configuration and committed-frame changes on the actual emulator.

The exact debug updater completed657→658 through Android Settings and the system installer, with package replacement and retained-data checks. Receipt candidate SHA-256 is `49ee1dbce464e13617754cbe7b7fae53ab65a8c0975d5df54b08da014cb78db5`; it is an isolated CI fixture, not a production release or the required signed55→57 acceptance.

The pre-cleanup narrow failure PNG visibly contains the full `mouse keyboard fixture` query and caret. Its standard XML records `home_address` focused=true but text="". Thus this evidence establishes an observer-cache mismatch; it does not show lost input. Exact Compose1.12.1 invalidates its provider on semantics changes but deliberately omits event dispatch for the UiAutomator-only, zero-enabled-service configuration recorded here. Direct UiObject2 getters refresh the node, while the text selector traverses the cached tree.

The next source changes only the test's keyboard read. It waits for the real focus/IME before a single text entry, reads the exact focused value through fresh native getters with a bounded wait, awaits its committed frame, then requires the public [UiAutomation.clearCache()](https://developer.android.com/reference/android/app/UiAutomation#clearCache()) API to return true before the unchanged exact-text selector and standard screenshot/XML dump. API34 introduced this read-side cache operation; the fixture runs API35. It changes neither app state nor text nor focus, does not repeat the input action and does not edit the XML. This deliberate scoped change supersedes the earlier blanket no-cache-clear choice for keyboard observation only: all grid notification,48dp and raw viewport assertions execute before it. No new production text notification or TalkBack repair is claimed. The independent publisher reader must still match the real final text and geometry.
