# Android63: correct the confirmed native build deadline

## Observed failure

The complete original job logs of producer `a4423ce2e8df143b90e7101cea5339fb4dbe39ba`, [run 48099405591/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48099405591), show all three native compilers stopped by the configured 180-minute deadline. ARM64 job 147594812085, ARMv7 job 147594812128, and x86_64 job 147594812168 each report `RuntimeError: Phase deadline exceeded: build` and the background-step 180-minute timeout. Compilation was still emitting progress immediately before termination. This establishes the timeout cause for this run; it does not establish successful compilation or explain older lost-runner failures.

ARM64 final evidence artifact 16201468499 was downloaded completely: 170154 bytes, SHA256 `6052a2be9bb7fa20daa38ce07ead0461107e7b90ca44ac72e6f92d8cce66ba45`, ZIP CRC checks passed. Its original phase-build.json records `./mach --no-interactive build -j1`, timeoutSeconds=10800, elapsedSeconds=10800.341189133, exitCode=-15, wrapperFailure=RuntimeError.

Original UTF-8 job-log sizes and hashes:

| ABI | Bytes | SHA256 |
|---|---:|---|
| arm64-v8a | 2198166 | d6321606405965644e76ee65bb77603744b2eaa16e333540df1a656bfaa3de0d |
| armeabi-v7a | 2184181 | 5c02f54112b2c1e499e34a8c2cd5aa61a8cbf482d066a8f84ff8042f5a62e9e0 |
| x86_64 | 2136917 | d0631017677aab31cdd2805701ee593d996bf37725b2fbd0b9a9ce0dbc7f65a4 |

## Corrective change

Native compiler hard deadline is now 18000 seconds (300 minutes), with a 305-minute background-step limit and a 360-minute job limit. Keep the same j1 command, 16 GiB swap setup, upstream source, three-line RGBA patch, BuildID coordination, dependencies, compiler policy and package checks. These are maximum durations, not a completion estimate. GitHub's [hosted-runner limit](https://docs.github.com/en/actions/reference/limits) is six hours; the producer remains within it.

The existing 26 diagnostic checkpoints now each cover 720 seconds at 15-second intervals, with at most 50 rows and a 13-minute step limit. This covers the longer build without increasing the artifact count. The bounded stdout resource observer allows 1204 samples. The checkpoint helper still requires the exact native command and now requires the new exact deadline, and its producer hash is rebound to the changed producer bytes. Failed native exits, unfinished phases, wrapper failures and wrong commands still fail the final gate.

## Verification and continuation

The 16 helper tests pass, including a complete 720-second simulated clock window with real owned-file I/O, 48 phase/resource observations, preserved input bytes, bounded manifest and verified member hashes. YAML parsing and AST compilation pass. The app receiver at d74 accepts successful phases up to 86400 seconds and does not pin the old timeout; the publisher at 7a does not enforce the old engine deadline. Neither downstream acceptance gate was changed.

This change requires a new complete producer run; it is not a successful engine or APK release. Require all five producer jobs from one source/run/attempt and both final archives before populating the existing production pin in app `d74e7c8597c98351c09c85b561f1e721098e2a35`. Then run all 24 native groups, sign the exact checked APK with publisher `7a3316640b56bbd37deef4a428446cfcdc110364`, verify actual signed 662-to-663 upgrade preservation, publish the same bytes and verify the public download. The owner's publication authorization remains valid. Android62 stays current until that completes; Mac, Windows and other channels are outside this change.
