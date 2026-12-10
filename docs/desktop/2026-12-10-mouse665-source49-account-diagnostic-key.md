# Mouse65 Source49 — signed-form diagnostic key

## Original Source48 failure

Source `a47785217ea47e6eed45077920563384b0c00981`, [run48449382238/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48449382238), remains **FAILURE**. Public and renderer jobs succeeded. Native148825665791 failed steps12,14,21; documents16, owner18 and published64 upgrade20 succeeded. This change addresses only step21.

The completed original native log reaches `mouse665-account-upgrade.py:312 → reader.verify → verify_facts → no_secrets(row)` and raises `ValueError: secret field in archived evidence` at02:03:19Z. Original complete log: Git blob `639bb542e18b33d49cdcdadd926478fe1616b317`; original terminal run/jobs/artifacts/source-ref receipt: `bd561474192fed97fd79f8a019deaa6560376459` in `jeep-jim/OSMINOG`.

The Source47 diagnostic producer `saveFormPageState()` names a control `password` and records it under `saveFormObservation.page.controls.password`. Its value contains only `present`, `connected`, `enabled`, `hit`, and `active` booleans. The unchanged independent reader rejects the key `password` recursively regardless of the value. The new regression reproduces this incompatibility with the actual parent producer and the actual Python reader. The complete original native archive has not been reclassified or declared secret-free by this local test.

## Scoped correction

Rename that diagnostic key to `passwordField` and update the actual readiness consumer. The credential field remains `#owned65-password`; the real page input, one submit, original20s shared deadline, document identity, trusted form, vault and cleanup requirements remain unchanged. `no_secrets()` and its forbidden names are unchanged.

Extend the existing Python secret/archive test to execute the actual exported JavaScript producer in Node with an owned DOM adapter. Pass its JSON directly to the unchanged reader; require the five boolean facts, absence of the sentinel field value, and rejection of the original `password` key. Existing private-field and private-file refusals remain. Both changed code paths already belong to the signed-upgrade source inventory; the current workflow already runs this test file.

## Actual local verification

On Node24.22.3 / Python3.12.16:

- Existing Python reader suite: **24/24 PASS**,0.275s. Original log blob `c732df576fd50b17f4ce2e8f6c0f8387fa26425d`.
- Existing account driver Node suite: **45/45 PASS**,0.957s. Original log blob `741a2815f92b1841a04c9ec63968d841609354f2`.
- The new existing-test group with the immutable Source48 producer, in an isolated temporary directory, fails at the real `reader.no_secrets(observed)` with the same secret-field error. Log blob `b53c5072fae41e2e8152aa7394f2b32bdf345bea`; command/identity receipt `354c7a95f740e9aebf01ee081347d3431e661301`.

These are actual local Node/Python checks, not installed macOS acceptance. Source48 connections12 and sampler14 failures remain separate. Sampler lifecycle and its helper-disappearance requirement are unchanged by this correction. A new whole successful native source run and the complete publisher remain required before publication.
