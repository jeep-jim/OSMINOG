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

## Observed native success and publication

The alternate source is `3cd1efb98a71fbb8e80061a088b114afc537b918`. [Run 46448358437](https://github.com/jeep-jim/OSMINOG/actions/runs/46448358437), attempt 1, native job `141952842949`, completed successfully on macOS 26 arm64 at 15:33:14 UTC. Candidate artifact `15394207357` is 281418530 bytes, SHA256 `3cf9ff6cd154ac8a93644e27bd6c2aa6ba992015676e33c04d40d0f89dcf3d5e`. All four archive members and all 25 manifest report bindings were checked.

The actual unchanged published 47 application performed four trusted CGEvent clicks: settings, updates, download, install. The normal inset window was observed as 1008 × 661 at (8,39), with `maximized:false` and the original 800 × 600 minimum. Native update and separate application replacement both preserved the owned fixture's cookie, localStorage, tab, bookmark and preferences. This is an owned test profile, not the owner's real accounts. The automatically relaunched LaunchServices process has no direct-child exit code; its graceful exit is confirmed by the observed lifecycle. No physical-phone success is inferred. Raw [native update](evidence/mouse648-native-update.json), [profile replacement](evidence/mouse648-profile-upgrade.json), [sticky suggestion](evidence/mouse648-input-sticky.log), [Port UI](evidence/mouse648-port-ui.json) and [build manifest](evidence/mouse648-build.json) are retained unchanged.

The Mac15 repeat did not execute native steps: attempt 1 and the one bounded retry, attempt 2 / job `141959904321`, ended without acquiring a hosted runner. GitHub's [capacity annotations](evidence/mouse648-runner-capacity.json) explicitly identify macOS arm64 capacity constraints. They do not invalidate the independently successful Mac26 run. No further builds are requested.

[Publisher run 46452691347](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46452691347), job `141967174798`, passed from publisher commit `2063ae63eb8526beb67e8d7902617d6d5066b2e5`. [Release 6.0.48](https://github.com/jeep-jim/OSMINOG-Releases/releases/tag/quadro-macos-v6.0.48-arm64), id `463577473`, was published at **15:39:25 UTC / 22:39:25 Krasnoyarsk** on 30 November 2026. Its complete anonymous DMG download passed before feed activation. Existing Mac feed commit `30a99c7ddcaf759f018eb14be24a4c0a75a6b1e6` points to that exact file. The previous 47 release remains immutable. [Unmodified publisher receipt](evidence/mouse648-online-publication.json).

| Package | Bytes | SHA256 |
| --- | ---: | --- |
| Mouse-Browser-6.0.48-mac-arm64.dmg | 140972094 | `e03311903c82b09f43cb75a4fe4a818303116ce9ce8647a837381d5232d7849c` |
| Mouse-Browser-6.0.48-mac-arm64.zip | 141026138 | `e6351cb1f7196f853e6b68446c2ddfc417d026a584e1a15cd4666fec281448d9` |

The [unchanged published 47 updater](evidence/mouse648-public47-updater.json) independently discovered 48 through the public static channel, downloaded all DMG bytes and reached its verified `ready` state at 15:43:48 UTC. This public-network check ran on Linux; actual native install was separately verified above.

The site initially still served 47, retained as [first observation](evidence/mouse648-site-first-poll.json). It then advanced to 48, catalog Last-Modified 15:44:17 UTC. The [independent site check](evidence/mouse648-public-downloads.json) passed at 15:48:42 UTC: three localized/root pages and current catalog script, direct HEAD 200, exact Range 206 and complete own-domain DMG GET 200 / SHA256. GitHub small assets and release metadata match; the already completed unchanged-updater public DMG download is reused explicitly rather than downloaded again. Windows 46 and Linux 42 metadata are byte-for-byte unchanged; their installers were not downloaded or rebuilt.

The requested 30-minute target was missed. Work start 14:25:46 UTC to publication 15:39:25 UTC is 4419 seconds, or 73 minutes 39 seconds. This preview retains `fullAcceptance:false`, `physicalPhoneVerified:false` and `freshPublisherInstallVerified:false`. Android ordinary-camera QR requires the Port app and per-session screen permission; the new route has image only, without sound or remote input. iPhone uses a separate Apple system application; Mouse-native iPhone QR, embedded video and input remain unimplemented. The next required external evidence is a successful connection on the owner's actual phones.
