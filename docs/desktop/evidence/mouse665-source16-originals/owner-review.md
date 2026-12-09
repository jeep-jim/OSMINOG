# Source16 owner failure: verified original and component replay

## Binding

- Source: a72dcbd306abd3969b5366917fdba0dd3cb436fd.
- Run/attempt: 48023281778/1; native job 147334010080; owner step 18 FAILURE, diagnostic upload step 19 SUCCESS.
- Early artifact: 16151719179, mouse65-macos-owner-failure-diagnostics-1.
- Complete ZIP: 1,115,669 bytes; SHA256 fab6e83e705034a1704bcbf53efc8ba782cd259e1f823b1b6c2e8c09557d2f45, equal to GitHub API digest and size.
- All 42 ZIP members passed CRC and received independent SHA256; 2,660,532 expanded bytes. Original archive, API responses, extracted files, validation and member manifest are retained here.
- Native owner PID 39228; observed fullscreen NSWindow 356. The source hash collection and installed-source inspection receipt match the unchanged exact source checkout.

## Exact first owner failure

The original owner-write-failure.json and owner-write.log identify an AssertionError at mouse-665-fullscreen-smoke.cjs:134, called by the sidebar-preview capture at line 211.

This is after the 100/101-tab header and native drag/grid operations. The current failed image is mouse665-fullscreen-sidebar-preview.png, original shell image mouse665-fullscreen-sidebar-preview-shell.png, and full display mouse665-fullscreen-sidebar-preview-display.png. Its raw row is captures[7] in mouse665-fullscreen.json.

The producer's ten bounded acquisitions all reported the same 84 mismatches in the #room-tabs-panel rectangle. The original false accepted/passed flags were preserved.

## Independent result

The unchanged exact-source Python readers, applied directly to the original files, accepted seven captures: website, video-escape, design-in-window-fullscreen, design-in-pane-fullscreen, thirteen-light, thirteen-dark, hundred. They separately accepted both complete native Escape down/up delivery witnesses.

The independent geometry checks retained the original documents, required the fullscreen owner to fill the native content area, hid the other native views and Mouse chrome, and required the exact prior native layout on exit for all four cases.

The unchanged header reader accepted 13, 100, and 101 tabs, retaining favicon/hit-width/grouping requirements:

| Case | Strip right | Active right | Visible right margin |
| --- | ---: | ---: | ---: |
| 13 | 903 | 902 | 1 |
| 100 | 903 | 902.859375 | 0.140625 |
| 101 | 903 | 902.453125 | 0.546875 |

The new 101st tab is the one added by the original #new-tab action; all prior 100 IDs remain. The grid12 header and the initial opened drawer geometry also passed their existing readers.

This is component evidence, not a completed fullscreen/owner acceptance: the whole fullscreen helper and owner WRITE remain false.

## Exact mismatch replay

An independent PNG decode/scan reproduced 84 mismatches among 243,694 compared pixels, with zero native-root clipped pixels. Every mismatch has a partially transparent shell pixel and an opaque OS display pixel; these are exactly all 84 partially transparent reference pixels in that compared rectangle. The other 243,610 opaque pixels match under the unchanged reader's tolerance.

All mismatches are at the bottom two drawer corners, y=622..631, 42 pixels on each side. Their full positions and values are saved in sidebar-mismatches.json.

The producer's first reference RGBA [34,39,47,184] came from premultiplied nativeImage bitmap bytes. The original PNG decodes to straight RGBA [47,54,65,184]. These are distinct representations of that pixel, not different files.

Using the original decoded reference PNG, standard source-over above the fixture's bottom-left blue [47,103,209] and bottom-right yellow [225,158,38] accounts for all 84 native pixel values within one channel byte. This is a bounded composition explanation, not a new acceptance rule: the current reader still refuses the frame, and exact current underlying-view geometry/readback was not recorded for this 12-pane capture. The existing mouse-631-665-fullscreen-geometry.json describes the earlier four-pane phase, so it must not be reused as if it described this later frame.

The four original cached-preview corner probes exactly match the native PNG; the preview JPEG hash and dimensions also pass. The preview content itself is not where this failure occurs.

## Unexecuted stages and limits

There are no owner-read, owner-guest-read, or workspace65-* continuation receipts in this complete early archive. The failed WRITE prevented those launches. A/B/A restoration, Later/Cancel, old-A cookie/partition/vault restoration and B-byte preservation remain unexecuted in this run's owner scenario.

The failed frame is still REFUSED by the unchanged reader. No tolerance, retries, region, raw PNG, source, publisher, or ref was changed. The review only wrote sibling analysis files outside the original extraction.

## Files

- artifact.zip — complete original download.
- archive-verification.json / members.json — API, SHA256, CRC and all-member checks.
- independent-component-review.json — independent results and explicit unexecuted phases.
- sidebar-mismatches.json — all 84 original PNG pixel comparisons.
- review_owner.py — bounded reproducible read-only component review against the exact a72 checkout.

