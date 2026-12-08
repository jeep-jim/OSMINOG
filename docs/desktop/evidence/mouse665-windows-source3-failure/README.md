# Windows65 Source3: strict room-case order mismatch

## Original CI result — FAILURE

Source `7e57c791c1aff2c50a3f9d720f0caabefbd3cc0c`, run `48013476242`, attempt `1`.
The original run remains failed. Public job `147296760755` succeeded. UI job
`147296760308` passed its portable gate (914 Node tests passed, 3 platform skips,
0 failures) and all 11 real sandboxed Chromium producer families. Its independent
reader then rejected the room report sequence at `verify_rooms` line271:
`all current room/100-tab/sidebar scenarios required`.
Windows primary `147301016242` and modern `147301016311` were skipped. This run did
not compile the Windows addon or execute installed Windows/native checks.

The complete original UI artifact `16146053692` is 39,945,527 bytes, SHA256
`a3ccff1429cc42d9e7c8f10c16281880628588201f69cf543c52955f8b88228d`.
All 295 ZIP members were fully read with CRC validation and individual SHA256;
see `artifact-manifest.json`. The original job log, API run/job/artifact readbacks,
public receipt, room summary and all13 original room PNGs are preserved here.
The complete archive was fetched once and is retained at
`/tmp/mouse65-windows-source3-failure/ui.zip` in the working session.

## Cause and narrow correction

The producer and actual room receipt have exactly20 unique cases. They emit the
five capacity cases first, then the15 pre-existing room cases beginning with the
cached preview. The reader expected the preview first, then five capacity cases.
All10 room runtime source hashes matched the exact Source3 source. The original
reader rejected both the original raw receipt and the new targeted regression.
`room-order-before.json` and `room-order-old-test.log` preserve those failures.

Code commit `75846d754313a0b50df4e4f90f5137897901c2c5` changes only three reader lines:
expected cases become capacity+base; capacity receives `rows[:5]`; the unchanged
base validators receive `rows[5:]`. Exact sequence, uniqueness/cardinality,
source identity, capacity, native viewport,100-tab/sidebar, PNG and geometry
assertions remain enforced. There is no product, producer, workflow, tolerance,
timeout or native-driver change. Three added mandatory tests bind dispatch to
actual producer record-call order and preserve matrix/capacity/base refusals.

## Validation and its limits

The affected mandatory Python suite passed12/12. Its first local attempt had
11 passes and one missing-website-file error because the new sparse checkout
omitted existing website assets. The unchanged assets were materialized; both
attempts and their exact commands are preserved. A first one-off source-call
extractor omitted one-argument calls; the corrected extractor matched all20
actual names. Neither harness issue changed the producer or acceptance guards.

An unmocked room-only read accepted the original20 cases and original PNGs.
One complete reanalysis of the original295-file artifact then finished with
`MOUSE_665_WINDOWS_RENDERER_EVIDENCE_PASS` in265.65s. All305 recorded source files
were first checked against the original source tree. The verification code was
the corrected reader; the source-tree argument deliberately retained original
Source3 fingerprints. Exact command, checker SHA256, log and result are in
`full-renderer-replay.json` and `full-renderer-replay-acceptance.json`.

This is local reanalysis of existing browser evidence, not a new browser/native
execution or a successful CI run. Independent peer `/root/recover_local` approved
the two-file code delta after checking the original matrix, source/PNG identities
and focused results, without repeating the suites or downloads. No source ref,
CI retry, installer or release feed was changed by this repair. A reviewed new
source and a complete new run remain required; final Windows publication also
requires the final published Mac source in its true Git ancestry.
