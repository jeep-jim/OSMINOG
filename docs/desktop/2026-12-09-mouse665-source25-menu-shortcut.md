# Mac65 Source25: native menu capture and installed observations

Parent: Source24 `94ff9044085b86e574362dada72558649357c6d9`.
Observed in [Source23](https://github.com/jeep-jim/OSMINOG/actions/runs/48194013826)
and [Source24](https://github.com/jeep-jim/OSMINOG/actions/runs/48196421775).

## Actual installed failure

The preceding popup-return correction passed. Seven ordinary panel shortcut
captures passed in the same installed process. The native layout menu was also
captured successfully through the screenshot button: Source23 retained 47,373
stable menu pixels with none missing.

The following Control+A menu scenario produced no screenshot request or image.
The owned menu remained open, capture was not busy, and the native dequeue
witness recorded no relevant key/hotkey event: 265 irrelevant returns in
Source23 and 255 in Source24. These observations locate the failure before
Mouse's request and acquisition logic. They do not identify the exact upstream
OS delivery or prove that a particular Carbon event was consumed.

## Product correction

The existing Mac native adapter now owns Mouse's single Control+A Carbon
registration. It uses the same application-target registration as the ordinary
[Electron 44.5.0](https://github.com/electron/electron/blob/v44.5.0/shell/browser/api/electron_api_global_shortcut.cc)
and [Chromium 152.0.7977.130](https://github.com/chromium/chromium/blob/152.0.7977.130/ui/base/accelerators/global_accelerator_listener/global_accelerator_listener_mac.mm)
global-shortcut route, with layout-aware key selection and the existing fallback.

When Mouse's own native menu starts tracking, the adapter synchronously releases
only its own registration. The existing owned-menu raw-key policy can then
receive the actual shortcut. The OS frame is acquired before menu dismissal,
and registration resumes after tracking and the initiating key release finish.
The ordinary global callback still calls the existing capture request method.

The registration tracks current layout, its exact hotkey identity and install
generation. The consumed local key retains its original physical code across
layout changes. Nested tracking, deactivation, main-window changes, preference
disable and disposal reconcile the same registration. Delayed JS state messages
only read current native state; they cannot change native ownership. Failed
registration, restoration or disabling remains visible in state and settings.

No event tap, keyboard-state polling, new permission, input injection or action
retry is introduced. The installed smoke, real input, pixel assertions and
deadlines are unchanged. Windows retains its existing Ctrl+Alt+S/User32 path;
this Mac correction does not require a Windows runtime port.

## Subsequent Source24 gesture observation

Source24's installed fullscreen receipt passed, including the corrected drawer
close wait. The following gesture scenario failed on its inactive-axis assertion:
the original exception reports actual `-0`, expected `0`, at column 120. The
trusted recognition event and native phase/serial observations were retained.

That one assertion now uses strict numeric `=== 0`. It accepts both numeric zero
signs without changing the original event, coercing values or allowing nonzero
cross-axis movement. Actual CG input, active-axis checks, identities, trust,
target, timestamps and deadlines are unchanged. The regression executes the
shipped guard; the old code reproduces the signed-zero failure and the corrected
native-input suite passes 10/10. Independent review approved this two-file fix.
The remaining installed gesture sequence still requires the next native run.

## Signed-in account migration observation

Source24's native Keychain consent correction passed: the actual receipt records
five typed transient AX discovery failures, one secure value write and one Allow
press, with no ACL operation or fallback. The signed-in migration then reached
the explicit unlock and found both old and newly saved encrypted entries. Its
first bare reveal failed with the product's `MOUSE_PASSWORD_AUTH_REQUIRED`.

The migration fixture now follows the shipped password manager's session action:
each old/new/old reveal requests an entry-specific `authorize` grant with the
exact id, reveal purpose and origin, requires `authorized === true`, and consumes
that grant immediately. Only the original explicit unlock supplies the account
password. Secret comparison stays inside the renderer; the receipt exports only
the acknowledged authorization, match and length. Its independent reader requires
strict authorization acknowledgement on all three rows.

The five-file correction changes the driver, reader and tests. Production vault,
IPC, expiry, one-use grants, locking and migration logic are unchanged. The real
encrypted-vault regression reproduces the old bare-reveal failure and executes
the corrected three-grant/three-reveal sequence. Node passed 53/53 and Python
passed 28/28 with no skips. Independent review approved the frozen patch. The
complete installed signed-in upgrade still requires the next native run.

## Verification boundary

The final focused Node run passed 94/94 cases with no skips. It includes compiled
C++ registration, layout and held-release regressions, ordinary capture,
startup/disposal, stale state notifications, failed release/restore, and the
existing acquisition-before-dismissal contracts. Independent review approved
the patch for native validation.

macOS compilation and the actual installed menu capture remain mandatory in the
next complete source run. Local results do not establish native acceptance or
authorize a READY publication pin on their own.
