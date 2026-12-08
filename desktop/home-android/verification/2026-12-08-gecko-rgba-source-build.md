# Android63: isolated Gecko RGBA source-build proof

08.12.2026. This branch only prepares a separate x86_64 engine build. No application dependency, acceptance gate, signer, publisher or other platform changes are included. A source-build success is not a Mouse native-acceptance result.

## Why this bounded trial exists

Source35 retry `dea7361b41a01dc95de1e0d89a9481f0b0f4f31c`, [run48002603955/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48002603955), failed visual readiness: all768 checked pixels in24 original screenshots had exactly swapped red and blue channels. Its native motion interval was not measured.

The later original-renderer RGBA probe `fa56efd72d8f9585d94163a58d98afc835319e4c`, [run48006536738/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48006536738), built successfully with138 JVM tests. Its original motion gate still failed:21 samples in4.248677626s,9 signatures, p90 interval298.163173ms and age283.761003ms. The supplemental native-blur sequence completed with raw pixels and cleanup evidence, but did not establish original motion/age acceptance or restored page painting. That production route is deferred.

## Exact source correction

The application uses `org.mozilla.geckoview:geckoview:161.0.20261118180411`. The audited upstream Git revision is [`9c70d5d48c866afc2e581d6b7ff6de98a1371d99`](https://github.com/mozilla-firefox/firefox/tree/9c70d5d48c866afc2e581d6b7ff6de98a1371d99), tree `2fb72f4dc9e429ee2d51f5879021cf6555a60291` (Hg identity `b00bde68873aedb80bea5c3ff8eba8344b50d3b4`).

[`HelpersSkia.h`](https://github.com/mozilla-firefox/firefox/blob/9c70d5d48c866afc2e581d6b7ff6de98a1371d99/gfx/2d/HelpersSkia.h) lacks the reverse RGBA8888 mapping. The adjacent [patch](../gecko-rgba/helpers-skia-rgba.patch) adds exactly three lines: opaque RGBA maps to `R8G8B8X8`, premultiplied RGBA to `R8G8B8A8`. [Pinned hashes and the pre-build status](../gecko-rgba/patch-receipt.json) are immutable inputs.

Source review traces the corrected format through SWGL's rejection of the direct BGRA buffer, one ReleaseBits, its existing BGRA intermediate, and Skia CopySurface channel conversion. This explains the observed color-order failure as a source inference. Actual backend, corrected output and performance remain unverified. The extra conversion/copy may affect performance.

## Isolated build and evidence

[The dedicated workflow](../../../.github/workflows/mouse-android63-gecko-rgba.yml) runs only on `mouse/android63-gecko-rgba`, using the standard public Ubuntu24.04 runner. It requests no paid runner. Its300-minute job and shorter phase limits bound the trial; they do not predict completion time.

The [build script](../gecko-rgba/build-proof.py) records actual disk/RAM/CPU and requires at least30GiB free and12GiB total RAM before checkout and again before bootstrap. It checks exact commit/tree, patch/header hashes and the complete tracked three-line diff. It uses the source-defined full `mobile_android` bootstrap with global `--no-interactive`, no agentic tooling, then `mach build -j2`. Artifact mode cannot compile this patch. Source and toolchains live in separate task-owned runner directories.

The [mozconfig](../gecko-rgba/mozconfig) explicitly disables native debug and Android debuggability. The source's Maven publication is named `debug`; this name does not determine those native flags. The full Maven directory is preserved because a local `-SNAPSHOT` build can be excluded by the upstream automation ZIP helper. All actual coordinates, BuildID, configuration and emitted bytes must be read from the result.

The script checks the complete AAR: classes, manifest, omni.ja and x86_64 ELF native libraries, preserving POM/module dependencies and hashes of the outputs and AAR members. Failure logs and available configuration are uploaded separately. Installed toolchain inputs are hashed where observed; upstream bootstrap can delete SDK/NDK downloads, so version pinning is not claimed to establish archive byte integrity.

## Remaining boundaries

Initial recipe `ac6afd4339f41e97e827215a705bf95c2b375552`, [run48012620449/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48012620449), failed before any job was created. The recipe incorrectly used `runner.temp` at job-level `env`, where that context is unavailable. Paths are now initialized on the assigned runner through `GITHUB_ENV`; the build script, source pin, patch and resource gates are unchanged. This initial failure provides no engine or resource measurement.

Recipe `e09ed902bbeb9c541550f397327af167fac26292`, [run48012911542/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48012911542), reached full native compilation but the job failed at08:41:18UTC. The GitHub run annotation reports loss of communication with the hosted runner. The precise CPU, memory, network or host cause is unknown: the logs endpoint returned BlobNotFound and the run has zero artifacts. This is not a confirmed C++ compilation error or a successful engine build.

The next controlled trial uses two build workers instead of four and requires12GiB measured total RAM. It uploads source/patch, bootstrap phase and measured resource observations before entering compilation, so a later runner loss cannot erase those earlier observations. The native optimization/debug flags, exact upstream source and three-line patch stay unchanged. The compile phase is bounded at180minutes within the300-minute job. These resource changes reduce concurrent work; they do not claim that the unobserved root cause is fixed.

Local `MOZILLA_OFFICIAL`, channel and related generated flags can change Java behavior and resources. Whole AAR consumption and an exact API/runtime comparison are required before app integration; matching a version label is insufficient. The application currently includes arm64-v8a, armeabi-v7a and x86_64. This first build covers only x86_64. Any universal candidate must use matching per-ABI inputs and the unchanged [upstream fat-AAR compatibility checks](https://github.com/mozilla-firefox/firefox/blob/9c70d5d48c866afc2e581d6b7ff6de98a1371d99/python/mozbuild/mozbuild/action/fat_aar.py), without bypass. No native-only binary splicing is proposed.

At preparation time there is no compiled corrected engine, successful motion test or new signed APK. All24 original native gates, exact tested APK sealing, actual signed662→663 data preservation and publication verification remain required. Android6.0.62 is the last verified published Android version.
