# Selective Windows65 bootstrap handoff

This is an inactive preservation and selective integration packet. It is **not a
runnable integrated source, an accepted source, an installed/native acceptance,
or permission to publish**. Source, native and publication acceptance remain
false; readiness remains `NOT_READY`.

## Exact origins and concurrent reuse

The four full code/test/workflow files are copied byte-for-byte from
`779594141096fdf1bb4bb0eb25a88c1df71c2fe1` (tree
`c59544aaa3a34f6e5d24e63a413d9834fa0fa683`), whose sole parent is
`d2e90a439194ac4b3c171733987dfa965e6c92e3`:

| Path | Bytes | SHA-256 |
| --- | ---: | --- |
| `desktop/mouse/extensions.js` | 13231 | `ba243f8c5c777b5a7a65ec737fcbd808612d434f98b586766d842ea30044e88c` |
| `desktop/mouse/index.html` | 28606 | `6c130432357dbdb987b3a63b707ab2dcea2b69042b446431dc79ad628dad2da8` |
| `desktop/mouse-extensions-ui.test.cjs` | 32625 | `d32ba099945ac0afee92436826c048805194c26b6442e10d372485a18b02adfd` |
| `.github/workflows/mouse-windows-ui65.yml` | 16945 | `2bcfbe0fc0fc1d925da6a3f8231ac07dc1ab50668e95de474508b505e9fe536b` |

The three UI files also match concurrent frozen code
`9601ac15b3fd2c1758f91d0c4c0e1a7d695f8e5a` in every byte and Git blob. Its
evidence child is `24a692f3935d503c1459402affdcd14ec3661b4d`; the following
combined evidence checkpoint is `590ffcef4426a73d904ca66beedc3ec12a19218f`.
These histories remain distinct. Reuse the already identical three UI files
when adopting into that continuation; do not apply the same bootstrap change
twice. The root-managed workflow addition selects the existing
`mouse-extensions.test.cjs` beside the extensions UI test in the mandatory Node
command. Its narrow source-relative change is retained in `candidate.patch`.

All 58 evidence additions, totaling 2,392,441 bytes, are copied without editing
from `74f447e0b267cf6a43bb2b0dc143c0964007f249` (tree
`bde5da8a3d2038b84f756203a83895c709f3fd39`, sole parent `77959414`). Their
original `final-manifest.json`, reviews, execution inputs, stdout/stderr,
upstream Mac records, and preparation failures remain separate and unchanged.
This `REMOTE-HANDOFF.md` is the only derived added document in this transport.

## How to use this packet

The transport parent is inactive preparation commit
`9cb735f17da595ba743a1d0fd6bdb1782f4e2a5d`, tree
`9429a7fca478e80166ede11e39337bb2b52d6398`, on
`mouse/prepare65-windows-integration`. Its four preimages are older than the
actual implementation base `d2e90a43`. Consequently, the four full-file
replacements in this preservation tree include already-existing source work
from that newer base; they are not the minimal bootstrap diff against this
inactive parent. Do not replace the canonical integration tree with this one.

The canonical source owner should reuse the exact current UI bytes and merge
only the required reviewed source-relative changes, preserving Windows UI,
backend/native Google controls and all other later work. The original correct
`candidate.patch` is the four-path diff from `d2e90a43` to `77959414`. The
historical `candidate-inspector-path-attempt1.patch` is an erroneous inspector
artifact preserved for provenance and **must not be applied**.

No broader backend, CRX, native producer/reader, package or source-list files are
included in this transport. Existing parent paths and modes outside the four
listed targets are preserved. The separate runtime, swipe/drawer, common614
fixture, plugin/default-translation, genuine accepted Mac ancestry and native
and public release requirements remain responsibilities of the canonical
integration and release owners; this packet does not establish their adoption
or success.

## Original validation and remaining limits

The original selected execution in `execution-attempt1.json` ran exactly two
new bootstrap controls once with Node v24.22.3 on Linux: 2 PASS, 0 FAIL, 0
skipped; Node duration 106.987088 ms. Its complete 3729-file before/after input
inventories are byte-identical. No tests were run to prepare this transport.
These controls are not the hosted Node22 gate, renderer execution, installed
Windows/native acceptance, whole-source acceptance, or publication acceptance.

The upstream Mac before/after failures and passes and both author preparation
mistakes remain original historical records, not new executions. The original
independent final peer is `final-peer.json`; its scoped approval concerns only
the frozen four-path implementation and the selected original evidence.

The changed Windows65 workflow retains its explicit source-branch push filter
`mouse/windows65-session-continuity`. This packet neither activates that ref
nor dispatches a workflow, modifies readiness pins, or publishes a release.
