# Mouse 6.0.63 test update

The owner requested this test through the installed application's **Update**
button. The source workflow creates an unsigned release with the original
`black.mouse.home` application ID, version `6.0.63`, and code `663`. The separate
publisher must preserve the established release signer and use the existing
public update channel. A debug APK or an artifact download is not the delivery.

## Engine and limited scope

`mouse-android63-test-update.yml` uses the complete custom RGBA Gecko Maven
artifact from the separately pinned successful fat-packaging diagnostic. It
does not rebuild the three native architectures. The diagnostic's original
native libraries came from source `5b872215fd2d606ec667114785db36781dffe0b8`,
run `48199628181`, attempt `1`, BuildID `20261209005154`. That original producer
run concluded **failure**; the test scope records that fact. Successful native
jobs and subsequent successful diagnostic packaging do not turn that producer
run into a qualified production run.

The new intake verifies the actual diagnostic run and single job, both artifact
ZIP hashes, all 30 Maven files, all 60 AAR members, the 45 original native
library bindings, and the complete Mozilla license page. The Gradle adapter
resolves only that exact custom AAR. It preserves the application's original
ABI and packaging rules and rejects a public-engine fallback. The scope producer
then verifies all 45 native libraries and `assets/omni.ja` inside both actual
debug and unsigned release APKs.

Every new receipt explicitly records `releaseMode: test`, `customEngine: true`,
`productionQualified: false`, `fullAcceptance: false`, and, where relevant,
`physicalPhoneVerified: false`. Existing runtime files and the production
receiver, consumer, and release workflow are unchanged.

The engine pin is activated for successful diagnostic run `48315167640`, attempt
`1`, job `148342506274`, source
`a92a6d06dd441fd1c5451888a532f0f1ca647165`. The reviewed original Maven artifact
is `16293120885`; its 240238951 bytes have SHA256
`736e29cdbc9d04205cd9d099a98edeea9c798af11fc855ab3487695e49fa8f9c`.
Diagnostic evidence artifact `16292546585` has 1325967 bytes and SHA256
`034ff81ef981ac317ae5b0e163ab76c7de38350755e81a6d3e571ecd1ed56c09`.
The actual 237876916-byte AAR has SHA256
`0898dba71f099f55565f7ccb748d07e65e17f0305e5cb7cd67af635321b57ce2`.
The intake's exact pin SHA256 is also recorded in the workflow. These checks
establish the engine input; application assembly and runtime checks still have
to execute in the new source workflow.

## Source artifacts and verification

The workflow has exactly two jobs: **Build Mouse63 test update** and
**Verify Mouse63 test gestures**. Both must succeed. Compilation runs the existing
JVM tests and lint and assembles debug, instrumentation, and unsigned release
APKs. The second job executes the existing seven-gesture pull-to-refresh check
against the exact debug APK recorded in the unsigned package's scope. It keeps
the original instrumentation output, device evidence, screenshots, independent
reader result, and diagnostic collection. This limited check does not establish
full application acceptance or operation on the owner's physical phone.

The unsigned artifact `mouse-home63-test-unsigned` contains the existing five
package files plus `test-scope.json`. The native artifact is named
`mouse-home63-test-native-<attempt>` and contains `source-check-receipt.json`.
Both receipts bind the actual source SHA, run, attempt, engine descriptor, and
tested APK hashes. Source reports also retain the raw intake API snapshots and
the original packaging diagnostic evidence.

## Version and update-button verification

The existing `UpdatePolicy.kt` accepts an update only when both its numeric
three-part version name and version code are greater than the installed values.
It does not accept a `-test` suffix. The test label therefore belongs at the
start of the release notes; version `6.0.63` / code `663` must remain unchanged.
The public feed already supports `prerelease: true` and
`fullAcceptance: false`. There is no separate installed beta-channel selector.

After this test is delivered, the next offered version must be at least
`6.0.64` / code `664`; replacing the bytes for version 63 would not make the
installed updater offer another update. The canonical channel exposes this
test to users of that channel who check for an update.

A signed `adb install -r` retention check establishes identity and data
continuity but does not establish Update-button delivery. The end-to-end
delivery check must start from the actual published release 62, use its own
Update button against the real public feed, download the published release 63,
complete Android's normal install confirmation, and verify the installed
version, APK bytes, application UID, and retained state. This check can be
reported as passed only after its actual execution; source compilation and the
seven gesture cases do not substitute for it.
