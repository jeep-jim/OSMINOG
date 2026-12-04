# Mouse 6.0.59 — TV-only Port

## Owner decision

On 2026-12-03 the owner reported that phone-to-Mac connection/control remained unusable on the tested phones. The owner explicitly cancelled this function and requested replacing Port with TV connection, a TV remote and one-action link handoff. Playback must continue when the phone screen is off.

This decision supersedes earlier requirements to retain USB/ADB/scrcpy, Accessibility control, MediaProjection mirroring, the phone-in-a-room pane and a phone-initiated Mac connection popup. Do not reopen those tasks as acceptance blockers or advertise them as available in59. Published58 bytes and their original evidence stay immutable.

## Scope

- Android Mouse 6.0.59 / code659, same `black.mouse.home` package and release signer.
- Mac Apple Silicon Mouse 6.0.59; remove phone-port runtime, privileges, tools, IPC, pane hooks and UI; use TV sender instead.
- Mouse TV 1.0.1 / code2, same `black.mouse.tv` package and signer, with its own authenticated receiver and player.
- Preserve browser profiles, identity, passwords, rooms/windows, Flash, separate Home Share, update channel integrity and the direct Android TV download. The owner cancelled the VIDAA site/checker in the parallel chat; do not restore it.
- No Windows, Linux, iOS or unrelated АвтоЦена work.

## Playback ownership

The TV opens the page or fetches the media URL itself. The phone sends explicit commands. Controller disconnect, phone Activity backgrounding, phone display lock and pair revocation never issue a playback stop. `accepted`, `opened` and `playing` are separate observed states. Mouse TV Home/Back operate inside Mouse TV, not the entire TV operating system.

Pairing uses an expiring QR containing a high-entropy secret, a distinct TV protocol domain, explicit local TV approval, encrypted directional frames and sequence validation. Discovery only locates a receiver. Remembered grants are profile-scoped and encrypted at rest; old PC-phone grants are not imported. See `desktop/tv-link/PROTOCOL.md` for the actual wire contract.

## Platform boundary

The owner's Hisense55E7NQ runs VIDAAU7 according to the parallel TV conversation. The owner cancelled the separate VIDAA website/checker and Store/CSP work; its removal was published by source `b432c305b4f9ac8e55dba4710acf1e7417650b0d`, website run `47133843796`. Preserve that decision and the direct Android TV download. No native VIDAA receiver is supplied here. Android TV APKs must not be offered as a VIDAA installation. Native Mouse TV supports web-page handoff and its own D-pad. A separately discovered DLNA/UPnP AVTransport renderer can receive supported direct media URLs, not arbitrary webpage links or a universal D-pad. No physical Hisense/VIDAA success is claimed without actual device evidence.

## Required evidence before publication

1. Actual Android package manifest and DEX contain no retired phone-control components or their dedicated permissions.
2. Actual Mac bundle contains no ADB/scrcpy/companion/oldphone-port modules; former pane IDs are reconciled without deleting ordinary windows or profile data.
3. Shared Java/Node protocol interoperability: authorization, replay/refusal, frame/URL limits, cancellation, explicit revoke and disconnect.
4. Installed phone controller: visible pairing, explicit URL and D-pad delivery, remembered reconnect, oldQR rejection and screen-off disconnect; label local fixtures accurately.
5. Installed native TV: local approval, actual page action, real MP4 playback progress after controller disconnect, reconnection/revocation and retained physical D-pad/fullscreen behavior.
6. Paired installed-app evidence if feasible, with emulator forwarding distinguished from physical LAN discovery.
7. Existing browser/Flash/account/private-state and update preservation checks at the affected boundaries. Test-only updater advances659→660 and never becomes the published APK.
8. Exact source/run/attempt/artifact hashes, unchanged signers, installed58→59 and TV1→2 upgrade, public bytes and feed receipts. Build success alone is not publication or physical acceptance.

## Current status

Implementation is in the isolated `mouse/port59-tv-only` source branch, based on published58 source `f2a89f32f223e5033ab30336d608344054eedc31`, importing native TV from `7b6d5cb4c3769fee5c7bd24d52bfbb7d8ec996cf`. The other TV chat's worktrees and public website main are not overwritten. No59 artifacts are yet accepted or published. Final run identities and limitations will be appended after verification.

## Source checkpoint 2 — verified results, 2026-12-03

Source `9728fda3ee5a7edf67dd318f063a664f00a8bbdb`:

- Android [run 47125534646](https://github.com/jeep-jim/OSMINOG/actions/runs/47125534646), attempt 1: source build and installed Android native gates succeeded. The phone native TV tests used a real encrypted TCP receiver fixture; this is not a physical TV test.
- TV [run 47125534914](https://github.com/jeep-jim/OSMINOG/actions/runs/47125534914), attempt 1: APK build succeeded, installed TV run failed after the retained five navigation tests. Raw logcat records heap exhaustion before the sixth test. The next source shares the immutable filter matcher within the TV process, while retaining separate preference/policy adapters.
- The earlier Android [run 47123527940](https://github.com/jeep-jim/OSMINOG/actions/runs/47123527940) failed compilation on two `PaddingValues` integer arguments; checkpoint 2 fixes them with explicit dp.
- Checkpoint 3 adds the Mac installed UI/secure-pairing/restart proof, the immutable published Mac58→59 replacement and real Update-button gate, and a separate two-AVD phone/TV playback test. These new gates have not yet been accepted or published at this checkpoint.

## Source checkpoint 3 — observed failures retained

Source `d7ee3f002d3c99f2d1a487d749e0a403c74cb2c2` is not approved for publication:

- Mac [run 47130422943](https://github.com/jeep-jim/OSMINOG/actions/runs/47130422943): Chromium TV interface, package build, native architecture/signature and Flash RTC succeeded. Installed native UI stopped because the existing CI pointer-input allowlist lacked the two new exact TV smoke flags. The following checkpoint retains the CI/profile guard and adds those exact flags.
- TV [run 47130422534](https://github.com/jeep-jim/OSMINOG/actions/runs/47130422534): the retained five tests passed without the previous heap exhaustion. The three new Port tests could not open the QR after the first touch on an unfocused native button. The next checkpoint preserves D-pad focus while making the first touch activate the button.
- Two-device [run 47130422953](https://github.com/jeep-jim/OSMINOG/actions/runs/47130422953): stopped before installing apps because the runner Python lacked `hashlib.file_digest`; the workflow also lacked the platform-tools PATH. The next checkpoint explicitly selects Python 3.12 and the installed Android platform tools.
- Android [run 47130422521](https://github.com/jeep-jim/OSMINOG/actions/runs/47130422521): source build succeeded; installed acceptance was cancelled by the following source push and is not a PASS.

The next phone checkpoint also retains an approved reconnect grant in memory before asynchronous encrypted persistence, preventing immediate screen-off from losing the reconnect target. No original published packages or feeds are replaced by these failed source attempts.

## Source checkpoint 4 — observed native and harness failures

Source `32579de107231fff813aa5a2801da5d7bdab0cb5` is not approved for publication:

- Mac [run 47133875278](https://github.com/jeep-jim/OSMINOG/actions/runs/47133875278): package/Flash and actual native welcome passed. The TV smoke then failed while reading raw `app.asar` bytes through Electron's archive-intercepting `fs`. The next checkpoint uses scoped `original-fs`; no global archive flag or acceptance assertion is changed. Actual58→59 was not reached.
- TV [run 47133875186](https://github.com/jeep-jim/OSMINOG/actions/runs/47133875186): eight tests ran, six passed, including real MP4 progress after controller disconnect, reconnect, pause/play and revocation. Two tests injected Back while a closing Reject/Cancel child dialog still owned the input channel. The next checkpoint waits for observed child dismissal and active pairing parent before sending one Back. Secret-bearing screenshots remain forbidden.
- Cross-device [run 47133875194](https://github.com/jeep-jim/OSMINOG/actions/runs/47133875194): both exact source APK artifacts were validated and two AVDs booted. The phone test could not read a shell-owned scoped-storage configuration file (EACCES); actual pairing/video did not start. The next checkpoint puts test coordination files in app-private storage using test-only `run-as` access. No production storage permission is added.
- Android [run 47133875075](https://github.com/jeep-jim/OSMINOG/actions/runs/47133875075): build/unit/lint and full installed native acceptance succeeded. Native job144354489854 passed all three TV controller tests and retained Home/Flash/credentials/files/update gates. Artifact15740646024 is10195561 bytes, SHA256 `84cfa3b01ca8a26c011d5d351c0cf87b387cce4ded11a6603b96a5792022a38e`; this does not make the other failed workflows accepted.

The next checkpoint contains the bounded harness fixes above. Published58/TV1 packages, public feeds and other-chat website changes remain intact.

## Source checkpoint 5 — current verification in progress

Exact source **`cc2efb02238df2defbcd6026e08217778c69f17d`**, tree `b8f0f98bd090da7a836af40d805c9c70f434b29a`, branch `mouse/port59-tv-only`:

- Android: [47138006097](https://github.com/jeep-jim/OSMINOG/actions/runs/47138006097).
- Mac: [47138006085](https://github.com/jeep-jim/OSMINOG/actions/runs/47138006085).
- Native TV: [47138006087](https://github.com/jeep-jim/OSMINOG/actions/runs/47138006087).
- Two installed applications / phone display off: [47138006110](https://github.com/jeep-jim/OSMINOG/actions/runs/47138006110).

All were observed in progress. No accepted59 release, public feed update or physical-device result is claimed. Source4 Android acceptance had completed successfully before Source5 was pushed. All three scoped harness fixes retain the original scenario assertions; new TV transition assertions require the actual native pairing window to become active before sending Back.

The current public main website changes `b432c305` and documentary confirmation `5ebfd525` belong to the parallel chat and are preserved. These canonical-context edits do not replace website/product files.
