# Windows Source26: retained637 native guest color binding

Date: 2026-12-10.

## Baseline and observed failure

This correction is based on Windows Source25 `7369cfe74670bd440cfa28e7c620463e542028a8`, tree `80676117fcd00cf613237a4e7d1e56600a4a6e7b`. Its retained637 appearance reader is byte-identical to Source24: Git blob `bb198d8bd9f4dc60f394388e8e5cafaa03ba90e2`.

Windows Source24 run `48456307617`, native job `148850550719`, reached the retained appearance reader and failed with `Windows65 retained temperatures: original native guest pixels differ`. Original verification artifact `16360178886` is 146129018 bytes, SHA-256 `7efcb056a811359840ec11f06eff37e277efd420cb5f6059dc16c0de06e42b9f`.

The original square-light and square-dark captures each contain two different, correct fixture colors:

| Fixture owner | Expected RGB from shipped fixture | Original crop and display PNG |
| --- | --- | --- |
| index 0, replaced audio | 153, 69, 193 | 153, 69, 193, 255 |
| index 1, untouched audio | 43, 164, 99 | 43, 164, 99, 255 |

The shipped `ownedMediaPage()` starts both witnesses green. Its `#media-replace` handler changes the replaced guest to purple. `mouse-641-media-removal-smoke.cjs` executes that trusted replacement only in `records[0]`, before appearance capture. The old independent reader required green for both guests.

## Correction

The independent appearance reader now uses these two fixed colors. It binds them to the same two distinct tab/webContents owners, in fixture index order, in both native themes. The first owner must match the original media-before/media-after owner and the trusted User32 replacement input recorded in the original input ledger. Original WRITE and final READ media evidence must match exactly.

Reported `expectedRGB` must equal the fixed color; it never supplies the accepted color. Original screenshot hashes, dimensions, crop mapping, coordinates, crop/display pixel equality, alpha, tolerance 3, native attachment, appearance state, cold-start and process/log gates remain enforced.

The functional fixture and application code are unchanged. The regression fixture executes the shipped page's replacement callback so its two witness colors follow the real producer.

## Validation and scope

The focused Python suite passes 12 tests: the existing nine plus fixed-color/producer, owner/input substitution, and self-consistent changed-PNG controls.

A diagnostic replay reads the untouched Source24 JSON, logs and PNG files. The original Source25 reader rejects the known pixel condition. The corrected reader accepts the same original evidence, reading 14 distinct members. Eleven in-memory negative overlays are rejected: arbitrary reported color, swapped probe owners, duplicate probe, swapped fixture owners, untrusted replacement, replacement on the other tab, changed dark-theme guest, duplicate native owner, absent media proof, changed crop/display pixels, and changed pixels with matching forged reported color.

All original inputs are verified unchanged after replay. This is offline reader validation; it does not assert native acceptance or publication of Source26. A fresh source-bound Windows workflow remains required.

## Original Source26 native result

Source `e3d35cbab7c480c22a08990b912f2478db7d4ed8`, run [48462867276/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48462867276): public and renderer jobs succeeded; primary native job `148872775623` failed in step 11; modern native job `148886093083` was skipped. The whole attempt remains FAILURE and is not accepted or published.

The retained evidence reader passed its earlier 637 color check and the avatar phase passed. The first new notebook native-menu case (`layout-native`, `button`) failed before acquiring an open-menu OS reference frame. The unchanged observer in `tools/mouse665-windows-menu-capture.py` rejected `current HWND == recorded popup HWND && current bounds == initial popup bounds` with `another visible native window overlaps the source client or popup`. This message can mean an additional HWND **or changed bounds of the same popup**. The original failure does not record the rejecting HWND, its rectangle, or `before.menu`; neither attribution is established. The closed reference has zero overlapping windows, while the later failure screenshot is captured after popup cleanup and cannot identify the rejecting composition.

Original native artifact `16364856192`: 155748748 bytes, SHA-256 `dc5e07e1b2588e791c130a40c69f0909b8f3ebc68f0f822069f51e4b3b12a759`; downloaded once, safe inventory and all 1252 CRCs verified. Original `notebook/native-menu-capture65.json`: 9783 bytes, SHA-256 `8c83c34b27686ab51b7895846a79b737a46a7c5461a444a9466332cfb5a1f5bc`, `rows=[]`. Complete terminal API/original evidence receipt: Git blob `2407b6275919aeec3d8e71d8c791545943eca679`. Completed original native log: blob `5192422758288837343a017e3d2f789afe705a0a`, 159587 bytes, SHA-256 `1ee688d79c6b8c901df5ce516ed5ef37215331b42d5e18f994a1fc382d37cf16`.

Next investigation preserves bounded native failure facts at this exact refusal. No additional HWND is accepted, and no input, wait, geometry, verdict, native, or publisher gate is changed. Root owns integration; fresh-read the source ref before activating any successor because another project session is active. macOS Publisher6 is independent and continues.

## Diagnostic successor activated

Source27 `0606f3858cf68d446615821df8556c11fcd593e2`, tree `1ce6843264278a4229d350a1104e1fe948a5d28b`, is the direct child of original Source26. The canonical source ref was advanced with an exact expected-head lease. It contains only the refusal metadata helper and its tests, a separate diagnostic workflow/wrapper, and their [scope document](https://github.com/jeep-jim/OSMINOG/blob/0606f3858cf68d446615821df8556c11fcd593e2/docs/desktop/2026-12-10-windows65-menu-observation-diagnostics.md). The full source workflow is unchanged.

The normal source run is [48470536329/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48470536329). Separate notebook diagnosis is [48470536464/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48470536464). At activation both are in progress. The diagnostic run never supplies whole acceptance or publication. Original Source26 remains FAILURE. A final Windows candidate must include the actual accepted Mac source as an ancestor; Source27 currently includes Mac50.
