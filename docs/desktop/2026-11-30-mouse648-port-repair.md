# Mouse 6.0.48 — Port repair requested after physical use of 47

## Owner direction and factual baseline

On 2026-11-30 at 14:25:46 UTC (21:25:46 Asia/Krasnoyarsk), work began on the owner's report that published47 required Android developer/debug settings, QR pairing did not connect their phone, Mac window discovery failed despite permission, and screen/control UI was unclear. The owner requested a usable repair within30minutes, then clarified easy Android/iPhone casting, larger controls and both themes; remote input must remain in scope. They additionally reported the layout-correction suggestion flashing and requested persistence until explicit apply/close. Private screenshots and typed content are not committed.

The previous47 release remains immutable. The existing profile path, partition, AppID, native updater and installer are preserved. Only Mac is built; Windows/Linux and AvtoCena are outside this work. The earlier direct authorization for an immediate preliminary online update remains applicable; no full acceptance or physical-phone success is implied by this request.

## Implementation

- Android: explicitly started LAN QR opens a local install page in the ordinary camera/browser. Its signed Port APK retains the existing per-Mac protected signing identity and Android package. After installation, the page opens the native app; both screens confirm the same code. Each screen-sharing session requires Android's MediaProjection permission. No ADB or developer settings are needed for this path.
- The native encoder emits bounded H.264 frames over the existing ECDH/AES-GCM/SAS channel. The desktop uses the existing sandboxed WebCodecs canvas decoder. The renderer must acknowledge readiness before the phone starts its virtual display; live status requires an actual decoded/drawn frame. Screen data is not persisted or relayed. Lock, privacy and disconnect close the owned session.
- This new Android route is view-only and has no audio or remote input yet. Existing ADB input remains in the additional-method section. Remote input for the simpler route remains outstanding; disabled/unimplemented actions must not be presented as working.
- Mac window discovery is lazy and separate from Android. Failed thumbnail discovery gets one zero-thumbnail retry; remaining errors distinguish granted permission from missing permission. No security permissions are bypassed or reset.
- iPhone: opens Apple's wireless iPhone Mirroring application, with its documented same-account/system requirements. This is an external Apple application. A Mouse-native iPhone receiver, QR pairing and embedded remote input are not implemented or claimed.
- Port's desktop UI is a compact single-column connection flow with large labeled actions, hover/focus explanations, contextual errors and retry. Android native controls honor system day/night; the phone installation page honors preferred color scheme. The desktop follows the active Mouse theme.
- Layout suggestion persistence is addressed in the same repair: retain the displayed proposal during ordinary typing and renew it in place, while preserving exact-field/range validation before applying. Navigation/privacy/profile boundaries still revoke it.

## Verification scope before native CI

Android source compiled against the official Android35 SDK; production JVM parser/crypto/QR/chunk tests22 and retained phone peerJS tests14 passed. Desktop LAN tests6 passed using real HTTP/TCP sockets, production Java crypto/chunk sender and Node receiver, explicitly owned loopback listeners and synthetic LAN advertisement. This does not exercise a physical phone, Wi-Fi router, install permission or Mac firewall.

Real Chromium repair tests8 passed, including actual H.264 WebCodecs decoding and painted pixels, no false input capability, failure visibility and private-state cleanup. Desktop all-mode10 and shell integration8 passed. Both desktop themes were visually inspected. Native Android theme has been compiled but not rendered on a physical phone.

Dedicated `.github/workflows/mouse-macos-port48.yml` preserves the existing47 workflow and honestly labels the48 scope as a focused owner preview. It must build the actual APK and Mac packages, run the current tests, verify signatures and actual published47→48 native updater/relaunch plus profile readback before the candidate is considered publishable. Public byte/download/feed checks remain a separate step. `fullAcceptance=false` and `physicalPhoneVerified=false` remain explicit.

## Status

Implementation and local checks are in progress. No published48, native Mac48 acceptance or successful owner-phone connection is asserted in this initial record. Exact source/run/package identities and the actual publication result will be appended after observation.

## First native run retained: driver geometry failure

Source `e8316d49f486d70e3bf44ac87019cca4e8220c72`, [run46442713331](https://github.com/jeep-jim/OSMINOG/actions/runs/46442713331), attempt1. Android job141931758098 passed and built the actual APK. Mac job141932451394 passed the focused source tests, actual browser Port/decoder/sticky-layout checks and native DMG/ZIP build/branding. It failed before the first update-button click, so no installed47→48 or48 profile readback is claimed.

Verified failure artifact15391515694 (402690B, SHA256 `45141fd74454e12ecccbc3c364400cc482d64ff6156696626e80300c18036a8e`) records a1440×960 predecessor window on a1024×768 CI display. The driver resized it to the full1024×684 work area at y25; macOS then reported `maximized:true`, correctly rejected by the unchanged normal-window click prerequisite. The driver's correction uses an8-point inset, yielding1008×668 at(8,33), while retaining the unchanged800×600 application minimum and all strict visibility/native-input/profile assertions. Four focused driver regression cases passed locally. Product/updater files are unchanged by this correction.

The failed run and its logs remain retained. Future failed builds also retain their DMG/ZIP bytes in a separately named `mouse48-unverified-build-failure-*` artifact, never accepted as a release candidate. At14:57UTC the30-minute requested deadline had passed;48 was not published and native upgrade success remained pending.

## Repeat run and alternate standard Mac runner

The geometry correction is source `4d6e1e66f5bb807df549d33ab5138ee4f4913105`, [run46445027107](https://github.com/jeep-jim/OSMINOG/actions/runs/46445027107). Android job141940044375 passed. Native Mac job141940949349 remained queued from15:00:29 through15:14UTC, with no runner assigned and no executed steps. This is an observed scheduling wait, not a new product failure or an asserted GitHub outage.

A separate `mouse/macos-port48-alternate` branch/workflow is prepared for the standard `macos-26` arm64 runner, confirmed by the official actions/runner-images catalog. It retains the same product files, APK build, strict native update/profile checks and artifact binding. The original Mac15 run remains intact. Publication must pin one exact successful workflow/runner/source/run/artifact combination; no latest-run selection, relaxed acceptance or physical-phone success is introduced.
