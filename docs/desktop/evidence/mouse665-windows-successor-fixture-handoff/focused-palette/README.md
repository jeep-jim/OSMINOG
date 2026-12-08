# Windows65 focused corner palette — isolated regression

Status: source mismatch confirmed; minimal candidate portable suite PASS. Native/source/publication acceptance is NOT claimed.

Base: `3cbb2db874c9126ab9ca4cdbd704128596871888`. The only producer change selects the existing dedicated Windows65 seam palette in `desktop/mouse-665-windows-retained-634-focused-chrome-smoke.cjs`. All product files, generic and Windows64 callers, capture loops, tolerances, native inputs, geometry/identity guards and deadlines stay byte-identical.

`focused-import.patch` contains that single line. `candidate.patch` also appends tests to the existing mandatory palette suite; its full original 7,847-byte prefix is unchanged. Existing `tools/test_mouse665_windows_retained_palette.py` already invokes this suite through the workflow's required Python discovery.

## Verified path and mismatch

The Windows65 workflow calls `mouse665-windows-native.py`, which runs `mouse665-windows-retained.py`. Its `--mouse-636-retained-smoke` launch reaches `mouse-main.cjs` and the exact Windows65 retained dispatcher, then dedicated636's focused-chrome stage. The dedicated focused module imported the generic palette directly; the dispatch table does not rewrite that internal require.

Actual Appearance.apply/getSurface and RoomSurface.canonicalPaint produce default workspace RGB [216,216,216] in light and [53,67,87] in dark. The generic helper's Win65 values are [199,207,223] and [67,83,107]. Maximum channel differences are max(17,9,7)=17 and max(14,16,20)=20, exceeding the original 12. The new test executes the original import/target block and original sampler/pixel predicate. Its bitmap and geometry are controlled unit models, not native screenshots or browser measurements.

## Execution

Both commands and environments are preserved in the adjacent JSON records. Actual runtime: Node v24.22.3.

- `original-counterexample.log`: one run against exact original source, exit 1, 11 tests / 8 pass / 3 fail, 226.522739 ms. The failures are the light and dark corner targets and the twelve/thirteen-channel boundary consequence of the wrong reference. No extraction failure is counted as the counterexample.
- `candidate-suite.log`: one run against the candidate, exit 0, 11/11 pass, 233.936977 ms. No retries or later test changes.
- The passing suite separately reconstructs the complete old focused source, checks its exact SHA256, and requires both old color refusals. It also preserves expanded-page/Nora behavior, actual sampler bounds/length refusals, the unchanged 12-channel limit, and legacy/omitted/foreign-owner palette decisions.

No native job log, artifact ZIP or extra runtime was fetched. No live owner worktree, Git ref, workflow, product or release state was modified. Full portable/native CI remains the integrating owner's responsibility.
