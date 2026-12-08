# Windows65 Source2 local verification

This record covers the candidate changes after local base
`c559c8a12870801652be307e06ae60392c96e02f`. `validation.json` records exact
runtime inputs and raw log identities. These are portable tests and process
boundary simulations; installed Windows execution is still required.

## Required migration gate

The independent published56 signed-account and v1-vault migration is ported
from `ca4053854d4083a3b7dfab40275f342a88cb995e`. Its CJS driver is byte-identical
to that commit and to the reviewed nested registration fix
`f06489dd555879a661cae4eb73d73f49d4b9487e`: Git blob
`a0c8b7f465f7df233b9f04011cc605e52439d1ac`.

The coordinator uses the existing Windows65 `owner-native` APIs instead of the
foreign foundation's absent `owner-run` module. The existing guard checks the
exact executable and current user SID, retains kernel handles and rechecks
creation identity. A live pre-entry relaunch child or remaining helper prevents
PASS. Cleanup cannot convert an otherwise incomplete run into success.

The native graph includes `account-upgrade`; its output is
`upgrades/account56/account-upgrade-acceptance.json`. The native summary binds
the independently parsed `accountUpgrade` and
`actualSignedIn56UpgradeVerified=true`. The candidate must also bind the exact
`accountUpgradeProof` path, size and SHA. This is independent of both the
existing published56 profile/Update-button gate and the candidate65 owner gate.
The migration retains 17 JSON files and 8 logs, including four actual
entry/observed/termination chains. Its installed execution uses isolated owned
profiles, real published56 bytes, and explicit CDP input; it makes no physical
device claim.

## Source1 fixes and reviewed derivatives

- The public probe and its test are exact bytes from `e6366717`, 6,621 and
  3,616 bytes. The workflow requires persistent device sessions as well as the
  pinned issuer, avatars and connection protocol. Both infra files are included
  in the exact source fingerprint closure.
- The actual settings entry admits 6.0.65 while preserving historical defaults
  and invalid-version refusals. A test executes that literal entry statement;
  the original rejection is retained in the Source1 failure evidence.
- Input candidate `c354f1b1dd2660fe567b477be52e5374e2f8ede6` and paint candidate
  `9e706d033749f49cb372d9c0efe482ba05c05179` are applied narrowly. All seven
  preimages and results matched the archived before/candidate files exactly.
  `reviewed-deltas.json` lists their full hashes. No whole foreign foundation
  or historical64 reader was substituted.
- Preparation commit `3a309c15bce642e8bb6ee45dd378a294cc421c99`, whose sole parent
  is Source1, supplies eight additional shared retained helper routes and one
  mandatory regression. The seven input/paint files already matched; all nine
  additional preimages and resulting files matched the immutable parent and
  preparation commit exactly. `retained-deltas.json` binds those bytes. The
  current65 branch selects the strict search, room, menu, preview, Notebook,
  default chrome and Update contracts while retaining older platform routes.

## Executed checks

- The full `test_mouse665_windows*.py` set passed 182/182 after the signed56,
  settings and public dependency changes, before the two archived patches.
- After those patches, the new input suite passed 6/6 and the affected native
  contracts suite passed 20/20. The input test executes the actual validator
  against unchanged Source35 observations and explicitly refuses 31 mutations.
- The focused signed56 suite passed 21/21. Running two new coordinator checks
  against the exact old foreign driver reproduced two expected failures; this
  negative control is archived separately and is not a native failure report.
- The settings/renderer refusal suite passed 8/8; the public capability suite
  passed 3/3. The CJS files passed syntax checks. Code diff whitespace checks
  passed; original raw logs are preserved without normalization.
- After integrating the nine retained files, the new dispatch test passed its
  eight groups, 17 exact old-source counterexamples and 105 negative cases.
  The full mandatory 43-file Node command then completed 688 tests: 686 passed,
  2 Linux platform skips, 0 failed. `node-final-command.json` records the exact
  command and the initial extraction error which happened before any test
  child started; `node-final.log` is the successful actual output.

Node was 24.22.3 and Python 3.12.16 locally. Source CI uses its declared pinned
runtime and must execute the real renderer, primary Windows and modern Windows
gates. Mac publication remains a prerequisite for Windows publication.

Newer account-workspace/start-screen/capture product parity commits from the
parallel Mac work remain a required follow-up before final Windows acceptance;
this diagnostic source does not claim to include unreviewed Mac helper changes.
