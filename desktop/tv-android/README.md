# Mouse TV 1.0.1

An independent, lightweight TV edition of Mouse. Its package is `black.mouse.tv`;
it does not replace or read the Android phone app's profile. Production code uses
Android's system WebView and native Java views, with no bundled Gecko/Compose
runtime. The existing Mouse Android EasyList and RU AdList snapshots are reused
through the conservative native adapter in `filter/`.

## Controls

- The large home search and address bar open a remote-friendly Russian/English
  keyboard. Every key and action is reachable with up/down/left/right/OK. A USB
  or Bluetooth keyboard also works.
- The arrow **Cursor** button is immediately beside the address bar. With an
  air-mouse remote or mouse that sends Android pointer events, the laser follows
  actual physical pointer movement. Hover/move and native clicks/wheel continue
  through WebView; a remote's OK can also click the laser's current position.
- Relative mouse motion is accepted through Android's captured-pointer API and
  relative-source generic events. Capture is requested from the Cursor action
  only for a device advertising a relative pointer source, and released on Back,
  home, modal input or fullscreen.
- An ordinary remote's D-pad is a fallback: move the laser, hold to accelerate,
  OK to click, keep moving at the upper/lower edge to scroll. Back returns focus
  to the toolbar. Software cannot add gyroscope movement to a remote that does
  not send motion data to Android.
- Back closes fullscreen video, the keyboard or settings first, then returns to
  the toolbar/history/home, and finally exits. No Menu key is required.
- Settings contain light/dark interface themes, global protection, a per-site
  exception and reload. The chosen theme and protection policy persist locally.

## Mouse Port

Home and Settings expose **Connect a phone or Mac**. Mouse TV advertises
`_mousetv._tcp.` while its Activity is visible; the QR selects a private LAN endpoint
and contains a 256-bit pairing key. A new controller requires local TV approval.
The QR expires after five minutes. Remembered keys are encrypted using AndroidKeyStore;
there is no plaintext storage fallback. The UI offers separate disconnect and forget
actions. Discovery carries the stable TV identity, never the secret or pair ID.

The authenticated receiver opens HTTP(S) links, displays pages full screen, accepts
up/down/left/right/OK/Back/Home, and can play a direct HTTP(S) media URL in its own
video document. Page `opened` and actual media `playing` are separate states. The
browser does not extract arbitrary movie sources or promise control of cross-origin
embedded/DRM players. A direct media URL is fetched by the TV, not relayed by the
phone. Closing the controller connection leaves the TV browser and player running;
the phone can sleep and reconnect. Exiting Mouse TV itself closes the receiver.

See [`../tv-link/PROTOCOL.md`](../tv-link/PROTOCOL.md) for the exact framing,
authenticated command allowlist, cancellation and replay rules. This feature grants
no Android OS input permissions and does not use Accessibility, ADB or mirroring.

## Platform and playback scope

The APK is for Android TV / Google TV, Android 8.0 (API26) or later, with an enabled
Android System WebView provider. The launcher advertises Leanback, landscape,
a TV banner and no required touch screen. It is not a VIDAA, Tizen, Roku or webOS
package. Hisense branding alone does not identify a television's operating system.

Actual WebView video fullscreen callbacks are implemented, and the native test
plays a bundled MP4 through the installed browser. Arbitrary streaming services,
DRM, codecs and 4K playback depend on the device, WebView and the service. Camera,
microphone, geolocation and protected-media identifier permission requests are
denied in this minimal version. No promise of every service playing is made.

The theme styles Mouse's interface; websites retain their own appearance.
Known advertising/tracking requests can be filtered, but ads embedded in a
video stream may remain. See the filter adapter README for precise supported
rule syntax and WebView interception limits. Subscriptions are bundled for this
initial release, not refreshed in the background.

## Build and acceptance

Use JDK17, Gradle8.11.1, Android platform35 and build-tools35.0.0. AGP is pinned
to8.9.2. ZXing core3.5.3 is the only production Maven dependency and only encodes QR;
no bundled browser engine or Compose runtime is added to the TV application.

```sh
gradle :app:testDebugUnitTest :app:lintDebug :app:assembleDebug :app:assembleDebugAndroidTest :app:assembleRelease
gradle -PmouseTvTestBuildType=release :app:assembleReleaseAndroidTest
python3 ../tv-link/test.py
```

Release APK signing belongs to the owned release publisher. Test artifacts are
kept separate. `TvNavigationTest` performs five installed-app tests using real
Android UI/input: D-pad keyboard, theme/filter persistence, actual filtered
loopback traffic, D-pad/physical-mouse hit testing and real MP4 playback plus
fullscreen/Back. It records PNG/XML under the target app's external
`files/tv-evidence`. The fixture server runs only in the instrumentation package;
it adds no production bridge or endpoint. Relative/physical remote hardware and
the owner's television still require device verification.

`TvPortTest` adds three installed-app checks: local approval and real encrypted
socket D-pad/page opening; owned MP4 decoder time advancing after sender disconnect,
reconnect, pause/play and revoke; rejected pairing, wrong secret and replay refusal.
Evidence is captured only after the QR disappears, so pairing secrets are not stored
in screenshots or UI dumps. The twelve-second `tv-port-fixture.mp4` is generated
with FFmpeg lavfi (solid colour and silent audio), not third-party movie content.
These tests are acceptance requirements, not a claim that a particular physical TV
or phone has already passed. Android TV/Google TV and VIDAA remain separate platforms.

`mouse-tv-cross59.yml` is a separate, explicitly dispatched acceptance job for two
installed apps. Both source-build artifacts must come from the same exact source
SHA and successful named build jobs. The phone API35 AVD uses the real Mouse Port
screen to pair, send the owned video URL, sleep its actual display, wake/reconnect,
pause and play. The TV API31 AVD uses real Mouse TV local approval and its actual
WebView decoder. The host independently reads phone power state and requires the
TV's `currentTime` to advance while that phone stays asleep. The host TCP forward
is only CI plumbing; production uses the authenticated LAN socket. The receipt
binds all four installed APK hashes and retains `physicalPhoneVerified=false` and
`physicalTvVerified=false`. QR keys are removed from ephemeral files before
evidence export; no pairing UI screenshot is captured.

The launcher geometry comes from `desktop/mouse/mouse-head.json`; the banner is
reproducible with `generate-banner.py` and Pillow. The test-only MP4 is a generated
three-second solid-colour frame with silent audio (FFmpeg lavfi), not third-party
film content.
