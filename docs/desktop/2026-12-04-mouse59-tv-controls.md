# Mouse 6.0.59 — desktop Port removed, phone TV remote

## Owner decision, 2026-12-04 (Asia/Krasnoyarsk)

The owner cancelled Port completely on desktop, including the TV sender prepared
in the previous candidate. Android becomes a television controller: connect,
visible pointer, touchpad and sensor air mouse, quick switch back to the browser,
and explicit one-action handoff of the current page/movie to installed Mouse TV.
The TV must continue its own playback when the phone is locked.

Source work is on `mouse/tv59-remote-desktop-off`, continuing the unreleased
`cc2efb02238df2defbcd6026e08217778c69f17d` and merging the current main
`dbb93a93d4605b474f9be708a7a5fe8b23663e79`. Current main website changes,
including the cancelled VIDAA route, are preserved. Versions remain phone/Mac
6.0.59 and TV1.0.1 because the previous candidates were never published.

## Recovered facts

The previous Android source run47138006097, Mac47138006085 attempt2 and
TV47138006087 completed successfully. Cross-app run47138006110 failed; the
separately pinned corrected host harness47142235977 succeeded. Android signed
preparation47143161181 succeeded including published58-to59 upgrade.
Publish47143161225 succeeded only in preflight: actual publish and website jobs
were skipped. These runs do not establish a public59 release or acceptance of
today's changes. Previous packages, source SHAs and failed run history stay intact.

## Implementation boundaries

- Mac: no Port/TV service, renderer API, menu command, button, dialog, included
  assets or Bonjour TV declaration. Old phone pane reconciliation retains
  ordinary tabs/rooms, profiles, cookies, localStorage, Flash and Home Share.
- Phone: QR/local approval and remembered LAN pairing; independent DLNA discovery
  for supported direct media URLs; touchpad, bounded ordered cursor commands and
  sensor air mouse. Bluetooth HID is a separate standard pairing path for TVs
  that accept a mouse/keyboard; actual support and connected state come from the
  platform callbacks. No system-wide control is claimed for the Mouse TV LAN path.
- TV: an authenticated controller gets a visible native cursor. Movement, clicks
  and scrolling enter only the Mouse TV Activity with actual view/WebView hit
  testing, including full-screen pages. Local trust/revoke dialogs refuse remote
  input, and a remembered reconnect cannot dismiss a revoke confirmation.
- Locking/closing the phone stops its control input; it never sends stop/pause to
  the TV. The TV fetches and plays its own media. Opening a webpage is not the
  same as starting its movie, and cookies/passwords are not transferred.

Android's official MediaProjection documentation says screen projection stops on
phone screen lock (Android15 QPR1+). This release does not promise lock-proof
screen mirroring and does not restore capture/Accessibility/ADB/scrcpy.
Source: https://developer.android.com/media/grow/media-projection

Bluetooth HID supports compatible remote mouse/keyboard input while the phone
controller is foreground; it does not transport video. A physical TV, phone
sensor and Bluetooth pairing have not been tested in this cloud workspace.
Source: https://developer.android.com/reference/android/bluetooth/BluetoothHidDevice

## Verification plan and current checkpoint

Local: strict JSON/crypto/TCP tests for signed bounded cursor deltas, replay and
approval; desktop Port absence and retained profile/update contracts. Native
instrumentation retains the original test identities and adds actual left/right
page hit targets, wheel scrolling, immediate cursor visibility and reconnect
against a still-visible local revoke dialog. Dedicated TV upgrade tests seed
settings, native file and cookie under installed1.0.0 before replacement1.0.1.

Required fresh source runs: Mac installed arm64 app and58-to59 native update;
phone build/lint and installed feature/retention tests; native Android TV; paired
phone+TV playback with independently observed phone display off. The previous
successful host sleep observer is reused with exact current source provenance.

Before public release: unchanged Android/TV signers and application IDs, actual
predecessor upgrades without data removal, exact artifact hashes, Mac-first
publication followed by identical prepared signed phone bytes and signed TV,
then readback of public download bytes and feeds. Until those steps complete,
publication and physical-device acceptance remain unconfirmed.

`physicalPhoneVerified=false`, `physicalTVVerified=false`, `physicalBluetoothVerified=false`.

## Additional desktop UI decision, same release

The owner supplied screenshots and requested macOS-style window controls, distinct
expand and restore arrows, and correction of temperature/theme, text and language
panels in the single-tab layout. A quick panel must float above unchanged page
bounds, without the full-width empty strip shown in the screenshot, and close
when clicking or tapping the free area outside it. These changes are in scope
for the same59 candidate; native installed verification is required before release.

All four source workflows now share change triggers. A desktop-only fix must
produce new phone and TV builds too, so cross-device and publication evidence
can refer to one exact accepted source rather than mixing revisions.

The next owner screenshots add two Mac chrome requirements to the same build:
all top/bottom tool icons have a transparent idle background and show a
background only on hover; grid-mode tabs have exactly a one-pixel gap, occupy
the header height without a top inset, and retain a one-pixel lower separator.
Existing functional focus/active indicators remain visible and accessible.

The source workflows already declare manual dispatch. When an exact manual
build is selected explicitly, cross acceptance now permits that declared event
while retaining repository, branch, source SHA, workflow, job, artifact bytes
and attempt checks. Automatic discovery continues to select push runs only.

## Final local implementation checkpoint

All requested Mac controls, quick panels, hover-only tool backgrounds and grid
spacing are implemented together with Android TV controls. Two independently
reviewed quick-panel defects were fixed: a correction bubble now rejects on an
outside completed click, and a late native layout reply cannot reopen a closed
panel. The phone HID driver is isolated behind the Android28 SDK boundary;
late callbacks from a previously selected Bluetooth host do not overwrite the
current connection state.

Local affected desktop suites:97 passed,1 skipped,0 failed. The skipped test is
the actual-DOM tones check because Chromium is unavailable here. Update-driver
contracts:7 passed; Python upgrade contracts:12 passed. Explicit source-event
identity checks:3 passed. These are not installed-package or physical-device
acceptance. The full DOM checker and Mac CGEvent gate now include the requested
menus, real unchanged viewport/scroll/storage, arrow states and1px geometry.

Publisher preparation is saved separately on
`OSMINOG-Releases:mouse/review59-remote-desktop-off`, commit
`4f58464a62aec3f4c8ebe3bb30d09ed6a5c9a235`; all source pins are inactive.
Mac publisher tests20/20 and TV publisher tests12/12 passed locally.

Initial source API commits5b77f157/a64b70ef/fe86e899 were saved and read back,
but no source Actions runs were present when checked. Their absence is not a
success or a known diagnosis. Fresh source builds, installed checks, signing,
production upgrades, publication and website byte verification are outstanding.
No new installer or public channel was published at this checkpoint.
