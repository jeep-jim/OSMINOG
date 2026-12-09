# Mouse Windows65 Source20: correct the owned future-update fixture

## Original Source19 outcome

Source `27ef41b993e6b53f2ba9f72d6ddd8983b46ac647`, original push run `48423229474`, attempt `1`, finished **FAILURE**. Public job `148729802391` and renderer job `148729803404` succeeded. Installed primary job `148735733175` failed in step11; modern Windows job `148750814358` was skipped.

The completed original primary log records both published56 upgrade PASS markers and `MOUSE_WINDOWS_INSTALLED_X64_VERIFICATION_PASS` at `2026-12-09T23:17:51.2094917Z`. It then records the first fatal exception at `2026-12-09T23:18:14.7919076Z`:

```text
Mouse631 ui645-write timeout: 645 actual update notification
mouse-665-windows-retained-645-smoke.cjs:84:57
```

The failure is in the retained645 write phase `actual-native-flash-panel-and-modal-barrier`, process1872. The later `Untrusted frame` message appears after the requested failing process exit. This source is not accepted, and no later native phase or modern-runner success is claimed.

Durable original evidence in OSMINOG:

- Full completed primary log: blob `a59b437730697dc68a3989098f6315c93c6dc5cd`, 122,143 UTF-8 bytes.
- Original final run, attempt, jobs and artifact API bodies: blob `dcdf592bd65f9d2b1d934d71dd7c8832bcadd360`, 40,508 bytes.
- Original native artifact metadata: ID `16345897631`, name `mouse65-windows-x64-verification-1`, 134,995,952 bytes, API digest `sha256:dc7d9647de1225e7ed6d904361d9071caf5cb1a9927915d4d53ba3ee8f70ed0b`. No archive download or reconstruction was used for this diagnosis.

## Demonstrated cause and scoped correction

The exact installed fixture declares `VERSION='6.0.65'`. Its `checkCurrent()` advertises that version and correctly requires the workspace update entry to remain hidden. The later branch that requires an available notification also advertised `6.0.65`.

Production `mouse-update.cjs` rejects an equal version as an update: `newer()` returns false, `channelCandidate()` returns null, and `MouseUpdates.check()` emits `phase:'current'` with an empty `availableVersion`. The shipped update badge and renderer therefore keep the entry hidden. This is consistent with the actual timeout.

Only the owned available-update fixture is changed to `6.0.66`. The installed application version, current-version reset, real channel configuration and updater implementation remain unchanged. The existing independent Windows UI reader now requires exactly `6.0.66` for its `win32` fixture; its historical `darwin` expectation remains `6.0.65`. No tolerance, timeout, input, modal, Flash ownership, screenshot, profile or cleanup assertion is changed. The future fixture does not assert that a public6.0.66 release exists.

## Existing regression coverage and execution limits

Three methods are appended to `tools/test_mouse665_windows_native_contracts.py`, under `Windows65UpdateNotificationFixture`:

1. `test_actual_fixture_checks_newer_offer_then_restores_current_hidden_state` executes the actual producer's fetch/check/reset statements, production `MouseUpdates`, production badge and UI renderer. It passes the observed available/current states to the independent reader.
2. `test_equal_source19_offer_and_older_offer_cannot_show_the_notification` exercises the equal6.0.65 counterexample and an older6.0.64 offer through the same code.
3. `test_reader_requires_exact_windows_offer_and_preserves_other_guards` rejects mismatched versions, phases, current state and fixture provenance; it preserves the historical Darwin expectation and rejects unsupported platforms.

The existing Windows source workflow already discovers `test_mouse665_windows*.py`; no workflow or additional acceptance gate is added.

A controlled V8 evaluation of those actual source fragments accepted the corrected current→available66→current sequence. The exact Source19 producer failed the same notification condition, and equal/older offers remained hidden. Durable evaluation details: blob `0185d58dbe9184f00c310e425aab5e1cf8a10f7e`. This evaluation used in-memory Node-module, DOM/wait and parsed-JSON Response adapters. **It is not a Node, Python, Electron, OS-input or native test result.** The existing CI must execute the new Node/Python regression and every native source job.

## Source continuity

The proposed Source20 commit is a child of actual Windows19 `27ef41b993e6b53f2ba9f72d6ddd8983b46ac647`, retaining its genuine Mac44 ancestor `2081114d5e70cd8e1d226aee16820bc936084219`. Source19's failed outcome remains unchanged. Complete source acceptance still requires all four original source jobs to succeed; publication prerequisites remain separate.
