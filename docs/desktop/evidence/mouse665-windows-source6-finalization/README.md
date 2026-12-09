# Windows65 final integration evidence before the next complete gate

This directory preserves original failed full preflight records and the isolated test-loader correction. It does not declare an accepted source or release.

## Exact first failure and narrow correction

The mandatory six-command workflow block ran on frozen `6edbf0608688e59168c2153cc1bd1811f29237e5` and stopped after the Node command: 956 executions, 944 PASS, 9 FAIL, 3 platform skips. All nine failures are the same `SyntaxError` in the static-theme test factory, which extracted two neighboring function declarations after the reviewed shared helper was added. No Python command ran because the original `bash -e` behavior was retained. Actual before/after source fingerprints, HEAD and tree matched. The original complete log, runner, script and maps are copied byte for byte under `first-complete-preflight/`; the independently reviewed runner is also retained.

Commit `d394d08cc28b57d78ee5c7929381d6fdc196a1c8`, sole parent 6edbf060, changes only `desktop/mouse-665-windows-window-capture.test.cjs` (5 additions, 1 deletion). It obtains the actual exported `staticThemeProbe` source with `Function.prototype.toString.call`, verifies that exact function text occurs in the actual shared file, and executes it in the existing VM. All 15 test bodies and existing counterexamples remain byte-identical. One focused complete-file execution passed 15/15 with no skips. Runtime, shared helper, evidence readers, thresholds, native deadlines and workflow were not modified. `test-loader-fix/` retains the authored receipt, original failing input/slice, patch and original focused execution.

## Reviewed additions and platform boundary

The separate 641 peer verifies the exact authored native-page retention extension integrated as dba4b020/6edbf060. This keeps all native pages across all rooms/projects, retains complete native Page/WebContents identity and navigation epochs, and preserves failed placement state before assertions. Its portable controls are authored evidence, not installed Windows proof.

The actual canonical Mac17 commit is `3be3fd9179bef4f51c083b4a8d33d51bbf9208d8`. Its 151 incoming paths are explicitly classified in `mac17-applicability/`; applicable shared helper bytes are already exact, Windows platform adapters and strict native contracts remain. The narrow d394 test-factory delta introduces no additional Mac product divergence. A real Git parent connection may therefore retain this already resolved Windows tree. Mac17 native run and any later plus-boundary successor remain separate pending gates; Mac17 alone cannot be the final release pin while the later header requirement is missing.

A new complete preflight will use the unchanged reviewed runner in a fresh output directory after remaining source changes are frozen. The previous whole portable PASS on c63/b360 does not cover these newer files. Publication remains Mac first, then Windows after full native/source checks and the actually accepted Mac ancestor.
