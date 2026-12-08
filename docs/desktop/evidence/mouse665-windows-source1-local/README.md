# Windows65 Source1 — local diagnostic preflight

The raw logs and `evidence.json` preserve exact local portable checks. They are not installed Windows, real Chromium raster, physical-device, or publication acceptance.

The reviewed foundation is `495546cd5134c765f4b45b9bef3268355c084222`; the final owner-baseline delta flushes the actual renderer before recording all four panes. The peer log exercises that exact delta and rejects an earlier two-slot baseline.

The parallel `ca4053854d4083a3b7dfab40275f342a88cb995e` foundation remains separate. `parallel-foundation-paths.tsv` lists materially different files. Its standalone signed56 account/v1-vault migration gate is required before final Windows publication and is not yet part of this diagnostic source.

Current native gates must still validate the exact Windows65 installer on windows-2022 and windows-latest. Publishing remains Mac first, then Windows; this branch does not write a release or update feed.

Raw stdout bytes are unchanged, including three trailing spaces in `readers.log`; the raw-copy whitespace warning is recorded in the manifest.
