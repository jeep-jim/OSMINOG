# Windows65 Source1 — complete failure

Source `ff96e4b0c0acbdae0ef73ab4f27eb15785970731`, run
[`47987054655/1`](https://github.com/jeep-jim/OSMINOG/actions/runs/47987054655),
finished with **FAILURE**. The original source tree is
`40c71c2b238252c0d7a6bedf31c43be3ae822cea`; its sole parent is
`00655ed25e2a70439c7092df88a14fe72bec103d`.

## Observed failures

- Public-readiness job `147209957186`, step 3: the frozen main version of
  `infra/mouse-services/public-probe.py` rejected `--require-connections` and
  `--require-avatars` with argparse exit 2. No HTTP readiness requests ran.
  Step 4 could not upload the JSON which that failed invocation never created.
  This is a source dependency error, not evidence of a public service outage.
- UI job `147209956840`, step 9: `tools/mouse-settings-overlay-ui-check.cjs:7`
  rejected `MOUSE_UI_VERSION=6.0.65` as an unsupported settings fixture version.
  The preceding real Chromium room-tabs scenario completed. Its raw summary is
  retained here; it is not a complete nine-family renderer verdict.
- The portable Node suite completed 688 tests: 686 passed, 2 platform-specific
  tests skipped, 0 failed. The required Python suites also completed before
  the renderer entry failure. `renderer-job.log` contains the original output.
- Installed Windows primary job `147210955250` and modern job `147210954764`
  were **SKIPPED**. Source1 proves no installed Windows acceptance or migration.

The complete UI artifact `16135142272` was downloaded once: 1,087,432 bytes,
SHA-256 `0e1764deb5d40c6ad40586917a9b8984df6407e96127b6677f8faf53f53719be`.
All 17 ZIP members passed CRC and SHA checks; the parent independently reread
the same archive. `zip-integrity.json` records every member. Relevant original
JSON and the exact failure log are included; PNGs remain in the verified
artifact. `manifest.json` binds the archived files byte for byte.

Source1 was diagnostic and lacked the independent signed-in published56
account/v1-vault migration gate. It is not eligible for publication.

## Activation history

The source branch was absent at the fresh read and was created without force.
The branch, commit, tree and workflow readbacks matched. No main, Windows64,
installer, feed or release reference was changed. Git CLI push dry-run could
not authenticate (`could not read Username for https://github.com`); authorized
GitHub Git-data calls performed the activation. A bulk tree creation timed out
before any ref mutation; smaller immutable subtree creation completed with
exact local/remote hashes. The original workflow SHA-256 was
`1fbf6c0f41b6b51166644379abf9c8f346c89e9d60867c1235d6ee34b3e87d12`.
