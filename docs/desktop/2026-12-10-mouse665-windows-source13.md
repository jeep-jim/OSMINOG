# Mouse65 Windows Source13: read the current new-tab SVG icons

Source12 `4d86b4ffd93dd503b8d2bba33dea180ff0e7c1e3`, run
`48352264935/1`, native job `148488234121`, failed in retained638 at
`new-tab-complete-first-and-repeat-paints`, specifically `grid-light`.
The original failure PNG shows six visible globe icons. The four preceding
full-page receipts each report only the text `＋` as an icon. The historical
collector skips elements with neither text nor `img`; current start tiles
immediately render an inline SVG fallback. In the narrow grid, the Add tile
is outside the visible area, so the collector incorrectly reports no icons.
The original Source12 run remains FAILED; retained631 and retained637 passed.

This successor changes only the Windows65 retained638 collector and its
existing regression tests. It records current visible SVG graphics with
nonzero geometry and an actual fill or stroke. Empty, hidden, transparent,
zero-geometry, definition-only and unpainted SVGs cannot satisfy the icon
condition. Existing loaded-image and text-icon observations are preserved.
The historical638 helper, shared product, Mac code, icon assertion, native
input/ownership checks and independent OS/reference pixel checks are unchanged.

Validation: the existing Windows retained-palette Node file passes 14/14.
Its new fallback regression fails against immutable Source12 with `0 !== 1`.
A diagnostic Chromium replay uses the actual start constructor, icon loader
and all shipped styles in index order at the observed 295×339 pane: legacy
collector 0 icons, updated collector 6; text regions unchanged. Five actual
DOM/CSS hidden/empty/unpainted counterexamples report 0 icons. This renderer
replay is not native Windows acceptance.

Source13 is based on Source12, which already has accepted Mac39
`d863e73d4283c0405a035240fe26744df7508080` as an actual Git ancestor.
The new whole source/native run is still required. No publication or physical
device acceptance is claimed by this change.
