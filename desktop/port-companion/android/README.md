# Дом Мауса / Mouse Home — Android 6.0.53

Mouse Home is the Android companion for **Port → Connect phone** in Mouse. It keeps the existing package **`black.mouse.port`**, versionCode **653**, versionName **6.0.53**, minimum Android **8/API26** and each Mac installation’s persistent signing identity. An unsigned build is not directly installable: the updated Mouse serves an APK signed by the same Mac through its short-lived local QR page. Do not replace that identity with a global or debug signature.

## First connection

1. Connect the Mac and phone to the same Wi-Fi. Open **Port → Connect phone** in Mouse. The regular phone camera can open the QR page to download/install the signed APK; return to that page and tap **Open Mouse Home** afterward.
2. Once installed, **Scan QR in Mouse** uses the in-app camera. **Connect with a link** is an explicit paste fallback. Camera access is requested only after tapping Scan; denial offers app settings and the link fallback.
3. Compare the six-digit code and approve it on both screens.
4. The main button guides the user to Android Accessibility, then asks for control consent for this connection. Android 13+ restricted-settings recovery is visible next to the action; no unavailable control checkbox is shown as the main action.
5. **Show screen on Mac** opens the actual Android MediaProjection prompt. A visible, optional **Keep screen awake while sharing** choice prevents the display timeout during the session; the physical display remains on.
6. After screen/control are ready, **Open phone home screen** leaves this protected permission screen so the first remote-input test takes place on the launcher or an ordinary app. A stop button and connection options remain available in Mouse Home.

The same QR is `http://<private-ipv4>:<http-port>/s/<64-hex-token>#port=<tcp-port>`. A normal camera opens the existing install page; the native scanner validates the exact private endpoint and joins the encrypted protocol directly without HTTP, redirects, HTML parsing, arbitrary navigation, or stored QR credentials. Existing `mouse-port://connect?...` links remain supported. Scanning uses the platform camera and pinned **`com.google.zxing:core:3.5.3`**; frames stay in memory and camera access is released on pause. The upstream license is bundled as `assets/zxing-LICENSE.txt`. Sources: [ZXing release](https://github.com/zxing/zxing/releases/tag/zxing-3.5.3), [artifact](https://central.sonatype.com/artifact/com.google.zxing/core/3.5.3).

This first route needs an unlocked phone with its display on. It does not promise hardware display-off, keyguard bypass, arbitrary protected-field input, audio, seamless rotation, or a finished mobile browser. Those are separate capabilities. App name and all strings are localized for Russian and English; the existing Mouse mark is retained.

## Build

The project pins Android Gradle Plugin **8.9.2**, compile/target SDK **35**, Build Tools **35.0.0**, and Java language level **11**. CI supplies **JDK17** and **Gradle8.11.1**. These versions match the [official AGP8.9 compatibility table](https://developer.android.com/build/releases/agp-8-9-0-release-notes). The only app library is ZXing core 3.5.3 for local QR decoding. There are no AndroidX or native WebRTC dependencies. The system Android WebView supplies WebRTC.

From this directory:

```sh
gradle --no-daemon protocolTest :app:assembleRelease
```

The output is `app/build/outputs/apk/release/app-release-unsigned.apk`. Release signing is deliberately unset; no debug, public, or repository-held production signing key is used. The installed Mac signs the exact pinned input with its own persistent, OS-encrypted APK v2 identity before the user approves installation. That identity lives outside account/guest profile directories. A different Mac has a different identity; replacing an already-installed companion signed by another Mac must be an explicit device decision, never an automatic uninstall.

Bind the actual unsigned result before packaging it into the Mac resources:

```sh
python3 package-artifact.py \
  --apk app/build/outputs/apk/release/app-release-unsigned.apk \
  --aapt2 "$ANDROID_HOME/build-tools/35.0.0/aapt2" \
  --source "$GITHUB_SHA" --run "$GITHUB_RUN_ID" \
  --output ../../port-tools
```

The output pair is `companion-unsigned.apk` plus `companion-build.json`. The script checks actual aapt2 package/version/SDK/debug metadata, ZIP CRCs, duplicate entries, required payload, absent existing signature, and the exact reviewed Flash asset. The Mac signer must validate the resulting bytes/hash, then CI must run the independent `35.0.0/apksigner verify --min-sdk-version 26` positive and modified-DEX rejection checks supplied by the signer tests. The unsigned APK is not an installable release by itself.

The `copyReviewedFlash` task copies the original `desktop/mouse/flash/transfer.js` into generated APK assets only when its SHA-256 equals `flash-transport.sha256`. The binary framing, 1MiB blocks, SHA-256 checks, bounded buffering and completion acknowledgment remain the original Flash implementation.

## Runtime boundaries

The visible Activity starts a foreground connected-device service. The existing optional ADB path retains its listener on **127.0.0.1:37547 only**. The ordinary QR path instead opens an outbound TCP connection to the exact private IPv4 Mac endpoint selected by the user. This companion never opens a phone LAN listener, enables ADB, or grants itself Android permissions. Foreground operation has a visible system indicator and a disconnect action. Its service type and declared prerequisite follow [Android's connected-device requirements](https://developer.android.com/develop/background-work/services/fgs/service-types#connected-device).

`Wire.java` and `SecurePeer.java` implement the exact [protocol1 contract](../../../docs/desktop/port-companion-protocol.md): bounded strict UTF-8/LF JSON, no duplicate or unknown envelope fields, validated P-256 points, two independent random nonces, HKDF-SHA256, AES256-GCM direction/sequence binding, six-digit SAS and a 120-second approval deadline. Both visible screens must approve before capabilities, SDP, notifications or text/file data. Keys and consents remain memory-only; an old reply, file picker, or text dialog cannot cross a session boundary.

Notifications come only from [NotificationListenerService callbacks](https://developer.android.com/reference/android/service/notification/NotificationListenerService). Cellular states come only from [TelephonyCallback.CallStateListener](https://developer.android.com/reference/android/telephony/TelephonyCallback.CallStateListener), or the older platform listener on API26–30. Port requests `READ_PHONE_STATE`, not phone numbers, call logs, contacts, SMS, camera or microphone. Remote input has a separate explicit AccessibilityService opt-in described below. Effective forwarding requires the Mac request, the visible phone opt-in, and the actual current OS grant. Every new session begins with both phone opt-ins off. App notifications labeled `call` remain notifications.

The WebView loads only three bundled assets from a private virtual HTTPS origin. File/content access, remote navigation, iframes, external resources, cookies, form storage and camera/microphone requests are blocked. The native interface is never attached to a website. See [Android native bridge guidance](https://developer.android.com/privacy-and-security/risks/insecure-webview-native-bridges) and [local content guidance](https://developer.android.com/develop/ui/views/layout/webapps/load-local-content).

Text/control uses one ordered reliable `mouse-port-data-v1` channel. One separate `mouse-port-file-v1:<transferId>` channel uses the unchanged Flash wire. RTC retry closes only RTC/file state and retains the approved companion; Mac privacy/account change or disconnect closes the entire companion. Phone screen-off or keyguard lock pauses projection/input and preserves the approved LAN connection. File cancellation is transfer-ID bound. RTT means the matched DataChannel ping/pong only.

Files use [Android's system document picker](https://developer.android.com/training/data-storage/shared/documents-files). Source URI access follows an explicit selection and snapshots the file into private staging. The receiver explicitly accepts metadata and chooses a destination tree; native grants are session-specific. Port rejects existing destination files and ambiguous/renamed names, validates each block before fsync/ACK, verifies the whole file, and reads back the newly created document before completion. A provider without the necessary write/sync/readback behavior fails the transfer. Received files are never executed or installed. No broad storage permission or peer-supplied absolute phone path is accepted.

Phone capacity is at most **1000 files and 1000 directories per selection**, **100000000000 bytes total**, subject to actual free staging space. The phone UI currently selects one outgoing document at a time. Cross-session file resume is not advertised. Files committed into the user-selected destination remain there; incomplete private staging is deleted on disconnect and abandoned app-owned staging is cleared at the next service start.


## Android screen over ordinary QR (6.0.48)

The Mac's short-lived QR opens an installation page on the same Wi-Fi network. The existing per-Mac signer signs the updated APK with its original persistent identity. After installation, the page opens `mouse-port://connect?host=<private-ipv4>&port=<port>&token=<64-hex>`. `LanEndpoint` accepts only this exact scheme/host and three unambiguous fields; it rejects public addresses, loopback, DNS names, userinfo, paths, fragments, duplicate fields, invalid ports, and invalid tokens. The Activity asks before connecting; the endpoint and token are not persisted or logged.

The phone sends a bounded `{v:1,type:"join",token}` line, then uses the same production P-256/HKDF/AES-GCM protocol and two visible SAS approvals. A successful join does not grant screen access. The phone user must press **Показать экран на Mac** and approve Android's native MediaProjection prompt. Only then does the existing foreground service add the `mediaProjection` type and consume that one-use token. See Android's [MediaProjection flow and service requirements](https://developer.android.com/media/grow/media-projection).

`ScreenCapture` uses the platform H.264 hardware/software encoder, max dimension1080, requested30fps/4Mbps, with one-second keyframe interval. These are requested encoder parameters, not measured phone performance. An encrypted `screen-config` announces dimensions; capture waits for the Mac renderer's explicit encrypted `screen-ready`. The projection callback is registered before creating a virtual display. Both dedicated codec-config output and `INFO_OUTPUT_FORMAT_CHANGED` CSD0/CSD1 are handled; duplicate configurations are suppressed.

Each encrypted `screen-frame` carries `sequence`, `pts` (microseconds), `key`, `config`, zero-based `part`, `parts`, and canonical base64url `data`. Sequence starts at1 for each screen configuration. The maximum frame is2097152 bytes, split into at most43 chunks of49152 bytes. The existing encrypted message and outbound queue bounds still apply. Overload closes the connection; it does not silently discard predicted frames. The phone stop button, Android system projection stop, peer disconnection, service destruction, or Mac `screen-stop` releases the projection, virtual display, surface, and codec. Phone screen-off pauses frame forwarding and remote input while preserving the paired channel; the OS can independently revoke projection. A stale callback cannot stop a new projection.

The QR path transmits the screen without sound. Version49 adds the explicitly enabled AccessibilityService below. Neither the screen nor input path enables developer settings or requires ADB. The prior ADB/scrcpy path remains available separately. A display-size change invalidates input and asks the phone user to start a new capture; dynamic encoder resizing is not implemented.

Local verification for this change: all Android Java production classes compile against the official Android35 platform jar,22 real production parser/crypto/JVM checks pass (including private-address rejection and maximum-frame encrypted reassembly), and14 existing JavaScript peer checks pass. `protocol-test/black/mouse/port/LanIntegrationPeer.java` is a test-only adapter for a real Java↔Node TCP/crypto cross-language check; it explicitly simulates phone consent and receives test frame bytes from a supplied file. These checks do not establish MediaProjection operation, installation, Android permissions, or connectivity on the owner's physical phone. Those outcomes require a device run.

## Android control and lock recovery (6.0.49)

The service component is `black.mouse.port/.PortAccessibility`, protected by Android's `BIND_ACCESSIBILITY_SERVICE`. The phone user must explicitly enable it in Android Settings, separately accept **Разрешить управление с Mac** for the current paired LAN session, grant a live full-display projection, and leave the phone unlocked. There is no exported input receiver or product-only test authorization. Disconnect and Accessibility revocation clear phone control consent. Mac opt-out sends `input-cancel`, which invalidates pending operations without changing that phone consent.

Android13+ may restrict Accessibility for a downloaded APK. When the service is unavailable, the phone UI explains the condition and offers **О приложении**, using the system app-info screen. It never changes restricted-settings policy or Accessibility settings itself. See [Google's official restricted-settings instructions](https://support.google.com/android/answer/12623953).

All input uses the existing approved AES-GCM LAN channel. `InputProtocol` accepts exact fields only:

- `input` / `kind:touch`: `id` (32 lowercase hex), `action` (`down`, `move`, `up`, `cancel`), `x`,`y` (integers0–10000), `width`,`height` (encoded dimensions2–4096). One pointer; down/move/up use real Android continued strokes of at most50ms, each acknowledged after its actual callback. The pointer stays down between messages. An idle5s or total30s deadline releases it. Blur, lock, revocation or session cancellation also releases it. Multitouch is not implemented.
- `input` / `kind:gesture`: same `id`,1–64 normalized integer points, `durationMs`40–3000, encoded width/height. Used for finite tap/swipe/scroll gestures; the continued segments allow cancellation between at most50ms of movement.
- `input` / `kind:text`: `id` and nonempty Unicode `text` of at most4096UTF-8 bytes. Replaces the active ordinary field's selection using `ACTION_SET_TEXT`; no existing field text is sent to the Mac. Maximum local field length is16384UTF-16 units.
- `input` / `kind:key`: `id`, `key` in `back`, `home`, `recents`, `enter`, `backspace`, `delete`, `left`, `right`, `up`, `down`, `select-all`. Back/Home/Recents use Android's actual global actions; text edits use the active editable node and actual selection/action results. Enter uses `ACTION_IME_ENTER` if exposed, otherwise only inserts a newline in a multiline field.

Every result is exactly `{type:'input-result',id,ok,reason}`. Reasons are `ok`, `invalid-input`, `not-ready`, `consent-required`, `accessibility-unavailable`, `locked`, `secure-field`, `unsupported`, `screen-changed`, `busy`, `cancelled`, `stale-session`. No arbitrary Android command, shell string, raw keycode or app action is accepted. Node actions unsupported by an app return failure; the implementation does not assume every custom web/editor surface is accessible.

Protected/password or Android-declared sensitive fields, Port's own consent UI, Settings, SystemUI, permission controllers and package installers reject pointer/text injection. A focused sensitive field also blocks keyboard-area gestures. Keyguard and screen-off always block input. These guards do not bypass app content protection or device administration. Global Back/Home/Recents remain available to leave a screen. Bounded tree traversal fails closed for uninspected child regions. Official references: [AccessibilityService and gestures](https://developer.android.com/reference/android/accessibilityservice/AccessibilityService), [continued gestures](https://developer.android.com/guide/topics/ui/accessibility/service), [AccessibilityNodeInfo actions](https://developer.android.com/reference/android/view/accessibility/AccessibilityNodeInfo).

`control-state` contains exactly `type` plus seven booleans: `available`, `consent`, `enabled`, `locked`, `screenReady`, `needsScreenPermission`, `keepAwake`. `screen-state` carries only `type`, `state` (`streaming`, `locked`, `paused`, `permission-required`, `stopped`) and `needsPermission`. A phone lock sends a paused/locked state and invalidates input and queued video generations while keeping the encrypted connection. If the OS retains projection, unlock emits a new `screen-config`, resets frame sequence, waits for a new `screen-ready`, then sends CSD and a fresh keyframe. Frames queued before pause cannot cross that generation boundary. Android15QPR1+ automatically stops projection on lock; its `onStop` callback releases encoder resources and asks for a fresh phone-side grant without repeating QR/SAS. [Official Android15 behavior](https://developer.android.com/about/versions/15/behavior-changes-all#media-projection-status-bar-chip).

`screen-resume` only updates the phone's visible status/notification and asks its user to resume. It cannot trigger or accept a system permission in the background. **Не гасить экран во время трансляции** is an optional, per-session screen-dim wake lock with a bounded renewal; it applies only during an unlocked active stream and is released on pause/stop/disconnect. It does not turn on a dark screen, defeat the power button, dismiss keyguard or promise locked-phone capture. [PowerManager wake-lock semantics](https://developer.android.com/reference/android/os/PowerManager#SCREEN_DIM_WAKE_LOCK).

Local49 evidence: real Android35 compile plus production JVM parser/crypto, live-touch schema, consent/revocation gate and Unicode edit outcomes. These checks do not prove Android input dispatch or MediaProjection callbacks. Release requires the separate real emulator fixture to observe DOWN before UP, movement while held, Unicode changes, revocation and locked/resumed state, plus48→49 signed APK identity/data retention. Owner physical TECNO behavior remains a separate check.

## Verification and limits

The JDK tests execute the production parser/crypto and use public synthetic vectors independently generated by Node. They cover HKDF RFC5869, exact AES/P-256/SAS interoperability, replay/gap/tag/direction rejection, invalid curve points, key disposal, strict JSON/UTF-8 and bounds. The test keys live outside the APK source set.

```sh
node --test desktop/port-companion/android/test/peer.test.cjs
PLAYWRIGHT_EXECUTABLE=/path/to/chromium \
  node tools/mouse-port-companion-rtc-check.cjs
```

The Node tests cover channel/consent/text/cancellation boundaries. The Chromium harness loads both shipped `mouse/port-data.js` and the Android `peer.js`, plus the unchanged Flash transport, and uses two actual RTCPeerConnections. It supplies explicitly labeled in-memory native file adapters; it does not prove Android SAF or real OS permission callbacks. The local Linux workspace has produced offer/answer but no ICE candidates, so its RTC attempt is recorded as blocked/failed, not passed. A CI machine with a usable network interface must run this integration check. Android compilation, real WebView/SAF, actual notification/cellular events, device installation/update and a physical Mac–Android route remain separate required evidence; no local synthetic result declares them successful.
