# Mouse65 Windows Source12 — icon work and actual Mac39 integration

Windows Source11 `a8fc5cdd99465eda6bb6fb0410c48ce500060b11`,
[48339248381/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48339248381),
remains FAILURE. Public readiness and renderer contracts passed; the primary
Windows job failed in retained637 desktop performance, and modern Windows was
skipped. Both published56 update paths and the complete retained631 workloads
at 20 and 50 pages passed. The later installed65 phases were not reached.

The actual retained637 medians, in milliseconds, were:

| Pages | Candidate65 | Published56 | Difference |
| --- | ---: | ---: | ---: |
| 20 | 74.6509 | 50.1571 | 24.4938 |
| 50 | 61.7134 | 67.0462 | -5.3328 |

The unchanged allowance is `1000 / 60` ms. The 20-page difference exceeded it
by `7.8271333333` ms. The previous closed-Nora change removed the obligatory
redundant restore/layout path, but did not establish a complete performance
pass. No timing threshold, reader, native wait or measurement boundary is
changed here. Original artifact `16305576406` is preserved: 66,343,830 bytes,
SHA256 `3a7bcff5f0a6e69b1aece85dd28e55ba318ffc41de65f335e064ebb17c1e9351`.

## Reviewed renderer changes

The icon decorator now drains only its own queued MutationObserver records
after a complete synchronous pass. This removes the additional full scan
caused by its own SVG writes. Later external microtasks, new controls,
fullscreen changes and unrelated metadata-triggered repair remain observed.
Other observers still receive the actual mutations.

Windows also prepares the detached pane template once with the existing icon
decorator and actual fullscreen helper. Future pane clones already contain
the final SVGs and reload class. The helper sets the fullscreen state before
cloning, so an unchanged initial live state keeps that SVG. Reload busy state,
button handlers, accessible labels and fullscreen transitions remain covered.
This template preparation is Windows-only; Mac39 contains the observer drain.

The three existing focused test files passed 60/60 for the observer change;
both new observer cases failed against the immutable Source11 runtime. The
existing icon test file then passed 5/5 with the template regression, which
failed against the reviewed pre-template runtime because the detached back
SVG was absent. Independent review checked the exact frozen patches and
original logs. No broad suite was repeated solely for the merge.

Two local Chromium runs of eight actual shell switches each measured the
additional template change over the drain-only version: median decorator
time 4.0 to 2.6 ms. Both retained two decorator passes per switch, four panes
and 2,078 DOM nodes, with no page errors. DOM/metadata matched after accounting
for the fixture's independent epoch UUIDs. This small Linux diagnostic does
not prove the Windows native one-frame budget; a new complete native run is
required.

## Genuine source integration

The final source commit uses these ordered real parents:

1. Windows11 `a8fc5cdd99465eda6bb6fb0410c48ce500060b11`.
2. Mac39 `d863e73d4283c0405a035240fe26744df7508080`, whose actual parent is
   Mac38 `f8421fa293bc580663d4acbb66696cbb66330975`.

[Mac39's record](2026-12-09-mouse665-source39-owner-clock.md) describes its
scoped owner report capacity, local favicon fixture and causal clock readers.
All six incoming Mac reader/fixture/test blobs and that record are preserved
exactly. All four reviewed Windows icon/runtime/test blobs are preserved
exactly from prepared tree `a0d258d0ccc86d52d6365e4ea49ae03f8b411c2f`.

The genuine three-way merge had one conflicting path,
`desktop/mouse-overlay-metadata.test.cjs`. Resolution keeps the reviewed
Windows blob `932fc9e972ae8f8bb6b7811c23d79ed328cfdcc9`, which already contains
the Darwin observer regression plus the existing Windows metadata and
two-platform cases. No duplicate helper or test group is appended. The
resolved tree before this Source12 document is
`6372adccffc6ff8588c18d801717a97e584d18dd`.

All four whole-source jobs must succeed. A separate diagnostic workflow was
not added; original source gates and budgets remain unchanged. Publication
still requires actual Mac65 release/site success followed by the independent
Windows publisher installation and public-byte/site checks. This preparation
does not mark a source, publisher pin or public release as accepted.
