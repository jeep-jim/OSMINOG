# Disposable CI keychain: one ordinary consent

This checkpoint adds a separate, explicit integration-test capability for the
generated disposable keychain used by the signed64 → signed65 fixture. It does
not change the product authentication code, the default637 keychain helper, or
the existing read-only startup observer. Source16 remains a failed installed
migration; these portable checks do not establish a successful macOS migration.

## Execution boundary

The new Swift helper must compile and pass its own tests before immutable64 is
started. Original bounded compiler and self-test diagnostics are retained even
when preparation fails. The owning Python scope creates one fresh nonce-named
keychain and stores its exact directory and file device/inode identities. Its
generated password exists only in private process memory and anonymous pipes.
It is excluded from arguments, environment variables, public receipts and
input readback. The existing selection restoration and four-process exit
requirements still determine whether cleanup is permitted.

Only actual signed65-read receives the one-use capability, after the published64
app and helpers have been observed absent, the installed bundle has been
replaced, and fixture networking has been denied. The actual installed65
process, parent, UID, birth time, executable hash and bundle identity are
revalidated. The native helper admits only the generated selected default
keychain and its exact search list, optionally including the canonical System
keychain. It verifies the Apple-signed SecurityAgent owner and the sole exact
prompt for the unique resource. It sets one secure field and invokes one
ordinary `Allow`. It never chooses `Always Allow`, requests permission, retries
an action, changes an item ACL, or operates on the login keychain.

The requesting process is **not** inferred from a name in the prompt. The
receipt preserves `requestPIDNotProvenByName: true`; consent is scoped to the
unique synthetic resource. Subsequent real identity, session, room, chat,
cookie, vault and cold-network assertions must still succeed in the same
installed65 process before acceptance.

## Timing and channel binding

The original 20-second shell deadline starts at the actual candidate launch.
Helper preparation does not consume that deadline. Native discovery, the
secure-field write, the ordinary Allow action, and the helper completion must
all fit within it. The driver checks the deadline before starting a target read
and again after awaiting it; a late successful read is refused. HTTP target
reads use the remaining deadline. A failure invokes the existing read-only
diagnostic path.

Python creates the private pipes and passes their descriptors to its Node
child. Each endpoint is recorded independently with decimal-string UInt64
device/inode values and observed direction/nonblocking flags. Node compares
each `fstat({bigint:true})` to its own endpoint record. Darwin's read and write
ends are not assumed to have equal inode hashes; its reported FIFO UID is not
claimed as proof of creation. Parentage and the actual `os.pipe`/`pass_fds`
call provide the creation binding. The packet writer is nonblocking; an
incomplete write or EAGAIN fails without retry. Parent copies close immediately
after Popen, and the Node copies close after the sole write.

## Original evidence

The independent reader now requires exactly thirteen sanitized artifacts,
including three new original files:

- `account-upgrade-keychain-create.json`
- `account-upgrade65-keychain-consent.json`
- `account-upgrade65-keychain-consent-events.jsonl`

The action ledger records `will-call-write`, `returned-write`,
`will-call-allow`, and `returned-allow`. A will-call event alone does not prove
that an API returned or succeeded. Completed bounded events survive a missing
final receipt, malformed final stdout, helper failure or deadline kill. The
acceptance reader requires all four exact successful events, the exact action
timing, original raw byte hashes, source closure and candidate package closure.
Rehashing a malformed creation receipt or a ledger missing the action return
does not make it acceptable.

## Validation at this checkpoint

The accompanying `receipt.json` records every changed source hash, the exact
base source, eight byte-identical retained files and the original logs:

- 26 Node tests passed, including the previous account/startup-observer tests.
- 13 new Python tests passed, including real local anonymous-pipe lifetime,
  exact cleanup refusal, strict reader mutations, and a full thirteen-file
  synthetic archive with rehashed negative controls.
- 27 retained account scope and independent-reader tests passed.

The Swift file's reviewed SHA-256 is
`bcdd02defdc8dd7c017cd87fb5d85cfffc736c8a5c99580dce876b4468b36d8c`.
No Swift compiler or macOS SDK was available in this local environment. No
native permission input, OS consent, or installed migration was performed.
The next actual CI run must establish those outcomes using the unchanged
acceptance requirements.
