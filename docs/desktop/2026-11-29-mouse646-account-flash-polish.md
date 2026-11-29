# Mouse6.0.46 — account, settings and Flash polish

Status: implementation complete; exact native candidate acceptance and publication pending. Owner explicitly requested46 on macOSarm64 and Windowsx64 on29November2026. Linux remains6.0.42. The previous45 release is recorded in [its completion report](2026-11-29-mouse645-macos-windows-release.md).

## Observed problem and owner feedback

The owner reports a successful real transfer from his Windows laptop to his Mac using45. This is owner-reported physical success, not an independently observed run. He also reports difficulty preserving the recovery code, finding his MouseID after logout, editing his profile, hiding settings/Flash, selecting ordinary files, and identifying completed downloads. User screenshots contain private content and must not be copied to test data, reports or source.

## Requested behavior and implementation

| Area | Behavior |
| --- | --- |
| Recovery | Native Copy button with truthful feedback; explicit TXT download to the same OS Downloads directory used by Mouse; code and MouseID clearly labelled; copying/exporting never acknowledges the recovery step automatically. |
| Lifecycle | Settings hide clears visible secrets/passwords, preserves safe drafts, and rehydrates pending recovery from existing OS-protected native storage. A hidden in-flight registration is not abandoned. Privacy/account boundaries still cancel and clear. |
| Profile | Avatar above name in the navigation summary. Name/photo edit lives beside the initiating button in the main MouseID card. No bright white hover on the summary; Flash shortcut fits. |
| Passwords | Accessible show/hide eye controls; visible passwords are cleared on hide just like masked passwords. |
| Backdrop | Settings alone have6px blur and14% shade across the complete shell, including top tabs and tray, matched by owned native-page layers. Outside press hides settings without activating the underlying native page. Flash and library do not dim the workspace. |
| Flash lifecycle | Native view and grants survive ordinary hide/reopen. Lightning toggles visibility. Close session is separate and releases the transfer/draft explicitly. |
| File choice | Separate any-file and folder native pickers, including images; no combined Windows folder-only dialog. |
| Receiving | Configured OS Downloads is default; explicit alternative folder remains. Green progress and success; verified native file completion updates Mouse's existing library/activity/unread/bounce mechanism. |
| History and contacts | Remove a transfer record without deleting its source or received files. Successful authenticated exchanges remember verified ID/name/avatar locally; contacting again resolves fresh identity and still requires acceptance. |
| Copy | Shorter Flash headings/help with ordinary system typography. |

### Native exports and downloads

`mouse-account-export.cjs` accepts action names only, reads the pending native key and accountID, and rechecks availability/epoch through asynchronous file work. TXT uses exclusive creation, mode0600 on POSIX, avoids collisions and removes only its own incomplete export on failure. The renderer supplies neither the secret nor a destination. Download records contain metadata, not file contents or the recovery key.

`mouse-646-downloads.cjs` accepts native verified receive/export events, exposes a path only after completion, deduplicates completed callbacks, and permits interrupted transfers to resume. Active Flash records link back to Flash rather than exposing unavailable DownloadItem pause/resume methods. Removing metadata never deletes a file.

Native sidebar dismissal uses Electron's `before-mouse-event` for the selected owned view; arbitrary page code receives no close-panel IPC capability. The shell handles its own outside press. Existing modal barriers remain in force.

## Validation

Local full desktop Node suite:2135 tests,2122PASS,13platform skips,0FAIL (29November2026,17:18KRAT). Targeted account/profile tests cover delayed replies, hide/reopen, Copy/TXT success/failure, explicit ACK, password visibility and private mode. Native bridge tests cover exclusive output, collisions, symlinks, cancelled epochs, verified bytes, duplicate completion, resumption and outside dismissal.

Installed Mac/Windows fixtures extend the retained acceptance rather than replacing it. Account checks use synthetic identities, real native clicks, actual clipboard/TXT comparisons inside the process, and a secret-free profile screenshot. Reports/logs/screenshots never contain pending keys or passwords. Flash fixtures verify any-file choice, the same retained WebContents/grant after hide, explicit session close, green receive progress/success, default-folder publication, continued hidden receiving and metadata deletion with file hashes intact.

Full-window acceptance includes native-page, browser-owned start-page, top and tray OS pixel witnesses in light/dark. The settings native press is recorded before dispatch and must be prevented; page click counters and live document identities must remain unchanged. Library clicks remain functional without dimming. The zoom fixture keeps its open-settings OS capture, then uses actual close/reopen controls to measure the unblurred native ruler at the same zoom factor; the pixel density, geometry and ownership predicates remain strict.

### Native findings and corrections before publication

- Electron44 clipboard writes and reads are asynchronous. Native Copy now awaits the write, rechecks the account/epoch, and reports success only after completion. Cancelled cleanup clears only the exact key written by that request. Native Mac account acceptance verified the actual clipboard, exclusive TXT, pending recovery and Downloads feedback.
- Hidden settings clear secrets synchronously through the owning close handler; the generic dialog binding no longer replaces that handler. Explicit toolbar actions preserve Flash while a temporary modal is shown.
- Flash history cleanup tolerates only a receipt concurrently removed with ENOENT. Receive publication compares exact BigInt file identities; neighboring64-bit identities cannot be treated as the same file. Existing destination bytes remain intact.
- Full-window blur required an unblurred theme witness inside settings. The current opaque heading, its actual text bounds, glyph pixels and complete independent OS crop are all checked. A bounded one-CSS-pixel vertical font overhang is accepted only when actual Range/element geometry proves it; viewport/horizontal and raw-pixel assertions stay strict.
- Windows atomic JSON writes retry only transient EPERM/EBUSY rename failures for at most1000ms. They preserve the fsynced temporary file and old target; no delete-and-replace fallback is used. Python readers explicitly decode the existing Cyrillic evidence as UTF-8.
- At source `73166b0e8b9a88b1ad99d59c6cb2936ceb27efd0`, [Flash/native diagnostics](https://github.com/jeep-jim/OSMINOG/actions/runs/46254826160) passed Mac installed UI, Windows packaged UI/account/chrome/sync, modern Windows chrome, Windows RTC and public readiness. The whole run was **not accepted**: Mac RTC sampled the durable journal before the last1MiB write settled. A deterministic real-file regression reproduces the empty-map/unsettled-write interval. The smoke now waits for native capability release after awaited disk pause before sampling; exact missing-byte equality and final hashes are unchanged.
- The full installed Mac candidate on source `123fca89d490218bf215f1f5a037766f9bc3de69` passed account/UI gates but stopped on the retained `#download-a` native-click scenario. The existing receipt does not establish its cause. The same product code on731 passed the complete retained636 native scenario without changing click handling, retries or deadlines.
- [Mac source731](https://github.com/jeep-jim/OSMINOG/actions/runs/46254830097) then stopped because the performance fixture still expected predecessor44 while the verified baseline runner correctly installed published45. Mac and Windows fixture expectations now match the exact published45 baseline; Linux and all workload/latency/document predicates are unchanged. The regression first reproduced the mismatch;16/16 Node and10/10 Python provenance checks pass after correction. Local replay of saved raw measurements is diagnostic only; a new complete native candidate remains mandatory.
- Source `d7044180e5a691a179774cf87f01d5b1e3082f56` passed the [entire six-job Flash run](https://github.com/jeep-jim/OSMINOG/actions/runs/46256129447); both immutable RTC archives also passed the independent646 reader. Its [full Mac run](https://github.com/jeep-jim/OSMINOG/actions/runs/46256133676) passed retained636, performance and settings-only sidebar proof, then rejected library-action screenshots because the retained fixture still expected14% dim. The unchanged raw PNG contains the exact undimmed guest RGB37/143/191 required by46, while the old expected32/123/164 fails all six acquisitions. The library witness now requires the original color; geometry, native ownership, acquisition count, tolerance3 and opaque-alpha requirements remain unchanged. A regression using the real pixel sampler rejects the former dimmed color, channel error4 and alpha254;22/22 related checks pass. This corrects the fixture expectation, not the captured result or product behavior.

The prepared646 publisher and independent source snapshots are merged in [publisher PR108](https://github.com/jeep-jim/OSMINOG-Releases/pull/108) and [PR109](https://github.com/jeep-jim/OSMINOG-Releases/pull/109). Both pins remain unready with no publication owner until the same source has complete native acceptance on both platforms.

## Release procedure and boundaries

Base source main:ecf72652eb67718033dcb4d4588ad1bf1b6892cf. Branch:mouse/646-account-flash-polish. Build and native test only inOSMINOG. Publication only inOSMINOG-Releases, through a new646 staging/reader layer; frozen645 validators/packages remain unchanged. Retain true45→46 profile-preserving installation/update and29 compatibility. Bind exact sourceSHA/run/artifact/size/SHA256 before activation. Do not announce46 until installed acceptance, released files, update feeds and full public download checks agree.

No infrastructure, AvtoЦена, pricing, account issuer, crypto/consent rules or billing changes are part of this task. The browser's internal application identifiers and persistent profile paths remain unchanged. Mac remains ad-hoc and Windows remains an unsigned preview; this work does not claim physical installation on the owner's two laptops.
