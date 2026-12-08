# Source14 owner clipping peer review — blocking admission mismatch

Status: **BLOCKED in the inspected uncommitted bytes**. This note is read-only review; no author files were edited and no native acceptance is claimed.

Author worktree: `/tmp/mouse65-workspace-restore`, branch `recover/mouse65-owner-native-clip-20261208`, base `0852c806a29cb039fbd018058efd0ae15647c0e5`.

## Verified blocker

`desktop/mouse-native/test-window-clip.h`, function `testWindowClip`, requires the exact argument `--mouse-665-owner-smoke`.

The actual runner `tools/mouse665-owner-native.py`, function `drive`, constructs `flag = '--mouse-665-owner-' + mode` and launches `[str(executable), flag]`. Its WRITE invocation therefore contains `--mouse-665-owner-write`; its READ invocation contains `--mouse-665-owner-read`. Neither launch adds `--mouse-665-owner-smoke`.

The actual `desktop/mouse-main.cjs` owner dispatch and `desktop/mouse-665-owner-smoke.cjs` also recognize WRITE/READ, not the new flag. The fullscreen helper's new first `native.testWindowClip()` consequently rejects this authorized WRITE process before its first screenshot.

The existing `nativeInputProbeAllowed()` already contains the version6.0.65/absolute-profile/CI admission for WRITE, READ and standalone fullscreen. The narrow correction is to reuse that admission and restrict the new passive observer to the real intended65 flag(s), retaining its main-thread, no-arguments and owned-window checks. Adding an otherwise unused alias to the runner is unnecessary.

## Preserved evidence and scope

The observer is passive: it reads the same root (`contentView.superview ?: contentView`) that production `windowCorners()` configures. Production sets radius0 for native fullscreen and12 otherwise, with `masksToBounds=YES`.

The original Source14 frame has exactly46 mismatches in the two top corner areas; the other38486 compared toolbar pixels pass tolerance2. The original content/display/crop geometry and every mismatch pair are preserved in sibling `diagnosis.json`.

No blanket strip exclusion, increased pixel tolerance, increased deadline, changed product clipping or source/native pass is endorsed by this note. Remaining geometry/readers/fingerprints and emerging tests are still under bounded review.

## Exact inspected WIP header

- Bytes: 5504
- SHA256: `ff753f2fda883ecbcf19934669c0e5f722b85d583ada379806c9994cb1eb279d`
