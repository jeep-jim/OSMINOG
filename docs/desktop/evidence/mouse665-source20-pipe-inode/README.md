# Source20 private-pipe inode representation

The Source19 installed signed-profile transition failed before launching65: `account-upgrade65.json` reports `Inherited private endpoint identity changed` in `consumeMaterial -> verifyEndpoint`. The original complete keychain receipt records successful closed64 admission with actual lock/unlock observations, then the anonymous pipe binding. Its cleanup failure remains an original failure. This change does not declare signed-profile migration accepted.

## Exact cause supported by original inputs and the actual runtime source

The complete native job log identifies Node **22.23.5 arm64**. The owning Python process recorded the material endpoint inode **12812794108142975752**. The original Node failure did **not** record its raw `fstat` result; the Node value below is derived from the exact runtime source, not represented as an observed Mac field.

Official `nodejs/node` tag `v22.23.5`, tag object `7f419acfafbd284978a13f7d65487ed3f98f523f`, resolves to commit `60553651579ec33ca1aef9e1eedab2c3855f1f7e`. The downloaded API tag metadata and complete primary files, including their license, are retained under `primary/`; every downloaded file was checked against its returned Git blob SHA.

The source chain is explicit: `deps/uv/include/uv.h` declares `st_ino` as `uint64_t`; `src/node_file-inl.h` casts it to the stat array's `NativeT`; `src/node_file.h` selects `AliasedBigInt64Array`, defined as `int64_t` in `src/aliased_buffer.h`; `lib/internal/fs/utils.js` forwards that signed array element unchanged to `BigIntStats.ino`. The shared buffer is exposed by `src/node_file.cc`.

For this material endpoint, the signed representation is calculated exactly as **12812794108142975752 − 18446744073709551616 = −5633949965566575864**. The packet-read endpoint likewise becomes **−2083302447905982815**; packet-write remains positive. The old direct decimal-string comparison rejects the same high-bit inode. `portable-node-stat-representation.json` independently records this conversion through the real local Node24 internal Stats constructor with synthetic bindings containing the original inode values. It is explicitly a Linux portable check, not a Darwin syscall observation or a Node22 execution.

## Narrow repair

Only `verifyEndpoint` changes. An observed inode must remain a BigInt within a signed or unsigned64 representation; exact64 bits are compared with the original canonical unsigned Python binding. Values below −2^63, at/above2^64, rounded numbers and changed bits refuse. Device, FIFO type, UID, link count, creator, endpoint direction, nonblocking metadata, private scope, one-shot material consumption, deadlines and helper launch all retain their existing checks. No new file, pipe, secret read, input action or permission operation is introduced. Refusal diagnostics contain only endpoint/type/UID/device/inode/link metadata; they never read or print pipe contents.

All code outside this one function is byte-identical to Source19. All old Node test bytes remain an exact prefix. Three new portable tests cover the original three endpoint values, unsigned/signed boundary values, and refusal of changed bits, out-of-range aliases, rounded numbers and foreign endpoint facts before any material read. The original bridge with those regressions produced **11 PASS / 2 FAIL**; the fixed bridge produced **13 PASS / 0 FAIL**, with no skips. Both logs are preserved.

The exact source closure remains **509** files and **226** packaged files; both changed paths are already included in source binding and neither is packaged application runtime. Every other source byte and every packaged byte is unchanged. Actual successor Mac execution, native consent and complete migration remain pending.

`receipt.json` states the scope and limitations; `manifest.json` binds the preserved originals and generated review files. No original native report, failed acceptance or cleanup outcome has been edited.
