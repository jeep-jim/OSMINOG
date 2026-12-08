# Android Home icons from MingCute

The Android Home layout uses six icons from the public **MingCute Icons, Core Regular** collection by MingCute Design, matching the icon family identified in the owner's 03 December 2026 reference.

- Official project: https://github.com/mingcute-design/mingcute-icons
- Website: https://www.mingcute.com/
- Pinned source commit: [`9dc7d3ad074fb16477096a6a8109a6467d0e2fe3`](https://github.com/mingcute-design/mingcute-icons/commit/9dc7d3ad074fb16477096a6a8109a6467d0e2fe3)
- Version: **3.1.0**, read from [the pinned release.json](https://github.com/mingcute-design/mingcute-icons/blob/9dc7d3ad074fb16477096a6a8109a6467d0e2fe3/release.json).
- License: **Apache-2.0**, copied without changes into [the APK assets](app/src/main/assets/licenses/mingcute-LICENSE.txt). [The bundled attribution notice](app/src/main/assets/licenses/mingcute-NOTICE.txt) identifies the source and the conversion.

## Resource mapping

All upstream paths below are relative to the pinned repository root.

| Android resource | UI action | Upstream SVG |
| --- | --- | --- |
| `home_flash` | Flash | [`assets/svg/core/regular/devices/usb_flash_disk.svg`](https://github.com/mingcute-design/mingcute-icons/blob/9dc7d3ad074fb16477096a6a8109a6467d0e2fe3/assets/svg/core/regular/devices/usb_flash_disk.svg) |
| `home_cast` | Port | [`assets/svg/core/regular/devices/cast.svg`](https://github.com/mingcute-design/mingcute-icons/blob/9dc7d3ad074fb16477096a6a8109a6467d0e2fe3/assets/svg/core/regular/devices/cast.svg) |
| `home_theme` | Theme | [`assets/svg/core/regular/design/contrast.svg`](https://github.com/mingcute-design/mingcute-icons/blob/9dc7d3ad074fb16477096a6a8109a6467d0e2fe3/assets/svg/core/regular/design/contrast.svg) |
| `home_add_window` | Add window | [`assets/svg/core/regular/system/classify_add_2.svg`](https://github.com/mingcute-design/mingcute-icons/blob/9dc7d3ad074fb16477096a6a8109a6467d0e2fe3/assets/svg/core/regular/system/classify_add_2.svg) |

`classify_add_2` has three separate rounded square outlines and a plus sign, as in the reference. The similarly named `grid_2x2_plus` has connected grid cells and is a different shape.

## Conversion

The SVG wrapper was converted to an Android `VectorDrawable` with a 24 dp intrinsic size and a 24 × 24 viewport. Each original SVG `path d` is copied verbatim into `android:pathData`, preserving the default nonzero fill rule. The resource has a neutral opaque fill; the existing UI applies the tint for the active theme.

Each converted resource carries its source, license and modification notice. No MingCute package, icon font, network request or Pro artwork is included. The existing Mouse head, burrow and purple glasses remain separate original product assets.

## Original SVG verification

These SHA-256 digests identify the exact upstream SVG bytes, before conversion (the upstream SVGs have no trailing newline).

| Upstream filename | SHA-256 |
| --- | --- |
| `usb_flash_disk.svg` | `752d6e44d5d110abb765f10f37ca8a0a8a5ad63459fa5b04a9dc33e5f77ccaf6` |
| `cast.svg` | `f788ffdb5c26e9fd5900bd9d1869f380aed092a3f3263b280cd87bbf139ec0ef` |
| `contrast.svg` | `33bb325ebf9793cad4bdd4547c48ab2abb218c71a9a7cc4123a4f3f67b760f31` |
| `classify_add_2.svg` | `cad31b964208565f78995394d7d09b4c6bb00dee2d4894cb391d6f553a1666e1` |

The complete upstream license is 11,358 bytes, SHA-256 `cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30`.

The paths and license are source checks. Rendering and installed APK checks belong to the Android UI release verification; this file does not claim they have passed.

## Android60 ad protection icons

`home_ad_circle` and `home_ad_circle_off` use the same pinned Core Regular 3.1.0 commit above, from `assets/svg/core/regular/business/ad_circle.svg` and `ad_circle_off.svg`. The exact SVG path data is retained in the Android vectors. The crossed AD means advertisements are blocked; tapping opens the existing per-site protection menu.
