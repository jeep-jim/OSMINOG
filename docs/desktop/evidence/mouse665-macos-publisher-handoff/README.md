# Mac65 publisher: read-only transfer preparation

Observed: 2026-12-08 16:04:46 UTC.

The exact existing local publisher is **366b99ebe8d1463cbac5f070b2baa5b3b315f4ae**, tree **45b058e8f3384b4f57523830c2b75fcc25b93107**.
The fresh remote Releases main is **13ed6dddd0122a6454903eec72fc7d15dc5dc27a**, tree **1aaa91dedbb36e576f3f4be587a5ca5c01f43531**.
Main is a real ancestor of the local preparation; the complete fourteen-commit chain is in manifest.json.

## Exact content difference

The target adds **9 files / 200296 bytes**. All **5123** existing leaves retain path, mode, type and Git blob. There are no modifications or deletions. All nine added files have mode `100644`. Target contains 5132 leaves.

| Path | Mode | Bytes | Git blob | SHA-256 |
| --- | --- | ---: | --- | --- |
| .github/workflows/publish-mouse665-macos.yml | 100644 | 12128 | d6352ef1983368d27504f0c1ee6b78dd07d3f057 | ec6b554bba4d0ac8bf50d4a46e00a54a7e8e101d43baccc0dca661c4fbe7519d |
| tools/mouse665-macos-observe-native.py | 100644 | 9240 | 0b05de83b196d3d344485995ae5e047d6aa7835a | 4724cbbd0aa1f6cdffd23045676b02af94240b1e35aa6c272a3a88aa50f71603 |
| tools/mouse665-macos-observer.swift | 100644 | 13353 | 98875aadd5138dfbc5e84b4d7849a5e7af8ccd63 | dede4fa5080c6b7f7094f2026f3d9e1fd75413d9762a9644fcdec7643bb72e48 |
| tools/mouse665-macos-pin.json | 100644 | 3752 | 93d336bf8d85ed0b437624171d1b97afdf475261 | ffc1ee02a7a21e268452c3794cbcd3712119d53af03274697770f4e4c29c65c0 |
| tools/mouse665-macos-publication-contract.md | 100644 | 9657 | 670e44f624e550b2e34183f65988b31e5fbbdef6 | a8248df98c834f9eaa396de3fda54ae1505e95740cc60a6ed0f6651885ea7e65 |
| tools/mouse665-macos-publish.py | 100644 | 62392 | 9d824c59cadc5c67d545aba97f878bf05d5e6963 | b0399891242b2ea3ba31e5d45abfc36b68fe70062405b68ded860c518864ac8b |
| tools/mouse665-macos-site.py | 100644 | 19682 | ebd8235cadeea1705328a23ba3017cf294e0104c | 532d07acccd73b9bc4655fe897b5fa96be1b51fb1942413a1b61157724adaf20 |
| tools/test_mouse665_macos_publish.py | 100644 | 59001 | 94535ffe5b824d5b95e40074ca6ac0e46459af2a | b84fffeacca3f668057f0605c21946f44d40524acb233f435eb694827d6df467 |
| tools/test_mouse665_macos_site.py | 100644 | 11091 | cddb785363b91eb5953c845a7bb70c1fb6c9791e | d842b07d93be7c3bafa2abfee6cb8fb24f3fb0465d3eb81a8a09794952882591 |

## Remote availability and ownership

The Releases API serves the exact main commit and tree. Each of the nine new final blobs, all four changed final tree objects, and the local target commit returned NOT_FOUND (404). This states API retrievability at this snapshot; it does not assert global object-store deletion. Intermediate local commits were not individually queried.

The complete read-only matching-refs/heads response contained 169 refs. No branch points at the target and no named Mac65 preparation branch was present. The only 65 preparation head found is mouse/prepare65-windows-review at 080938dd32ea0d3b3147b8bfbd2175e73b296844. No mouse/publish65 head exists in that snapshot. No branch or ref was created or changed.

The local preparation branch is recover/publisher65-final-20261208. Tracked source is clean; tools/__pycache__/ is untracked and is not part of the manifest.

## Existing validation records and precise limits

Fresh Task65 at source main 6ee23a6631d199b47fb5cb6e8a01a3bbe2b41c2c (blob664e20c1eea2bac03cc3fc71b8dd7054cb4d1fa4) records 53 passed publisher/site refusal controls for be27288c8ec5c058820e00c89d3bd043a9cef64f. It separately records read-only review that accepted-source and fresh-publisher paths call the exact pinned source native reader after full member-map validation, without the stale100-member fallback.

The original 53-test execution log was not read or reverified in this task. No standalone validation log/receipt belongs to the nine-file publisher delta. These are recorded prior validation results, not newly executed tests or installed acceptance.

Static Git comparison shows the only later changed file is tools/mouse665-macos-pin.json; only its release-note array changes. All other pin fields and every workflow/helper/test byte remain unchanged from be27288c.

## Pin and future transfer boundary

The exact pin stays template:true, readiness:NOT_READY; source, workflowSha256, run and attempt are null, and jobs/artifacts/files are empty. physicalPhoneVerified:false and fullAcceptance:false remain.

This report is ready for the canonical owner to preserve the nine existing UTF-8 files on an inactive preparation ref. Reconstructing them on the observed main must produce exact tree 45b058e8f3384b4f57523830c2b75fcc25b93107; a sole-parent snapshot commit would have a new identity, distinct from the local 14-commit history. No transfer, ref creation, activation, pin editing, test or CI action was performed here.

Task65 still records actual Source20 native/whole acceptance pending for 5340e422cf21f1052cba6e13e88152d6ca29462e, run 48098884010/1. No new CI status was polled in this task. The pin must be completed from actual accepted immutable source/package/execution/archive evidence before publication.

Full machine-readable metadata, parent chain, modes, blob hashes, sizes, content SHA-256 and API availability observations are in manifest.json.
