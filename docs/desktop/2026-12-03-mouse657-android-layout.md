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

Implementation and the source/publisher scaffolds are prepared. **No native57 run, signed57 release or public57 download has yet been verified.** The next step is exact-source CI and review of the installed application's screenshots.

### First source attempt: retained Flash provenance

Source `3f0b1704091588ca5f8fd232c8ec7af1891b3a62`, run [47022765936/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47022765936), build job143968308450 stopped in the existing common suite: 166 passed, one failed. Android compilation and native acceptance did not run. The failure is retained, not relabeled as success.

The bundled Android55 Flash runtime still had its original correct bytes, but Desktop56 changed five desktop-specific Home status sentences and one CSS mode-row rule. The old provenance expected the prior desktop source hashes. The transfer, crypto, home-share protocol and base CSS are byte-identical between those versions.

`tools/home57-flash-bundle.cjs` now derives the same Android55 bytes from the current source through exact-once presentation replacements, then requires each of the six outputs to match its pinned published55 SHA-256. Provenance records the true current source hash, resulting Android hash and exact transformations. `--check` writes nothing. All six runtime assets were independently compared to exact published Android source `6ebc2150562538ef6c60ed49a01ba13c432ef3e0`; they remain unchanged. The original provenance/bridge test stays enabled and passed4/4 locally. The new derivation refused 21 tested mutations/missing/duplicate/unknown inputs.

The next source also separates the native window-ID and URL retention assertions so an ordinary asynchronous title update cannot falsely fail the Home round trip. No profile/navigation assertion is removed.

### Second source attempt: Android-test package boundary

Source `75e50511e5ffa86b12f42f20e967c7f38b180ac0`, run [47023851526/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47023851526), build job143971855880 passed the167 common tests, compiled the actual debug app and ran its unit tests. Compilation of the new instrumentation test then failed because `PortBrowserAccess.snapshot()` is deliberately package-private. Native tests and publication did not run.

The test now reads that Boolean condition through an **androidTest-only**, same-package `HomeLayoutPortProbe`. The production visibility boundary stays unchanged; the assertion still requires both the browser-sharing view and Port grant to be absent on Home. Test count and evidence schema stay the same. This correction requires a new exact-source build.
