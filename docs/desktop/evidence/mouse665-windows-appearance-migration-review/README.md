# Windows56 → Windows65 appearance migration: original portable evidence

This directory preserves 30 original files (1978487 bytes), plus this README and the byte inventory. Preservation was prepared at 2026-12-08T09:43:11.058239+00:00. The records concern the existing profile Update-button and independent NSIS upgrade mechanisms, and the separate signed-account/v1-vault upgrade. They do not establish installed Windows acceptance or publication readiness.

## Immutable implementation sequence

| Boundary | Commit | Meaning |
| --- | --- | --- |
| Core/evidence base | `2006c714a4a7ece9d34cc61db8a34a2850fbfe97` | Existing Windows65 theme banks and canonical643 restart work; unchanged by the migration. |
| Original migration | `1b69c1886da5300f5518d7a8c1cc4172fe1c9141` | Ten migration/helper/reader/fixture/test paths. |
| Final ordered migration | `183f27340d763a5cf7f05f38fa2fee970609d036` | Two-file follow-up: signed65 cold observation precedes the existing avatar cancel input. |

The original ten-path manifest and patch remain in `manifest.json` and `candidate.patch`. `final-manifest.json` and `final-candidate.patch` describe the complete base-to-successor change. `validation-attempt3/candidate.patch` is the narrow two-file follow-up. The dated `evidence-plan.json` was prepared before the successor and remains unchanged; its then-pending status is historical, as is the pending-peer status in the frozen final manifest. The independently authored final review is preserved byte-for-byte in `independent-peer.json`; its complete identity verification and original read-only audit script are preserved under `peer/`.

## Source and migration contract

The predecessor is actual published Windows56 source `c258f519821f5d3240463145c27f5c893dbf83a2`, tag `mouse-windows-v6.0.56-x64`, package `Mouse-Browser-6.0.56-Windows-x64.exe` (123386906 bytes, SHA256 `baa29c268f0dbe51eea00318dfb4e0529e042a2eae4e6173e0d4f88013fafb3a`). Four original source files are preserved under `published56-source/`; their sizes and hashes are in the inventory and final manifest. No installer was downloaded or executed for these portable checks.

The legacy seed is rounded appearance with white tone80, white temperature50, black tone85 and black temperature−40. READ65 must observe those exact saved legacy values before mutations. The first actual Appearance API edit changes only the dark bank white temperature to−60; light/glass banks inherit the old values. Actual model, local cache and canonical native preferences are compared. The ledgers explicitly mark `physicalUserInputVerified:false`.

In signed65 READ, launch/API readiness and held process identity precede the new read-only cold snapshot; the existing avatar cancel input follows it. All prior account, network, vault, page, room and marker checks precede the first tone edit. The profile's existing avatar observer remains because it is read-only. Neither path changes existing native input, ownership, exit or deadline checks. Product/core files, shared legacy readers, installers/orchestrators and the workflow are outside this change; the final manifest pins fourteen protected files.

## Original executions and their limits

| Record | Actual outcome | Scope |
| --- | --- | --- |
| `validation-attempt1/` | Setup failure before a test process was launched | The sparse worktree omitted a pre-existing tracked header raw fixture. The original tool traceback and provenance are preserved. The exact base Git bytes were materialized; source code was unchanged. |
| `validation-attempt2/` | 26/26 selected tests passed, no failures or skips | Python3.12.16, with actual Node24.22.3 functions in a modeled IPC/storage host. Includes four positive flows,34 Node refusals,25 mutations across three routes (75 Python refusals), exact old-reader counterexamples for both profile mechanisms and the signed account, and existing affected ownership/reader controls. |
| `validation-attempt3/` | The same affected ordering method passed once after the follow-up | No other healthy test was rerun. |

There are26 distinct selected tests and27 method executions (26 original plus the strengthened ordering repeat). Each actual run records argv, cwd, runtime, return code, original stdout/stderr and2192 before/after input hashes. The second-to-third input difference is exactly the account driver and its ordering test. The Node bridge and Python fixtures model IPC, saved storage and process records; these logs are not native56/65 upgrade runs or framebuffer/input acceptance. Hosted Node22 and full installed CI remain pending.

`run-portable.py` is the original launcher, preserved without execution during archival. Empty stdout in attempt3 is the original zero-byte file. Setup traceback provenance is explicit: it was copied from the original tool output after preparation failed before redirection. No result, native report or old source was reconstructed as a successful Windows observation.

## Integration boundary

This evidence-only child adds files under this directory and changes no existing Git path. `inventory.json` binds all30 originals and this README. Final Git readbacks are recorded separately by the author after committing, so the inventory does not claim a self-referential commit hash. The implementation and evidence are a handoff for the existing Windows integration owner; no source branch, CI workflow, release, feed or READY pin was activated. Source acceptance and publication acceptance remain false.
