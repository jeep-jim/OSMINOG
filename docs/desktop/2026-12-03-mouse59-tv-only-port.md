# Mouse 6.0.59 — TV-only Port

## Owner decision

On 2026-12-03 the owner reported that phone-to-Mac connection/control remained unusable on the tested phones. The owner explicitly cancelled this function and requested replacing Port with TV connection, a TV remote and one-action link handoff. Playback must continue when the phone screen is off.

This decision supersedes earlier requirements to retain USB/ADB/scrcpy, Accessibility control, MediaProjection mirroring, the phone-in-a-room pane and a phone-initiated Mac connection popup. Do not reopen those tasks as acceptance blockers or advertise them as available in59. Published58 bytes and their original evidence stay immutable.

## Scope

- Android Mouse 6.0.59 / code659, same `black.mouse.home` package and release signer.
- Mac Apple Silicon Mouse 6.0.59; remove phone-port runtime, privileges, tools, IPC, pane hooks and UI; use TV sender instead.
- Mouse TV 1.0.1 / code2, same `black.mouse.tv` package and signer, with its own authenticated receiver and player.
- Preserve browser profiles, identity, passwords, rooms/windows, Flash, separate Home Share, update channel integrity and existing TV platform selection.
- No Windows, Linux, iOS or unrelated АвтоЦена work.

## Playback ownership

The TV opens the page or fetches the media URL itself. The phone sends explicit commands. Controller disconnect, phone Activity backgrounding, phone display lock and pair revocation never issue a playback stop. `accepted`, `opened` and `playing` are separate observed states. Mouse TV Home/Back operate inside Mouse TV, not the entire TV operating system.

Pairing uses an expiring QR containing a high-entropy secret, a distinct TV protocol domain, explicit local TV approval, encrypted directional frames and sequence validation. Discovery only locates a receiver. Remembered grants are profile-scoped and encrypted at rest; old PC-phone grants are not imported. See `desktop/tv-link/PROTOCOL.md` for the actual wire contract.

## Platform boundary

The owner's Hisense55E7NQ runs VIDAAU7 according to the parallel TV conversation. The separate VIDAA compatibility work is preserved; it is not a complete Mouse TV receiver. Android TV APKs must not be offered as a VIDAA installation. Native Mouse TV supports web-page handoff and its own D-pad. A separately discovered DLNA/UPnP AVTransport renderer can receive supported direct media URLs, not arbitrary webpage links or a universal D-pad. No physical Hisense/VIDAA success is claimed without actual device evidence.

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
