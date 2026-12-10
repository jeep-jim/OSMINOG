# Mouse65 Windows Source24 — current directory-owner evidence

## Original executions remain failed

Windows22 `a02f7e36fc38bdeda8e131a7b5a82bd7eddb4fa5`, [run48448097130/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48448097130), and Windows23 `48ef772b4ae4e81c5257749b6c7897f621aca78f`, [run48449977363/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48449977363), both ended with whole **FAILURE**. Public and renderer jobs succeeded; the primary installed step11 failed and modern Windows was skipped.

The completed original logs both contain `MOUSE_645_ACCOUNT_ACCEPTANCE_FAIL: Mouse665 account: durable account directory owner is missing`. Both have earlier installed-core, independent643 polish and644 sync acceptance markers. This new failure does not undo those actual milestones or establish whole-source acceptance.

Original22 job148822679658 full log is Git blob `8a299bdd4a1bacb629ff736f96058305b47eb4e8`; original23 job148828820622 full log is `c99612f8dd4388ed9362209ac4becf7b14555aca`. Their complete terminal run/attempt/jobs/artifacts API bodies are retained in blob `554c5b7be7022bf4643419b9fdea1e513dbabe82` in `jeep-jim/OSMINOG`.

Original22 native artifact16357552340 was downloaded once:146,581,529 bytes, SHA256 `5201c86e7c735c7def3221eaace7d3180b2a09c31ffed5641405747d5462fde6`. Exact size/hash, safe inventory and all1,166 member CRCs passed. Only the92 account members (4,282,346 uncompressed bytes) were extracted for this diagnosis. No original23 archive was downloaded.

## Cause and scoped reader correction

The first refused original report, `mouse65-native/retained/mouse-645-account-01.json`, is completed without an error. Its actual live `userData` equals `profileBase`; selector schema is5, accountId2, isolated guest flagtrue, generationnull, selectedStorage`base`, and the sole binding is account2→`base`. All12 noninitial stage selectors use schema5. The old current65 reader requires schema4 before inspecting the valid owner, so its message does not demonstrate a missing directory.

Production `MouseProfileContext._record()` writes schema5 and an explicit `selectedStorage`; `activate()` claims the already-open directory. Source24 changes only the current Windows65 evidence reader and its existing regression file. It requires schema5, joins the selected storage to the observed normalized directory, then requires that exact storage to belong to the expected account. Another historical directory for the same account cannot substitute for that selection. The permitted storage forms, account IDs and unique storage ownership checks remain. Isolated guest stages require schema5 and a null selection; initial unisolated stages0/7 retain their prior behavior.

The existing stage-specific generation, exact profile/session/native identities, unchanged live pages, restart/process evidence, signed account, vault, sync, screenshot and cleanup predicates remain. Historical readers, product profile files, native input, workflows and acceptance budgets are unchanged. No production selector or user directory is rewritten by this correction.

## Actual local verification

Node24.22.3 executed the existing `desktop/mouse-665-windows-account-acceptance.test.cjs`: **12/12 PASS**. The added groups execute the actual `MouseProfileContext` activation, fresh-guest logout and reopen. They include multiple historical bindings with an explicit non-last selection, Windows paths, and25 malformed account/guest cases covering old schema, missing/wrong selection, foreign owner, missing/duplicate binding, invalid storage, traversal, an inconsistent isolation marker and stale generation.

The immutable Windows23 reader replayed unchanged original22 evidence and failed at the original schema4 condition after13 reads. The updated full `verify()` replay read79 original members and passed all14 stages,9 installed processes,2 logical devices and all9 retained account checks. This is offline re-verification of original bytes. The original Windows22/23 executions remain failed, and this result does not stand in for a fresh installed run.

## Genuine integration and next gate

Windows24 is prepared with ordered parents Windows23 `48ef772b4ae4e81c5257749b6c7897f621aca78f` and actual Mac49 `a2ad1a85c0f88794b55380ee954dfb46ddbd0f29`. Its six incoming Mac49 files carry the diagnostic `passwordField` correction and the scoped Connections foreground fixture, with their existing regressions and documents. All Windows23 adaptations are retained.

Root creates and verifies the actual merge commit/ref. The fresh complete Windows source still requires all four jobs, including both native runners, to succeed. Publication remains dependent on the actual final Mac publication and the existing frozen review/publisher chain.
