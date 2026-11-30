# Mouse 6.0.49 — embedded Android control with scrcpy and separate iPhone architecture

## Current instruction — 1 December 2026, Asia/Krasnoyarsk

The owner explicitly requires continued implementation, not a new proposal: the phone should feel like an ordinary Mouse grid pane, support mouse and keyboard interaction, reconnect with little effort, and keep the Android physical display off. Android must use scrcpy; iPhone must have a separate architecture with accurately stated platform limits. The main Android path below supersedes the earlier companion-only approach. The earlier work is retained as an alternative connection method.

Working source is `jeep-jim/OSMINOG`, branch `mouse/port49-scrcpy-control`, based on main `b2cb6abb0572664f3759b70c5ff064f5b4825e86`. The unpublished49 checkpoint from `mouse/macos-port49` was restored without changing the old workspace. Only Mac desktop is in this release scope. Previously published48 bytes, Windows/Linux releases and AvtoCena are outside this change.

## Primary Android implementation

### Connection and identity

The Android page now leads with USB setup and the saved-device list. The user enables USB debugging and approves their Mac on the phone. Mouse enumerates the authorized USB device, reads its actual Wi-Fi address, enables the ADB network transport when needed, connects, and verifies the stable device serial before saving it. The confirmed Wi-Fi connection immediately opens the phone pane. Subsequent connections use the saved phone entry; there is no manual IP/port entry in the ordinary flow.

`desktop/mouse-port-wireless.cjs` owns discovery, identity checks, bounded connection attempts and per-profile persistence. It prefers an already authorized TLS wireless transport, then known mDNS services, and falls back to the remembered private IPv4 endpoint. A mismatched phone identity stops connection. Cancelled/private/profile transitions cannot install a late result. The metadata file is atomically replaced with mode0600; it does not contain pairing codes or copy ADB private keys.

This is not a promise that one USB authorization permanently enables Wi-Fi on every Android. ADB can stop after a restart, permission revocation or network change. Android11+ wireless debugging has its own pairing/network requirements. The saved-device UI explains when USB or Wireless debugging must be enabled again. Classic `adb tcpip` is not the TLS wireless-debugging transport; Mouse does not describe it as encrypted. Both devices must be able to reach each other on the local network. Reference: [Android ADB documentation](https://developer.android.com/tools/adb#connect-to-a-device-over-wi-fi).

### Physical display off with continued input

The production adapter launches the pinned **scrcpy5.0.1 server** through an ADB child process and opens the actual scrcpy video/control sockets. The exact JAR is bound in `desktop/port-vendor/toolchain.json`: SHA256 `764eb6f79811d5211fe9df341120882ba9994c7a61b897d7bf3fb662e53bc536`, 733930bytes. It does not scrape the desktop scrcpy window or treat stdout as H.264.

The native scrcpy client flag `--turn-screen-off` is implemented at this protocol layer by the official `SET_DISPLAY_POWER` control message, type10 with value0. Value1 restores display power. The5.0.1 server does not accept a `turn_screen_off` option, so inventing that server argument would not work. `keep_active=true` keeps the device logically active on battery; `stay_awake` alone only covers power-connected cases. The production adapter requests the display-off mode after the stream/control session is ready and attempts to restore display power before teardown. The UI defaults to display off when control is allowed; view-only connection leaves the physical display on.

Physical display power and Android's secure lock are different states. This feature does not remove a PIN, biometric prompt, keyguard, secure-app restriction or authorization requirement. A queued control packet is reported as a requested state, not as a measured hardware acknowledgement. The native CI gate independently reads the emulator display power state. References: [scrcpy device controls](https://github.com/Genymobile/scrcpy/blob/v5.0.1/doc/device.md), [5.0.1 control protocol](https://github.com/Genymobile/scrcpy/blob/v5.0.1/server/src/main/java/com/genymobile/scrcpy/control/ControlMessage.java), [5.0.1 server options](https://github.com/Genymobile/scrcpy/blob/v5.0.1/server/src/main/java/com/genymobile/scrcpy/Options.java).

### Video embedded in Mouse, and reverse control

The main process bridges the original compressed H.264 packets into a real local WebRTC data channel using pinned `werift@0.29.1`. The sandboxed renderer decodes them with WebCodecs into the existing grid canvas. There is no additional H.264 encoder. This is WebRTC ICE/DTLS/SCTP data-channel transport, **not** an RTP video track or a WebSocket relabelled as WebRTC. Mouse uses a loopback-only main-process peer, no STUN/TURN service and no remote media relay. Chromium's supported loopback switch is set before app readiness; sandboxing remains enabled.

`desktop/mouse-port-webrtc.cjs`, `desktop/mouse/port-webrtc.js` and `desktop/mouse/port-rtc-wire.js` implement the bridge, bounded fragmentation/backpressure and request/result handling. `desktop/mouse/port-android.js` keeps ownership of decoder lifetime and actual frame geometry. The bridge corrects werift's ICE-lite SDP placement to the session level required by [RFC8839 section5.3](https://www.rfc-editor.org/rfc/rfc8839.html#section-5.3).

Mouse/touch down, live move, up and cancellation, scrolling, navigation/editing keys, typed Unicode and display power commands travel back through the authenticated local data channel and the normal main-process consent checks, then through the scrcpy control socket. This avoids a new `adb shell input` process for each gesture. Typed Cyrillic/emoji use the scrcpy phone-clipboard/paste protocol; the UI discloses that this changes the phone clipboard. Typing does not silently read the Mac clipboard. Explicit Mac clipboard paste remains separately permission-controlled.

Input is tied to the current capture identity, monotonically increasing sequence, current decoded dimensions and input permission. Queues and messages have size/time limits. Permission removal releases held touch/key state; disconnect, private mode and account/profile changes close the transport and clear pixels. A late command or old decoder cannot revive the session.

### Interface

The phone occupies an ordinary movable/resizable grid pane. There are no permanently reserved Port header/footer bars; controls appear on hover/focus and in the pane menu. The connection page includes the phone-in-grid illustration, USB steps, saved phones, quality choice and display-power option. RU/EN strings, both Mouse themes and Mouse Port branding are preserved. An explicit display toggle means display power, not Android sleep or a falsely advertised keyguard bypass.

## iPhone is a separate architecture

Implementation and API details are in [the iOS architecture document](2026-12-01-mouse-port-ios-architecture.md). `desktop/mouse-port-ios.cjs` validates macOS support and launches only the fixed system iPhone Mirroring application. It reports a launch request and `embedded:false`; opening an app is not reported as a connected phone.

Apple's supported iPhone Mirroring can control a nearby **locked** iPhone. The published baseline is macOSSequoia15+, iOS18+, and a Mac with Apple silicon **or an AppleT2 Security Chip**, with Apple's account, security, wireless and regional requirements. Therefore the owner's pasted blanket claim that locked-iPhone control is impossible is not applied to Apple's system feature. [Apple's requirements](https://support.apple.com/en-us/120421).

Apple does not document a public API for embedding its system Mirroring session in Mouse. ReplayKit can provide a user-authorized broadcast extension, and an iOS companion could transmit that screen. Public `UIAccessibility` does not give a third-party companion arbitrary tap/keyboard injection into other apps. A companion is therefore not presented as equivalent to whole-phone control, regardless of whether the screen is on. No unimplemented Swift companion or private API is represented as shipped functionality.

Audio, calls/notifications, secure-app behavior and physical-device latency are not inferred from a working video/control test. Any still-unverified item in the original scope remains explicit below.

## Owner report and retained scope

On30November2026 the owner confirmed that the ordinary-camera QR and Port app in48 connected and displayed their Android screen. They rejected the result because it was view-only, phone locking stopped it, the connection dialog lost the phone illustration, and permanent Port bars contradicted their reference. This is owner-reported physical video evidence for48, not an agent-run physical test and not full acceptance.

The original29November Port request includes Android/iPhone mouse gestures and keyboard input, Back/Home/Recents/screen-lock controls, a movable/resizable grid pane, sidebar/tray placement, permission-controlled notification/call indication and actual quality/latency. Clipboard/files/links/AI were a later stage. The latest reference requires no permanent Port header/footer. The former checkpoint was based on main3e8c4f90f6abb453cc2cd5e81fac36041cf20649, branch mouse/macos-port49. Its work is preserved as history and in the companion alternative below.

## Retained QR companion alternative from the earlier checkpoint

- The Android companion adds an explicitly enabled AccessibilityService, plus a separate per-connection control consent. Gestures and editable-field text execute on the phone through public Android APIs. The desktop sends bounded, frame-bound commands through the existing approved encrypted channel and waits for the phone result. This alternative does not require ADB/developer mode and does not add root, hidden grants, keyguard bypass or secure-field text extraction. It requires the phone display to remain on for ongoing MediaProjection and is not the primary display-off solution.
- Touch coordinates bind to the actual current decoded frame, rejecting letterbox, stale capture identity, replayed command sequence and changed dimensions. The queue is bounded; permission removal, private mode, lock and disconnect revoke pending input. Unicode text stays in the current phone field and is not copied back to the Mac.
- Phone screen-off is no longer treated as loss of pairing. Media pauses and the displayed frame is cleared. The approved connection remains available for a fresh screen permission and a new decoder/capture identity. Old video chunks and input callbacks cannot revive a paused stream. Android can itself stop MediaProjection on lock; this is not presented as permission to control a locked phone.
- An explicit keep-awake option can prevent idle sleep during use; it does not bypass manual locking or the operating system's capture revocation.
- The phone pane has no reserved Port header/footer. Hover/focus actions and a menu hold placement, disconnect and metrics. The connection dialog restores the phone-in-grid illustration and displays actual pairing progress. Both Mouse themes are retained. The phone installation page offers the49 app update and one primary OpenPort action.
- Live down/move/up/cancel has explicit phone-side handling. A finite gesture replayed only after mouse release is not called live dragging; the native gate checks movement before release.

## Platform boundaries

Android's official documentation states that MediaProjection automatically stops on lock on Android15QPR1 and later: https://developer.android.com/media/grow/media-projection#status_bar_chip_and_auto_stop . Accessibility gestures use https://developer.android.com/reference/android/accessibilityservice/AccessibilityService#dispatchGesture(android.accessibilityservice.GestureDescription,android.accessibilityservice.AccessibilityService.GestureResultCallback,android.os.Handler) . User permissions are required on the phone, regardless of Electron's desktop privileges. APK installation from a browser may require Android's explicit restricted-settings approval before Accessibility can be enabled; no bypass is used.

Apple's system iPhoneMirroring is a separate application: https://support.apple.com/en-us/120421 . Mouse-native iPhone QR, embedded video/input and a universal AirPlay/Miracast receiver remain unimplemented. The49 work does not relabel the Apple launcher as an integrated solution. New LAN audio, calls/notifications and Stage2 capabilities remain outstanding unless separately implemented and verified.

## Verification and publication state — not yet a published49 release

The restored checkpoint had earlier local controller/UI/decoder results. Those historical results are not re-labelled as validation of the new scrcpy/WebRTC implementation. Current local checks include actual Node-to-Node WebRTC, controller/input consent cases, scrcpy binary protocol, saved-device identity/cancellation, iPhone launch boundaries, and UI direct/control/repair groups in sandboxed Chromium. Direct UI passed7groups, companion control7groups and repair8groups. These use owned fixtures and are not physical phone proof. Production dependency audit reported no vulnerabilities in the observed run.

The local full Chromium RTC gate has not passed: this execution environment denies OS network-interface enumeration (`uv_interface_addresses EPERM`), so Chromium gathers no usable ICE candidates even with its supported loopback flag. The session-level ICE-lite correction was independently observed to change Chromium to the correct controlling role. The gate remains mandatory on the actual Mac runner; no success receipt is fabricated or substituted with the Node-only test.

Before publication, `.github/workflows/mouse-macos-port49.yml` requires all of the following:

1. Actual AndroidAPI35 execution of the production scrcpy adapter: native fixture tap, live drag, Cyrillic/emoji and backspace while the independent display state is off; continued H.264 output; explicit display toggle; display restoration and cleanup that preserves unrelated ADB forwards. `tools/mouse649-scrcpy-native.cjs` does not use `adb shell input` as a substitute for production input.
2. The retained actual companion48→49 APK/signature upgrade, Accessibility permissions, native input effects and lock/resume gates. Labels follow the real RU/EN resources and AndroidAPI35 system dialogs. An independently installed test-only observer targets its own empty package and uses `UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES`; ordinary `uiautomator dump` would suppress the very service under test. Nonce-bound XML, observer APK bytes, independently installed hash and exact source hashes are required evidence. The observer and native fixture compile against API35 locally; actual execution remains a CI gate.
3. Actual main-process-to-sandboxed-Chromium WebRTC, H.264 pixel decoding, reverse control dispatch, permission revocation and private-mode cleanup. `tools/mouse649-scrcpy-rtc-check.cjs` uses an owned encoded fixture and explicitly reports that it is not a real Android or physical phone test.
4. The real Mac48→49 updater/profile preservation checks, native branding/signature checks, package hashes and source/run/attempt binding. `tools/mouse-649-bind.py` rejects missing, failed or mismatched native and browser receipts.

Exact successful CI run/package/publication identities will be appended only after observation. No physical-phone49 verification, end-to-end latency figure, universally supported secure app, embedded iPhone implementation or full original-scope acceptance is asserted by these local results.

### Observed CI history

- [Run46477223356](https://github.com/jeep-jim/OSMINOG/actions/runs/46477223356), source `79df4a4539834a262e8b070e96dd805fe4d3d5ec`: the actual release APK compiled; production protocol22/22 and input12/12 checks passed. The following metadata-parser test step failed because its positive fixture still described648/6.0.48. Native emulator and Mac jobs did not run. The fixture now targets649/6.0.49 and separately rejects the published48 identity; the unchanged production validator passes all7 corresponding local tests. A new complete CI run is required.
- [Run46477852308](https://github.com/jeep-jim/OSMINOG/actions/runs/46477852308), source `4d48c6298061e7b562671ab315b89e7ed0b31f57`: the complete Android build/signing/package job passed. The native fixture and independent observer APKs also built. The emulator process then exited127 before boot because Ubuntu24.04 lacked `libpulse.so.0`; even `emulator -version` could not start. No scrcpy/companion action or Mac verification is claimed. The workflow now explicitly installs the providing `libpulse0` runtime before emulator launch.
- [Run46478731447](https://github.com/jeep-jim/OSMINOG/actions/runs/46478731447), source `630f6ac5bacfecba5737da04a98445547ae32d65`: Android build/signing passed again and the emulator executable loaded successfully after the runtime fix. The following `wait-for-device` command exited127 because `adb` was absent from the runner PATH. The workflow now explicitly installs Android `platform-tools`, checks the absolute ADB binary, and exposes that directory to subsequent native and Python steps. Native input and Mac acceptance are still unverified.
- [Run46480163631](https://github.com/jeep-jim/OSMINOG/actions/runs/46480163631), source `4e503214bd84539d6f558bfe727e92c46d15c0bb`: ADB/platform-tools, KVM and APK preparation passed. `wait-for-device` timed out because the emulator reported `Unknown AVD name [mouse649]`; creation and launch were resolving different default AVD directories. Both steps now use the same explicit `ANDROID_AVD_HOME`, created before avdmanager, an explicit AVD path, and an immediate ini/list check. The original180-second boot and native behavioral deadlines remain unchanged.
