# Source17 owner failure and the opaque room drawer

Source `3be3fd9179bef4f51c083b4a8d33d51bbf9208d8`, run `48039342857/1`, owner PID `36665`: **FAILURE**. The failure is preserved. The workspace A→B→A continuation was not reached.

## Original evidence

The recovered complete native archive is artifact `16158294754`, 32,409,120 bytes, SHA-256 `9cde9e81989b5009a0c00d3ed9f95bdcd655e9ea0c95fc56f53bdad680ddf7ff`. Root verified all 338 entries, CRCs, paths, member hashes and extracted bytes. `original-archive-manifest.json` retains that API identity and verification, all owner-member hashes, and the 12 original files copied here byte for byte. The raw fullscreen JSON, failure, PNGs and package inspection have not been edited.

The initial early failure archive was artifact `16158144572`, SHA-256 `d173196515c47039ebfea90dd846adf4242b477013aaaacc655d2db3292f0008`. Its extracted directory was lost when the executor reset. The restored analysis uses the verified full native archive above; it does not claim that the lost early ZIP is still present.

The complete independent scan corrects the earlier provisional description based on the first opaque pixel: the 46 remaining differences are **24 opaque pixels plus 22 translucent pixels**, not 46 opaque pixels. All 243,694 pixels remain compared, no panel pixels are clipped, and the tolerance remains 2. `sidebar-mismatches.json` contains all coordinates and original reference, expected, OS and pre-open OS values. Each of the 46 pixel squares intersects the 17-pixel outer circle declared by the existing drawer CSS: 12 top-left, 12 top-right, 12 bottom-left, 10 bottom-right. This localization uses the declared CSS geometry; it is not a recorded computed-style observation.

The unchanged Source17 underlay reader independently accepts the ownership, current twelve-page geometry, original OS underlay, before/after guest readbacks and premultiplied bitmap hashes for all 84 translucent samples. That component result does not accept the final pixels: 22 composed samples still differ, along with the 24 opaque pixels. The full-run binder still refuses the missing `completedAt`; no completion field was synthesized. Seven preceding captures, four fullscreen transitions, two native Escape deliveries, 13/100/101-tab geometry and native placement passed their separate checks. `independent-component-review.json` records those component limits and the original failure.

## Static defect and narrow change

`room-tabs.js` creates a `dialog` named `room-tabs-panel`. The loaded `mac-polish.css` rule for every `dialog` applies `backdrop-filter:blur(22px) saturate(1.15)` and its prefixed form. The later, more specific room-drawer rule supplies an opaque `var(--panel)` background but previously cleared neither filter. No other loaded selector overrides the panel's filter. Thus this solid drawer retained background sampling at its antialiased rounded boundary. The color differences at that boundary are consistent with the differently populated guest background in shell `capturePage()` and the full OS composition.

The static cascade leak is demonstrated. **Its causal contribution to the native 46-pixel failure, and the resulting native correction, remain pending the successor run.** No reconstructed or edited image is presented as that correction.

The only product change clears the two backdrop filters on `:root[data-platform=darwin] #room-tabs-panel`. The background, border radius, border, shadow, opening animation and all general/glass dialogs retain their existing declarations. Root `--panel` is opaque in light/dark and the temperature palettes; glass appearance configures the toolbar/footer separately. Source palette checks cover light/dark with and without glass and temperature extremes. The actual renderer check additionally observes the drawer on both base themes and their glass choices, and requires the ordinary website dialog to retain its original material.

The existing installed drawer readback now records actual computed background, opacity and backdrop properties. The paired reader requires an opaque RGB background, no background image and no active backdrop filter. A prefixed property is accepted as an empty string only when the recorded `CSS.supports` result is exactly `false`; numeric Boolean aliases are refused. An opening opacity between 0 and 1 remains valid, so the existing transition is neither disabled nor delayed by the observer. Native pixels, masks, current-page proof, fullscreen/Escape, input, room identity and restore gates are unchanged.

## Verification and handoff

- `node --test desktop/mouse-room-tabs.test.cjs`: **13 PASS**, 0 failures/skips.
- `python -B -m unittest tools.test_mouse665_owner_evidence.HeaderAndSidebarContracts tools.test_mouse665_fullscreen_escape -v`: **8 PASS**.
- `python -B -m unittest tools.test_mouse665_sidebar_underlay -v`: **12 PASS**; the complete log is retained. This includes exact Source17 original refusal and the existing changed-pixel, wrong owner, stale frame, timing and encoding controls.
- JS/Python syntax and `git diff --check`: passed.

The runtime comparison, source-over function, underlay observer/reader, native mask, Escape and workspace continuation files are byte-identical to Source17; hashes are in `preflight.json`. The unchanged general Mac CSS now joins the installed/source fingerprints, and the existing room test plus these original replay inputs join source hashes. There is no new proof family or workflow gate.

Local real Chromium and installed macOS execution were unavailable. `/usr/bin/chromium` is only a wrapper and its target executable is absent. Renderer/native acceptance must come from the existing successor gates; these local results do not close owner acceptance or authorize publication.

`review_owner.py` reproduces the original component review against a clean exact Source17 checkout and the complete verified `mouse65-owner` extraction. The committed subset is sufficient for the focused original 46-pixel refusal test. Review output directories must remain separate from both source and original files.
