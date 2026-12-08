# Windows65 SystemMenu clock correction

Apply only the three candidate paths below, or `candidate.patch`, after verifying their preimages. This follow-up is separate from the already reviewed two-file layout-menu clock correction in commit `0a4e5b22ca59304de43aa90703e29c9ed7893a38`. The active owner subsequently adopted that correction as `346508bf8b83243cd68c75e65f84d9954227ed20`. Preserve it and all other owner changes.

| Path | Before SHA-256 | Candidate SHA-256 |
| --- | --- | --- |
| `tools/mouse665-windows-capture-input-evidence.py` | `53cd57d40e7b907d351a1447cab252b9ff402ec8dc42b2e8daec6089cea20947` | `4225bb839cf12c98ffe89318cbc04bcf12005281029d125cd4e4cf6f78c8f263` |
| `tools/mouse665-windows-system-menu-capture-evidence.py` | `7a5ae032df9a758216a851467bc3fa6ffb7e11614d3c6e0a68619dc7a245ecf4` | `f5004941fbb05a138f250e130b93946667e352bbdd534839333a2ea3bf96aed7` |
| `tools/test_mouse665_windows_system_menu_capture.py` | `1220b7345f5a7cdc1325061225a5c90942341559666280b9016166d77305867b` | `4b05f3109dd791c38ce047a3bc29fb212c2fd7fe6a7b01bbc7e13c4886932039` |

The actual Python input driver rounds epoch milliseconds. The JavaScript acknowledgement and native FILETIME timestamps use integral milliseconds. An earlier instant at N+0.6ms can therefore serialize to N+1 while the later N+0.7ms serializes to N. The frozen original reader accepts its unchanged opening fixture but rejects this valid representation difference at both the external phase-after to JS acknowledgement edge and the Space-post to native menu-entry edge. The original counterexample uses the actual Python default clock and actual readers, with explicitly modeled causal instants and source-bound native arithmetic; it does not execute User32.

Only these two directed edges gain a one-millisecond allowance. The correction retains exact Python internal and interphase ordering, exact JS ordering, exact JS-to-Python acknowledgements, exact final Python ordering, strict integer stamps and the original 60000ms lifetime. Native menu entry must still precede the JS observation exactly. Two-millisecond differences remain refused. All original receipt bytes, native identities, menu states, pixel comparisons, PNG hashes and the separate 21-file SystemMenu contract remain mandatory.

Only `verify_sequence` and `verify_opening` change. The other18 reader functions and all20 existing test/helper definitions remain byte-identical; six regression tests are added. The complete affected suite ultimately passed17/17 on Python3.12.16, including the original whole-packet and PNG checks. This is portable fixture evidence, not installed Windows acceptance.

## Preserved execution history

The first working-copy freeze stopped when the unrelated layout-menu test changed during owner integration. Its partial copies are represented by exact mappings in `first-freeze-copy-map.json`; their bytes are already preserved once under `before/`. The completed snapshot was read from immutable local source `4d54b38506517aafc72b7f58bf38133cca8ff006`, while all three target preimages were independently checked against the live owner.

The first counterexample invocation stopped at an omitted import dependency; `counterexample.log` and `counterexample.execution.json` preserve that failure. Adding the exact immutable dependency allowed `counterexample-complete.*` to record the unchanged-fixture success and both +1ms and +2ms refusals. No reader code changed during this recovery.

The first candidate invocation passed15 tests and had2 import errors because the original PNG fixture's `Path.with_name` reader dependency was not included in the isolated copy. `candidate.log` and `candidate.execution.json` preserve this result. Only immutable dependencies were added; the same three candidate files then passed all17 tests in `candidate-complete.*`. A single clean first attempt is not claimed.

`inputs-final.json` inventories a conservative66-file literal dependency closure. It does not claim every copied path executed. The closed input inventory was recorded after execution, so it is not presented as independently sampled runtime before/after evidence. The two scripts that extend the closure and all original logs remain included. No source-owner worktree, index, ref, system setting, workflow, package or public channel was changed by this review.

`peer/source15-parity.json` records the separately reviewed Windows adoption of the earlier layout clock fix and the assigned shared Mac/Windows changes. `peer/system-menu-clock.json` records the independent review of this three-file follow-up. Source/native CI and the actual accepted Mac ancestor/public prerequisite remain required before Windows65 publication.
