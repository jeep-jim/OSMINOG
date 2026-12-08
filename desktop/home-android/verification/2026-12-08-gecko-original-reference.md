# Android63: static reference from the original Gecko AAR

08.12.2026. This bounded diagnostic inspects the exact original dependency `org.mozilla.geckoview:geckoview:161.0.20261118180411` from `https://maven.mozilla.org/maven2/`. It supplies actual compiled public constants and original member identities for the pending engine comparison. It does not build, sign or publish Mouse.

The dedicated `mouse/android63-gecko-reference` workflow has one public Ubuntu job limited to15 minutes. It checks the source dependency declarations, downloads the complete AAR, verifies every member's CRC/size/SHA256 and available published checksum sidecars, and invokes Java17 `javap -public -constants` without executing target classes. All absent checksums leave reference integrity incomplete and return exit1. Checksums are not Mozilla signatures.

The original public `classes.jar` is retained as an explicitly unfiltered binary for comparison. Only allowed public constants are decoded into JSON; no raw javap output or extracted key/token values are published or copied into build configuration. Manifest inclusion is bounded; its original hash is always recorded. Optional omni inspection accepts Mozilla's optimized ZIP through a temporary read view; refusal preserves the base Java/manifest evidence without claims about omni contents. Preferences are declarations, not effective runtime values.

Frozen inspector SHA256 `8943dfb7f35e2fc62803cfa75cd66bcabe9f933cdd50aad1e311decf28d9a564`, workflow `356327cdca0d1ad3a3b71d02b4bfa61f85bf5dd482aeded41223bb7414b83397`. Seventeen offline fixtures, Python/YAML/shell parsing and independent review passed. Actual reference inspection is pending at this commit.

Related work: bottom-menu source `c10ddfe94c5088098b8f9e14b7a354677e7c8278`, [48028528473/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48028528473), has a successful build and a pending native diagnostic. The previous native run `f53942c7`/48025990279 crashed while closing a geometry port; its portrait-fixed original pixels and trusted taps remain separate evidence, not full acceptance.

Gecko source-build retry `44fd7cbace0e37b4afccfab4d12499e017106abb`, [48023262899/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48023262899), failed when the hosted runner received a shutdown signal at09:23:00UTC (exit143). The full original log is212109 bytes/SHA256 `c813c7dbe308f13b65f1957086db745869fa10e5cf42b94895c2046d73ba5d64`. The underlying shutdown cause is unknown. Only the early provenance artifact exists; no full AAR or runtime success is claimed. The prior e09 runner-loss failure is retained.

All24 native gates, engine feature/ABI parity, signing the exact tested APK, actual signed662→663 data preservation and public-byte verification remain required for the authorized Android63 release. This reference job does not waive any of them.
