# Windows65 Source5: retained641 logical tab inventory

This packet preserves the actual failed Windows attempt and a local, narrowly scoped fixture correction. It does **not** contain an installed-Windows success for the correction.

## Actual attempt and first failure

Source `71abc086ce584a3b3da14e8fed21038137f3bc4e`, tree `93ca87e6ec28c772e55e79336684417f67037a76`, ran as [48024764129/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48024764129). The whole run failed: renderer/portable and public jobs succeeded, primary installed-Windows job `147340476117` failed, and modern Windows was skipped. Exact API readbacks are `github-run.json`, `github-jobs.json` and `github-artifacts.json`; the complete original primary log is `windows-primary.log`.

The installed native phase stopped in retained641 WRITE, at `classic-navigation`. Its original `mouse-641-workspace.json` and `mouse-641-workspace-write.log` retain:

```text
AssertionError [ERR_ASSERTION]: Only the ordinary new tab is created
mouse-665-windows-retained-641-workspace-smoke.cjs:102:9
```

The recorded classic cases are exactly `link`, `blank-link` and `window-open`. The next ordinary new-tab case expected the additional logical ID `c5b33777-94e0-4a2b-b680-b32eae6a4f57`; the native-page Map still contained only the five previous IDs. The failed new-tab row was not appended, so this packet does not invent a completed placement receipt for that case. `Untrusted frame` emitted during failure cleanup is later than the retained assertion.

The original native archive is artifact `16152371907`, `24734884` bytes, SHA-256 `22178e3dc0fb62a40bba9bf0c315840e31e20aab23f863f72f582c8c1f784bda`. All 297 original members were read and checked against ZIP CRCs; `native-artifact-proof.json` records each size, CRC and SHA-256. The original archive remains at `/tmp/mouse65-windows-source5-failure/native.zip`, unchanged; it was not downloaded again or rewritten. The subset copied here matches that member manifest byte for byte. The packet does not replace or modify any screenshot.

`native-summary.json` separately records the completed published56→65 Update-button and replacement phases, each exit 0. Their completion does not convert this whole failed attempt into acceptance. Later owner/SystemMenu phases were not reached.

## Cause and correction

The original installed source fingerprint in `native-summary.json` matches the exact failed commit for all six files listed in `actual-source-bindings.json`.

The production start-page owner in `desktop/mouse-start.cjs` keeps `mouse://start` tabs in its private Map, appends them to `browser.state()`, and opens/closes those logical tabs without adding WebContents entries to `browser.tabs`. The production room wrapper in `desktop/mouse-desktops.cjs` then filters `state.tabs` to the active room, while `state.desktops.items[].tabs` describes the complete logical membership of every room.

The old versioned641 fixture collected `idsBefore`, `idsAfter` and cleanup IDs from `browser.tabs.keys()`. Its membership assertion therefore missed the new internal start tab. Its old cleanup predicate also considered that still-open tab closed immediately because it was absent from the native Map.

Code commit `117802c2fb17e7245fce6c1989dbd3106bd16a2a`, sole parent the actual failed source, changes exactly two files:

- `desktop/mouse-665-windows-retained-641-workspace-smoke.cjs` collects IDs from all rooms in one `browser.state()` snapshot. It requires the original profile epoch and active room, distinct nonempty room and tab IDs, exactly the correct active-room marker, and agreement between the active room and `state.tabs`. The cleanup wait observes disappearance from that same logical inventory.
- `desktop/mouse-665-windows-room-capacity.test.cjs` adds two tests to the already mandatory file. All eight pre-existing tests remain byte-identical.

The native `beforeIds` Map used to track newly created real WebContents remains unchanged. The original navigation/placement assertions, input paths, capture comparisons, timings, and identity checks remain unchanged. The current paired Python reader already requires global membership to equal `before + exactly one new ID`, followed by exact restoration to `before`; it also permits IDs from other rooms. Its bytes and the historical641/Windows64 files remain unchanged, as recorded in `scope.json`.

## Local before/after checks

The added regression executes the actual start-page owner, actual `DesktopBank`, literal production room-state wrapper, actual `Room.newPlacement`, and literal before/after/cleanup expressions from the versioned641 producer. Native input, Electron IPC/persistence and renderer readback are declared test boundaries. There are both a native page and an internal start tab in another room, plus an existing internal tab in the active room. The check verifies that all are retained and that native page object identities do not change.

The original producer was restored byte-for-byte for the final negative control and the candidate was restored afterward. `original-negative-final.json` binds both hashes and the exact command. Its TAP has exit 1 and the same `Only the ordinary new tab is created` assertion as the actual installed failure. This is a local reproduction of that cause, not a replayed Windows screenshot.

With the candidate producer:

- `after-node-final.tap`: 10 tests, 10 pass, zero failures/skips.
- `after-reader.log`: the unchanged paired reader's 13 tests all pass.

The commands are preserved in the adjacent JSON records and can be rerun from the repository root:

```sh
NODE_PATH=/workspace/scratch/14a9143b77c0/OSMINOG/desktop/node_modules node --test --test-reporter=tap desktop/mouse-665-windows-room-capacity.test.cjs
python3 -B -m unittest discover -s tools -p test_mouse665_windows_retained_641_workspace.py -v
```

Local runtime was Node 24.22.3 and Python 3.12.16 on Linux, not Windows or CI's Node 22.23.5. `runtime.json` binds the identical source/shared package-lock bytes and the reused Electron package. No installed native application was launched for these controls.

The first local positive attempt is also preserved (`after-node.tap`): eight previous tests passed and the two new tests failed on different VM-array prototypes. The fixture now clones the actual start-owner snapshot at its VM boundary before invoking the real main-context room wrapper. The production strict equality was retained. An initial inspection command used a nonexistent historical reader filename; the corrected `scope.json` checks the actual `tools/mouse-641-workspace-acceptance.py` path.

The independent read-only review in `independent-peer.json` approves only this two-file correction and its evidence. It did not rerun healthy suites or claim a native pass. A new complete Windows source run is still required; no retry, branch update, package/feed publication, or accepted source pin was performed for this fix.
