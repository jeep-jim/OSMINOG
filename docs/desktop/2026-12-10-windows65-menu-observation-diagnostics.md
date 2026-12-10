# Windows65 native-menu observation diagnostics

The original Source26 attempt [48462867276/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48462867276), source `e3d35cbab7c480c22a08990b912f2478db7d4ed8`, failed before its first open-menu OS reference capture. The native observer required both the exact captured popup HWND and its original rectangle. Its original error did not distinguish an additional HWND from changed bounds of the same popup. The original failure remains a failure; no cause is attributed without the missing observation.

The verified original native artifact is `16364856192`, 155748748 bytes, SHA-256 `dc5e07e1b2588e791c130a40c69f0909b8f3ebc68f0f822069f51e4b3b12a759`. Terminal API and original evidence receipt: Git blob `2407b6275919aeec3d8e71d8c791545943eca679`. The completed original native log is blob `5192422758288837343a017e3d2f789afe705a0a`.

## Preserving the refusal

The existing Python observer now appends bounded facts to the same ValueError only after the existing comparison has rejected a window. It preserves the original owner/menu state and the compared HWND and rectangle, and reads that HWND's actual PID, UI thread and class name. Metadata read failures are recorded by API and error type while preserving the original refusal. No window title or content is read.

The exact predicate, successful report, accepted popup count, native input, capture path, geometry requirements and deadlines are unchanged. Additional overlapping windows, including windows with the same owner PID, are still rejected. The existing stderr-to-failure-message route saves the observation before popup cleanup; no new producer or evidence schema is introduced.

The focused existing suite passes 11 tests. Three focused refusal checks fail against the immutable parent because it lacks the measured diagnostic. The tests distinguish additional HWNDs from same-HWND rectangle drift, retain failures when diagnostic API reads fail, and verify that successful observation does not read the class name. These portable tests do not establish native acceptance.

## Short diagnostic workflow

A separate read-only workflow runs on the actual canonical source branch when these diagnostic files or the menu observer change. It uses the ordinary locked dependencies, native adapters and NSIS build, then the existing display preparation and installer helpers and the unchanged installed notebook CLI. Actual source SHA/run/attempt and canonical environment checks remain in place. No GITHUB identity is substituted.

Its receipt explicitly sets `diagnosticOnly: true`, `fullAcceptance: false`, `publicationVerified: false` and `physicalUserDeviceVerified: false`. Raw failures remain failures and the evidence is uploaded after either outcome. This workflow does not seal or publish a candidate, replace the full source workflow, or supply a complete acceptance verdict.

The normal four-job source workflow and all frozen publication/review gates are unchanged. Release acceptance still requires a complete successful source attempt and the independent publisher/review chain. A later Windows release candidate must include the actual accepted macOS source as an ancestor.
