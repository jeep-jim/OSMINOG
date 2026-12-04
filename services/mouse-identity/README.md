# Mouse ID service — 6.0.45

Dedicated Mouse service; Node **22.13 or newer**, no npm runtime dependencies.
Run as the restricted `osminog` user. It does not proxy files, run the Flash
signaling broker, send mail, or change other applications on the shared VM.

## Runtime and storage

Package these paths with their relative layout intact:

- `services/mouse-identity/*.cjs`
- `desktop/mouse-account-proof.cjs`
- `desktop/mouse-flash-identity.cjs`
- `desktop/mouse-sync-schema.cjs`
- `desktop/mouse/layout.js` and `desktop/mouse/appearance.js`
- `shared/mouse-avatars/manifest.json` and `shared/mouse-avatars/png/*.png`

The avatar catalog is a read-only application bundle, separate from account
storage. Preserve its relative location; the service does not create or chmod
its files. `GET /v1/accounts/info` reports `avatarPresets: 1` only after the
catalog and all canonical PNG hashes validate, otherwise `avatarPresets: 0`.

Set `MOUSE_ID_DATA_DIR` to an absolute, canonical, dedicated directory outside
the checkout. First run `node services/mouse-identity/main.cjs --init` as
`osminog`. It creates `issuer-ed25519.pem`, `owner-bootstrap.txt` (both 0600),
and `accounts.sqlite` in a 0700 directory. Standard output contains **only public
issuer information**. Pin `serverPublicKey` in the application configuration;
`GET /v1/accounts/info` must never replace a pin automatically. Back up the
private issuer together with a consistent SQLite backup. Do not copy only the
main database while a running writer has an uncheckpointed WAL. A stopped
service can be backed up as a complete private data directory.

The owner bootstrap is a random 256-bit capability. Deliver it privately to the
owner, never in source, CI output, a URL, a public artifact, or a chat report.
Owner registration atomically consumes its database hash and binds ID **1**.
Other registrations start at **2**. After a successful owner claim the obsolete
bootstrap file may be removed; restart does not require it after consumption.
There is no client flag that assigns ID 1.

Start the same command without `--init` to serve. Options:

| Environment variable | Default / meaning |
| --- | --- |
| `MOUSE_ID_DATA_DIR` | Required private canonical directory |
| `MOUSE_ID_HOST` | `127.0.0.1`; a nonloopback bind requires direct TLS |
| `MOUSE_ID_PORT` | `8788` |
| `MOUSE_ID_TRUST_LOOPBACK_PROXY` | Set `1` only behind the local HTTPS proxy |
| `MOUSE_ID_TLS_CERT`, `MOUSE_ID_TLS_KEY` | Optional absolute paths for direct TLS; key must be private and owned by this user |
| `MOUSE_ID_MAX_ACCOUNTS` | `4096`, including the reserved owner row |

Production HTTP behind a trusted local proxy requires **all** of:

- Actual socket peer is loopback.
- Proxy overwrites `X-Forwarded-Proto` with `https`.
- Proxy overwrites `X-Real-IP` with one actual client IP.
- `X-Forwarded-For` is absent or exactly that same single IP, never a chain.

Other forwarded-header configurations are rejected. Direct non-TLS API access
is rejected. The loopback `GET /health` remains available for supervision.
No browser origins are allowed by default: the native main process makes
requests without `Origin`, cookies or renderer-held bearer tokens.

There are no request/body/token/password logs. Failures expose fixed codes, not
SQL errors, file paths, exception stacks or input values. Supervision should
restart this service independently of the Flash broker. Public proxy/TLS
configuration and its administrative permissions are a separate deployment
step; writing this service does not prove that routing is live.

## Account protocol

All application routes have prefix `/v1/accounts`. Authentication uses
`Authorization: Bearer <accessToken>` from native code.

`POST /challenge` accepts `{action,identity,encryptionKey,accountId? ,profile?,
registrationId?}`. `identity` is the existing `{deviceId,name,publicKey}`
Ed25519 identity. `encryptionKey` is separate canonical X25519 SPKI base64.
Registration actions require `profile:{name,avatarHash}` and a random 43-character
base64url `registrationId`; the native client keeps that ID until registration
and recovery-code acknowledgement finish. Other actions require `accountId`.

The response is a strict v2 challenge containing action, account, registration
ID, profile, both keys, issuer, registry, nonce and deadline. The device signs
`authChallengeTranscript(challenge)` with the existing device signer. Every
completion consumes its five-minute challenge, including unsuccessful attempts.

| Endpoint | Body / result |
| --- | --- |
| `POST /register` | `{challengeId,signature,password,avatar}` → session and one-time `recoveryCode` |
| `POST /claim-owner` | Same, with `ownerBootstrapSecret` on first claim |
| `POST /login` | `{challengeId,signature,password}` → session |
| `POST /recover` | `{challengeId,signature,recoveryCode,newPassword}` → session and rotated recovery code; revokes all previous devices/sessions |
| `POST /refresh` | `{challengeId,signature,refreshToken}`; challenge action is `refresh` |
| `GET /me` | Current account and refreshed certificate |
| `PUT /profile` | `{name,avatar}` → account and refreshed certificate |
| `GET /avatars` | Current account's unlocked preset IDs and achievement progress |
| `PUT /profile/avatar-preset` | `{presetId}` → account and refreshed certificate |
| `GET /devices` | Current account's active devices |
| `DELETE /devices/:deviceId` | Revokes that device's sessions and mailbox presence |
| `POST /password` | `{password,newPassword}` → replacement session; revokes other sessions |
| `POST /recovery-code` | `{password}` → new recovery code; invalidates previous one |
| `POST /logout` | `{}` → revokes this session and mailbox presence |

Session response: `{account:{id,name,avatar},certificate,accessToken,
refreshToken,accessExpiresAt,refreshExpiresAt,recoveryCode?}`. Avatars are native
PNG thumbnails up to 256×256 and 512 KiB. Their actual bytes' SHA-256 is signed;
non-image metadata, invalid CRCs and trailing payload are rejected.

### Avatar collection and earned presets

`GET /avatars` requires the ordinary native bearer session and returns:

```json
{"schemaVersion":1,"collection":"mouse-home-avatars-v1","unlockedPresetIds":["mouse-m01-erik"],"achievements":[{"id":"two-devices","unlocked":false,"progress":1,"target":2}]}
```

The example abbreviates the ID list. A new account receives all 28 common
presets. `mouse-m10-lev` and `mouse-f08-taya` are earned when two distinct,
nonrevoked device identities have been authenticated to the same account. This
checks registered cryptographic device keys, not physical-device attestation.
Repeated login with one key, unsuccessful login and another account's devices
do not count. `progress` is the current active-device count capped at two.

The server commits the `two-devices` achievement in the successful device
binding transaction. Once earned, it remains in SQLite after device revocation,
logout, recovery and service restart. The additive `avatar_achievements` table
also backfills existing accounts that currently have two nonrevoked devices;
it does not guess historical eligibility from already revoked devices.

The selection endpoint accepts only `{presetId}`. It resolves canonical bundled
bytes, checks the authenticated account's earned grant, and returns the normal
`{account:{id,name,avatar},certificate}` response. V2 certificate claims remain
unchanged: clients identify an official selected preset by its signed avatar
hash and their own canonical catalog. There is no client-controlled balance,
currency, achievement, recipient account or unlock flag.

Legacy PNG registration and profile updates use the same protected-hash check,
so posting the canonical rare PNG does not bypass eligibility. Other photo
uploads remain supported; visually similar or re-encoded images do not acquire
official preset status. Existing saved photos are not removed or rewritten by
this migration. Unknown IDs return `AVATAR_PRESET_INVALID` (400); an unearned
rare preset returns `AVATAR_LOCKED` (403). A missing or invalid catalog returns
`AVATAR_CATALOG_UNAVAILABLE` (503) for catalog/selection and new non-null image
writes, preserving the previous profile. Existing account authentication and
stored images remain available. No startup fallback silently disables the
protected-hash check.

A repeated registration with a fresh challenge, the same `registrationId`,
device key, profile and password returns **the same account** and rotates its
session/recovery code. No plaintext response or recovery-code cache exists. A
simultaneous in-flight duplicate may return `REGISTRATION_RETRY` (409); retry
with a fresh challenge and unchanged registration ID and credentials.

Passwords use NFC Unicode, 15–128 code points, a small obvious-password
blocklist and async scrypt N=32768, r=8, p=3. There is one active hash and at most
eight queued hashes per process, plus IP/account attempt limits. Access tokens
last ten minutes. Refresh tokens last thirty days from the original login;
rotation does not extend that family deadline. Refresh proof is bound to the
device. Both tokens rotate, hashes alone are stored, and replay of an old refresh
token with the matching device proof revokes that family. A lost refresh
response can require password login again; it does not delete workspace data.

Recovery codes are 256-bit random, one-use and rotated after use. There is no
weak secret question and no claim of email recovery without a configured,
verified mail transport. Native code stores an unacknowledged recovery code
only inside OS/Keychain-protected session data, erases it on acknowledgement,
and clears local login material on logout even when the network is unavailable.

V2 certificates bind account ID, Ed25519 and X25519 device keys, name and avatar
hash. They last 24 hours; the shared verifier still accepts the older v1 format.
Server session/device revocation is immediate for online account endpoints.
An already issued offline-verifiable certificate remains valid until its expiry;
it is not a claim of human identity or an online revocation check.

## Lightweight settings only

`GET /sync/revision` returns only `{revision,updatedAt}` from a narrow SQL query.
The native client polls this tiny response and downloads `GET /sync` only when
the revision changed or the local cache is absent. An unchanged poll does not
rewrite the local workspace. `GET /sync` returns
`{revision,state:null|object,updatedAt}`. `PUT /sync` accepts
`{revision,state}` and uses compare-and-swap in one transaction. A stale revision
returns 409 with `{error:'SYNC_CONFLICT',revision,state,updatedAt}` for the native
three-way merge; it never silently overwrites another device's settings.

Native synchronization captures the account before flushing local state, pins
every request to that account and cancels only its own requests when paused.
Applying a cloud update merges into a fresh atomic local Store mutation, keeping
downloads/history and edits made while the HTTP request was in flight. A first
offline account configuration uses an empty logical baseline so its later
bookmarks/layout edits survive another device's initial cloud state; a pristine
new login still receives the existing cloud settings.

The shared closed schema allows layouts/desktops, tab/bookmark URLs, theme,
appearance, language and selected simple settings. It rejects unknown fields,
local file/data URLs, embedded URL credentials and known auth-token parameters.
Per-account state is at most 2 MiB, 18 desktop definitions, 1000 tabs and 10000
bookmarks. Storage capacity does not grant paid desktop entitlement. Files,
captures, screenshots, page text, cookies, download payloads, history and site
password stores are not accepted. Metadata is stored in the private SQLite
database and protected in transit by TLS; it is **not** an end-to-end encrypted
cloud backup.

## Flash address book

- `PUT /flash/presence {}`: legacy files-only 90-second presence. New native
  clients send `{capabilities:['files','screen']}` (or either one), with a
  heartbeat every 30 seconds while those incoming surfaces actually listen.
  Returns expiry and fresh certificate; an empty, duplicate or unknown
  capability is rejected.
- `GET /flash/devices/:accountId`: `{account:null|{id,name,avatar},devices:[...]}`.
  Each live device has `deviceId,name,certificate,expiresAt,capabilities`. The avatar is sent
  once per account, not duplicated for every device. Match its hash to the cert.
- `POST /flash/invitations`: `{recipientAccountId,recipientDeviceId,envelope}`,
  with strict `{v:1,ephemeralKey,nonce,ciphertext}` encrypted envelope ≤16 KiB.
  Sender identity is derived from the authenticated session, not request input.
- `GET /flash/invitations`: atomically consumes up to ten invitations for the
  current account/device. Returns `{invitations:[{invitationId,fromAccountId,
  fromDeviceId,envelope,expiresAt}]}`. Poll at most once every three seconds.

Invitations expire after five minutes, maximum ten queued per device and 512
per process; presence is capped at 2048 devices. Restart clears only temporary
presence/challenges/invitations. Direct payload transfer is independent of this
service once its handshake finishes. If a consumed invitation response is lost,
the sender may send a new invitation; there is no persistent file mailbox.

## Shared ID requests for Flash and Port

`GET /v1/accounts/info` advertises
`connectionRequests:{version:1,purposes:['files','screen']}`. All the following
paths share the `/v1/accounts` prefix and require the existing authenticated,
device-bound account session. Legacy invitation routes remain supported, but
their send route enforces the same account-wide code-only restriction.

- `POST /connections/requests`: `{requestId,recipientAccountId,
  recipientDeviceId,purpose,envelope}`. `requestId` is a fresh canonical
  32-byte base64url token; `purpose` is `files` or `screen`. The target must
  currently advertise that capability. The opaque sealed envelope uses the
  existing strict X25519/AES envelope format, at most16KiB. Native clients bind
  the request ID, purpose, intent, both participants and expiry into the signed
  encrypted payload. The backend does not interpret or trust its contents.
- `GET /connections/requests`: `{incoming,outgoing,policy,serverTime}`.
  Pending inbox entries are non-consuming and repeat until a decision,
  cancellation or expiry. This prevents a lost HTTP response from swallowing
  an invitation. At most10 pending incoming and32 outgoing entries are
  returned for the exact authenticated device; pending outgoing entries sort
  before completed entries. Native providers coalesce these reads for about
  two seconds across their surfaces. The server allows at most90 reads per
  minute/device for the combined Port, Flash and foreground incoming indicator.
- `GET /connections/requests/:requestId`: one participant-scoped status.
- `POST /connections/requests/:requestId/decision`:
  `{decision:'accept'|'decline',responseEnvelope?}`. Only the exact recipient
  account/device may decide. An optional opaque sealed reply is allowed only
  with acceptance; this lets an incoming request to receive files be answered
  with a freshly prepared invitation. Repeating the same decision and reply
  bytes is idempotent; changing either conflicts. Clicking Accept starts the
  client handshake, and does not replace mutual SAS confirmation.
- `POST /connections/requests/:requestId/cancel {}`: only the exact sender
  may cancel a pending/accepted request. Cancellation never counts as refusal.
- `GET /connections/policy`: `{policy,serverTime}` for the authenticated
  account, shared by all its devices and both purposes.

Create, single status, decision and cancel return
`{request,policy,serverTime}`. A request contains `requestId,purpose,status,
fromAccountId,fromDeviceId,recipientAccountId,recipientDeviceId,createdAt,
expiresAt,updatedAt`. Status is `pending`, `accepted`, `declined`, `cancelled`
or `expired`. Only the exact recipient receives `envelope`, and only while
pending. Only the exact sender receives `responseEnvelope`, and only after
acceptance while the request is unexpired. Another device on the same account
cannot read these device-sealed messages. Display identities must still be
checked against the signed certificate inside the encrypted payload.

`policy` is `{codeOnlyUntil,declinedTargetCount}`; a clear deadline is0. One
explicit refusal records one target **account** ID. Repeated refusals from
that ID, including its other devices, do not advance the chain. A refusal from
a different ID before an acceptance starts a fixed24-hour code-only period.
Acceptance resets an unblocked chain. An acceptance/replayed decision on an
older request cannot shorten or extend an already active24-hour deadline.
Expiry, offline discovery, cancellation, logout and revocation never count as
refusal. At the deadline the chain resets. The policy lives in SQLite and
survives service restarts, logout, token refresh, password changes and switching
devices. Requests are rejected with HTTP429
`{error:'ID_REQUESTS_CODE_ONLY',policy,serverTime}` and an accurate `Retry-After`.
The independent invitation-code broker remains available; clients cannot
clear a ban by claiming that a code session succeeded.

Requests and opaque envelopes expire after five minutes. Expired pending
entries become `expired`; all original/reply envelopes are erased on expiry,
decision/cancellation as applicable, or account/device addressing invalidation.
Recent-peer suggestions are native verified-contact records, not stored
invitation capabilities or permission to accept automatically. Reconnecting
performs fresh discovery, encryption and mutual confirmation.

At most512 requests may be pending service-wide and10 per sending account or
receiving device. Duplicate pending requests from one account to the same
device/purpose are rejected. Idempotent retries do not enqueue again or consume
another send slot. Terminal metadata is retained up to24hours, with8192 total
records; under capacity pressure only expired metadata can be removed. Active
requests are never evicted. There is no per-day quota for successful exchanges;
the shared legacy operational admission limits still protect the service.
These tables are additive to schema1, so the previous service binary can still
open the database during deployment rollback without deleting the new policy.

The service bundle declares `features.connectionRequests=1` and includes the
new module. Installation compares the running loopback public descriptor with
the initialized registry/issuer/feature descriptor. A public read-only probe
can require the new protocol with `--require-connections` without creating an
account, changing a policy or sending a request.

## Limits and verification

SQLite uses WAL, FULL synchronous commits, prepared statements, foreign keys,
short transactions and a **4 GiB main database page cap**. WAL/SHM are additional
bounded operational overhead, not user quota. Account capacity returns an error;
existing data is never deleted to make room. HTTP has 32 active requests held
through response completion, 128 connections, a shared 8 MiB body budget, route
body caps and deadlines. Authentication has independent bounded queues and rate
limits. These application limits complement process/cgroup/proxy limits on the
shared host; they do not promise hardware isolation or an arbitrary traffic SLA.

Run:

```sh
node --test services/mouse-identity/test/*.test.cjs desktop/mouse-account-client.test.cjs
node --test tools/test-mouse-account-registry.cjs
```

Tests use actual SQLite, real HTTP and Ed25519/X25519 cryptography. Native account
tests inject an explicit test protector/Keychain rather than claiming macOS
Keychain/Touch ID or two physical Macs were exercised.
