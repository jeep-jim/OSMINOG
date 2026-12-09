# Mouse65 Source38 — native confirmation semantics and idle Nora cleanup

## Original executions remain failed

Mac Source37 `78793546984da4329a3744745725694108f0ebf2`,
[run48327541083/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48327541083),
completed FAILURE. Public and renderer jobs succeeded; native148396023817
failed only step18 in the `return-a` workspace continuation. Installed UI,
notebook, Finder/documents, the actual64 installer/Update-button upgrade and
signed-in64/v1-vault migration succeeded. Actual Nora first movement was96.3ms
under the unchanged150ms criterion. The process observer recorded actual
absence after the owned guest and the B workspace terminated, including an
original B `R<` → `Z< / <defunct>` → absent sequence with the same observed
PID/UID/birth identity.

Original owner artifact16300012221 is4307692 bytes,
SHA256 `5773ac8e72d089cf447f0a1719fbe8741c0b6090f8de7909b3e315799dc8b381`.
Original complete native artifact16299508445 is48716315 bytes,
SHA256 `c074920e17d310de2313584388f70701c00affae830718d1b3bbc14e7c87cb45`.
The recorded error is `installed workspace restore failed in return-a` /
`false !== true`. The old report lacks the actual button observation and stack;
its first failing assertion is not retrospectively assigned to a particular
line. These successful partial checks do not accept the failed package.

Windows Source10 `2bd7540b005939917411df4f91855c756b8f2bdf`,
[run48329939366/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48329939366),
also completed FAILURE. Both portable jobs succeeded, primary native148403992985
failed at the retained637 median20 criterion and modern148415487535 was skipped.
Full retained631 and its independent reader passed both20/50-page stages,
15 switches,17 native captures and680 pixels; both actual published56 upgrades
passed. Candidate20 p50=80.0279ms, predecessor56 p50=59.9004ms:
80.0279−59.9004=20.1275ms, exceeding the unchanged1000/60ms budget by about3.4608ms.
The50-page median difference was1.7762ms. Original native artifact16299259905 is
65802362 bytes, SHA256
`575b30eb335535c0f352d435b5b9c033797df4fa31e50920491f5aa7b072d99f`.
No failed execution is relabelled or used as an accepted candidate.

## Native confirmation correction

The exact [Electron44.5.0 implementation](https://github.com/electron/electron/blob/v44.5.0/shell/browser/ui/message_box_mac.mm)
sets the default button's Return key first and then the cancel button's Escape
key. With the existing product options `defaultId:0,cancelId:0`, the same button
receives Escape and a highlighted appearance. The old fixture's unconditional
`keyEquivalent===13` and its interpretation of `NSWindow.defaultButtonCell`
therefore do not represent these Electron options. The underlying precedence
is also described by an Electron maintainer in
[issue21710](https://github.com/electron/electron/issues/21710).
The downloaded exact source SHA256 is
`0bb4fb38aabe3c5fc98988858b58f092b5591cf107e4bbacb33ca38d43d6c8d7`.
This establishes a verifier mismatch; it does not establish that an unintended
restore occurred in Source37.

Product confirmation options stay unchanged. The fixture waits, within its
existing15-second deadline, for both enabled controls with positive geometry
in the actual owning attached key sheet. It saves allowlisted real button and
window fields before semantic assertions. Cancel must have Escape; Restore
must have neither a Return key equivalent nor the native default action.

A narrow mode of the existing installed-CI observer records one tagged native
Return/Escape down/up pair in that sheet, for at most five seconds. It requires
the existing native input authorization, the exact65 fixture process and
restore-state/config environment. It does not focus, consume, replace or repost
an NSEvent. The independent reader binds PID, owning sheet, responder, key,
serial and chronology. Return must leave the dialog, live documents and profile
selector unchanged; Escape must dismiss it without changing them. The original
real Cancel and explicit Restore clicks, all PNG checks, account isolation,
workspace/vault preservation and process disappearance requirements remain.
Bounded stage/stack and boolean-only secret checks preserve future diagnostics.

The frozen five-file confirmation patch is62642 bytes, SHA256
`d3943094c074a14df453c729d1a658ee834d2ffbd9c2a7464fbfce25caecc73e`.
Independent exact-byte review approved it. Focused results:13 Node confirmation
checks,2 existing observer guards and13 Python reader checks passed. These are
portable checks; installed acceptance remains pending the complete new run.

## Remove work when live Nora is already closed

The actual Windows10 trace contains old-desktop layout calls before selecting
the next room. `desktopUI.close({immediate:true})` always performed native
ownership restoration and layout even when the live Nora was already fully
closed. This overhead also existed in Windows9; the full9→10 runtime was
byte-identical. Removing it is not a claim that it explains the entire observed
median variation.

The shared close path now returns without native/layout/DOM work only when the
live tray is hidden and closed, opening/closing and motion are settled, no
pending overlay/drag/peek/modes remain, and prior cleanup completed successfully.
Pending and failed restoration, prepared layers, opening acknowledgements and
closing animation retain the existing cleanup. An epoch and pending-cleanup
count prevent an older completion from marking a newer opening as cleaned up.
The snapshot fallback and all native/pixel/timing criteria are unchanged.

The reviewed Windows two-file patch is13858 bytes, SHA256
`56281728fd2f156432fc3f02f1baac9ac7d7debaf3d558eed3d4ad6ec51c331d`.
Its48 existing burrow tests passed; the three new regression groups fail against
the unchanged parent. The Mac port preserves its existing platform branches and
native-heading pixel regression, applies the same runtime hunks and appends the
same three new groups. Its48 burrow tests also passed. Shared open/close source
SHA256 is `29abc369d5e8657422788e05bf50f39ba6785d00ac35c5de3c49b9b874eb28fe`.

## Publication prerequisite refresh

The Android63 TEST updater was activated concurrently at release registry
`3a3b684fd462b1e2f2690e455dc3aa08805c738b`; its sole changed leaf is Android feed
`ab4282d93bb7a22f4f89a56f1447e85cca5d54fa`. Mac publisher successor
`fb3711fd225b45ea893ce0439b6ae7456673f106` preserves that exact feed and Android63
tag while retaining Android62 and every other protected predecessor. Its53
publisher/site tests passed; the source pin remains NOT_READY.

Read-only [probe48336254861/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/48336254861)
from `b24732d22d3fd70a51dbb100b350b4c6b1d4f290` observed22 HTTP200 responses,
original REST Contents wrappers and unchanged main on2026-12-09 15:26UTC. Both
catalog/JS observations and all three visible download pages expose Android63,
with the same261241382-byte APK SHA256
`83907b1d2feb780a249c254e9b7416f2717ee00f42cbfac4352e1dbba3ef95aa`.
Its original479525-byte artifact16302046239 SHA256 is
`368bb8ca027841c53bd43c8067deb80e4ad682ed111dd2daf3cf4712b75d560b`.
No website mapping change or Windows frozen-reader change is needed for this
observed state. The original Android publisher run remains failed at its later
Update-button job; the separate published-update verifier48332300783/1 succeeded.
The TEST/qualification flags and other channels are preserved.

## Remaining acceptance

Source38 combines the five verification files, the two shared Nora files and
this record. A complete new source/native run and exact source-bound archives
are required before installing a ready publisher pin. Mac publication still
requires its five successful publisher jobs and full public-byte/site checks;
Windows must genuinely merge the final Mac source and publish after Mac65.
No current source failure, portable result or read-only observation is a
publication claim. The owner's instruction to finish both releases overnight
remains active. OS protections, technical application names and profile paths
remain unchanged; Mac remains ad-hoc without Developer ID/notarization.
