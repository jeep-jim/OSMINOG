# Windows65 checkpoint recovery after the execution reset

The two reports preserve the bounded recovery observations and complete per-path delta without altering their original bytes. The original commit `10ab47a9d6e08398b6c025e9e1a932334e9b99ce` was not recovered and has not been fabricated. Its complete recorded tree, `28ff8f32edd835b93b47ae243cc662440029f9fb`, was recovered exactly: all 4082 paths, modes and Git blobs match the original pre-execution map.

After the reports were written, that exact tree and its missing objects were preserved in `/workspace/scratch/14a9143b77c0/OSMINOG` under the new owned ref `refs/recovery/continuation-windows65-recorded10ab-tree-20261208`. This ref points to a tree, not a commit. A nonforce local fetch was used; before/after checks found no changes to other refs, HEAD, symbolic HEAD or the existing worktree state. The original detached recovery checkout remains at `f887a262505454e655b0a8ebf564a09d956a73e6`; use `git show 28ff8f32edd835b93b47ae243cc662440029f9fb:path` for the final restored content.

Summary: 6063 B, SHA256 `b68d3934c57f132dce412fedfd089b5693334ce8570382e0732e483b28d7a484`.

Full delta: 155407 B, SHA256 `198cd11f27fbb68bcc863bc0573ed3116a4a5f0b902719373c785d9b9de31223`.

The interrupted continuation attempt2 remains UNKNOWN / NOT_OBSERVED. Recovery did not execute tests or CI. The canonical Windows candidate has separately evolved; the report explicitly identifies four-direction and 614 selection differences and guards against overwriting its stricter drawer membership, extra source bindings or retained-WebContents repair. This evidence-only mirror is not an active release candidate or a substitute for the accepted Mac ancestor and final Windows gates.
