# Mouse 6.0.65 Windows Source22: measured gradient serialization

This draft changes only the current Windows65 retained643 reader and its existing regression suite. It is based on Windows Source21 `c94655db7332c26c33279e85b528a24a5a847c40`. The final integration commit and actual Mac parent belong to the separate release integration; neither is invented here.

## Original result and retained evidence

Original push run `48439955853/1` remains **FAILURE**. Public and renderer jobs succeeded; primary native job `148793386995` failed in step11, and the dependent modern Windows job was skipped. Its original log contains `MOUSE_WINDOWS_INSTALLED_X64_VERIFICATION_PASS`, the retained645 write/native/acceptance markers, and retained643 write/native markers. The independent retained643 reader then rejected its first rounded state:

`Mouse653 polish: current active tab does not have its exact two-stop downward sRGB fade`

That is not whole retained643 acceptance or whole source success. The original completed job log is Git blob `ec43d0af49a8009fba393b1da41cc49e678cc956`; the final original API bundle is `533308538ea15b30a17122f25947828e514192d3`.

The fixed read-only extraction run `48445621089/1`, job `148808326886`, completed SUCCESS on collector source `faa0020cc71398641078fb50f252f5d5b7f013e6`. It downloaded original artifact `16352947528` once, verified all `141118294` bytes against SHA256 `4dde46c708452d5fc9b24824290d67537710d4f9537a1e3b5dd9fb0300375084`, checked ZIP member CRCs and safe inventory, and transported selected original files without modifying them. This operation is diagnostic, not acceptance.

Original `mouse65-native/retained/mouse-643-polish.json` is 496460 bytes, SHA256 `09846308ae06ab29990a1dd1a70ba63636596e7c19a6ade3b84b70d298fde847`, durable Git blob `e120da021eeab9c7af153a832e7e6dbd6b53d0a5`. The full collector log is `df707985fec184cea6ae3fc27e1847c0b7242821`. Its four original chrome states are retained, with unchanged values, in the existing test file. Their compact JSON array SHA256 is `13d62b3ffec57fd6018cf55b9499e2f82aa0097bf95f00cdbfcbeba7c2689f25`.

## Exact cause

The actual Source21 stylesheet `desktop/mouse/mac-workspace-polish.css` (blob `ecb358aa11026492b407eec61f8e5133cf0d5742`) requests a downward sRGB fade, the same first stop through 50%, then transparent at one pixel above the bottom. Custom toolbar paint resolves through `appearance.css` to `Appearance.surfaceInk` in `appearance.js` (blob `bc2a72bfb18fa331331942d40222c555c923108e`). That function supplies legacy `rgba(248, 250, 255, 0.96)` or `rgba(16, 23, 35, 0.96)`. Square mode mixes that panel 50% with transparent.

The original rounded states serialize their gradient without an explicit angle or interpolation clause. The square states retain `in srgb` and serialize their mixed alpha as `0.480392`. Active first-stop paint and inactive neighbouring paint agree in every recorded state. The old reader instead required an explicit interpolation clause and calculated the square alpha from the rounded legacy spelling as `.96 / 2 = .48`.

The pinned implementation explains both observations. Source21 `desktop/package.json` pins Electron44.5.0; [that release's DEPS](https://github.com/electron/electron/blob/v44.5.0/DEPS) (blob `bec10f97e647e64e395b1ef390062efe61944b12`) pins Chromium152.0.7977.130:

- [Blink gradient serialization](https://github.com/chromium/chromium/blob/152.0.7977.130/third_party/blink/renderer/core/css/css_gradient_value.cc), blob `9a4ad9dc48ae2390d63577e2e4b24f65c47363ff`, omits180deg and omits default sRGB when all stops are legacy colors. A modern color stop has a different default; its missing interpolation clause is not accepted by this correction.
- [Blink legacy color parser](https://github.com/chromium/chromium/blob/152.0.7977.130/third_party/blink/renderer/core/css/parser/css_parser_fast_paths.cc), blob `071ce21c54f80a22bfbba17f2a8864df8ebe8ebd`, converts legacy alpha to an integer byte before constructing the color.
- [Color construction](https://github.com/chromium/chromium/blob/152.0.7977.130/third_party/blink/renderer/platform/graphics/color.h), blob `c3bda7350fb1594d42f9afcd8bc8ad57014cda72`, divides that alpha byte by255.
- [Color interpolation and legacy serialization](https://github.com/chromium/chromium/blob/152.0.7977.130/third_party/blink/renderer/platform/graphics/color.cc), blob `a1d9025fe24020f773766fcc75884037d3093d82`, retain the stored alpha for mixing, while legacy serialization can shorten it to two decimal places.

For these exact source inputs the stored alpha is `round(.96 × 255) = 245`. Its half-weight result is `245 / (255 × 2) = .4803921568627451`, whose observed serialization is `.480392`. This is a derived color value, not a new numerical tolerance.

## Narrow reader correction

Only `windows_active_tab_paint`, already gated to actual win32/6.0.65 renderer and custom non-glass grid context, changes:

1. A missing interpolation clause is accepted only for a concrete legacy RGB(A) first stop. The exact two stops, downward direction, 50% plateau and one-pixel bottom inset remain required. Modern implicit interpolation, other spaces, reversed directions, extra stops and extra layers remain refused.
2. Only a legacy RGB(A) panel's alpha is restored to its byte representation before the existing square-mode 50% mix. Modern `color(srgb ...)` input keeps its float alpha.
3. The existing `same_rgba` bound `0.000000500001` is unchanged. Active paint must still agree with the independent inactive neighbour and local palette. Renderer identity, ink, opacity, font weight, geometry, native pixels and all historical branches remain unchanged.

No runtime stylesheet, producer, native input, timing, workflow or publisher authority changes are part of this draft.

## Regression boundary

The existing `tools/test_mouse665_windows_native_contracts.py` gains three focused methods:

- Replay the four original rounded/square light/dark states against the exact frozen Source21 function and the corrected reader. The frozen parent must still refuse them for its original reasons.
- Refuse modern colors with omitted interpolation and altered spaces, directions, plateau, inset, tail, extra stops or extra layers.
- Require the exact legacy alpha conversion, reject coherent but wrong first-stop/neighbour alpha pairs, and prove modern color inputs do not receive legacy quantization.

The existing source-bound controlled DOM bridge now models the same pinned byte conversion for its square color-mix value. It remains explicitly a model of computed serialization, not a browser/native measurement. Its previous source, appearance and observer binding remains intact.

The local executor is unavailable. New Node/Python/native regression results are **pending the existing source workflow**; none are claimed here. Existing Source21 portable success predates this patch. A fresh whole source run, including all four required jobs, is still necessary before release acceptance.
