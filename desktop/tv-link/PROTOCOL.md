# Mouse TV Port protocol 1

Status: implementation contract for Mouse Android 6.0.59 and Mouse TV 1.0.1.
The desktop application has no Port or TV controller under the owner's 2026-12-04 decision.
This protocol controls only Mouse TV. It never grants OS/Accessibility/ADB access.

## Transport and pairing

TCP, each message a four-byte unsigned big-endian byte length followed by exactly
that many UTF-8 JSON bytes. Length is 1..65536. JSON rejects duplicate fields,
trailing input, invalid UTF-8, noncanonical base64url, unsafe integers and depth >16.
No credentials, full pairing URI or page URLs are logged. One active controller.

NSD service `_mousetv._tcp.`; TXT `v=1`, `id=<stable TV device ID>` and
`name=Mouse TV`. NSD contains no pairing secret or pair ID. The endpoint may change
on restart/network changes: remembered clients resolve the stable device ID and
replace only host/port, then prove possession of the remembered pairing secret.

QR/manual pairing URI:

`mouse-tv://pair?v=1&host=<private IPv4>&port=<1..65535>&id=<32 lowercase hex>&key=<43 base64url chars>`

The pair ID is 128 random bits, key is 256 random bits. The pending QR expires after
five minutes, is invalidated when closed/replaced, and becomes persistent only
after a visible local TV approval. Existing approved peers reconnect without a new
prompt. A remembered pair can be removed on TV. Disconnect preserves pairing and
playback; revoke removes the current pair and disconnects, preserving playback.

Client sends plaintext `{"v":1,"type":"hello","pairId":"...","nonce":"..."}`.
Server sends plaintext `{"v":1,"type":"hello","nonce":"..."}`.
Both nonces are 32 fresh random bytes, canonical unpadded base64url.
Unrecognized or expired pair ID closes the socket without exposing another secret.

Context = UTF-8 `mouse-tv-port-v1`.
Salt = SHA256(context || 0x00 || UTF8(pairId) || 0x00 || clientNonce || serverNonce).
Key material = HKDF-SHA256(IKM=pairKey, salt=salt,
info=UTF8(`mouse-tv-port-v1:keys`), length=64).
First 32 bytes are c2s AES-256-GCM key; last 32 are s2c key.
The QR secret itself is NEVER transmitted on TCP.

Encrypted envelope is exactly `{"v":1,"seq":1,"data":"..."}`.
Each direction starts at sequence 1 and accepts only its exact successor.
`data` is ciphertext followed by the 16-byte GCM tag, unpadded base64url.
IV = four ASCII bytes `MTV1` (c2s) or `MTV2` (s2c), then uint64BE(sequence).
AAD = UTF8(`mouse-tv-port-v1:<pairId>:c2s:<seq>`) or the corresponding `s2c` string.
The encrypted plaintext is strict JSON, at most 45000 bytes.

Client's first encrypted payload: `{"type":"auth","label":"Mouse Android"}`.
Label is 1..128 UTF-8 bytes without control characters; displayed as text only.
For new pairs server sends `{"type":"pairing","device":{"id":"...","name":"Mouse TV"}}`.
Only a physical/local TV UI action approves. No remote command is accepted before
approval. Rejection sends `{"type":"error","code":"pairing-rejected"}` then closes.
Approval/reconnect sends:

`{"type":"ready","device":{"id":"...","name":"Mouse TV"},"capabilities":["openUrl","loadMedia","key","pointer","media","state","revoke"],"state":{...}}`

## Authorized commands

All commands use `{"type":"command","id":"<32 lowercase hex>","action":"...",...}`.
Allowed fields for each action are exact, no arbitrary JS/intent/keycodes:

- `openUrl`: `url` (HTTP(S), <=8192 UTF-8 bytes), `fullscreen` (boolean).
- `loadMedia`: `url` (direct HTTP(S) media URL), `mime` (optional MIME, <=128),
  `title` (optional plain title, <=256). TV owns fetching/playing. A webpage URL is
  never guessed/extracted into media. Empty/unsupported MIME does not promise codec/DRM support.
- `key`: `key` in `up,down,left,right,ok,back,home`. One atomic down/up on TV.
  Home targets Mouse TV home, not Android OS. Back on Mouse TV home does not exit.
- `pointer`: `operation` in `show,move,click,scroll`. `show` and `click` have no
  additional fields. `move` has signed integer `dx,dy` in [-1024,1024], with 1000
  equal to the current TV window width/height. `scroll` has signed integer `dx,dy`
  in [-20,20], in wheel steps; positive y scrolls down. Only the Mouse TV window
  receives events, with native hit testing. Local pairing/approval/revocation
  dialogs refuse pointer commands. One cursor appears on authorized connection.
  The receiver advertises capability `pointer`; older receivers must not receive
  these commands. Signed values are allowed in JSON for deltas only; sequence,
  timing, identity and other nonnegative protocol validation remains unchanged.
- `media`: `operation` in `play,pause,toggle`. Success follows observed player state;
  an inaccessible/missing player returns an error.
- `state`: no extra fields.

Response: `{"type":"result","id":"...","status":"accepted|executed|error","state":{...}}`;
errors additionally include `code`. `accepted` means navigation/loading was queued,
not that the film plays. Duplicate IDs return the cached result without executing
the command again. IDs are remembered for the current connection (bounded 256).

State event: `{"type":"state","state":{...}}` after actual UI/player changes.
State fields: `view` (`home|page|media`), `status`
(`idle|loading|opened|playing|paused|ended|error`), `url`, `title`, `fullscreen`,
`positionMs`, `durationMs`. Times are nonnegative integer milliseconds, 0 if unknown.
Client must not label an `opened` page as playing. State/URL is sent only to the
authorized controller. At most one state poll in flight.

`{"type":"ping"}` -> `{"type":"pong"}`.
`{"type":"disconnect"}` closes control only.
`{"type":"revoke"}` removes this pair and returns `{"type":"revoked"}`, then closes.

## Shared Java API

Package `black.mouse.tvlink`, pure Java17/Android26 compatible, no Android JSON dependency.
Source root `desktop/tv-link/src/main/java`.

- `TvEndpoint.parseQr(String)`, public final `host`, `port`, `pairId`, `key`
  (`key` is base64url), `toQr()`, `withAddress(String,int)`.
- `TvClient.connect(TvEndpoint,String,Listener)` static, blocking until approved/ready
  (run off UI thread); returns connected client. `Listener.onEvent(Map<String,Object>)`
  receives pairing/ready/state/error/disconnected on IO threads.
  Optional `Listener.onConnecting(TvClient)` exposes the cancellable socket owner
  before connect; `connect(...,BooleanSupplier cancelled)` additionally checks
  cancellation every 100ms and closes the socket, including pending pairing reads.
- `client.command(String id,String action,Map<String,Object> fields)` blocks up to
  10 seconds for the matching result. Call on IO executor. `client.state()` and
  `client.device()` return latest defensive copies. `client.close()` disconnects
  control without stopping video; `client.revoke()` explicitly forgets current pair.
- `Wire` supplies strict JSON, frame read/write, object helpers and canonical encoding.
- `SecureChannel` supplies deterministic directional cipher for JVM/Node vectors.
- `TvServer` owns bounded TCP sessions; Android adapter owns UI approval/storage/UI thread.

The transport listener belongs to active Mouse TV lifecycle; its close never calls
the browser/player stop path. Pairing timeout is five minutes, handshake read
timeout is ten seconds, pending approval timeout is bounded by the QR expiry.
The phone need not remain awake or keep a foreground service once a URL is accepted.
Touchpad and sensor input are foreground controls and stop when the phone locks.
This does not stop or pause the TV's independent player. This protocol does not
provide control of other TV apps; a separately paired Bluetooth HID mouse may do so.

Persistent TV pair keys are encrypted with a non-exportable AndroidKeyStore AES key.
No plaintext fallback exists. The TV supports at most eight remembered controllers
and one active connection. Store failure refuses authentication/persistence.
The PSK design does not claim forward secrecy if a remembered pairing key is later
compromised. Revoke deletes that peer's key; a new QR creates an independent key.

Verification: `python3 desktop/tv-link/test.py` compiles and tests real JCA/TCP and
fixed public cryptographic fixtures. `protocol-vectors.json` contains only explicitly
public deterministic test keys for independent Node interoperability tests.
