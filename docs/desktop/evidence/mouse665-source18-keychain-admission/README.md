# Source18: closed fixture Keychain admission

This checkpoint changes the disposable signed64→65 CI fixture only. The original Source18 run remains failed. No macOS Security/AX action, Swift SDK compilation, installed migration, source activation or publication was performed during this local repair.

## Observed failure

Exact source: `2d9230e32e9f6a58782b0db0c313d2c172363121`, run `48056171123`, attempt 1. The parent independently downloaded and verified the complete native artifact `16167960992`: 20,942,510 bytes, SHA256 `3ed4bc4108608af3b6fb349be7cad9d0e8f50b445fed211e5a5f56687ced5a9a`. This review independently matched four account JSON files to its member manifest and five relevant source files to the original source fingerprints and Git blobs.

The actual `signed65-admission` observation, recorded before65 was admitted, differs from creation in **file inode alone**:

| Field | Created file | Observed before65 |
|---|---:|---:|
| Device | 16777226 | 16777226 |
| File inode | 3145043 | 3145198 |
| UID | 501 | 501 |
| Mode | 0600 | 0600 |
| Type | regular | regular |
| Private directory inode | 3145039 | 3145039 |

All directory predicates passed. File type, non-symlink, owner and private-mode predicates passed; only the combined device/inode predicate failed. The original64 native exit had completed, the exact owned application bundle was observed empty, replacement preserved the closed encrypted vault bytes, and cold network denial preceded this observation. These are original observations, not reconstructed Source17 fields. `source18-diagnosis.json` records the exact times, source bindings and four original member hashes. The two small original Keychain JSON files are retained byte-for-byte beside it.

Apple's pinned Security source permits atomic database replacement by a temporary file and rename. That explains why inode immutability is not a valid lifetime invariant across arbitrary database writes; these CI logs do **not** identify the syscall that caused this particular inode change.

## Narrow repair

`public_config` still permits only the actual signed65 read after the closed immutable64 replacement. It now calls the existing owned-process observer before and after admission. Both observations must show an empty owned bundle. The attempt is single-use, including failures.

An unchanged inode follows the strict existing identity path without invoking the new Security operation. A changed inode can be considered only when the exact generated nonce/path, canonical private directory identity, file type, mode0600, UID and filesystem device remain valid. The original creation receipt and `ownedConsentResource` are never rewritten.

For that one closed-phase rotation, a fresh private helper performs:

1. Open the exact nonce resource with `SecKeychainOpen`; require a non-null reference and its exact path.
2. Observe its initial status; call `SecKeychainLock`; observe a successful status with the unlock bit clear.
3. Call `SecKeychainUnlock` with the original in-memory generated material and explicit-password mode; observe the unlock bit set.
4. If the initial resource was locked, lock it again and observe that state. The guaranteed restored property is the **unlock bit**, not equality of every status flag.
5. Revalidate the current file through its separately held `O_NOFOLLOW` descriptor, the exact named path, directory, owner, mode, selected default/search list and current inode around the Security calls. The predecessor must still be absent and the helper's actual parent must be the owning Python process.

The helper has a fixed five-second pre-launch deadline. Python uses an anonymous pipe and bounded `communicate`, records the actual child PID and return status, and kills/reaps the child on timeout. The original twenty-second65 shell deadline begins later and is byte-for-byte unchanged. No generated material is put into argv, environment, artifacts, UI readback or diagnostics.

Only a complete successful authenticated receipt allows adoption of the observed current inode. `consentClosedAdmission` records this separate admission and binds it to the original creation identity and real boundary. The existing `_owned_file()` method is unchanged: live consent and cleanup require the exact admitted pair. A later rotation, replacement, symlink or ownership change remains a refusal. There is no live/background rebind, retry, already-unlocked shortcut, item/ACL operation, login-keychain operation or fallback unlock.

## Evidence and failure behavior

The new original `account-upgrade-keychain-admit.json` is required exactly when an authenticated rotation occurred. The independent reader verifies its bytes/hash, complete typed status transcript, original and admitted identities, actual helper process, private-material owner, closed64 chronology and fixed deadline. The successful archive therefore contains the existing13 required files for an unchanged inode or14 for a proved rotation. Neither a missing raw admission nor a fully rehashed transcript that never observed the locked state is accepted.

If Security refuses after Lock, the helper's sanitized failure progress preserves its actual returned statuses; it does not claim that the initial state returned. SIGALRM or an outer kill may prevent any complete stdout receipt. That path preserves actual process status plus output byte counts/hashes and refuses before65; partial action history and restoration are then unknown. Incomplete stdout is not archived as presumed valid JSON.

The original immutable64 registration, replacement, account/session/v1-vault assertions, cold-network assertions, all four verified native exits, selection restoration and strict cleanup requirements remain in force. The default637 scope, read-only startup observer, production auth/profile/vault, CJS consent bridge, workflow and package code are unchanged.

## Source basis and limits

Primary source is Apple Security commit [`db15acbe6a7f257a859ad9a3bb86097bfe0679d9`](https://github.com/apple-oss-distributions/Security/tree/db15acbe6a7f257a859ad9a3bb86097bfe0679d9):

- [`AtomicFile.cpp`](https://github.com/apple-oss-distributions/Security/blob/db15acbe6a7f257a859ad9a3bb86097bfe0679d9/OSX/libsecurity_filedb/lib/AtomicFile.cpp) implements temporary-file writes and rename.
- [`SSDatabase.cpp`](https://github.com/apple-oss-distributions/Security/blob/db15acbe6a7f257a859ad9a3bb86097bfe0679d9/OSX/libsecurity_apple_cspdl/lib/SSDatabase.cpp) reads the opened database's DBBlob for the securityd decode request.
- [`kcdatabase.cpp`](https://github.com/apple-oss-distributions/Security/blob/db15acbe6a7f257a859ad9a3bb86097bfe0679d9/securityd/src/kcdatabase.cpp) retains that instance's blob, invalidates common crypto on Lock, and uses the explicit passphrase in the locked decode path. An already-unlocked success alone would not establish this proof.
- [`dbcrypto.cpp`](https://github.com/apple-oss-distributions/Security/blob/db15acbe6a7f257a859ad9a3bb86097bfe0679d9/securityd/src/dbcrypto.cpp) derives the key from the supplied material and blob salt, then verifies that blob's authenticated content.

This supports a closed, uniquely owned synthetic-resource checkpoint. It is not whole-file authentication, rollback protection, an atomic descriptor-based Security API, or a claim that the pinned source is identical to the installed macOS framework. Lock/status/unlock are separate calls; the closed scope and absence of competing clients remain required. Actual native compilation, successful admission, consent and unchanged migration still need the next CI run. The portable wrong-material transcript is a refusal regression, not a macOS wrong-password experiment.

## Focused verification

The final existing three-file Python command passed **47 tests**, including real local Python anonymous-pipe transport, absolute-deadline refusal, single-use admission, both initial lock states, wrong-material and already-unlocked transcripts, foreign helper/process/resource cases, a second replacement, unchanged strict live cleanup, secret absence, full14-file raw closure and a fully rehashed bad locked-status transcript. These are portable tests; no Security/AX API ran locally. Earlier incremental33- and46-test outputs are retained separately and are not added to the47 count.

`source-check.json` binds all seven changed code/test files to both the signed-account source list and the full492-file source inventory. The package inventory remains226 files, with zero changed packaged runtime files. Twelve retained files, the global filesystem guard, the existing native lifecycle functions, and the original Swift create/consent/live-identity functions are checked unchanged. Native SDK/self-tests remain the existing mandatory preparation before immutable64 starts.
