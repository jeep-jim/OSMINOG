# Windows final portable preflight: original attempt 2

Frozen source: `73ecf5d1a6d61be4b9db24b8ee6463084bc28de2`, tree `4febc98de17d641a36d9fff798b737c360f8ee3c`.

**FAILED.** The exact six-command mandatory workflow step ran once under the reviewed `bash -e` runner and stopped at its second command. No concurrency, affinity, filters, crypto settings or timeout changed. The reviewed runner differs only in its two root/file-path assignments. Original runner bytes, its earlier peer review, path diff, workflow plan, executed script, before/after maps, all actual logs, console, execution and resource observations are retained under `original-run/`. Temporary test fixtures are excluded from this documentary selection.

The first Node command reported 1008 executions: 1005 pass, 0 fail, 3 skip. Skip lines and absent reasons remain as originally printed. The Windows Python reader command reported `Ran 364 tests in 102.463s` and `FAILED (failures=221)`. Those 221 are failure events including subtests; they must not be subtracted from 364 to invent a passed-method count. All 221 traceback blocks contain the same `ReferenceError: desktopUI is not defined` from the Appearance/CSS/643 VM bridge calling the extracted production `syncView()`. This is a missing fixture binding before the intended checks, not evidence for 221 separate product bugs. The final four commands were not reached or run separately.

All 2202 source fingerprints, HEAD, tree, tracked status and workflow match before, after and a fresh read after completion. Overall runner return code is 1, with no runner exception or retry. The recorded resources are point observations rather than peak-memory measurement. The current absence of earlier opaque Node failures does not establish the cause of the prior SIGKILL.

Attempt1 remains an original failure in the ui.log and summary retained by the earlier fixture-repair commit. Its erased temporary before/after/manifest and targeted SIGKILL logs have not been recreated. The older `ce72...` close-review receipt is also not recovered: `fresh-post-reset-close-review/` contains the new read-only review and its exact script.

This documentation commit changes no source, acceptance criteria, workflow or activation. The run is portable Linux verification; installed Windows, native interactions, Chromium acceptance and release publication are not established.
