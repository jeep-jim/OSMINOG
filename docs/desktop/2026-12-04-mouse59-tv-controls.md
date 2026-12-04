# Mouse 6.0.59 — Дом, Флэш, Порт и управление ТВ

## Последнее уточнение04.12.2026 — новый Порт/ID-запросы/скорость (в работе)

Последнее поручение возвращает Порт на Mac/Android как самостоятельный показ Дома из Home Share. Это заменяет полное удаление ниже, но не возвращает старые USB/ADB/companion/discovery. Флэш только файлы; Android Порт предлагает ТВ/пульт или показ. Independent TV playback/secure-lock сохраняются.

Большое отдельное окно/настоящий fullscreen; после двустороннего согласия убрать invite/сверку/служебные карточки, оставить свой/чужой Дом, режим и завершение. Локальные недавние проверенные собеседники, новое согласие при reconnect. Mouse ID на одной стороне отправляет запрос другой; обе сверяют одинаковый код. Invite резервный. Files-receiver может запросить без источника, адресат выбирает файлы после согласия.

Additive server request API хранит bounded sealed envelopes/статусы5мин, без file/frame payload. Два declines различных target account IDs включают sender code-only24ч, общие для устройств/функций. Timeout/offline/cancel не отказ; acceptance сбрасывает цепочку, не действующий запрет. Legacy ID invites также проверяют лимит. Native/серверный deploy/gates ещё впереди.

Также в59: Mac native glass/независимые верх-низ/точный footer-drawer, Дом-комнаты-окна/История окон, MingCute/USB Flash, durable общая история полученных файлов/открыть папку Mac/Android. Glass локален, sync wire не расширяется. MingCute3.1.0 из Android pinned commit; paths без изменения геометрии, Apache2.0/provenance в пакете.

Оптимизация скорости сохраняет SHA/fsync/resume/identity/consent. Показ — свежий кадр без устаревшей очереди, bounded память/размер/темп. Измерять connection/payload/native IO/capture; не заявлять неизмеренную WAN/physical скорость. **Новый scope в работе, выпуск не опубликован**; предыдущие FAIL/частичные PASS ниже — история, не приёмка.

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

## Source 21ce9a41: TV passed; native Mac restoration and unlock fixture

Source `21ce9a416085094143331d842dab5870cc45e999` TV47250450940/a1 completed
SUCCESS, including native144765218791 and all8 exact tests. Candidate15800405531:
6253354bytes/SHA256 `ce5fcd634119f87dc3510e3c15b84034d1be041d6eb04b9870bc9495124e23a1`;
native15803145354:2024184bytes/SHA256
`acdb58fecf7abef8895b146052e2004b4f6ece2971774704317c5f891840a55d`.
The actual geometry receipt records WebView1920×1080, hidden legacy pointer0×0
and visible phone cursor. The unchanged encrypted D-pad HTTP target, separate
left/right cursor targets, real scrolling and local revoke protection passed.
This supplies the missing native verification of the WebView coordinate repair.

Mac47250451049/a1 passed public readiness and full DOM contracts, artifact15800235325
2449554bytes/SHA256 `c173fbc69b8a915ef6a30a2890bdb3b39d50c1017fd88ed224f45833ffde4f1a`.
Installed arm64 job144764904335 built and verified DMG/ZIP architecture/signature
and Flash RTC. Its write scenario confirmed Port absence, retained room migration,
both-theme native chrome and all6 actual quick-panel CGEvent cases. In every
panel case the real page retained its1024×569 viewport, scroll160, content ID and
storage/instance markers before/opened/closed. Native artifact15801505490 is
889289bytes/SHA256 `2ee130a7263e8ef81fe0fca2530d01f40ab2006fd9475bce7404e89ecd4594e9`.

That installed job then failed at the pane fullscreen click after the green
button had entered and left native fullscreen with trusted clicks. The input
ledger records a stale restored frame{x:-416,y:-192,width:1440,height:960} on a
1024×768 display, and a click at global(265,-138). No mouse down/up/click reached
the target. The preceding normal frame was{x:0,y:31,width:1024,height:677}.
Existing PaneFocus already restores its own saved frame after AppKit's native
exit, while the green button's direct window fullscreen IPC did not. The native
window restoration path needs repair; neither input replay nor a longer timeout
would establish correct controls. The overall source is not accepted.

Cross47250450956/a1 booted both actual devices successfully with the sequential
helper (phone37.105s; TV54.458s). Its secure phone-lock assertions and independent
final-sleep readback completed, and actual TV video advanced3.778059→5.181737s
with2 video requests. The phone then failed `The real system PIN keypad is visible`
before entering any PIN digit. Artifact15802515554 is62296bytes/SHA256
`858e17867da9cb5718220ce2a0172cae299ea676ff221633959b076b24de1251`.
The complete unlock/reconnect/pause/play cycle did not pass: `passed=false`, and
`phoneKeyguardLockedVerified` was not set. No prior sleep-only success substitutes
for that missing result. The exact cause of the swipe-only keypad failure is
unknown because that failed run did not export the pre-entry hierarchy.

Android47250450934/a1 built successfully but native144765786118 failed the retained
Flash `desktopToAndroidVerifiesRealSAFBytesAndEmptyDirectory` test: both endpoints
did not acknowledge all persisted files after the direct RTC connection closed.
Its actual receipt reports Android999424 received bytes, desktop4194304 read and
4198464 sent bytes, openChannels0 and no completion. The desktop transport log
records a peer-reported SCTP `User-Initiated Abort, reason=Close called`; the
low-level cause is not proven. The other5 Flash cases, all3 TV sender cases and
other retention gates passed. Native artifact15802036800 is10003902bytes/SHA256
`c36b3eab1f0db7487c0477a772060dafb20f195680e1175e598f17da8d8fc668`.
The unsigned phone APK remains269864426bytes/SHA256
`8c5efae4f7499e5fb301d60eff2476db191c73f94cf9437d10947e0343b71de2`,
byte-identical to the successful bc5a851b phone build. No speculative Flash change
or retry inside the test is justified by the available evidence. Its unchanged
gate must pass in the next complete exact-source cohort.

## Repairs after the 21ce9a41 native results

Mac whole-window fullscreen now captures its own normal frame and maximized
state, separately from temporary pane focus. The actual native exit restores
that frame once after AppKit finishes. Mac green/settings controls, native View
menu and Escape use this path; focusing a pane inside an already-fullscreen
window remains independent. The installed gate retains trusted CGEvent clicks
and now requires exact before/restored window bounds, content bounds and mode
for both green and pane controls. It neither repositions the window from the
test nor extends the timeout. The full focused UI command used by source CI
passed92/92 locally, including stale-frame, nested-focus and transition races;
installed Mac success remains pending.

The cross fixture now requests the actual credential UI with Android's documented
`KeyguardManager.requestDismissKeyguard` on the one live owned TvActivity.
Secure credential, showing keyguard and actual device lock remain mandatory both
before that request and before unchanged real SystemUI digit/Enter clicks.
Actual unlock, reconnection and TV pause/play remain required. Only bounded
pre-entry class names, SystemUI resource IDs, rectangles and booleans are exported
for diagnosis, never text, descriptions, screenshots or PIN bytes. The host
retains the initial lock-state booleans separately and explicitly requires
`phoneDeviceLocked=true`. Peer review found no concrete API/privacy blocker;
native compilation and the complete secure-lock cycle remain pending. All
publication pins stay inactive until all four new source runs succeed.

## Установленный сервер ID-запросов (04.12.2026)

Source `e23ee615f0847a2cacf858b3b2efe71dd48e5a1a`, отдельная ветка `mouse/659-connections`; [run47260681269/attempt1](https://github.com/jeep-jim/OSMINOG/actions/runs/47260681269/attempts/1) SUCCESS, оба jobs service-tests/own-user-services SUCCESS. Установлен только собственный Mouse service. Требуемый внешний `--require-ready --require-connections` probe: website200, pinned issuer/connectionRequests ready, broker404(JSON expected), STUN response40bytes; `ready=true`. Пользовательские аккаунты/комнаты/файлы проверка не создаёт.

Receipt artifact15806536067, ZIP1637bytes, SHA256 `480c121127c66d15a9604378634d6c416e0fc2d730cd720f731069a91212b5e4`; ZIP CRC, безопасные paths, все3members и source receipt проверены. Это доказательство сервера, не готовности новых приложений. Публичные Mac/Android58 и TV1.0.0 не изменены.

Новый `tools/home59-flash-bundle.cjs` явно декларирует изменения `flash.js`/`home-share.js` и отдельные surface UI/assets; file transfer v1, crypto и два базовых CSS остаются pinned Android55. Historical55/58 generators не переписаны. Home performance выбирается в обоих encrypted offer/answer и включён в signed transcript/SAS; старые peers сохраняют descriptor/wire v1. Бounded latest-frame ACK, per-frame native budget и sequential bitmap decoder; фактическая скорость устройств ещё требует новых native runs.

Owner follow-up: top-header tab cards share the native Glass material when top Glass is effective. Their surfaces are translucent in idle, hover and active states; text and icons remain opaque. Reduced-transparency fallback preserves the chosen setting and restores ordinary opaque tab paint.

## Source8618a01c: retained native failures, before publication

Exact source `8618a01c7b2e1bbe16a988c1e3353ca5a2c39eed`, all runs attempt1:

- [Mac47265498277](https://github.com/jeep-jim/OSMINOG/actions/runs/47265498277): readiness, source contracts, actual Chromium popovers/grid/icons and160 room-surface raster cases passed. The arm64 DMG/ZIP built. Actual direct Flash RTC transferred48MiB+173bytes and the two companion files, including interruption, reopen, missing-byte resume and final hashes. The retained fixture then failed because it did not wire the new durable `onReceivedFiles` sink, so its old completed-event list was empty. Installed main-window/Glass/new Port checks were not reached. The fixture now uses the application's Store/Library/DownloadActivity bridge and additionally reopens its persisted Downloads;28 focused tests passed, but this changed Electron fixture still requires a new native run. The long Ubuntu contracts setup was font downloads, not a renderer hang.
- [Android47265498224](https://github.com/jeep-jim/OSMINOG/actions/runs/47265498224): compile,20 JVM tests, lint, package and signer checks passed. Native failed two retained methods: Home popup accessibility text and the Home-sharing direct-ICE observer. The popup failure screenshot shows the actual document, while the Gecko accessibility provider returned an empty root; diagnosis is separate from rendered navigation. Port prepares its genuine peer before the old constructor-only observer attaches; that observer missed the connection despite matching SAS. A test-only change also observes the existing native peer at createDataChannel/setRemoteDescription, preserving calls, promises, packets, direct-route and consent assertions. Its focused regression passed. Other native results are retained in the raw artifact, not promoted to whole-run success.
- [TV47265498258](https://github.com/jeep-jim/OSMINOG/actions/runs/47265498258): whole run SUCCESS,8/8 exact native methods. Candidate and native ZIPs, all member hashes and actual APK identities independently checked.
- [Cross47265498231](https://github.com/jeep-jim/OSMINOG/actions/runs/47265498231): whole run SUCCESS. The phone had a configured PIN, actual locked keyguard and noninteractive sleeping display during independent TV video readback; video advanced2.406758→3.805813seconds. Actual system unlock, reconnect, pause and play passed. This remains two-emulator evidence, not physical-device acceptance.

The Library icon decorator was also found to append a second SVG beside the existing `.library-glyph` SVG. It now reuses the original glyph; the regression keeps its wrapper and SVG identity, and the actual Chromium gate requires one glyph in each of the five Library controls. Glass tab paint is included in the installed Mac receipt, still pending that run.

The popup repair initializes `openedByGecko.accessibility` inside the existing UI-thread `onNewSession`, before returning the unopened session. [Pinned Gecko161](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_161_0_RELEASE/mobile/android/geckoview/src/main/java/org/mozilla/geckoview/GeckoSession.java) supplies an accessibility provider at open only if it already exists; its getter otherwise initializes it lazily. [Native registration](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_161_0_RELEASE/accessible/android/SessionAccessibility.cpp) returns when the provider is absent. This removes a reachable ordering window consistent with the empty-root evidence; the precise race was not recorded in the failed run. No open/reload, ownership/privacy guard, native text/navigation assertion or timeout was changed. Actual verification remains mandatory in the next cohort. Android8618 executed39/41 passing instrumentation methods, not a complete native pass: the ordinary Home process-restart stage and the later cross-platform Port viewer/pixels assertions were not reached.

All source8618 raw run/jobs/artifact objects and ZIP bytes are retained outside the source tree. Mac failure-verification ZIP15809552076:204229bytes/SHA256 `9c19b2b42082206425c94eb85a2c43052bcd16e40de1d546ca3b6154fbaac5a0`; Android native ZIP15809123290:10167078bytes/SHA256 `91f6733c07e144f964b087fdd85747fc8cc090ba7f52c8a1d31266d1c8a603f8`. These failures remain part of the record. All four source runs must be repeated together on the next exact source commit. Publisher review `a4c46a6e78103504ff610a2bc3270a99af43645b` has inactive pins; Mac/Android59 and TV1.0.1 are not published.

## Sourcea23daf7f: actual RTC/Downloads pass; native Glass environment

Source `a23daf7f10e05f4638ba9a1c67ddabfc8c704b9e`, attempt1. [Mac47269439513](https://github.com/jeep-jim/OSMINOG/actions/runs/47269439513) passed public readiness, source/UI/raster contracts, arm64 build and the repaired real Flash RTC gate. The common Library was reopened and all three completed files persisted; the transfer retained durable interruption/resume, byte hashes and explicit closure. The installed app passed the native welcome interaction, then stopped at the unchanged requirement that the Glass exercise run with Reduce Transparency disabled. The [official disposable macOS image](https://github.com/actions/runner-images/blob/019926a6599fc2a2d86d8a85b0ab85e507b1923f/images/macos/scripts/build/configure-system.sh) deliberately enables that preference. Glass, top-tab material, Home Port, fullscreen, restart and upgrade acceptance were not reached. Raw3jobs/4artifacts and all four ZIPs were verified and retained; native failure ZIP15810622059 is129708bytes/SHA256 `69edaa8aa1ea08d698bba9b52a6e5a3ee5ab71a4853c1c70ddf0980be1f9928a`.

The next source includes a repair to the guarded CI material fixture: typed original key/value plus actual AppKit baseline, temporary unreduced state before app launch, independent defaults/AppKit readback and exact restoration in `finally`. PASS/inventory follows verified restoration, and the offline verifier requires its receipt. Product accessibility handling and all real native Glass/NSVisualEffectView/input assertions remain unchanged. Eight focused refusal/restoration checks passed; independent review found no concrete blocker. The Mac contracts workflow runs those checks. No alternate branch guard or environment impersonation was added; actual macOS proof still requires the next normal cohort.

[TV47269440450](https://github.com/jeep-jim/OSMINOG/actions/runs/47269440450) completed SUCCESS8/8. [Cross47269440047](https://github.com/jeep-jim/OSMINOG/actions/runs/47269440047) completed SUCCESS: two installed apps, actual secure PIN lock and sleeping phone display, TV playback1.636132→3.039007seconds, actual system unlock/reconnect/pause/play. Full raw metadata, archive sizes/digests/members and exact native test completions are retained; physicalPhoneVerified/physicalTvVerified remain false. Android47269439776 build passed, but native again failed two methods. Early accessibility initialization did not resolve the observed popup-root failure. The Port observer repair worked: genuine direct ICE, bilateral consent, actual remote pixels and native fullscreen entry were reached; the later real Back action failed to restore the same Port viewer/session. Both remaining boundaries require a concrete repair and new native evidence; no successful whole Android result is claimed. The a23 cohort is not accepted because the installed Mac and Android gates failed; no release/feed or active pin was changed.

Android a23 raw review confirms39/41 methods, zero skips; ordinary Home process restart and later Port assertions were not reached. Native ZIP15811890027 is10727471bytes/SHA256 `e2a251cc1b60e9bb82ca751ddcf289aedf10c1fc3dd30c485a4b9f1a7de397ff`. The precise popup/Back causes remain unresolved. The next cohort adds passive bounded observations: native popup/provider/manager lifecycle plus focus/visibility of the owned fixture page, and Port native activity/focus/insets/geometry with a pre-Back screenshot and system-resource-only node snapshot. No cache clearing, refocus, reload, accessibility override, second Back or timeout/assertion relaxation was introduced. These observations are diagnostic, not a claimed product fix. Independent pinned Gecko161/UiAutomator2.3 source review established that the failed popup has an attached provider returning an empty native root; it did not establish why that root is missing.

## Source6db1df8b: restored native frame before renderer layout

Source `6db1df8b2fcd56715cb0c9be8989ec217c05c327`, attempt1. [Mac47274105941](https://github.com/jeep-jim/OSMINOG/actions/runs/47274105941) passed readiness/contracts/build and the real Flash RTC/resume gate. The three completed file receipts persisted in the reopened common Downloads store. The scoped material fixture recorded Reduce Transparency true/true (preference/AppKit) → false/false → true/true, with exact restoration verified even after the installed-app failure. This is preparation of the disposable CI environment; actual Glass-enabled material/top tabs were not reached.

The installed Mac then restored the main window exactly to1024×678 at(0,30), but its renderer was still hidden and reported the old pane-control target x671..691. After the trusted native pointer move the renderer was visible and the target had moved to x463..483; the old point hit an INPUT. The strict driver correctly withheld the click. This is a measured renderer/native layout readiness gap after fullscreen, not the earlier offscreen native-frame defect. The correction waits for visible renderer/native viewport and pane geometry before measuring, and remeasures before the single trusted click without extending its12-second movement/click deadline. Product routing and exact restore assertions remain unchanged. Native failure ZIP15812808044 has SHA256 `4eac4304fe85b42b2308bbbe0f277b78212eba0db7374be4100018df548b1d8e`; raw metadata, logs, archives and members are retained.

[TV47274106023](https://github.com/jeep-jim/OSMINOG/actions/runs/47274106023) completed SUCCESS8/8 with exact candidate/native APK binding. Candidate ZIP15811858526:6253352bytes/SHA256 `21c46e11047a584175165f7c98c5dcc5d1bb27adf05c7e06e15f628caba7c4ff`; native ZIP15811938757:1910831bytes/SHA256 `496eadfcee3379744fb7ceef609c754a95c8924f0cdcbf9353598bcdaf665084`. [Cross47274105971](https://github.com/jeep-jim/OSMINOG/actions/runs/47274105971) completed SUCCESS with secure PIN-locked/noninteractive phone, independent TV playback2.515006→3.919273seconds, actual unlock/reconnection/pause/play. Its fully verified15-member ZIP15812961389 is278304bytes/SHA256 `cddf019fb2ef8c45c9ddeb2a068c8442722c50f561c0d16e70c564a8833539d1`; the offline source-pin helper produced only an inactive draft. Android47274105968 build passed; its native result is40/41 methods, one failure, zero skips. Home6/6, the popup and actual ordinary Home process restart passed. The passive popup timeline records a visible child after document.close, real focus at45ms, then a populated native WebView root with2children; this does not establish the cause of earlier empty-root failures. The remaining failure is the native Port Back gate: the exact Android first-immersive explanation owns foreground/focus, with immersive_cling_icon/title/description and a visible enabled android:id/ok; the Port stays live/resumed with the same WebView but does not receive Back. Native ZIP15813431730 is10804041bytes/SHA256 `f01a119db7736f5fa2731554d52c106dd91715637814874f6347cf73b19fa8ec`. The narrow fixture correction acknowledges only that observed informational system overlay with one real tap on its actual OK bounds, requires the same focused fullscreen Port, then retains the original single Back and exact height/session assertions. No product Back/IME callback, OS setting, second Back or assertion timeout was changed. The Mac driver correction passed27 targeted tests (52 with retained hit-target cases); both fixture diffs received independent review. Native execution of the corrected fixtures still requires a fresh exact-source cohort. The6db cohort remains unaccepted and all publication pins inactive; physical phone/TV verification remains false.


## Source877fac97: Android accepted native paths; actual Mac Glass write

Source `877fac9752fbcc842292caf0b27680f0657114c8`, attempt1. [Android47277079077](https://github.com/jeep-jim/OSMINOG/actions/runs/47277079077) completed SUCCESS:14 suites,41 starts/41PASS, zero failures/skips. The exact first-immersive Android explanation received one genuine native OK tap; the same focused/live Port WebView expanded2020→2272pixels and returned to2020 after the single original Back. Later actual direct RTC proved both directions of pixels, independent owner/session consent, My/Other selection without capture permission, owner stop, session closure at the private boundary and no revival of old consent. Home6/6 and ordinary process restart passed. The strict publisher native reader and inactive source-pin helper passed. Native ZIP15814865822:10994908bytes/SHA256 `1720632ade18c8764592929230743f84adcb9188b0d41275ad9d9fcbfe30371c`. Unsigned ZIP15813263412:268600196bytes/SHA256 `300737eaf04c85ce4854dc767b8a21c9112f7de3dfa9a9b40e119e17b1d3e720`; all5members verified. Its APK is269943226bytes/SHA256 `16c954acbd5838bc0c301381dafedd22b339c08a5affdfd5e16715ef280d7a5b`. This remains unsigned source evidence, not a signed production update or physical-device acceptance.

[TV47277079163](https://github.com/jeep-jim/OSMINOG/actions/runs/47277079163) completed SUCCESS8/8. Candidate15814365876:6253353bytes/SHA256 `4c0a98ce163e20ad080727a8411b7de47e952710e86c9b7e220c774931e77860`; native15813747603:2320187bytes/SHA256 `e6c18a8366d1833824c4921f5d32f1d7f3715468d9991bbb7858f48d540d46ad`. [Cross47277079080](https://github.com/jeep-jim/OSMINOG/actions/runs/47277079080) completed SUCCESS with actual secure PIN lock, sleeping display, video3.174009→4.581069seconds, native unlock/reconnect/pause/play. Its15-member ZIP15814675709:279400bytes/SHA256 `bbf7489b77209f60e151d2f1de2c5f4a29266512078749e0cda6bc350a65a9fe`. Cross phone APK `e10cd327380955178d63e957f0bfb10950ac7279a37a2364fcd2b58ba67af34e` equals the native phone receipt; TV APK `8cd735d8464344f695bd91c3e4ac339f30ae0384d419b01ba9b2a08ae1b565e0` and test APK `fb8ffed27c20ee592c4a0f2213467cdeea0c2f56e9cc3259fd983fc56a0fa086` equal the exact TV candidate. Phone/TV/cross drafts are inactive.

[Mac47277079071](https://github.com/jeep-jim/OSMINOG/actions/runs/47277079071) passed the first installed write process, PID26273: actual native main/pane fullscreen and exact return, retained navigation, outside-dismiss panels and all five Glass configurations. Top-enabled states had real top-tab background alpha0.3215686274509804, element opacity1 and no background image; native material21 was present under the window in each Glass state and absent in opaque mode. Chosen appearance colors and actual page identity/bounds/scroll/storage were preserved. The second process, PID27362, failed at `saved.quadroPreferences.appearance.glass`; product storage writes canonical `mouseAppearance` separately and DesktopBank does not create that duplicate. A strict canonical-key regression, real Store reopen, new persistedLocalGlass receipt and verifier requirement replace only that unsupported duplicate assertion;3/3 tests and independent review passed. Complete Mac restart and the new Mac Port processes have not yet passed.

Mac native failure ZIP15813599742:1238051bytes/SHA256 `6988e5585a85cde9b396d5e2805818521676202517e8eb6c9202512bfa5b41e5`. Its native PNG `write-glass-native.png` (374493bytes/SHA256 `8afa17abc4c5c5bda4cce2bb7d3fd3f169351255d93950bff2f8b40f2b51d373`) shows the ordinary panes without the open room drawer, despite the same-window DOM/native-layer/trusted-close observations. It is not accepted as visual drawer continuity evidence. Exact Electron44.5.0 source and the application's ownership chain confirm one BaseWindow/shell, not another overlay NSWindow. The reviewed capture fixture observes two real renderer frame boundaries after the settled animation, then preserves the single first native image before separate shell readback, all within the original absolute5-second budget. Frame observation is not an OS presentation acknowledgement; the explicit opaque-foreground comparison remains mandatory. Ownership, geometry and focus must remain unchanged. The final verifier runs after all four native processes and rejects either write/read mismatch, preserving independent Port diagnostics without accepting stale pixels. Node10/10 and Python12/12 focused checks passed independently; fresh native execution is still required. Complete Mac877 evidence contains4ZIPs/64members,268827463bytes, all API identities/CRC/member hashes verified. No release/feed or active pin has changed;877 is not an accepted cross-platform release cohort.


## Source8f15366d: real Glass image and missing Port fullscreen state

Source `8f15366dbb44d8c5e280673c68f3c91985f66332`, attempt1. [Mac47280830046](https://github.com/jeep-jim/OSMINOG/actions/runs/47280830046) completed FAILURE after both installed write/read processes passed. The first native images now visibly contain the open room drawer. Both exact native/shell pairs independently passed the strict foreground verifier and recomputed opaque pixel checks: title185 ink/895 contrast, Modes52 ink/2438 contrast, zero missing or extra ink. Eight sampled native seam columns at y649/650 are identical RGBA(38,43,52,255) in both launches. Native PNGs each266284bytes/SHA256 `357fe4e80b9a37660164320a13b8077ec13fc1be11328d0cfe6e495d986d3e7e`; shell references each210646bytes/SHA256 `79932f3241be0c13c4191c07848d60ecdd836b173b1a77bd3f499f5d4effe3af`. Separate actual process/window identities are write PID25387/window45 and read PID26113/window86. Canonical local Glass flags, native material, selected colors, page state and trusted controls passed. These are proofs of the captured states; the final whole-run verifier was not reached.

The third installed process passed bilateral Port consent and genuine two-way frames, then failed `Installed connections timeout: Port restore icon`. Its real fullscreen click changed the native window from ordinary content1024x646 to fullscreen1024x768, but the renderer retained aria-pressed=false. Production HomePortService sends the native enter/leave-full-screen state and its preload exposes onViewerState; the viewer did not subscribe to that callback, while its initial IPC reply precedes completion of the asynchronous AppKit transition. The reviewed correction subscribes to actual native state, guards against stale initial/toggle IPC replies with state/request revisions, retains Android DOM events and unsubscribes both paths on destruction. No optimistic fullscreen state or native assertion changes are introduced. All17 focused UI regressions and the generated Android bundle check passed independently; the corrected native path still needs its fresh run. The fourth Downloads restart process was not reached. Native ZIP15816057636:2626809bytes/SHA256 `1122aab94e54c16fa43d2796bfdf1c814624d479576ffcbad37e2b505b083c23`.

[TV47280830066](https://github.com/jeep-jim/OSMINOG/actions/runs/47280830066) completed SUCCESS8/8. Candidate15815349778:6253353bytes/SHA256 `dcda4cb12165005f9325b98e7b17d00ef1c6b53fed8ca5e45ca55d6a7cfd6051`; native15816282028:2035071bytes/SHA256 `7fc63d567066590d1e7770efadba30d2fade1202a89fd6080c7ccb2200816048`; all7+44members verified. [Cross47280830143](https://github.com/jeep-jim/OSMINOG/actions/runs/47280830143) failed before its actual two-app scenario: phone installation reported success and its base APK path was found, but adb pull returned a failure with empty output. The existing runner omitted its exit code, so the underlying cause is unknown. Both AVD boot checks passed; no PIN-lock/playback result is claimed for this run. Its6-member failure ZIP15816252262:19694bytes/SHA256 `4b05a49560976f859372b82e008f9bce85a979d0995b33cde38ec06e6abf5f44`, fully verified and retained with complete raw attempt metadata/log. The next runner only adds the actual numeric exit code and output byte count to that existing redacted failure; it does not retry the command or relax installed-byte verification.

[Android47280830073](https://github.com/jeep-jim/OSMINOG/actions/runs/47280830073) completed FAILURE:40/41 native methods passed, with no skips. HomeNativeTest#test01DailyNavigationAndNorka failed on `Rendered page text not visible: Mouse popup document`; the normal Home process-restart was therefore not run. All six Flash/Port cases, its separate process-restart, common Downloads and updater verifiers passed individually, but the strict publisher validate_native rejected the whole result. Native ZIP15816244396:10361547bytes/SHA256 `6945f70e9278d24c45179e68cf163501a446e50a4d4197cb7001588b90995e89`; all239members verified. Source unsigned ZIP15815561555:268600198bytes/SHA256 `13da85c389c9e7461cca4f045694b2a682a02a53e81a78ae0f6d2a8f15c32f7e`; all5members verified and its unsigned APK remains269943226bytes/SHA256 `16c954acbd5838bc0c301381dafedd22b339c08a5affdfd5e16715ef280d7a5b`.

The failure screenshot visibly contains the popup heading and link, but direct UI-thread AccessibilityNodeProvider observations remain class=null/children=0 from1649ms through25794ms despite correct view/session ownership, attachment and focus. Successful6db/877 runs expose WebView roots with two children using the exact same current HomeController/HomeGeckoView/HomeNativeTest bytes. The published58 source f2a89f32f223e5033ab30336d608344054eedc31 and first59 source8618 have identical popup/session/focus lifecycle;8618 already failed the same assertion before the later provider getter or passive diagnostics. This does not establish a failure in the published58 APK. Pinned Gecko161 sources expose an asynchronous Open/Transfer/AttachAccessibility boundary, but actual native attach/register/unregister timing was not recorded; no Java lifecycle change is accepted as a causal fix. The next cohort is required for the independently established Port correction, retains the unchanged popup gate, and cannot by itself prove that intermittent defect repaired. This8f cohort remains unaccepted; all publisher pins are inactive and no public app channel has changed.

## Source2e03776: native Port transitions and TV return to Home

Source `2e03776a840c552a028b4110a34de580f56c60c5`. [Mac47284494117](https://github.com/jeep-jim/OSMINOG/actions/runs/47284494117), attempt1, stopped before native execution: website returned200 but the unchanged public identity/broker HTTPS and UDP STUN checks timed out. A single retry of failed jobs on the identical source produced actual readiness PASS at06:56:15UTC: issuer and connectionRequests matched, broker returned its expected404 and STUN answered on the first attempt. The cause of the earlier network failure remains unknown. GitHub reused the successful same-source contracts from attempt1 in its attempt2 job wrapper; its original timestamps and contracts-1 artifact are preserved, not presented as a new contracts execution.

Mac attempt2 passed installed write/read, actual Glass foreground and exact drawer/footer seam checks. Its native/shell PNG bytes match the independently reviewed8f pairs. The third process passed real bilateral Home frames and actual fullscreen entry with the new restore icon, establishing that the native viewer-state subscription works on entry. After the second trusted native click, exact ordinary frame/native fullscreen=false had returned while the document still reported hidden; the fixture immediately compared a still-true renderer icon. The old receipt has no leave-full-screen timestamp, so eventual repaint is not claimed. The next fixture installs a passive native leave listener before the genuine second click and requires that event, native fullscreen=false, the exact original frame before and after DOM readback, and the exact original false/icon path, inside the same15-second/global deadline. It retains both original deepEqual checks and removes the listener in finally. Six ordering/deadline/refusal regressions and17 retained viewer regressions passed independently. No additional production fullscreen state is invented. Attempt2 native ZIP15818300348:2717361bytes; all5listed archives/83members/270307114bytes were verified, including the two unchanged attempt1 archives with explicit reuse provenance. The subsequent real Flash and Downloads restart stages remain unexecuted.

[Android47284494127](https://github.com/jeep-jim/OSMINOG/actions/runs/47284494127), attempt1, failed39/41 native methods. All six Home methods, including the previously intermittent popup, and ordinary Home restart passed; this is not a causal repair of the older popup failure. The failed methods are HomeShareNativeTest#peerFramesHaveStrictBoundsAndLateDecodeCannotReviveClearedPreview and FlashNativeInteropTest#directHomeSharingRequiresIndependentOwnerConsentAndStopsAtPrivateBoundary. The first fixture assumes an UNDISPATCHED child has actually suspended before clear; a fast decode can complete before that assumption is observed. Its replacement must prove an actual in-flight decoder and a clear before release while retaining real JPEG decoding and the original generation refusal. The second failure is the immediate red-peer-pixel assertion after returning from fullscreen and switching local/peer; native fullscreen, one original Back and exact restored height already passed. That assertion did not save its failed canvas/channel/pause state, so its specific cause is unknown and the assertion must remain intact while passive diagnostics are added. Native ZIP15817937571:10881905bytes/SHA256 `2c0e27788226fbe084e167ebc5253a785cffb571bad1276cab61287d5310f590`; all241members verified. Flash durable restart and updater passed separately.

[TV47284494055](https://github.com/jeep-jim/OSMINOG/actions/runs/47284494055), attempt1, completed SUCCESS8/8. Candidate15816873148:6253358bytes/SHA256 `1aea6751b0b53519f47640ce46714c93184521b83e589ee4628e21eb47da6553`; native15816518046:2141568bytes/SHA256 `59b3ba48c25f95750b5820c2a6af736c339959e7d8c1b18cb5692f0d2b5174dc`. [Cross47284494120](https://github.com/jeep-jim/OSMINOG/actions/runs/47284494120), attempt1, completed SUCCESS with the exact installed phone/TV APK hashes, configured secure PIN keyguard, asleep/noninteractive phone, actual TV video progress3.253789→4.661896seconds, genuine unlock/reconnection and actual TV pause/play. ZIP15816563375:278558bytes/SHA256 `02b897e341f99b6b8b7469c239a283f04841637249005c3a01581f21c5701be1`; all15members verified and the unchanged offline validator accepted an inactive draft. These are emulator observations, not physical TV/phone acceptance. The previous8f installed APK pull failure has not been causally diagnosed.

The fresh phone screenshot exposed a remaining visible Browser button. The next product correction uses Дом/Home and a Home icon, removes the three remaining product labels in welcome/Flash notification/notification permission text, and leaves technical keys unchanged. The Home button now explicitly returns to the existing singleTask MainActivity without URL/action data, clearing intermediate TV/Port chooser activities; ordinary Back still returns to the chooser. The existing native TV test now performs both paths and checks the same actual MainActivity instance, profile, room/window identities and current selection after return. Its button-label assertion targets the actual child TextView from the recorded Compose hierarchy, not the empty clickable parent. Identical repeated TV status text is shown once; remote Home distinguishes Mouse TV Home from the system Bluetooth TV home screen. Native compilation/execution of these corrections is still required. Release wording explicitly separates independent TV playback during phone lock from Home capture pausing new frames, and describes prewarming/short polling/bounded queues without an unmeasured58→59 speed claim. No public feed, package, signature or active publisher pin has changed.

## Source7eb69e1f: complete Port restoration and remaining main-window geometry

Source `7eb69e1f82e2ebc7ed1d254379d098d4cebaae74`, all runs attempt1. [Mac47288050550](https://github.com/jeep-jim/OSMINOG/actions/runs/47288050550) passed fresh readiness, source contracts and both installed Glass write/read processes. The native/shell image pairs and exact foreground/seam checks retain the reviewed8f values. The third process passed bilateral Home frames, fullscreen entry, the real native leave event, the exact ordinary frame and the restored arrow. The receipt distinguishes an early native-frame=false/hidden-document sample at34.368seconds, the actual leave-full-screen event at34.762seconds, and the accepted visible document/false icon at34.887seconds. The listener was removed and both capture grants were revoked. This establishes the actual two-direction native Port transition for this source.

The next stage failed before its first Flash toolbar click: `Account fixture timeout: account trusted native pointer #flash-button`. The initial main window was(0,30,1024,678), and the real wider Home capture was1024×570. At the failed click, the same main window was(-416,-192,1440,960); the target(786,754) was within the1024×768 display but below its workArea bottom708. The driver observed no target mouse delivery and withheld the click. The1440×960 size equals the main constructor default, but the existing receipt has no main-window resize/call timeline; the later native trigger is not established. Actual Flash completion and the fourth Downloads restart process remain unexecuted. Native ZIP15819886205:2719350bytes/SHA256 `d8f9f39d88c50e7ca405768f59532e3ddb41340136674b68b90b92cba9c66a76`; all4archives/83members/270310114bytes and74 exact-source fingerprints were verified. No whole Mac success is claimed.

[Android47288050545](https://github.com/jeep-jim/OSMINOG/actions/runs/47288050545) passed compilation,20 JVM tests and lint with zero errors. Native finished with40/41 passing methods across14 suites, one failure and zero skips. The sole failed method is again HomeNativeTest#test01DailyNavigationAndNorka at the real popup accessibility text assertion. Ordinary Home process restart was not executed. The new actual JPEG decoder latch proved `decoderHeldUntilClear=true` and `lateDecodeRevoked=true`; it did not change production decoding. All six Flash/Port methods, durable Flash restart, common Downloads, native update and TV return-to-existing-Home checks passed separately. The original immediate peer-pixel assertion passed with RGB(182,28,28); passive observations immediately before and after also recorded remote-paused states. This records this run's samples and does not explain or repair the earlier2e pixel failure. The strict unchanged whole-native validator rejects the global failure.

Android native ZIP15818638384:10966524bytes/SHA256 `e7e24b8a52aa3d770a798608820b38154e90f6285a7cb052e251d9ee7fbb1a7c`; all247members were CRC/hash/extraction verified. Its complete native review has SHA256 `9f73b8ca5c2147d57a862b0ec1fe4fe9f79c7bf879537961c54f46cca4d65616`. Source unsigned ZIP15819506154:268600827bytes/SHA256 `f75e478598c3d3749a926ea3b83354dfd8508ab6ab33d9c6e6f4272b53624250`; all5members verified. The unsigned APK is269943930bytes/SHA256 `a37f0e00e22725eca0b026956700c5f42092f4c1076fb0b1185ee9a97a1094eb`.

[TV47288050685](https://github.com/jeep-jim/OSMINOG/actions/runs/47288050685) completed SUCCESS8/8. Candidate15819565194:6253355bytes/SHA256 `957a53f4a79b05f5cffdc4160ac1dfb3cb5aa141cc55ad4c24f1db8ce5406c65`; native15819300566:2085772bytes/SHA256 `090437f7a558ca091bc85f22311feff30cd1282e87a62c57e64e803ae556ba77`; all7+44members verified. [Cross47288050588](https://github.com/jeep-jim/OSMINOG/actions/runs/47288050588) completed SUCCESS with the exact phone debug APK `0be1f7b2d6a9237c4d2c005009564ddb28aa8171f98bfd611df16c2cd213a3ea` and exact TV debug/test APKs. The secure PIN-locked phone was asleep/noninteractive while actual TV video advanced3.352467→4.792107seconds (+1.43964seconds); genuine unlock, reconnection, pause and play passed. The actual phone screenshot shows Home and one playback-state message. Cross ZIP15819631429:268773bytes/SHA256 `d5eaadfc0fb2693aa2266ae286a4f80536eae57575bb8c3189e86a6b1969d734`; all15members and raw run/job/artifact provenance verified, official inactive helper passed. Physical phone/TV verification remains false.

The entire7e cohort is unaccepted. Publisher review `9c070ba670c911d4aa76955e5323e2f5c896d925` only corrects the inactive release notes' lock/performance wording; no source pin is active and no app release/feed changed. The next Mac correction bounds initial main-window geometry to its actual workArea before the native constructor, retaining the1440×960 default where it fits and unchanged non-Mac behavior. Minimum dimensions also fit smaller workAreas. A passive256-entry first-event ledger plus latest observation records main native geometry/events and actual setBounds callers; original arguments, return values, errors, single native input and deadlines are preserved, with hooks removed in finally. It does not normalize the window between stages. The actual initial-frame assertion precedes the fixture's existing resize. All37 focused Node checks passed in independent review; the source fingerprint list now includes mouse-main-window.cjs. The unknown late resize trigger is not claimed diagnosed, and native verification remains required.

Android's next fixture adds one public AccessibilityManager state listener during the existing popup observation, with at most16 boolean/time callbacks. Existing sparse snapshots cannot rule out a transient accessibility disable/enable between them. The listener records only transitions delivered by Android, is removed in finally even when start/input fails, and never replaces UiAutomation's listener, toggles accessibility, adds provider queries or changes the original popup assertion/deadline. This is diagnostic, not a product repair or evidence of C++ attach/register/unregister ordering. The unchanged popup gate and ordinary Home process restart remain mandatory in the next exact-source run.


## Source105efc5e: four installed Mac processes and complete Android acceptance

Source `105efc5e70fed14ed9cb927fca70dcc14e9e8c0f`, all runs attempt1. [Mac47292113054](https://github.com/jeep-jim/OSMINOG/actions/runs/47292113054) passed fresh readiness/contracts and all four real installed application processes: Glass write/read, Port plus Flash completion, and Downloads in a newly launched process. The whole workflow remains FAILURE because the final unchanged verifier correctly rejected four incorrect surface labels. After the fixture disposed its peer and assigned `peer=null`, its `service===peer` expression misclassified calls with absent `service=null` as peer actions. The affected controls are the second main Flash toggle, Downloads, its received-file Open Folder control and Library close. All four original rows have actual main `webContentsId=1`, posted CGEvents and observed matching trusted clicks. The exact required Counter remains correct; the raw receipts have not been relabeled or accepted.

The next two-file fixture correction checks an absent service first, then the exact owned Port/Files/peer identities, rejecting unknown services. Only the surface label is assigned; the original input receipt and its event/point objects are retained. Actual input arguments, deadlines, fullscreen assertions and Python verifier remain unchanged. Twelve focused checks passed independently. Read-only execution of the original remaining verifier predicates found no further discrepancy in the original105 records, including all35 trusted inputs, the three connection PNG identities/structure, same durable file record and four distinct process IDs. This partial diagnostic does not turn the failed full verifier into success; the separate58→59 upgrade gate was not reached.

Both105 Glass native PNGs retain SHA256 `357fe4e80b9a37660164320a13b8077ec13fc1be11328d0cfe6e495d986d3e7e`; their shell reference is `79932f3241be0c13c4191c07848d60ecdd836b173b1a77bd3f499f5d4effe3af`. The native-first images visibly show the open room drawer, and both pass the unchanged foreground/material and exact footer seam checks. The passive main-window ledger contains108 write and15 read observations with no drops; every observed frame lies inside the actual workArea(0,30,1024,678). The write process records one original fixture setBounds and a later native resize678→676 without a later JS setBounds; the oversized1440×960 frame is absent in this run. The concrete native caller is still unknown. Port passed actual bilateral frames, My/Other/Both, fullscreen entry, a real leave event and exact frame/icon restoration in899ms, then revoked both capture grants. Flash completed229376bytes with SHA256 `8a1680b77333d0f09734df170692faf84f6303dea8626b67f9ce059dd1abf08e`. After actual PID26324→26966 restart, the same received-file ID, inode, mtime, size, hash, Downloads row and successful Open Folder action were retained.

All Mac raw metadata/logs and4ZIPs/88members/270888232bytes were verified and retained; all75 source fingerprints match the exact commit. Native ZIP15820333612:3286077bytes/SHA256 `d45494bf5192cf1562f9d117932c0c0634a6edeae9eed391c130997f0fbf4ac9`. The archive/member inventory has SHA256 `98e76de044bbe3d9c0a61fc673f250818f8fc51752a2eb15fac4028fcbaf3b09`. No Mac source pin was accepted.

[Android47292113083](https://github.com/jeep-jim/OSMINOG/actions/runs/47292113083) completed whole SUCCESS:20 JVM tests and all41 native methods across14 suites, zero failures/skips, ordinary Home force-stop/restart and durable Flash process restart executed. The unchanged official native validator and inactive source-pin helper passed. Native ZIP15821642572:11647281bytes/SHA256 `455d7e9239cf497546a1544e868d8f802a658026ca7f40f177c8488debe75e78`; all254 members verified. Unsigned ZIP15820327801:268600829bytes/SHA256 `cdf0ebb656e067f8db9a2683c909df55134d6d538016cdfedd1fe45f06ae23f2`; all5 members verified. The unsigned release APK remains269943930bytes/SHA256 `a37f0e00e22725eca0b026956700c5f42092f4c1076fb0b1185ee9a97a1094eb`. The new passive accessibility listener was installed/removed, began/ended enabled and received no state changes or truncation. This successful run does not establish the C++ cause or a causal repair of earlier intermittent empty popup roots. The original immediate peer-pixel assertion passed; the later screenshot shows the local-view state and is not claimed as an image of that earlier peer sample.

[TV47292113036](https://github.com/jeep-jim/OSMINOG/actions/runs/47292113036) completed whole SUCCESS8/8. Candidate ZIP15820168073:6253354bytes/SHA256 `5b8960de811df11bb6eda04ff89602cf87e2349293907a820b6bb618ca9e8a90`; native ZIP15820346529:1939946bytes/SHA256 `6e8247b5e82d0f190576928d6733fbe4a992b08dc6c194700756706cc64e24d1`; all7+44members and inactive helper/stage validator passed. [Cross47292113002](https://github.com/jeep-jim/OSMINOG/actions/runs/47292113002) completed whole SUCCESS. The exact phone debug APK `efd727a2a833d17d6b64ad21b3287f5aba4058e52d802323c2148864866fd92c` matches the Android native run. The phone had a configured PIN, actual locked keyguard and a sleeping/noninteractive display while TV video advanced3.349058→4.808795seconds (+1.459737seconds); genuine unlock, reconnect, pause and play passed. Cross ZIP15821630683:269860bytes/SHA256 `934f679a77b3ec16e4ca40623933cd0c255c178596f6488069c855b2143e2068`; all15members and the inactive helper passed. Root visually reviewed the actual phone remote and TV test-video PNGs. Physical phone/TV acceptance remains false.

The105 cohort is not accepted because the whole Mac gate failed. All publisher pins remain inactive and public releases/feeds remain unchanged. A fresh exact-source cohort is required after the fixture correction and the narrowly scoped Mac room-default correction described below.


Root visual review of the105 native Glass PNG exposed two remaining Стол labels generated by partial-profile padding, not supplied by the seed. The seed contains only custom desk-3; DesktopBank generated desk-1/name Стол 2 and desk-2/name Стол 3 by position, while the safe display alias requires the default number to match the ID. The next product change uses that ID number only for newly generated missing Mac rooms. Existing saved/custom names, IDs, layouts/history/members and non-Mac padding behavior are unchanged. A backward-compatible third constructor argument defaults to process.platform; no production callers change. The real partial bank plus real locale module passed8/8 targeted checks independently, including RU/EN names and snapshot/reload preservation. The wider locally attempted desktop suite was26/27 because its unrelated browser transport check could not import the absent local Electron module; no full-suite pass or substitute runtime is claimed. The installed CI remains required. The only Python verifier change adds mouse-desktops.cjs to its exact-source fingerprint inventory (76 unique paths); its assertions remain unchanged.
