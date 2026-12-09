# Source17 native-menu failure and Source18 passive observation

Source17 `3be3fd9179bef4f51c083b4a8d33d51bbf9208d8`, run
[48039342857/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48039342857),
did not pass the installed native-menu capture gate. The original
[`native-menu-capture65.json`](native-menu-capture65.json) is unchanged and still
has `passed: false`. Its shortcut case stopped at the existing editor deadline.

The original records exactly three shortcut stages: input-before, input-after,
and failure-before-cleanup. Across them, request/capture counters remain 8/14,
native serial/delivered/completed remain 1/1/1 from the earlier footer case, and
the original own menu remains open. There is no shortcut request, acquisition,
returned first frame, or editor bitmap in the report. The input helper's
`posted: true` reports permission to post; it does not prove that the menu loop
received the key.

[`diagnosis.json`](diagnosis.json) binds these observations to the verified
complete native artifact, package, installed executable/ASAR/addon, PID, window,
and native clock. This compact receipt was reconstructed from those original
files after the temporary environment reset; it is not a replacement for the
original archive or a byte-identical recreation of an earlier lost review.
The complete archive and all PNGs are retained by the integration owner.
[`original-helper.cjs.txt`](original-helper.cjs.txt) is the exact Source17 helper
and is executed as a negative control by the focused regression tests.

The versioned primary-source investigation is recorded in
[`primary-provenance.json`](primary-provenance.json). Electron's Carbon global
shortcut path and its direct native-menu call coexist in the source. That
fact, and the common-mode task pump, do not establish why this actual key
attempt produced neither request route. No causal claim about Carbon delivery,
native captureBusy, or a particular AppKit event is justified by Source17.

## Narrow successor observation

The Source18 change adds a separately armed, CI-only observation of events
already returned by the original own application's `nextEventMatchingMask`.
The real Notebook WRITE argument, installed version 6.0.65, the existing native
CI guard, and the main thread are required. One token binds the observation to
the current process, NSWindow, and menu epoch. It stops on ownership/epoch loss,
menu exit, disposal, explicit end, or its 20-second maximum lifetime. The
original editor wait remains 15 seconds.

At most 16 numeric entries describe key-code 0 or SystemDefined events, native
captureBusy/delivery readiness, the original policy result, and the original
enqueue result. Full event masks/flags are decimal strings. For a returned
SystemDefined event only, public read-only `NSEvent.eventRef` metadata can
identify an existing Carbon event class/kind/hotkey ID. No additional event
handler, monitor, tap, posting, shortcut registration, text read, or permission
action is introduced. Nil-window events are marked explicitly; events tied to
another window are counted and omitted.

The existing report stores observations before and after the unchanged input,
and before failure cleanup closes the menu. Observer errors remain diagnostic
and preserve the original test failure. The actual policy, key injection,
capture request/acquisition path, first-frame-before-menu-close condition, PNG
reader, and source acceptance conditions are unchanged. Local tests exercise
the shipped helper and compiled portable recorder; macOS compilation and
actual native event delivery still require the next installed run.
