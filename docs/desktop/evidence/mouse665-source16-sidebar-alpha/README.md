# Source16 sidebar rejection and Source17 current-underlay proof

## Preserved original result

Source `a72dcbd306abd3969b5366917fdba0dd3cb436fd`, run
`48023281778/1`, native job `147334010080` failed the owner WRITE helper at
the `sidebar-preview` OS-pixel comparison. Owner acceptance is still **FAIL**;
the later A/B/A workspace-restore continuation was not reached.

The original early-owner artifact is `16151719179`, 1,115,669 bytes,
SHA256 `fab6e83e705034a1704bcbf53efc8ba782cd259e1f823b1b6c2e8c09557d2f45`.
The API size/digest, complete ZIP CRC and every one of its 42 members were
checked before extraction. `original-archive-manifest.json` binds the six exact
original files retained here. None is a replacement capture or an edited PASS.
The full ZIP, all-member manifest and other originals remain in
`/tmp/mouse65-source16-owner-failure`.

The retained original PNG comparison contains 243,694 pixels. All 243,610
opaque pixels pass the existing RGB tolerance of 2. The remaining 84 pixels
have partial shell alpha and fail the old comparison's requirement that both
pixels be opaque. The raw receipt reports the same 84 mismatches in all ten
existing attempts. The decoded final PNG independently reproduces those 84
coordinates, 42 at each lower sidebar corner. Native root clipping excludes
zero pixels from this region.

At original coordinate `(589, 622)`, the receipt records actual NativeImage
premultiplied RGBA `[34,39,47,184]`; the original shell PNG decodes to straight
RGBA `[47,54,65,184]`. Rounding each PNG channel times `184/255` recovers that
recorded raw value exactly. With an observed opaque background `B`, the expected
composited channel is `round(premultipliedChannel + B*(255-alpha)/255)`.
This arithmetic does not supply the missing background observation.

The older `hundred.png` is retained as a counterexample. It precedes the native
drag back to the current 12-pane grid and has different underlying pixels. A
test replaces both temporary underlay crop/full-display PNGs with that earlier
image and recomputes their hashes; the independent reader still refuses it
because it disagrees with the current guest paint.

## Added installed observation

The helper obtains one new original OS display frame immediately before the
real `#room-tabs-button` input, after the actual native drag has placed the
current room. It saves the unscaled original crop and full display before later
owner-state assertions. All twelve current guest views are passively observed
on both sides of that acquisition: tab and WebContents IDs, renderer PID,
fixture URL, navigation epoch, document identity and time origin, view/parent
bounds, actual attachment/visibility, page clipping policy, zoom and viewport.

For each unchanged existing candidate attempt, it reads the original shell
bitmap and maps every partially transparent sidebar pixel to exactly one of
the current twelve native views. Each complete pixel footprint must also lie
inside the real parent clip and one of the fixture's four static corner
elements. It records actual computed corner/ancestor styles and rejects
animation, transforms, translucency or unsupported geometry. The source-bound
fixture draws these fixed corners above its moving video; equality of live
document identifiers alone is not used as a paint-stability argument.

The two corner-owning guests are then read through their actual
`WebContents.capturePage()` before and after the unchanged native candidate
acquisition. Original guest PNGs are saved immediately, with unique attempt,
page and phase filenames. Their sampled pixels must be exactly equal across
the candidate, must equal the observed opaque static corner paint, and must
match the new pre-open OS underlay within the unchanged tolerance of 2.
All twelve view/document snapshots must remain unchanged apart from timestamps
and the separately checked transition from closed to open sidebar.

The native candidate and pre-open image must have exactly the same observed
NSWindow, display, root mask, scale, bounds, crop and coordinate mapping. The
current supported guest/OS mapping requires the same unshifted physical pixel
lattice (`originX=originY=0`); an unsupported fractional phase is rejected,
never resampled. All fully visible opaque pixels retain their old comparison.
No alpha pixel is skipped or replaced with a fixture colour.

## Independent verification and source closure

`tools/mouse665-sidebar-underlay-evidence.py` independently decodes all original
PNGs, verifies their hashes and complete OS display crops, recomputes each
alpha pixel's native page/corner ownership and validates the acquisition
chronology. It derives integer premultiplied pixels from the PNG, verifies the
recorded raw bitmap hashes, and applies source-over only at the independently
enumerated alpha coordinates. The fullscreen reader binds the extra receipt
to the original native open input, the actual post-drag room, current live
page identities and the same installed owner interval.

Source16 did **not** archive a complete raw `toBitmap()` buffer or its hash.
The exact full-image PNG-to-bitmap roundtrip is therefore a new strict native
gate for Source17, not an already observed Source16 result. Portable tests
cover the actual partial pair above and all 32,895 valid nonzero-alpha 8-bit
premultiplied channel pairs, plus the zero-alpha source-over case. No RGB
tolerance was increased to address that remaining installed check.

New installed raw filenames are:

- `mouse665-fullscreen-sidebar-underlay.png`
- `mouse665-fullscreen-sidebar-underlay-display.png`
- `mouse665-fullscreen-sidebar-underlay-attempt-N-page-I-before.png`
- `mouse665-fullscreen-sidebar-underlay-attempt-N-page-I-after.png`
- On a later proof failure only, the original candidate crop/display/shell
  names beginning `mouse665-fullscreen-sidebar-underlay-failure`.

The existing complete owner inventory hashes every retained raw member. Its
file ceiling grows from 132 to 177: two original underlay PNGs, four guest PNGs
for each of the existing ten attempts, and three possible failure PNGs.
The 128-MiB limit, attempt count, acquisition-start window, per-operation
deadlines, root clipping, native input, Escape and explicit restore gates stay
unchanged. The new runtime, reader, tests, explicit synthetic model and these
original evidence files are included in `OWNED_FILES`; the runtime is included
in the existing `mouse-665-*.cjs` package rule. The publisher continues loading
independent readers from the complete exact pinned source checkout.

## Portable validation boundary

The positive paint/geometry model in
`tools/fixtures/mouse665-sidebar-underlay-synthetic.json` is explicitly marked
`actualNativeObservation: false`. Temporary unit PNGs produced from this model
are not saved over the original files and do not change the Source16 result.

Focused checks include original hashes and rejection, current 12-view ownership,
reload/foreign PID/WebContents/URL refusal, changed clip and native geometry,
animated/transformed corners, exact integer types, stale/wrong guest PNGs,
wrong channel or premultiplied encoding, omitted/added alpha coordinates,
before/after acquisition ordering, current room/open-input binding, unchanged
opaque-pixel failure and source/package/inventory closure.

The combined Node run covers 70 tests, including the existing frame matcher,
native root mask and Escape checks. The new independent reader has 11 tests;
retained root-mask and Escape readers have 11 and 4 tests respectively.
The final focused rerun includes the explicit original partial-pair assertion
and the unsupported pixel-phase refusal. These are portable results only.
Installed Source17 fullscreen/sidebar and subsequent owner A/B/A restoration
remain pending a real native run. This checkpoint does not activate a source,
change a publication pin or publish a build.
