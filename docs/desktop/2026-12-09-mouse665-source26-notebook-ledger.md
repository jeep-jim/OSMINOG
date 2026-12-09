# Mac65 Source26: native notebook evidence

Parent: `dcc61b5cb03e9c9cb141c1dfc54f7eba0e40a4c5`.
[Source25 run 48203310803/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48203310803)
passed its public and complete portable jobs. The installed Mac compiled and
packaged the new native Control+A adapter, then passed architecture, signature,
Flash transfer, avatar and UI/profile restart checks.

## Actual notebook result

The original notebook failure archive is artifact `16238621013`, 23,937,716
bytes, SHA256 `552e74ebe04e6907657bc3453dce0b7f7d12b8fa1c2c67a31e3c8bdb1633bdd4`.
Its native menu, capture preservation, controls and capture receipts all report
success. Both the screenshot button and Control+A captured the open native menu.
The notebook write and restart/read processes also exited successfully.

The independent notebook verifier then rejected `notebook-write.json` with
`Mac62 native: bounded JSON required`. The file is a regular file of 49,689,754
bytes; the reader's existing maximum is 33,554,432 bytes (32 MiB).

The producer uses indented JSON for the accumulated native observations.
Serializing the exact same parsed report with compact `JSON.stringify` and its
existing final newline produces 22,203,647 bytes. It preserves every property,
array entry, value and observation. The original archive remains unchanged.

## Correction and verification boundary

Source26 retains the newline and all diagnostics while compacting whitespace.
Replaying the original ledger exposed a second verifier mismatch: the installed
scenario records six Select All/paste pairs, while its retained reader expects
four. The extra two pairs come from the existing button and shortcut captures
of address suggestions, through the same native paste helper.

The version65 reader now requires those exact two additional pairs after the
four notebook edits. Their selector, query hash and byte count bind to the
same-process capture preservation proof, its exact button/shortcut order and
actually focused suggestion rows. Every native event, owner, trusted-input,
selection and content check remains required. Older-version input expectations
remain unchanged. The reader's size limit, native scenarios, deadlines and
product implementation are unchanged.

The 16 native entrypoint tests pass, including wrong ownership, missing/extra
actions, reordered pairs, mismatched queries and untrusted input refusals. An
exploratory replay passed 48 existing core statements and the complete capture,
controls and preservation readers against the retained raw observations. It
still rejects the original failed summary and post-failure files that were
never created. No acceptance flags or source hashes were rewritten.

The lossless serialization and independent reader replay are diagnostic checks
against retained Source25 evidence. They do not turn Source25 into a successful
source run or authorize publication. Source26 still requires one complete fresh
native run and exact same-attempt artifacts before a publication pin can be made.

The same source also corrects the [native momentum fixture](2026-12-09-mouse665-source26-momentum.md).
