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
