# Port companion: local APK signing for Mouse 6.0.47

Status: implementation and local cryptographic tests; **not an Android SDK or physical-device acceptance receipt**. The SDK test below is a required CI gate before shipping the companion. No production private key is part of this repository or a CI artifact.

## Build and identity boundary

The Android project produces `desktop/port-companion/android/app/build/outputs/apk/release/app-release-unsigned.apk`: package `black.mouse.port`, version code 647, minimum API 26. CI packages the aligned, unsigned bytes as `port-tools/companion-unsigned.apk`, with `port-tools/companion-build.json` containing their exact size and SHA-256. The manifest and unsigned APK are resources of the reviewed Mouse build; the renderer cannot supply replacements or expected hashes.

At the user's explicit installation/update action, main calls `desktop/mouse-port-apk-sign.cjs`. The stable identity directory is:

```js
path.join(base, 'mouse-port', 'signing')
```

Here `base` is Mouse's installation data directory **before** any account/profile selection, not `app.getPath('userData')` after it has been switched to an account profile. The file `apk-signing-key.enc` remains across logout, guest selection, profile changes and application upgrades. Those operations must never delete, relocate or recreate it.

The file contains an RSA-2048 private key and its matching self-signed X.509 certificate inside Electron `safeStorage` encryption. The algorithm is RSA/SHA-256; the certificate is a non-CA signing identity with digitalSignature usage and a 100-year validity. It contains no account name or device name. OS encryption must be available on macOS; the signer refuses plaintext/basic-text fallbacks. A missing key is created once with an exclusive atomic filesystem link. A corrupt, unreadable, insecurely permissioned or undecryptable existing file causes failure, not a replacement identity. New files use mode 0600 and new directories 0700.

Electron documents that `safeStorage` on macOS uses Keychain and may require user interaction. Its availability is a runtime prerequisite; tests with injected encryption do not demonstrate real Keychain access. [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage).

The key is installation-local. Another Mac, or loss of the original key, produces a different Android signing identity. The installer must report an installed-app signature mismatch and stop. It must **never** automatically uninstall, clear data, rotate keys or use a shared/debug signing key to bypass the mismatch. Android requires signing continuity for updates; see [Android app signing](https://developer.android.com/studio/publish/app-signing).

## Main-process contract

```js
const {signApk} = require('./mouse-port-apk-sign.cjs');
const signed = await signApk({
  unsignedApk,                     // Fixed bundled resource, absolute path.
  outputApk,                       // Separate owned local output, absolute path.
  identityDirectory: path.join(base, 'mouse-port', 'signing'),
  safeStorage,
  expectedSha256: build.apk.sha256,
  expectedBytes: build.apk.bytes,
  signal: sessionAbortController.signal,
  isAllowed: () => sessionStillOwned && !privateMode && !locked && !closing
});
// {signedApk, sha256, bytes, certificateSha256, publicKeySha256,
//  unsignedSha256, unsignedBytes, scheme:'v2', identityCreated}
```

Both expected hash and size are mandatory and checked before identity access. `validateUnsigned` may additionally validate immutable `{path,bytes,sha256}` metadata; it must return `true`. It cannot bypass the mandatory hash/size check. The signature is self-verified before an atomic output replacement. Input bytes are never overwritten. The returned certificate/public-key fingerprints are public metadata and can be compared with the companion's signing identity.

Abort the controller on private mode, lock, session cancellation, disconnect, account boundary and shutdown. `isAllowed` is an additional boundary check; toggling it false then true without aborting does not cancel work already awaiting an operation. All asynchronous boundaries recheck cancellation. An already committed installation key is intentionally retained after cancellation; deleting it would break subsequent Android updates. Failed/stopped work removes temporary files. Error messages never include native exceptions, key data or decrypted identity JSON. No logging callback receives a secret.

Test dependencies (`fsImpl`, `platform`, `now`, injected `safeStorage`) are main-process inputs, never IPC fields. The runtime module performs no SDK invocation, installation, ADB command or network request. It accepts bounded classic ZIP/APK files up to 64 MiB; ZIP64, multidisk, encrypted entries, duplicate names, pre-existing APK/JAR signatures and malformed structures are rejected.

## Signature format and certificate checks

The writer implements only one APK v2 signer with algorithm `0x0103` (RSASSA-PKCS1-v1_5/SHA-256). It inserts the signing block before the central directory and adjusts the EOCD offset. Its digest covers each protected section in separate 1 MiB chunks, using the specified per-chunk and aggregate prefixes; EOCD hashing uses the signing-block offset. Existing local entry bytes and their alignment are unchanged. APK v2 is supported from Android 7; the companion's minimum is Android 8/API 26. [Official APK v2 specification](https://source.android.com/docs/security/features/apksigning/v2).

The small DER writer emits the certificate's version, positive serial, SHA256-with-RSA AlgorithmIdentifier, issuer/subject, UTC/GeneralizedTime validity, SPKI and critical basicConstraints/keyUsage. Node parses and verifies the resulting certificate; local tests separately use OpenSSL to parse it and verify its actual self-signature. A self-signed app certificate is not treated as a CA. [RFC 5280, certificate fields](https://www.rfc-editor.org/rfc/rfc5280#section-4.1).

## Required CI validation

Run after building and aligning the actual unsigned companion with the pinned Android Build Tools **35.0.0**, before bundling it into Mouse:

```bash
MOUSE_PORT_REQUIRE_APKSIGNER=1 \
MOUSE_PORT_UNSIGNED_APK="$PWD/desktop/port-companion/android/app/build/outputs/apk/release/app-release-unsigned.apk" \
MOUSE_PORT_APKSIGNER="$ANDROID_HOME/build-tools/35.0.0/apksigner" \
node --test desktop/mouse-port-apk-sign.test.cjs
```

The SDK test creates a random temporary test-only identity, signs that actual APK with the production writer, runs:

```bash
apksigner verify --verbose --print-certs --min-sdk-version 26 signed.apk
```

It requires v2 verification to be true and the printed certificate SHA-256 to equal the writer's fingerprint. It then changes one protected `classes.dex` byte and requires the same verifier to reject the tampered APK. All temporary identity/signature fixtures are removed. The test's encryption key exists only in memory; neither it nor an exportable production key belongs in an artifact. Missing SDK/APK inputs fail when `MOUSE_PORT_REQUIRE_APKSIGNER=1`; without requested SDK inputs, this single test is explicitly skipped.

The independent Android verifier is mandatory: local Node/OpenSSL checks alone do not establish Android installation or upgrade acceptance. Any ZIP alignment must happen before signing; post-signing modifications invalidate signatures. [Official apksigner usage](https://developer.android.com/tools/apksigner).

Local tests also cover separate ZIP-section chunk boundaries, actual RSA verification, DER/OpenSSL parsing, deterministic repeated signing, different installation identities, tampering, pinned-hash rejection, safe-storage failure, retained key bytes, concurrent/exclusive creation, cancellation and failed atomic output commits. A physical Android install followed by an update using the same Mac identity remains a separate acceptance step.
