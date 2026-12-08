# Source19: original failures and renderer acceptance

This is a documentary checkpoint for exact source
`4d664d3677bb49662e9d2eeecb906164f7aa5b69`, tree
`09ccc9ca14f5e29d01e07505234a053a117533c6`, run
[48077834775, attempt 1](https://github.com/jeep-jim/OSMINOG/actions/runs/48077834775).
The original whole run and installed macOS job are **FAILURE**. The public and
portable/renderer jobs are **SUCCESS**. This checkpoint changes no runtime,
reader, assertion, workflow, source ref or publisher state.

## Actual final job and step results

The exact final API responses are retained under `final-api/`.

| Job | ID | Original conclusion |
|---|---:|---|
| Glass chrome and retained profile contracts / renderer |147517458706|success|
| Public identity and file rendezvous readiness |147517458999|success|
| Installed macOS arm64 session continuity |147525559077|failure|

Within the native job, steps 14, 18 and 21 failed. The full step list is preserved
in `observed-results.json` and the unchanged API response. Step 12 native UI,
step 16 documents and step 20 ordinary published64→65/Update-button verification
succeeded. Candidate binding at step 22 was skipped. Those component results do
not establish a successful whole native run or a publishable candidate.

| Failed step | Exact original observation | Retained raw evidence |
|---|---|---|
|14, Notebook WRITE|`Account fixture timeout: account trusted native pointer #mouse-extensions-button`|`native/mouse65-notebook/notebook-write.json.gz`, its original log and three failure PNGs|
|18, owner/fullscreen|`Cannot read properties of undefined (reading 'isDestroyed')`; original stack names `mouse-665-fullscreen-smoke.cjs:258`|Complete owner family, including `mouse665-fullscreen.json.gz`, owner failure/summary/log, all gating images and geometry|
|21, signed-in64→65|`Inherited private endpoint identity changed`|All 12 account64/keychain/admission originals and logs|

The earlier closed Keychain admission receipt reports `status: authenticated`.
The subsequent 65 read fails. Neither that earlier admission status nor the
generic endpoint failure message establishes successful account/vault migration
or identifies which endpoint predicate differed. The actual ordinary Update20
acceptance is preserved separately and reports `passed: true`.

## Renderer result and independent replay

The original CI `renderer/renderer-acceptance.json` and the root's retained
independent replay `metadata/renderer/independent-acceptance.json` are
byte-identical: **63,191 bytes**, SHA-256
`970907f91aae1bad492a33f04515d0a5abac6e42876fb5761b23284652f9a6cb`.
The original independent-reader receipt binds exact source/run/attempt, records
exit 0 and an unchanged clean source tree, and states that all 321 original
members remained unchanged. Its original command, timing, log and acceptance
are copied without modification.

This checkpoint rechecks that byte equality and retains the actual original CI
test logs and JSON reports. It does **not** execute the renderer reader again.
The replay is Chromium evidence, not an installed macOS or physical-device
claim. Public success here is the final API job conclusion; no public probe is
replayed by this checkpoint.

## Complete archive identities

All four whole local ZIPs were rehashed and matched their original GitHub
artifact metadata. Their full original CRC/extraction verification records and
complete member SHA/CRC maps are retained under `metadata/`. Full ZIP CRC scans
were not repeated here. The selected extracted members were independently
checked against their original byte size, SHA-256 and member CRC32.

| Archive | Artifact ID | ZIP bytes | Regular members | Expanded bytes |
|---|---:|---:|---:|---:|
|Full native|16178606229|35,621,326|361|138,171,083|
|Early Notebook failure|16176432648|16,288,783|92|51,667,678|
|Early owner failure|16176204586|1,386,303|48|4,918,256|
|Portable/renderer|16177085891|39,602,794|321|48,390,945|

Full native ZIP SHA-256:
`a47cfb2b3a87bd4b3b1ad0497d54e962519ec1e61c68ace8297e9c93cdbb6402`.

Early Notebook ZIP SHA-256:
`2488a18aeceee10eec642e56196a79fb245f5d38f211a2058447a5118892993e`.

Early owner ZIP SHA-256:
`3db4178b99b4b6d07cbeb8aaf106ab52b86f7cdb4331d6ed5b63c33126cc951b`.

Renderer ZIP SHA-256:
`95527436fe3ec4c03c5e276e601d81beadd00617617765c6e0f88d2bafda6d2c`.

Every one of the 92 early Notebook and 48 early owner members has the same
size/SHA/CRC as its corresponding full-native prefix. Both sets of extracted
files were rehashed to verify this relation. Selected members are stored once
from the full-native tree; the early artifact metadata remains distinct.

The whole ZIPs remain at their original local paths and GitHub artifact URLs,
recorded in `archive-identities.json`. They are not added to Git. The selection
below must not be mistaken for complete raw archive preservation in this
directory.

## Declared selection and exact compression

`original-selection-manifest.json` binds **190 original files** representing
**46,637,894 original bytes**, stored in **6,717,507 bytes**. It contains original
and stored sizes/hashes, source paths, category and member CRC where applicable.
`selection.json` enumerates every selected and omitted native/renderer member.

| Selected scope | Files |
|---|---:|
|Original artifact/member/verification metadata|12|
|Native UI12 success summary/log context only|4|
|Every Notebook JSON/log/text original|13|
|Three Notebook failure PNGs|3|
|Entire owner failure family, including all gating images|48|
|Entire signed account64/keychain/admission family|12|
|Entire ordinary64/Update20 evidence family|26|
|Renderer JSON/log originals and actual Chromium profile; no renderer images|65|
|Independent renderer replay originals|3|
|Final API responses and complete native job log|4|

Large JSONs are stored as **13 deterministic gzip files**: level 9, zero mtime,
no filename, OS header 255. Each was encoded twice with identical output, then
decompressed and compared byte-for-byte with the source. No JSON was parsed and
reserialized as an original, and no screenshot was edited. Other selected
files retain their original bytes.

The full Notebook WRITE report is 21,089,326 bytes, SHA-256
`bb93e777190f062c4b282de0bfa9c4e55b2917ab9920ecefdd86c53e71d2508d`.
Its gzip is 954,263 bytes, SHA-256
`72f2f0019c3c9680af71f834da04b64f6ed185078b065ea5b8567840b7651a8a`.

The full owner fullscreen report is 2,686,945 bytes, SHA-256
`0a55c039c900d94ba01decde5a96a90ba3844d1f623496962bfcd1d206ae4c81`.
Its gzip is 102,514 bytes, SHA-256
`6694c306d610d79fb66439c9f67be07de655acddc1d165c54e1c2c114305d596`.

The complete native job log is retained uncompressed at
`final-api/native-job.log`: **321,886 bytes**, SHA-256
`4be1022f7b4c83a0367d993af207456377d5d8982f4c6a50e7b5dc46a9c2b6a3`.

## Scope of this checkpoint

The preparation script and manifests preserve the original evidence and the
documentary calculations. No suite, independent native/pixel verifier, browser,
installed application, OS action, network download, CI retry or gate change was
performed. No successful native or signed-account acceptance is inferred from
component receipts. Diagnosis and later fixes remain separate commits; the
Source19 failure history remains unchanged.
