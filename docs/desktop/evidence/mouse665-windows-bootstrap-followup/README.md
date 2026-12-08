# Windows65 plugin bootstrap follow-up

This is a four-file selective integration handoff, not an accepted installed or
published Windows release.

- Own code commit: `779594141096fdf1bb4bb0eb25a88c1df71c2fe1`.
- Code tree: `c59544aaa3a34f6e5d24e63a413d9834fa0fa683`.
- Sole parent: `d2e90a439194ac4b3c171733987dfa965e6c92e3`, the frozen Windows
  UI/backend/default Google native-proof handoff and its evidence.
- Authoring claim: main `20ec404eb0a049f5f2ff0c1c9306d78cd52e27cf`.
- Exact reference delta: Mac `9d8fe7895ed98c2ee0d470c58e00d92c42f6f12e` over
  `36e07f90ca31e780edf2c772bcaf922f32efccd6`.

## Scope and preservation

`desktop/mouse/extensions.js` admits the manager only after shell privacy is
explicitly classified as `data-private=false`. `desktop/mouse/index.html` keeps
the tray initially hidden. Known normal mode remains available while extension
state is loading; unknown and private mode cannot open or invoke actions.

The existing `desktop/mouse-extensions-ui.test.cjs` receives precisely the two
frozen Mac actual-factory controls and the fixture's explicit missing-attribute
case. Each control exercises both darwin and win32 fixture identities. Reversing
those additions and the one fixture expression recovers the complete Windows
parent test file, including all previous Windows capture and native Google
controls. The controlled DOM/IPC boundary does not constitute native Electron
or physical Windows acceptance.

`.github/workflows/mouse-windows-ui65.yml` gains only the existing
`mouse-extensions.test.cjs` argument immediately after the UI test in the same
mandatory Node command. The old command is recovered by removing that argument;
all other workflow bytes, Node22.23.5 selection, jobs, budgets and native gates
are unchanged. The wrapper suite was not rerun for this handoff.

`pre-execution-manifest.json` contains complete before/after pins and the
byte-exact reverse proofs. `candidate.patch` is the exact immutable base-to-code
diff. No CRX, backend, installed producer/reader, package list or source list is
modified by this four-file code commit.

## Executed evidence

After independent pre-execution approval, the exact two new bootstrap controls
were executed once using Node v24.22.3 on the available Linux executor:

- 2 tests, 2 PASS, 0 FAIL, 0 skipped, 0 cancelled.
- Node-reported duration: 106.987088 ms.
- Outer process duration: 175.239101 ms.
- Original stdout: `bootstrap-selected.stdout.log`, 321 bytes.
- Original stderr: `bootstrap-selected.stderr.log`, 0 bytes.
- Exact command/runtime/result: `execution-attempt1.json` and its exclusive
  `execution-attempt1-start.json`.
- Every one of the 3729 tracked files matched its frozen Git blob before the
  execution. The complete before/after inventories are byte-identical.

Only the two named controls were selected. No healthy whole suite, wrapper
suite, installed/native run, CI workflow, original artifact download, source
activation or publication was performed. `sourceAccepted`, `nativeAccepted`
and `publicationAllowed` remain false.

## Original failures and separate provenance

The unchanged six `upstream-bootstrap/` files are original Mac9d evidence.
Their before-bootstrap two failures and after-bootstrap two passes belong to
that earlier reference execution; they were not replayed or relabelled as this
Windows run. `upstream-originals.json` binds every preserved byte to its Git
source path and commit.

Two author preparation mistakes occurred before project test execution:

1. `prepare-port-attempt1.log` records an inspector assertion that expected one
   `node --test` command in the workflow. There are two. The corrected selector
   identifies only the mandatory command containing the extensions UI test.
   This did not alter product behavior or test expectations.
2. The first patch extraction used `--git-dir` without the intended worktree,
   so it described absent paths in the caller directory as deletions. Its bytes
   remain as `candidate-inspector-path-attempt1.patch` for provenance only;
   **do not apply that historical inspector artifact**. The correct patch was
   re-extracted from the two immutable commits with `git -C`; the four code
   bytes did not change. `patch-extraction-correction.json` records both pins.

The original inspector scripts, first failure, corrected inspector output and
independent reviews are retained. These preparation incidents are not project
test failures and are not hidden by the successful selected execution.

## Integration limits

The canonical owner must adopt these exact four changes alongside the existing
Windows UI/backend/native Google handoffs and other required release work.
The new test additions must survive any later merge of the shared UI test.
This commit does not transfer canonical source/ref ownership and does not
replace the required accepted Mac ancestry, combined portable preflight,
installed primary/modern proof or publication reviews.
