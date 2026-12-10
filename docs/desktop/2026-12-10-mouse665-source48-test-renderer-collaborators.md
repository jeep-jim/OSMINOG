# Mouse65 Source48: complete the extracted renderer test collaborators

Source47 `08c4c3947a3f26939af5f7e5b82712604735410a`, run `48448017789/1`, remains **FAILURE**. Public readiness succeeded. Renderer job `148816680417` passed step4, then failed step5; the native job was skipped.

The original `update65-driver.log` reports 110 passed tests and one failed file-level result. Node reported five asynchronous errors after the two real-PasswordManager test groups returned:

`ReferenceError: closePrompt is not defined`

The original 29,657-byte TAP log has SHA256 `3554c4f09efe1b53c4233e253a792b7c15d4d8338d240e8a661234da1d9a958c` and immutable OSMINOG blob `ab99a490d0fe26b87464c89cded441f9f3a80533`. Read-only collector `35c128bd9122a28a149c35617c6096f047100509`, run `48448533902/1`, read original artifact `16355836243` once after verifying its 69,795 bytes and SHA256 `d0d5b473b8b4269c613b50304865661b48d625bb4f08aecfc824b953642ad5ce`. This extraction did not rerun acceptance.

## Exact correction

Only `tools/mouse665-account-upgrade.test.cjs` changes. Its existing fixture executes the real PasswordManager, page tools and extracted renderer subscription. A real manager state notification can take the subscription's account-change branch, which calls `closePrompt()` and `close()`. These production collaborators were absent from the partial test context.

The fixture now extracts the shipped `closePrompt`, `close` and `onClose` bodies from the same existing renderer source. Bounded owned DOM adapters supply the prompt message, password search and entries nodes; their actual hide/clear effects remain observable. Successful close invalidates the prompt sequence exactly as in the shipped renderer.

The fixture immediately observes the actual promises returned by the manager's existing `changed()` calls. Before the test finishes it awaits every recorded outcome and rethrows a real failure. No rejection is ignored. The existing positive test checks the close effects and deliberately omits `closePrompt` once to prove the original missing collaborator fails within that test.

The account driver, sampler runtime, real native inputs, deadlines, security/cleanup guards and workflows are unchanged. No additional test group or acceptance gate is introduced.

## Verification limits

The nine existing save-flow groups passed a controlled V8 replay, including the missing-collaborator negative. This uses the previously documented controlled DOM, VM and module adapters; it is not Node, C++ or Electron execution. The original Source47 TAP is the actual failing-parent evidence.

No new Node suite or native result is claimed. A complete fresh source workflow is still required, followed by the separate publisher checks.
