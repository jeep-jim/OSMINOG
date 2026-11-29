# Mouse6.0.46 — account, settings and Flash polish

Status: implementation and local regression checks; native source builds and publication pending. Owner explicitly requested46 on macOSarm64 and Windowsx64 on29November2026. Linux remains6.0.42. The previous45 release is recorded in [its completion report](2026-11-29-mouse645-macos-windows-release.md).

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

## Release procedure and boundaries

Base source main:ecf72652eb67718033dcb4d4588ad1bf1b6892cf. Branch:mouse/646-account-flash-polish. Build and native test only inOSMINOG. Publication only inOSMINOG-Releases, through a new646 staging/reader layer; frozen645 validators/packages remain unchanged. Retain true45→46 profile-preserving installation/update and29 compatibility. Bind exact sourceSHA/run/artifact/size/SHA256 before activation. Do not announce46 until installed acceptance, released files, update feeds and full public download checks agree.

No infrastructure, AvtoЦена, pricing, account issuer, crypto/consent rules or billing changes are part of this task. The browser's internal application identifiers and persistent profile paths remain unchanged. Mac remains ad-hoc and Windows remains an unsigned preview; this work does not claim physical installation on the owner's two laptops.
