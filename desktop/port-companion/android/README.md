# Port for Android — Mouse 6.0.48

This separate application is `black.mouse.port`, versionCode **648**, versionName **6.0.48**, Android **8/API26 or newer**. It is the Android companion for the Mac Port. It does not implement an iOS controller, a notification fixture, a camera sender, or an ADB substitute for WebRTC file transport.

## Build

The project pins Android Gradle Plugin **8.9.2**, compile/target SDK **35**, Build Tools **35.0.0**, and Java language level **11**. CI supplies **JDK17** and **Gradle8.11.1**. These versions match the [official AGP8.9 compatibility table](https://developer.android.com/build/releases/agp-8-9-0-release-notes). There are no AndroidX, WebRTC native, Gradle runtime library, or test-library dependencies. The system Android WebView supplies WebRTC.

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

The visible Activity starts a foreground connected-device service. The existing optional ADB path retains its listener on **127.0.0.1:37547 only**. The ordinary QR path instead opens an outbound TCP connection to the exact private IPv4 Mac endpoint selected by the user. Port never opens a phone LAN listener, enables ADB, or grants itself Android permissions. Foreground operation has a visible system indicator and a disconnect action. Its service type and declared prerequisite follow [Android's connected-device requirements](https://developer.android.com/develop/background-work/services/fgs/service-types#connected-device).

`Wire.java` and `SecurePeer.java` implement the exact [protocol1 contract](../../../docs/desktop/port-companion-protocol.md): bounded strict UTF-8/LF JSON, no duplicate or unknown envelope fields, validated P-256 points, two independent random nonces, HKDF-SHA256, AES256-GCM direction/sequence binding, six-digit SAS and a 120-second approval deadline. Both visible screens must approve before capabilities, SDP, notifications or text/file data. Keys and consents remain memory-only; an old reply, file picker, or text dialog cannot cross a session boundary.

Notifications come only from [NotificationListenerService callbacks](https://developer.android.com/reference/android/service/notification/NotificationListenerService). Cellular states come only from [TelephonyCallback.CallStateListener](https://developer.android.com/reference/android/telephony/TelephonyCallback.CallStateListener), or the older platform listener on API26–30. Port requests `READ_PHONE_STATE`, not phone numbers, call logs, contacts, SMS, camera, microphone or accessibility control. Effective forwarding requires the Mac request, the visible phone opt-in, and the actual current OS grant. Every new session begins with both phone opt-ins off. App notifications labeled `call` remain notifications.

The WebView loads only three bundled assets from a private virtual HTTPS origin. File/content access, remote navigation, iframes, external resources, cookies, form storage and camera/microphone requests are blocked. The native interface is never attached to a website. See [Android native bridge guidance](https://developer.android.com/privacy-and-security/risks/insecure-webview-native-bridges) and [local content guidance](https://developer.android.com/develop/ui/views/layout/webapps/load-local-content).

Text/control uses one ordered reliable `mouse-port-data-v1` channel. One separate `mouse-port-file-v1:<transferId>` channel uses the unchanged Flash wire. RTC retry closes only RTC/file state and retains the approved companion; privacy, lock, account change or disconnect closes the entire companion. File cancellation is transfer-ID bound. RTT means the matched DataChannel ping/pong only.

Files use [Android's system document picker](https://developer.android.com/training/data-storage/shared/documents-files). Source URI access follows an explicit selection and snapshots the file into private staging. The receiver explicitly accepts metadata and chooses a destination tree; native grants are session-specific. Port rejects existing destination files and ambiguous/renamed names, validates each block before fsync/ACK, verifies the whole file, and reads back the newly created document before completion. A provider without the necessary write/sync/readback behavior fails the transfer. Received files are never executed or installed. No broad storage permission or peer-supplied absolute phone path is accepted.

Phone capacity is at most **1000 files and 1000 directories per selection**, **100000000000 bytes total**, subject to actual free staging space. The phone UI currently selects one outgoing document at a time. Cross-session file resume is not advertised. Files committed into the user-selected destination remain there; incomplete private staging is deleted on disconnect and abandoned app-owned staging is cleared at the next service start.


## Android screen over ordinary QR (6.0.48)

The Mac's short-lived QR opens an installation page on the same Wi-Fi network. The existing per-Mac signer signs the updated APK with its original persistent identity. After installation, the page opens `mouse-port://connect?host=<private-ipv4>&port=<port>&token=<64-hex>`. `LanEndpoint` accepts only this exact scheme/host and three unambiguous fields; it rejects public addresses, loopback, DNS names, userinfo, paths, fragments, duplicate fields, invalid ports, and invalid tokens. The Activity asks before connecting; the endpoint and token are not persisted or logged.

The phone sends a bounded `{v:1,type:"join",token}` line, then uses the same production P-256/HKDF/AES-GCM protocol and two visible SAS approvals. A successful join does not grant screen access. The phone user must press **Показать экран на Mac** and approve Android's native MediaProjection prompt. Only then does the existing foreground service add the `mediaProjection` type and consume that one-use token. See Android's [MediaProjection flow and service requirements](https://developer.android.com/media/grow/media-projection).

`ScreenCapture` uses the platform H.264 hardware/software encoder, max dimension1080, requested30fps/4Mbps, with one-second keyframe interval. These are requested encoder parameters, not measured phone performance. An encrypted `screen-config` announces dimensions; capture waits for the Mac renderer's explicit encrypted `screen-ready`. The projection callback is registered before creating a virtual display. Both dedicated codec-config output and `INFO_OUTPUT_FORMAT_CHANGED` CSD0/CSD1 are handled; duplicate configurations are suppressed.

Each encrypted `screen-frame` carries `sequence`, `pts` (microseconds), `key`, `config`, zero-based `part`, `parts`, and canonical base64url `data`. Sequence starts at1 for each screen configuration. The maximum frame is2097152 bytes, split into at most43 chunks of49152 bytes. The existing encrypted message and outbound queue bounds still apply. Overload closes the connection; it does not silently discard predicted frames. The phone stop button, Android system projection stop, phone screen-off, peer disconnection, service destruction, or Mac `screen-stop` releases the projection, virtual display, surface, and codec. A stale callback cannot stop a new projection.

This QR path provides **viewing without sound or remote touch control**. It does not declare an AccessibilityService, request camera or microphone, or enable developer settings. The prior ADB/scrcpy path remains available separately. The screen can stay letterboxed after rotation until the user starts a new capture; dynamic encoder resizing is not implemented.

Local verification for this change: all Android Java production classes compile against the official Android35 platform jar,22 real production parser/crypto/JVM checks pass (including private-address rejection and maximum-frame encrypted reassembly), and14 existing JavaScript peer checks pass. `protocol-test/black/mouse/port/LanIntegrationPeer.java` is a test-only adapter for a real Java↔Node TCP/crypto cross-language check; it explicitly simulates phone consent and receives test frame bytes from a supplied file. These checks do not establish MediaProjection operation, installation, Android permissions, or connectivity on the owner's physical phone. Those outcomes require a device run.

## Verification and limits

The JDK tests execute the production parser/crypto and use public synthetic vectors independently generated by Node. They cover HKDF RFC5869, exact AES/P-256/SAS interoperability, replay/gap/tag/direction rejection, invalid curve points, key disposal, strict JSON/UTF-8 and bounds. The test keys live outside the APK source set.

```sh
node --test desktop/port-companion/android/test/peer.test.cjs
PLAYWRIGHT_EXECUTABLE=/path/to/chromium \
  node tools/mouse-port-companion-rtc-check.cjs
```

The Node tests cover channel/consent/text/cancellation boundaries. The Chromium harness loads both shipped `mouse/port-data.js` and the Android `peer.js`, plus the unchanged Flash transport, and uses two actual RTCPeerConnections. It supplies explicitly labeled in-memory native file adapters; it does not prove Android SAF or real OS permission callbacks. The local Linux workspace has produced offer/answer but no ICE candidates, so its RTC attempt is recorded as blocked/failed, not passed. A CI machine with a usable network interface must run this integration check. Android compilation, real WebView/SAF, actual notification/cellular events, device installation/update and a physical Mac–Android route remain separate required evidence; no local synthetic result declares them successful.
