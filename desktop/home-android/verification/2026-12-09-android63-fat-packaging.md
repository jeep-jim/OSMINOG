# Android63: fat packaging host tools

## Observed failure

The original [producer run48199628181/attempt1](https://github.com/jeep-jim/OSMINOG/actions/runs/48199628181), recipe `5b872215fd2d606ec667114785db36781dffe0b8`, completed with FAILURE. Identity and all three native jobs completed successfully; package job [148069585354](https://github.com/jeep-jim/OSMINOG/actions/runs/48199628181/job/148069585354) failed during configure at 2026-12-09T05:28:12Z. The original error was `ERROR: Cannot find embedded-uniffi-bindgen`. The subsequent build, stage, publication and final package verification steps were skipped. The existing native artifacts are preserved; they are not a successful final production package.

The producer used `mobile_android` bootstrap for every job. The fat configuration disables the compile environment and enables artifact mode. In the pinned upstream [mobile/android/moz.configure](https://github.com/mozilla-firefox/firefox/blob/9c70d5d48c866afc2e581d6b7ff6de98a1371d99/mobile/android/moz.configure), this requires downloaded host tools `embedded-uniffi-bindgen` and `nimbus-fml`. Upstream [mozboot/base.py](https://github.com/mozilla-firefox/firefox/blob/9c70d5d48c866afc2e581d6b7ff6de98a1371d99/python/mozboot/mozboot/base.py) selects that preparation for `mobile_android_artifact_mode`.

## Narrow production change

`produce.py::bootstrap()` now selects `mobile_android_artifact_mode` only for `fat`. The three native ABIs continue to select `mobile_android`. The checkpoint helper's frozen producer hash is updated to match these bytes; otherwise its existing integrity guard would correctly refuse the changed producer.

All other producer functions, configurations, upstream source/patch, native compiler limits, common BuildID, input/manifest checks and downstream receiver remain unchanged. The source build still requires a new successful group of identity, three native jobs and package with one source/run/attempt. No original manifest or GitHub identity is relabelled.

## Verification before another native cohort

Focused bootstrap contracts: 7 PASS. Existing dependency retry contracts: 13 PASS, including the retained original 429 failure. Existing checkpoint contracts: 16 PASS. An AST comparison with5b confirms only `bootstrap()` changed in the producer; a byte comparison confirms only its frozen digest changed in the checkpoint helper.

The separate [configure diagnostic48237700348/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48237700348), source `57cdc13c56875e3550965c7f0f5ff235aa8d9e8c`, completed with SUCCESS. Original stdout locates both host tools and reports `Configure complete!` using the unchanged fat configuration. Artifact16253332833 is11941B/SHA256 `72420a7e7c3cb56dc026902942b34b0cbe497e159927f07171bd8c10c4556801`; full download, hash and ZIP CRC were verified.

A [full packaging diagnostic48240479026/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48240479026), source `dfbd14a6cf2bb82c7da260860d9eef1f017ab7ef`, was then started on the preserved original native inputs. Attempt1 passed bootstrap and configure, then all three bounded dependency attempts received the same causal HTTP429 for kotlin-serialization2.4.10.pom from Maven Central. The original artifact16254478758 is870831B/SHA256 `7e8023565a5e8e6e2e0539f1e3298a3a1992352b942fe54fcc0d471ccb5f08ee`; full download, CRC and all three original failure records were rechecked. One normal failed-job rerun starts attempt2 on the identical source, without changing dependencies or native inputs; its result is PENDING at this draft. It exercises dependencies, build, stage-package, Maven publication, static AAR checks and exact final native-byte linkage before another expensive native cohort.

The diagnostic preserves the original CI identity and source manifests. It uses separately copied, hash-verified Gradle scripts whose guards restrict them to the exact diagnostic branch/workflow/job; the production scripts are unchanged. Its receipt is explicitly `diagnosticOnly=true`, `productionQualified=false`, `releaseCandidate=false`. Diagnostic output cannot be a release anchor and does not replace production runtime acceptance.

## Release continuation

After full diagnostic SUCCESS, launch the fixed production cohort. Only its actual whole SUCCESS and verified final package/evidence artifacts allow a producer pin on the current app descendant of `cebcf122ae2666b144fe2548e1bfafe3fde7d90f`, including pull-to-refresh. Then require all25 canonical native groups, signing of the exact unsigned bytes, actual signed662→663 data-preserving upgrade and publication/public download checks. None of those later outcomes is established by this packaging diagnostic.
