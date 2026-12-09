# Mouse65 Source15 preparation — original failures and bounded corrections

## Source14 remains failed

Exact source `0852c806a29cb039fbd018058efd0ae15647c0e5`,
[run 48002259008/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48002259008),
completed with public and renderer SUCCESS and native FAILURE.
[Original job outcomes](evidence/mouse665-source15-followups/source14-jobs.json)
retain all four native failures: installed UI, notebook, owner, and signed-in64
upgrade. Native compilation, packaging, avatar handling, documents, ordinary
published64 upgrade and its actual Update button passed. Candidate sealing and
candidate upload were skipped. Unverified bytes are not a release candidate.

The full original native artifact `16142702086` was downloaded and checked:
27,576,161 bytes, SHA-256
`8b192d54bcce3e68c673ffd8967827faadc65477de0550b737f595efede51bbf`.
All 278 members passed CRC and individual SHA checks; expanded size is
109,334,182 bytes. [Archive receipt](evidence/mouse665-source15-followups/native-archive-verification.json)
and [complete original member manifest](evidence/mouse665-source15-followups/native-members.json)
are preserved. No partial success substitutes for whole-source acceptance.

## Shared screenshot lifetime corrections

The original native-menu state can change while OS capture is awaiting a frame.
The actual `GlobalCapture.request()` must therefore examine current ownership
again before opening its editor or any error/consent UI.

| Controlled case | Previous observed behavior | Narrow correction |
|---|---|---|
| No initial menu; an owned menu opens before acquisition resolves | The initial zero-menu branch skipped the post-acquire check and could finish the newly opened epoch. | Shared `6a841beb`, integrated as `267f4a17`, rejects this transition and reports through the existing non-modal status channel. |
| The same new-menu transition, but acquisition rejects | The post-acquire code was never reached; the catch still attempted a modal dialog on both darwin and win32. | `c0e28c44` checks the current owned menu in the error path too. |
| Legacy and native macOS capture fail after a new owned menu appears | The actual policy called the native consent picker before the final state check. | Shared `918c8308`, integrated as `fde0f9a4`, checks current ownership immediately before `nativeCapture.capture(id, true)`. |

The [acquisition-error negative](evidence/mouse665-source15-followups/new-menu-acquire-error-negative.json)
and paired [picker negative](evidence/mouse665-source15-followups/new-menu-picker-negative.json)
/ [corrected picker result](evidence/mouse665-source15-followups/new-menu-picker-fixed.json)
exercise the actual methods with controlled backend boundaries. They explicitly
record `fixtureOnly=true` and `actualNative=false`. The ordinary no-menu,
foreign-menu and missing-adapter paths remain covered. These results do not
claim OS input or physical-device acceptance.

## Room and address suggestions

The [room cleanup diagnosis](2026-12-08-mouse665-source14-capacity-cleanup.md)
separately records the native-map versus complete-logical-owner error. Production
placement is unchanged by that fixture correction. The strengthened reader also
requires the exact twelfth opened ID to disappear, only its slot to become empty,
and every other slot to remain unchanged; wrong-ID and slot-only substitutions
are rejected. Ten focused reader checks passed.

The real Source14 hints failure records an open popup before input and a closed
popup at the acquisition checkpoint. Its original receipt does not identify the
exact dismiss callback. Shared `77709bf2`, integrated as `5bac0836`, waits for
current real Library suggestions in the installed fixture. Production guards
also preserve the popup during a capture lease when an already-running async
suggestion reply or a window-blur callback arrives. Controlled old/new callbacks
demonstrate both paths; the original state and pixel comparisons remain required.

The [39-check Node log](evidence/mouse665-source15-followups/hints-capacity-node.log),
[11-check hints reader log](evidence/mouse665-source15-followups/hints-reader.log),
[10-check capacity reader log](evidence/mouse665-source15-followups/capacity-reader.log)
and [30-check shared capture error log](evidence/mouse665-source15-followups/shared-menu-error-tests.log)
retain their actual local scope. Installed successor acceptance is pending.

## Signed-in64 startup boundary

The immutable published64 WRITE process completed normally. Replacement retained
the encrypted primary vault bytes. Candidate65 PID 43277 failed at
`signed-read:launch`, before shell readiness. Its [original startup log](evidence/mouse665-source15-followups/signed65-startup-app.log)
ends at `identity:available:begin`; exact Source14 wraps
`safeStorage.isEncryptionAvailable()` with this marker and emits `:end` in
`finally`. The [original failure report](evidence/mouse665-source15-followups/signed65-startup.json)
binds the one-second process sample to the owned executable and UID.

All 649 main-thread samples wait through `SecItemCopyMatching`,
`SecKeychainItemCopyContent`, `SecurityServer::ClientSession::decrypt`, and
`mach_msg2_trap`. The original sample is 250,099 bytes, SHA-256
`766f66baee6a2a77e0494d5941fc06d128fe1841a94ee3337229568825a492b7`.
This establishes a blocking OS Keychain operation. It does not establish a
visible permission prompt, a particular item/ACL failure, or a product fix.

[Electron documents](https://www.electronjs.org/docs/latest/api/safe-storage)
that synchronous macOS safeStorage calls can wait for Keychain user input.
Its [code-signing guidance](https://www.electronjs.org/docs/latest/tutorial/code-signing)
also describes repeated Keychain permission requests between differently signed
builds. Those are general platform explanations, not observations of this run.

The [original keychain receipt](evidence/mouse665-source15-followups/signed-upgrade-keychain.json)
shows exact original default/search selection restored and
`loginKeychainModified=false`. Deleting the disposable keychain was deliberately
refused because the candidate lifecycle did not finish successfully.
`owned-process-exit-unverified` is this cleanup refusal, not a failed selection
restore. The next diagnostic must observe the actual owned startup/system-window
boundary without changing encryption, ACLs, login keychains, published64 bytes or
the existing shell deadline.

## Acceptance boundary

[Receipt with retained file hashes](evidence/mouse665-source15-followups/receipt.json).
The source branch must undergo a new complete run after corrections. The four
complete archives, original native continuations, whole successful run and all
three exact successful source jobs remain mandatory. The publisher template is
still `NOT_READY`; neither these diagnostics nor partial Source14 results
authorize pinning or publication.
