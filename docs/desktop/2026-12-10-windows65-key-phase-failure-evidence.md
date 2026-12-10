# Windows65 key-phase failure evidence

## Observed boundary

Isolated diagnostic source `674ec3167f22f7e5b6f215b7fa9040e3d160c7f0`,
run `48490409768/1`, job `148959640858`, completed with failure:
`Owned native key phase timed out: actual dequeued S true`.
The approved runtime was `f144dcbf3ab259e41f0a32ace4ed6681bddd2e77`
(tree `42aeaf05143b019c31d47cf90560574e4de1ab14`).

Original evidence artifact `16374048631` contains 91 members and is
10,037,229 bytes, SHA256
`7dd52a5bcbebfeb80ec45f5b2d0f57943ff7dc6987ca0abf08cec7213ef4d457`.
The package recorded by that original is
`Mouse-Browser-6.0.65-Windows-x64.exe`, 121,068,854 bytes, SHA256
`9d54f55efe79ccde463edb106f151287fcdf1b77bbeb5e09a60d5a252c412a57`.

`evidence/notebook/native-menu-capture65.json` has one completed button row,
zero negative rows, and the failed current shortcut row. In the completed row,
delivery and acquisition start are both `1796885652530`; native completion,
menu close and native menu end are all `1796885653038`. Its original reference,
source and frozen PNGs decode to identical pixels. These facts cover that
observed row, not the remaining native acceptance scenarios.

For the failed shortcut, the original contains two acknowledged phases,
CTRL and ALT. The raw Python output records one S-down SendInput at
`1796885656604`, then failed cleanup at `1796885662634`. Menu close is
`1796885657057`. The existing producer assigned `row.acquisition` only after
the entire key sequence succeeded. Consequently this failure saved neither
the post-S application native state nor a completed acquisition from the
producer's local variable. The original does not establish which input route
ran, whether a screenshot completed, or why S was not acknowledged.

## Narrow producer change

The runtime parent is the actual `f144dcbf3ab259e41f0a32ace4ed6681bddd2e77`.
Only the existing native-menu evidence producer, its existing test file, and
this scope note change. This is a passive failure recorder, not an input fix.

The actual key-state predicate remains mandatory. Its original 6000 ms
deadline and 25 ms polling body are unchanged. The predicate's last returned
native-state object is retained without an additional success-path native
read. If that same phase times out, the producer synchronously attaches a
diagnostic snapshot to the original Error before the acknowledged-input
helper sends abort or releases keys. The snapshot contains:

- The original failed phase and expected key state, the last predicate state,
  a fresh native state, and a sample of the already approved native clock.
- Current capture counters, busy/registered/enabled flags, last error, and
  existing editor identity and visibility/focus/destruction observations.
- The current menu timestamps and the existing acquisition record, only while
  the existing `capturing` flag identifies the active positive row and that
  acquisition has already completed. Negative rows cannot inherit a previous
  positive row's retained acquisition or frame.

Read failures are diagnostic fields and do not replace the original timeout.
The same Error still reaches the existing helper, receives its original raw
input receipt, and follows the original abort/cleanup path. If acquisition
bytes already exist, a copy is retained before cleanup and written afterward
as an explicitly failed-observation PNG. No extra acquisition, input, focus
change, editor action, or ownership change is performed.

The native hook, `GetKeyState` implementation, input helper, Python observer,
frozen readers, acceptance predicates, key order, 600 s writer budget and
workflow are unchanged. No S acknowledgement is manufactured. Successful
rows still require the original one-request/one-capture/serial and pixel
checks. Neither this recorder nor its unit tests establish native acceptance.

## Local validation

The new tests execute the actual producer sequence and failure serializer
through the unchanged `runKeySequence` helper. A declared child driver emits
CTRL, ALT and S, then waits for acknowledgement. The controlled S state stays
false, so the actual 6000 ms predicate fails. Cleanup deliberately changes
native state and existing acquisition bytes: the retained snapshot must
reflect the pre-cleanup values, while the same original Error and raw input
receipt continue to report failure. A second case makes the fresh timeout
state read fail and verifies that this cannot replace the original error or
start another capture. A third case leaves a previous acquisition in the
closure while `capturing` is false and requires no current acquisition record
or frame to be saved.

With these three tests added to the original runtime, the two targeted suites
report 17 passed and 3 failed. The failures assert missing pre-cleanup
evidence, not a missing export. The candidate reports 20 passed, 0 failed,
0 skipped. The existing clock-order regressions also pass in both runs.
Actual Windows execution remains a separate required diagnostic step, and
the full source/native publication gates remain unaccepted.
