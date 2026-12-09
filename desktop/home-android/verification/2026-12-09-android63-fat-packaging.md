# Android63: fat packaging tools and complete license preservation

## Observed original failure

[Producer48199628181/attempt1](https://github.com/jeep-jim/OSMINOG/actions/runs/48199628181), recipe `5b872215fd2d606ec667114785db36781dffe0b8`, completed with FAILURE. Identity and all three native jobs succeeded. [Package job148069585354](https://github.com/jeep-jim/OSMINOG/actions/runs/48199628181/job/148069585354) failed at configure with `ERROR: Cannot find embedded-uniffi-bindgen`. Its later package phases did not execute.

The fat configuration disables native compilation and enables artifact mode. Its pinned upstream configuration requires host tools supplied by `mobile_android_artifact_mode` bootstrap. Producer bootstrap now selects that application only for fat; native jobs retain `mobile_android`. [Configure diagnostic48237700348/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48237700348) succeeded and found both embedded-uniffi-bindgen and nimbus-fml. Its original artifact16253332833 (11941 bytes, SHA256 `72420a7e7c3cb56dc026902942b34b0cbe497e159927f07171bd8c10c4556801`) was fully downloaded and CRC/hash checked.

## Full packaging found a second blocker

[Full diagnostic48240479026](https://github.com/jeep-jim/OSMINOG/actions/runs/48240479026) used the preserved original inputs. Attempt1 exhausted the three bounded dependency attempts on causal Maven Central HTTP429 responses. One ordinary failed-job rerun, attempt2, passed bootstrap, configure and dependency resolution, then failed in the upstream strict fat-AAR comparison because `license.html` differed by ABI. No original artifacts or production identities were rewritten.

Attempt2 original evidence artifact16255091260:144993 bytes, SHA256 `e4f31c763fc6137473aa25e0b72f19dda7941caf2f0a1376b514e42cef006c02`. Its complete download, ZIP CRC and terminal build log were checked.

The original ARM pages are303401 bytes/SHA256 `036e7acd61cc5b7a4f88b6637d26269ffe20bb573a36b715bb98f31e7b70ccdf`; x86_64 is303455 bytes/SHA256 `fd93b9201bf88b85a5b978348111ea864fd4016a492a579ac5f6db3c843849a5`. The sole difference is one54-byte MIT coverage line naming `libonnxruntime.so` on x86_64. All other page bytes, including all96 license headings and license texts, match. The original three target Maven archives and native payloads remain preserved.

## Combined source and manifest fix

The pinned upstream stays `9c70d5d48c866afc2e581d6b7ff6de98a1371d99`. The combined patch `helpers-skia-rgba-android-licenses.patch` has SHA256 `b8f6b1beb16b78923b3718018c28015f59b5409cfdc376f412c14316d46696a6`. It preserves the existing three-line RGBA fix, makes the ONNX MIT coverage declaration common to Android, and makes fat license generation carry forward the complete identical native HTML. Native compilation settings and feature selections are unchanged.

The original artifact-mode generator could omit native-directory declarations when explicit target.maven.zip inputs lack dist/licenses.artifact.json. The new bounded reader therefore reads all three explicit local Maven/AAR/omni inputs, requires byte-identical complete pages, and writes that page unchanged. The upstream fat-AAR equality check is retained. Its parser deliberately accepts bounded standard ZIP layout only; the preserved original three native omni inputs have that layout. Producer and downstream receiver readers additionally support the inspected Mozilla optimized ZIP layout.

Producer source guards bind all three original and patched files and the exact patch numstat. Native manifests, each final abiInputs record and the final manifest now bind the actual license page path, size and SHA256. Fat input admission reads each actual original AAR and requires complete raw page equality; final verification reads the actual output AAR and compares it with those same bytes. The checkpoint producer hash is updated. Workflow changes are four step labels only; common.mozconfig changes only its patch comment.

The app receiver is prepared separately with matching manifest and actual-byte checks. Its real producer pins must remain null until a new successful production run supplies the facts.

## Verification and remaining gate

All68 local tests passed: bootstrap7, dependency retry13 (including the retained original HTTP429 evidence), checkpoint16, source-policy5, actual-license binding9, and patched upstream generator18. Independent producer/app contract review found no defect in the reviewed integration. The separate upstream generator tests exercise the patched reader and compare unchanged non-fat control flow with the pinned original. Synthetic fixtures are labelled as such; they do not establish native compilation or runtime acceptance.

A new diagnostic must first run actual configure/license generation for each native ABI, then complete fat packaging. Its additive license fixtures preserve all original native payloads and retain separate, explicitly non-release identities. They must not carry production ABI manifests, become release anchors or be relabelled as a source-built candidate. Diagnostic success is still pending at this commit.

After complete diagnostic success, start a fresh full producer cohort. Only identity, all three native jobs and package succeeding on one exact source/run/attempt, followed by verified original package/evidence archives, can populate the app producer pin. Continue with all25 canonical native groups including pull-refresh63, signing the exact unsigned bytes, actual signed662-to663 data-preserving upgrade, and final public download verification. No new APK publication or device acceptance is claimed by this report.
