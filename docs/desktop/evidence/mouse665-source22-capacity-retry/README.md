# Mouse65 Source22 complete retry — local proposal

This proposal starts from immutable Source21
`06bc6f49ee9df9ff942dfe2199518adf735cae61`, tree
`70a627d75d0080bfe2bb79ac0e691bdc82bf936c`. It replaces two documentary
comments in the existing source workflow and adds this record. Activation
belongs to the canonical release coordinator; this local proposal has not
started CI or changed any remote source or publisher ref.

## Observed runner-acquisition failures

The original [diagnostic run 48120051777/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48120051777)
used source `cb513d1bf2e56b5ba241963ec0b55b1b8c7f09c6` and retained
[artifact 16194551655](https://api.github.com/repos/jeep-jim/OSMINOG/actions/artifacts/16194551655),
`mouse65-native-queue-diagnostics-48120051777-1`: 25238 bytes, SHA256
`bcf62659fbb1f4ee9962f9e75a45ee7f0f99637fa478359343816e270a6682ff`.

Both original annotation responses contain the failure:

> The job was not acquired by Runner of type hosted even after multiple attempts

Both also contain a notice reporting capacity constraints and potentially
longer queues for macOS arm64 jobs. The exact original bodies are:

| Source run / native check | Archive member | Bytes | SHA256 |
| --- | --- | ---: | --- |
| [Source20: 48098884010/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48098884010) / `147606235133` | `request-06.body.json` | 694 | `619a89ffce6942b660f7bd76951b12de26f2c0ce6b0524ceec09eb50de3d0920` |
| [Source21: 48110183678/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48110183678) / `147642458125` | `request-12.body.json` | 694 | `a3444988ee4c69ef10f9bc5f3b13ff6a61c756407d6d467a63fa7d7c1b83e3d2` |

The bodies were read from the existing verified diagnostic originals at
`/mouse65-artifacts/native-queue-diagnostic-readback/files/`; no second
archive download or diagnostic execution was performed for this proposal.
The cancelling actor and internal allocation mechanism remain unknown.

## Purpose and acceptance boundary

The proposal requests one complete fresh source invocation on the existing
`macos-26` ARM64 route. It is a retry proposal, not a capacity repair or a
claim that a runner will be acquired. All executable YAML, jobs, commands,
runner labels, deadlines, native acceptance gates and application inputs
remain unchanged. The documentary diff is checked by parsed-YAML equality
and Git object comparison; it does not require another local test run.

The existing source and publisher contracts still require a complete
successful source run and all four exact artifacts from the same source,
run and attempt. Earlier public/renderer successes cannot replace missing
native evidence. Source20 and Source21 retain their failed whole-run status;
this proposal establishes no installed acceptance, candidate package or
publication. Mac-first publication and the subsequent Windows acceptance
requirements remain in force.
