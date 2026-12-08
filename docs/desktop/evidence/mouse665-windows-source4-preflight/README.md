# Windows65 Source4 portable preflight

The source changes at `980abca5` and CI wiring at `ea0092a0` follow exact Source3 `7e57c791`. The preceding original Source3 failure and complete 295-file reanalysis are preserved in `../mouse665-windows-source3-failure/`; the failed run is not relabelled.

## Reviewed changes

The shared `6fd468e2` header fix adds one real CSS pixel of end padding and rounds scrolling toward a hidden edge. Windows room-grid/platform guards remain. The Node regression extracts the actual Windows `assertHeader`, binds the unchanged original Mac Source15 receipt, and still rejects its 0.859375-pixel overflow. The original receipt is included in Windows source fingerprints.

The current Chromium producer records all six widths for both 100 and 101 tabs. The Windows independent reader requires all twelve observations in exact order, actual one-pixel padding, and the unchanged producer's 0.01-pixel edge bound. Old room/capacity/order/group/drag assertions remain. The old reader fails all fourteen new refusal cases because it previously ignored this additional proof.

The shared `bf2058bf` hint-layout change uses a separate Mac-only `hintsOverlay`. Existing Windows address-menu compositing remains enabled; existing Windows hints still use their clip. Five tests execute real renderer/native-layout/overlay methods with only Electron OS View doubled, including explicit Windows menu and hints behavior. No Windows native outcome is inferred from that model.

Mac-only Glass helpers/readers from `5cb1348a`/`dfe34777` are absent from the Windows source call graph and are not copied. A review corrected an initial mistaken assumption about default test enumeration: this workflow has explicit test lists. Both header and compositor suites were therefore added to the existing mandatory UI Node command, retaining the step and its budgets.

## Results and limits

The exact commands, exit statuses, file hashes, initial wrong-cwd invocation, and old-source negative controls are in `receipt.json`. Correct desktop-cwd Node: 17/17; renderer reader: 14/14; owner reader: 6/6. Old header: two expected failures; old reader: fourteen expected missed refusals. The initial root-cwd invocation had two ENOENT errors in existing cwd-relative tests, preserved in `node-tests.log`; the corrected invocation matches the workflow's existing desktop working directory.

These are portable checks. No new Chromium artifact or installed Windows execution was produced locally. Source4 remains diagnostic and is not a publication pin. Final Windows still requires the accepted Mac ancestor, complete native gates, and pending per-theme temperature parity.
