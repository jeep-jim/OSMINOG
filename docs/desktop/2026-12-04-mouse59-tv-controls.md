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

## Source 2a3ba59b: first installed verification and corrections

All four push workflows started for
`2a3ba59b9ce09270c43e3338a18cce6417fb772c`, attempt1. Cross-app run47243364748
completed SUCCESS; Android build job144739693450 passed compile/lint/unit gates
and its installed job was still running at this checkpoint. This revision is
not accepted for publication because the following independent gates failed.

Mac run47243364819 passed public readiness and the Port/profile4, UI69,
update-driver7 and Python12 checks. Its full DOM step failed before opening
the application: downloaded Chromium reported `No usable sandbox!` on the
Ubuntu24.04 runner. Installed arm64 job144743955972 was skipped. The correction
adds a scoped AppArmor profile for the exact resolved Playwright executable,
keeps `chromiumSandbox:true` and the global restriction enabled, and passes the
same executable to the checker. YAML and actual shell syntax were checked;
launch and UI success still require the next run. Chromium documents this
executable-specific approach at
https://chromium.googlesource.com/chromium/src/+/main/docs/security/apparmor-userns-restrictions.md.

TV run47243364716 built successfully, then installed tests passed7/8. The
failure was `TvPortTest.localApprovalAndSocketDpadOpenRealPageInFullscreen`:
remote OK did not hit the actual WebView HTTP fixture after the phone cursor
appeared. Artifact15793980376 is1054386bytes, SHA256
`14c88cdd995732718632d781252cea6ad5a4a8f89372686e1ea746d4b2fb700a`.
The legacy pointer used its own drawing-view dimensions although the new
cursor can keep that view GONE before layout. Input is dispatched into the
WebView, so coordinates now use the actual WebView dimensions and pending
initial centering waits for a positive viewport. An explicit initialized flag
preserves valid zero edge coordinates. The original real HTTP-click assertion
is unchanged; a main-thread geometry receipt now records both views before
the first D-pad action. The failed artifact did not record dimensions, so a
zero-size overlay is a source-supported diagnosis, not an observed value.

Both corrections received independent review. Failed runs remain part of the
history; neither a successful cross run nor a local syntax check substitutes
for new same-source Mac, phone, TV and cross acceptance. Release pins remain
inactive and public versions are unchanged at this checkpoint.

The cross SUCCESS above has a precise limit. Artifact15793041618 is294506bytes,
SHA256 `8d866fdfa388fbbbc8b4ec6f5a1519f255cabeffbeab8e08e2dca333c5a77834`.
It records display off and PowerManager noninteractive, with the TV decoder
advancing from3.768337s to5.176607s, followed by reconnect/pause/play. However,
`phoneKeyguardLocked=false` and `phoneSecureKeyguardConfigured=false`; this is
not evidence of a phone protected by a configured secure keyguard. The next
same-source cross gate therefore also requires a real configured lock, continued
TV decoding during that lock, genuine system unlock and renewed control.
Publisher review commit `67df42cb13ee08c1737f8e7716416e11669f7348` refuses old
display-only evidence and requires strict lock/unlock booleans while preserving
the existing playback, APK and instrumentation checks. Its15 refusal/upgrade
tests passed locally and received independent review; all pins remain inactive.

Android run47243364728 subsequently completed SUCCESS in both build and installed
job144744883331. The next source preserves the phone product code while rebuilding
its changed cross instrumentation. The secure-lock fixture is limited to the
fresh Actions AVD `mouse_cross_phone`, verifies that no credential exists before
setting its per-run private PIN, and refuses physical/other devices. Native
assertions require KeyguardManager device/keyguard lock throughout the TV decoder
observation. Unlock uses the actual SystemUI PIN keypad; the configured credential
remains present until the host cleanup after proof completion. Seven focused
host refusal/cleanup/redaction checks and three source identity checks passed;
Kotlin compilation and actual secure-lock playback require the new CI run.

## Source bc5a851b: UI fixture and asynchronous cursor readiness

Source `bc5a851bdf84fcdd0be156b6eaf7d300c66cad0a` started all four push workflows.
Android47247248908 compiled the changed Kotlin instrumentation and completed its
build/lint/unit job successfully; installed checks were still running here.

Mac47247248721 now launched Chromium with its sandbox enabled and completed all
light/dark UI assertions, including hover backgrounds,1px grid geometry, panel
mouse/touch dismissal, alpha/pixels and minimum-window checks. Its final
`errors=[]` assertion refused `N.homeShare is not a function`: the preserved
Home Share indicator requests its initial state at startup, but the DOM fixture
omitted that native method. Artifact15793952746:2553612bytes/SHA256
`a63c4017466e663c8634756bfebd7661c993a210e72a88a67fa2d6976385be9e`.
A three-line fixture method now returns the real inactive `{active:false}` state
and rejects other actions. No product code or UI assertion was changed. Local
syntax, actual fixture VM execution, real inactive-state comparison and refusal
checks passed. The installed Mac job was skipped; DOM screenshots are not
installed Mac evidence.

TV47247248815 built successfully, but native8 tests again had1 failure before
navigation: the test dereferenced a not-yet-created `remote_pointer_overlay`.
Artifact15794798500:1047010bytes/SHA256
`a8b46036c81bcf3a066a68bc8cddb14b2e4dfb1a84fef4be01a1530a431234da`.
The active-window QR lookup returned no element at01:59:05.644UTC; the null-view failure followed
at01:59:05.785UTC. The controller posts connection handling to the main thread,
so successful TCP acceptance and dismissed QR do not establish Activity view
readiness. The test now waits, within its existing bounded deadline, for the
actual cursor to exist, be shown and have positive dimensions before retaining
the original strict visibility assertion. It sends no cursor command to make
that condition true. The general visibility reader still refuses missing static
views. No geometry receipt exists in this failed run, so the earlier viewport
coordinate repair remains unverified by this run.

Cross47247248825 failed before the application exercise. Its phone AVD reached
`sys.boot_completed=1`; TV `emulator-5556` did not reach that condition within
the360s per-device deadline. The boot step ran01:59:26–02:06:14UTC. No cross-result
directory had been created, and the redirected emulator stdout files were outside
the upload path, so GitHub returned zero result artifacts. The raw job log is
59102bytes/SHA256 `d361e356d8f8a93ce017eae681ff65f114317a41a16383e5061bcc7366cc445c`.
The deeper TV boot cause is unknown; this is not a failed keyguard assertion.
The next workflow will preserve bounded boot diagnostics and start the phone
and TV cold boots in sequence, retaining each360s deadline and the same images
and emulator resources. Reduced startup overlap is a fixture adjustment, not a
proven diagnosis of CPU contention. Secure-lock acceptance remains outstanding.

Android47247248908 subsequently completed SUCCESS including native144755456250.
Verified unsigned artifact15794263258:268519748bytes/SHA256
`5e21702376a89fbb6ed4b13426e87d3f0010ffa17eb0365e23ecd8ef96f98c5c`;
native15797201280:10294373bytes/SHA256
`37399640c8f38bf9937818a6a5b1868ac5346e39f319edda1e72df69b595f6e8`.
The sender's three native TV cases and retained Home/vault/Flash/update gates
passed. Its local receiver fixture does not establish actual TV video or secure
keyguard acceptance, and the entirebc5 source remains rejected for publication.

The sequential boot helper and workflow are implemented. It starts TV only after
the phone's real boot-completed readback, rejects late readiness after360s, saves
up to1MiB per emulator boot log, and bounds each failure diagnostic to16KiB and3s.
The existing always-upload step now sees boot evidence even before application
exercise. Six bootstrap order/deadline/diagnostic refusal checks and three retained
source provenance checks passed locally. Native device startup and secure-lock
success remain to be established by the next exact-source run.
