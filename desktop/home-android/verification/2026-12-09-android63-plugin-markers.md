# Android63: exact plugin-marker routing after confirmed HTTP 429

## Verified candidate checks

Real Gradle9.8.1, exact unchanged candidate init, isolated loopback repositories and synthetic plugins:14 expected outcomes verified. Six exact markers work in root and included builds; Android lint remains Google-only. Six changed versions and one unrelated marker still fail normally. New marker implementation requests continue through Central. Receipt25167 bytes, SHA256 `9b330337614668bbaf0b09558351a17849e6282d4f0fb82c76eba18148b1e590`; all14 original logs re-read and size/hash verified independently. These are routing fixtures, not production plugin/native acceptance.

Seven focused retry tests and16 existing checkpoint tests pass. The original b432 raw dependency log (57462B/SHA256 `250c67aa469166b0ab0535c095b1fe5bf62c7b129f66964807257a339de5dbf8`) with its original phase (633B/SHA256 `0900560edef4ae7384efd890ead4696dc07a32d0dd8bf9c68f51677ab45d34cc`) is recognized as retryable; interrupted exit and existing-proof variants are rejected. Backoff is60/120seconds within the unchanged900-second budget. YAML/native/workflow/config bytes remain those of b432; Python parsing and diff checks pass.

## Observed failure

Producer `b43264481c9c55a25a78320efdb9f81c1eb38178`, [run48188766421/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48188766421), ARMv7 job147910797886 failed dependency preflight at 2026-12-08T23:45:21Z, before native compilation. Maven Central returned HTTP429 three times for `org.jetbrains.kotlin.plugin.serialization:org.jetbrains.kotlin.plugin.serialization.gradle.plugin:2.4.10`. Gradle reported the matching UnknownPluginException. The existing retry classifier recognized only the older Kotlin DSL marker, so the producer stopped after one preflight attempt.

Original job log:174799 UTF-8 bytes, SHA256 `97bc3d000e57c3b49902a2f8d12f300851e9a2f02d648368d7e5a92ecde90fac`. Final evidence artifact16231257589:27867 bytes, SHA256 `d1c54942823021bdf9c1c9e9a17fc7c64e0c66b983e58dddafba4aadf69f9297`; complete ZIP size/digest/CRC verified. Original canonical phase:finished=true,exitCode=1,elapsedSeconds=23.641643067000018,attemptCount=1,wrapperFailure=RuntimeError. ARM64 and x86_64 continued native compilation; their later cancellation when replacing the failed cohort must not be called a compiler failure.

## Bounded correction

The exact pinned Gecko source and the three successful a442 dependency preflights identify six non-Android plugin markers. Their exact official Plugin Portal POMs were independently retrieved and checked. Add the five previously unfiltered markers to the existing exact-version routing list, preserving the existing Kotlin DSL marker/implementation rule:

| Plugin marker ID | Exact version |
|---|---|
| org.gradle.kotlin.kotlin-dsl | 6.7.6 |
| org.jetbrains.kotlin.plugin.serialization | 2.4.10 |
| com.autonomousapps.dependency-analysis | 3.20.0 |
| com.diffplug.spotless | 8.10.3 |
| org.jetbrains.kotlin.plugin.compose | 2.4.21 |
| com.google.devtools.ksp | 2.3.12 |

Only these marker coordinates and versions bypass earlier Google/Central plugin repositories. The existing Portal, repository order, other versions, Android lint/library Google routes and project dependencies remain. Additional plugin implementation dependencies keep their ordinary routes; only the already established DSL implementation filter remains. Serialization2.4.10 comes from Gradle embeddedKotlinVersion in the convention build, not the catalog's Kotlin2.4.21.

KSP's Portal POM currently redirects to the same Maven Central coordinate, so routing alone cannot prevent its upstream429. Retries remain bounded by the shared900-second preflight budget and three attempts, and require a complete failed phase, no successful dependency proof, the exact known marker/version and matching HTTP429 evidence. A wrong version, missing marker, unrelated error, interruption or success proof is not a retry license.

Native hard deadline18000s, background305min,job360min,j1,16GiBswap, upstream source/RGBA patch/configuration, package/receiver/signature/upgrade/publication gates remain. A new complete source/run/attempt with all five producer jobs successful is required; selectively rerunning ARMv7 would not meet the existing single-attempt checks.

Primary sources: [pinned upstream catalog](https://github.com/mozilla-firefox/firefox/blob/9c70d5d48c866afc2e581d6b7ff6de98a1371d99/gradle/libs.versions.toml), [convention plugin](https://github.com/mozilla-firefox/firefox/blob/9c70d5d48c866afc2e581d6b7ff6de98a1371d99/mobile/android/gradle/plugins/conventions/build.gradle.kts), [official serialization plugin](https://plugins.gradle.org/plugin/org.jetbrains.kotlin.plugin.serialization/2.4.10), and the original run linked above. This correction is not evidence of a successful engine or APK release.
