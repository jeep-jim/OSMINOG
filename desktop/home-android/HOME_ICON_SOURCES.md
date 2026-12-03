# Android Home artwork provenance

## Existing Mouse pixel glasses

`R.drawable.home_private_glasses` extracts the standalone toolbar SVG from [desktop/mouse/index.html](../mouse/index.html), element `#private-button`, at source commit `22c3bb33d13f6a422a8e86e9f80a27cf52e65591`.

The two original paths and the **24 × 14** viewport are unchanged. Purple `#A855F7` and white `#FFFFFF` match the existing toolbar rules in [mouse-635-controls.css](../mouse/mouse-635-controls.css). The wrapper is converted to Android VectorDrawable; no mascot body, newly drawn shape, rotation or recoloring is included.

The source `index.html` SHA-256 is `964ba984d6c6d9a96a3119bafe152e4206d4bfb78e3549c370327bcad0c98240`. The toolbar artwork is selected instead of the angled `owner-pixel-glasses` group in the full mascot, because the owner's Android reference shows the flat toolbar glasses.

Render this drawable without a theme tint and preserve its aspect ratio. The surrounding button supplies its own touch target and background.

## Google search-provider identifier

`R.drawable.home_google` is converted from the original SVG fetched directly from [Google's asset host](https://fonts.gstatic.com/s/i/productlogos/googleg/v6/24px.svg) on 03 December 2026.

- Asset: flat four-color Google G, versioned path `googleg/v6/24px.svg`.
- Original SVG size: **742 bytes**.
- Original SHA-256: `ed9087d76cdc6d1c53698f6068f79872e77e87c8d012c0cfdad13b05b6ccb37c`.
- Geometry: four visible paths, unchanged.
- Colors: unchanged `#4285F4`, `#34A853`, `#FBBC05`, `#EA4335`.
- Viewport and intrinsic size: 24 × 24 / 24 dp.
- Conversion: Android VectorDrawable wrapper; the invisible `fill="none"` extent path is omitted.

This is the flat artwork shown in the owner's reference. It is not described as Google's newest gradient brand artwork. Google branding remains Google LLC's brand asset; it is **not** covered by the MingCute Apache-2.0 license.

The UI must show this icon **only when Google is the actual selected search provider**. Other providers use their own identifier. Do not tint, stretch, combine it with the Mouse logo or use it as Mouse's app identity. It does not indicate a Google partnership or endorsement.

Primary brand references:

- [Google: how to show Google's brand](https://partnermarketinghub.withgoogle.com/brands/google/branding-guidelines/how-to-show-googles-brand/)
- [Google brand terms](https://about.google/brand-resource-center/brand-terms/)

[Bundled attribution and provenance](app/src/main/assets/licenses/google-NOTICE.txt) are included in the APK. This records the source and usage context, not an assertion of a blanket open-source trademark license.

## MingCute controls

Flash, Port, Theme and Add window use the separately documented [MingCute sources and license](MINGCUTE_ICONS.md).

The original Mouse head and burrow remain their existing product artwork.
