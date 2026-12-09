# Mouse65: installed Glass pixel observer correction

This changes the observer, not the product CSS. The Source8 and Source9 native
runs remain failed; passing a re-read of their retained images does not replace
the next complete installed run or establish publication readiness.

## Evidence

Both runs stopped at `fade actual fade color differs`. Their retained
`pendingGlassTabs` observations have the same actual computed gradient:
`linear-gradient(in srgb, color(srgb 0.0980392 0.129412 0.180392 / 0.16) 50%, rgba(0, 0, 0, 0) calc(100% - 1px))`.
The Canvas endpoint readback is `[25,31,44,41]`; using that already quantized
readback as the source color and omitting gradient dithering made the numerical
comparison fail. The original Canvas observation is preserved.

| Source | Run | Paint PNG SHA256 | Under PNG SHA256 |
| --- | --- | --- | --- |
| `50c75ef2f89255d0b113bad7c91be3b14a817415` | [47986331926/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47986331926) | `5698fb394770a9b097c317a3bae4828d9a8c4ab7a40fa04c9d0fe500ba7d2a44` | `aab41bf571026173ff2637c079d3347b695f5b1284251742f835a2ef2a25442a` |
| `af03b3c6a3bebbf2ea6cbc5b7a009697bea37355` | [47987376220/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47987376220) | `f708c46ba8bbb32b573b76ecfdca36a9c5dc4ceb8c006769991bae9644c35046` | `60b3a8d7027385101ee3d22d8a4cfcba1c817ef156b49f63bd57d428bd3590ec` |

The original four decoded samples are identical between runs, while the complete
PNG bytes and hashes differ. The compact regression fixture retains the actual
observations, sample positions, source/run and original archive/member hashes in
`tools/fixtures/mouse665-glass-source8-source9.json`.

## Model and verification

Skia's [GPU dither table](https://skia.googlesource.com/skia/+/084fa9d8601a7f7895fc64efad3035098107d319/src/gpu/DitherUtils.cpp)
and [Ganesh composition](https://skia.googlesource.com/skia/+/38e02077b216bcd02806bedbef1676ac519f1935/src/gpu/ganesh/SkGr.cpp)
define a fixed 8×8 A8 table sampled at device coordinates. Its bounded RGB offset
is applied before source-over and clamped to the source alpha. This is independent
of the observed image values; no offset is fitted to a failing sample.

Both the installed JavaScript observer and independent Python reader now derive
the unquantized source endpoint from the actual computed CSS, add that fixed
device-coordinate RGB contribution, then compose over the actual under-image.
An observed Settings scrim attenuates the source contribution by its exact CSS
alpha. The original one-byte bounds for alpha and premultiplied RGB remain.

For the failing pixel `(160,28)`, the table offset is `10/255 − 0.5` of one RGB
byte. The red channel observed in each full PNG pair is `17×179/255`; the corrected
predicted premultiplied red is approximately `12.63763`. Their difference is
approximately `0.70430`, inside the unchanged one-byte bound. The endpoint has
zero contribution at the last row, including its dither clamp.

Local verification:

- Both complete original PNG pairs were decoded and accepted by the independent
  reader with their original receipt sizes and hashes.
- 12 Node tests passed, including both original failure samples, the fixed table's
  device-coordinate period, DPR1/DPR2, foreground exclusion, scrim, wrong midpoint,
  flat fill and changed-color refusal.
- 27 Python tests passed across Glass, live Nora and native entrypoints. The new
  encoded sample regression is explicitly synthetic; it additionally refuses a
  rehashed changed-color image. It is not labeled native acceptance.
- `git diff --check` passed. A fresh complete installed native run is still required.
