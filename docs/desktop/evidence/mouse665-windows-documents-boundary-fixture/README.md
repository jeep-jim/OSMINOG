# Windows documents fixture: retain the room-boundary button

Base: `50358d88cbac5623b4aadbfeaa352188af5a270c`. This changes only the existing Windows documents test fixture.

The first complete portable attempt remains failed: 992 passed, 6 failed, 3 skipped of 1001 reported executions. Its complete original Node log and summary are retained byte-for-byte. Three named documents cases failed before entering their routes because the fixture omitted `#new-tab`, which the current arrangement controller measures. The other three file-level failures are outside this repair.

The fixture now parses the button from the shipped HTML and retains that same object through every render. It uses the shipped `headerTabs` grouping for grid and single-window states, places the one button at the room boundary and supplies explicit 28-pixel synthetic geometry. The real arrangement controller still performs its fit calculation. The initial two-tab grid produces 490 pixels: 2 × 230 + 2 × 1 + 28. Added assertions check that result, the initial boundary, and the same unique button after the existing close/held-drag/restoration sequence.

All prior test assertions and native route bodies remain unchanged. The affected test already belongs to the documents source fingerprint; no source list, runtime, reader, workflow, input, deadline or acceptance gate changed. `source-closure.json` binds the affected and retained files.

Only the three previously failing scenarios ran after this fixture change: 3 passed, 0 failed, 0 skipped. `focused-execution.json` records the exact command, timestamp, duration and log hash. The complete six-command preflight has not been rerun. Native Windows, Chromium rendering, OS inputs and publication remain untested by this portable fixture.
