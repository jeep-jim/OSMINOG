# Source18 owner failure: remaining room-card backdrop filters

This checkpoint preserves the failed Source18 owner evidence and narrows the
product change to the controls inside the already opaque Darwin room drawer.
The effect on the installed successor remains pending. No completed owner run,
workspace restoration, renderer execution or native acceptance is claimed here.

## Original execution and independently decoded pixels

Source `2d9230e32e9f6a58782b0db0c313d2c172363121`, run `48056171123/1`, owner PID
`33648`, stopped while capturing the outside-room sidebar. The original
`mouse665-fullscreen.json` has `passed:false` and no `completedAt`; the complete
owner reader refuses the incomplete launch sequence. Its original archive is
artifact `16167960992`, 20,942,510 bytes, SHA256
`3ed4bc4108608af3b6fb349be7cad9d0e8f50b445fed211e5a5f56687ced5a9a`.
[The manifest](original-archive-manifest.json) records the full archive's checked
identity and the exact size, SHA256 and CRC of all thirteen retained originals.
No original JSON or PNG was rewritten.

The original six attempt ledgers report `6212,6212,5260,5260,5260,5260`
mismatches. Only the final OS and shell PNG pair was retained by the producer;
the first two full pixel maps cannot be reconstructed from this archive.
The final pair independently yields 5,260 mismatches among 243,694 compared
pixels. All 5,260 have alpha 255 and lie in x608–976/y610–631. All 84 translucent
pixels pass the unchanged source-over check against the actual current underlay
and guest paint witnesses. All 46 coordinates that failed in Source17 now pass
the same tolerance of two channel values. These are component observations, not
a passing owner result. The complete raw coordinate/color list is in
[sidebar-mismatches.json](sidebar-mismatches.json).

The final mismatch set has 2,633 pixels in the left partial card and 2,627 in the
right partial card; no mismatch lies between those cards. The card and action
rectangles were measured by the original DOM observer. The button rectangles in
[the spatial analysis](sidebar-control-spatial-analysis.json) are explicitly
derived from those rectangles and the source's one-pixel border, six-pixel
padding and stretched grid alignment. Source18 did not record computed button
styles or button rectangles. The successor adds that passive observation.
The compared Source17/18 shell, display, crop and underlay PNGs contain only
IHDR, IDAT and IEND chunks, with no ICC, gamma, sRGB or cICP metadata difference.

[The component review](independent-component-review.json) also preserves the
seven successful earlier frame checks, two actual native Escape deliveries and
13/100/101-tab plus twelve-pane header checks. Sidebar End/close and the later
A/B/A restoration continuation were not reached.

## Narrow product correction and proof

`mac-polish.css` applies `blur(14px) saturate(1.15)` to ordinary buttons and
selects. `room-tabs.js` creates each card's open control as a button containing
the preview span. Its local transparent background does not override the
separate backdrop-filter property. Clearing the parent dialog's filter in
Source18 therefore left these per-control filters in the exact source cascade.
The pixel localization is consistent with this remaining sampling operation;
the archive alone does not establish the native compositing mechanism.

The only product rule added is
`:root[data-platform=darwin] #room-tabs-panel :is(button,select)` with both
backdrop-filter spellings set to `none`. The parent rule, other platforms,
ordinary controls, general dialogs, panel paint and scroll behavior retain
their previous declarations.

The existing installed drawer readback and four existing renderer appearance
states now record every queried control's actual DOM identity, order, rectangle
and computed filter values. Independent readers require all three header
controls and all three controls for every card, with exact integer indices and
Boolean feature support. The native reader also binds each control rectangle to
its recorded card and the existing close rectangle. No control is omitted
because it is below the scrollport. The renderer's ordinary dialog/button
readbacks must retain their original 22px/14px material. The existing renderer
summary is bound to its exact producer, source/run/attempt and shipped sources.

The pixel comparison, alpha composition, first-frame evidence, actual input,
window clip, all twelve current native guests, page identity, navigation,
attempt count and deadlines are unchanged. The complete installed scenario body
is byte-identical to the parent; all fifteen previous fullscreen-reader
functions other than the strengthened drawer guard are AST-identical.

## Focused local validation and remaining gate

[Validation](validation.json) and the three original logs record nine focused
Node tests, six owner/renderer-reader tests and one full original pixel-refusal
test passing on Linux, Node24.22.3 and Python3.12.16. They include the remaining
generic button blur, supported/unsupported prefix distinctions, missing and
foreign controls, Boolean integer aliases, wrong bounds, source substitution and
removal of ordinary dialog/button material. The original failed Source18 frame
still fails unchanged pixel validation and still has no completed interval.

[Source closure](source-closure.json) records509 owned inputs,518 complete owner
source hashes and226 packaged source entries. All nine changed code/test inputs
are covered; the seventeen raw/derived fixture files are added to the existing
source list. Runtime, build-source and test exclusions are retained.
Actual successor Chromium and installed macOS evidence remain mandatory. This
checkpoint neither accepts the Source18 package nor changes a release pin.
