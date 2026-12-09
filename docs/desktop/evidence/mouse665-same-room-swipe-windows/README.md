# Windows65: same-room swipe port

Product commit: `04250a0bad604209093cf79b36da5da895583319`, tree `8e85591f260807d72903e4e53f508ecf6e2e006c`, parent `0ea3f2ca1b1381627c8c2e832a26ac4da3ed6abd`.

This ports frozen Mac `a9c9c54ba93b277d8de85a7df0abcbddd8921834` relative to `4bbc2023565c9db2a4962ae8787a80dd46debb28`. Four identical-preimage core/test files were copied exactly. Only the four changed lines were transferred into the Windows browser/desktops files; reversing those lines reproduces every byte of their Windows base. All six source paths and five runtime package paths are covered by the actual Windows inventories.

[Receipt](receipt.json) records exact source hashes, transfer, commands, dependency version, closure and syntax results. [Initial original log](node-focused.log): 166 cases, 165 PASS / 1 FAIL because the isolated clone could not resolve Electron. [Single-case original replay](node-desktops-dependency-replay.log): 1 PASS with the already installed matching Electron 44.5.0 supplied through NODE_PATH. No installation, stub or code change was used to fix that setup. There are 166 distinct observed passing cases across these executions; the initial command is not relabelled as successful.

The port changes classic swipe into return to the current room grid while preserving the existing grid-to-adjacent-room route, input ownership, physical/momentum lifecycle and Windows adapters. Native installed acceptance and whole-source CI remain pending. No activating ref, publisher, pin or feed was touched.

[Independent root review](root-review.json): SCOPED_APPROVE for the frozen product commit. [Exact recovery patch](windows-same-room-swipe.patch) is the six-path `git diff --binary --full-index --unified=0` from Windows base `0ea3f2ca1b1381627c8c2e832a26ac4da3ed6abd` to product `04250a0bad604209093cf79b36da5da895583319`; its command, byte count and SHA256 are retained in the receipt. The patch contains product files only, allowing recovery without the temporary checkout. No additional tests were run for this evidence retention.

Recover product files from an exact Windows-base checkout with `git apply --index --unidiff-zero windows-same-room-swipe.patch`. Zero context avoids treating raw patch context markers as trailing whitespace; the full source blob IDs and exact base remain in the patch/receipt. A read-only reverse check against the frozen product succeeded.
