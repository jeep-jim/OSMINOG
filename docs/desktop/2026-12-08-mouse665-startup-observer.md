# Mouse65: bounded observation of a failed signed upgrade

This CI-only helper is diagnostic. It does not fix or accept the signed64→65
startup failure. Source14's original sample establishes a main-thread wait in
`SecItemCopyMatching` / `SecKeychainItemCopyContent` / SecurityServer `decrypt`;
the original artifact does not establish a visible permission prompt or its ACL
cause. The original failure remains unchanged.

Original evidence: Source14 `0852c806a29cb039fbd018058efd0ae15647c0e5`,
[run48002259008/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48002259008),
`upgrades/account64/account-upgrade65-signed-read-startup.sample.txt`, SHA256
`766f66baee6a2a77e0494d5941fc06d128fe1841a94ee3337229568825a492b7`.

`tools/mouse665-account-upgrade.py` compiles
`tools/mouse665-startup-observer.swift` once into the scenario's private
`RUNNER_TEMP` directory, before launching either installed package. Its bounded
self-test runs there too. Preparation errors are recorded in
`startupObserverPreparation` and do not become a new startup acceptance gate.

The Node driver's existing 20-second shell wait stays unchanged. Only an actual
successor attach failure invokes the helper, before existing process sampling
and cleanup. The result is embedded in
`account-upgrade65.json.startupDiagnostic.systemPrompt`. A normal successful
startup never invokes it and does not require Accessibility permission.

The helper checks the exact owned child PID, parent, kernel executable path,
effective/real UID and process birth time. It permits system UI reads only from
the exact SecurityAgent or UserNotificationCenter bundle/executable with the
same UID and a successful Apple dynamic code requirement. It collects bounded
WindowServer geometry and, only when already trusted, AX window/static-text/
button labels. It never reads text-field/secure-field values or performs AX
actions. Unrelated system-window text is redacted. A reference to Mouse's name
is explicitly not proof of the requester PID.

Only Keychain **selection** metadata is read last: default/search names and
path hashes from `SecKeychainCopyDefault`, `SecKeychainCopySearchList` and
`SecKeychainGetPath`. No item, secret, ACL, permission, focus or encryption state
is changed. No screenshot or global observer is created.

The live read budget is three seconds, with an alarm affecting only the helper;
the driver also has a five-second process timeout. Complete bounded snapshots
are emitted before AX and before the SecurityServer metadata calls. If the
helper expires, its last complete snapshot is retained and marked incomplete.
An observation error never replaces the original installed-startup exception.

Local validation: 16 Node cases and 27 Python cases passed, including foreign
owner/target, untrusted AX, stale binary/source, expiry with a partial final
line, private-error exclusion and preparation failure. Swift has 33 portable
policy checks executed by the precompiled helper in CI. This Linux workspace
has no Swift/macOS SDK: actual Mac compilation, AX trust, system-owner paths
and visible-prompt observation remain **pending**. Source bytes, including the
new Swift file, are bound by the existing independent upgrade reader.

Primary API references:

- [Apple libproc declarations](https://github.com/apple-oss-distributions/xnu/blob/main/libsyscall/wrappers/libproc/libproc.h)
- [Apple process information structure](https://github.com/apple/darwin-xnu/blob/main/bsd/sys/proc_info.h)
- [Apple code identity lookup](https://developer.apple.com/documentation/security/seccodecopyguestwithattributes(_:_:_:_:))
- [Apple dynamic code validation](https://developer.apple.com/documentation/security/seccodecheckvalidity(_:_:_:))
- [Apple AX timeout](https://developer.apple.com/documentation/applicationservices/1459345-axuielementsetmessagingtimeout)
- [Apple Keychain selection APIs](https://developer.apple.com/documentation/security/keychains)
