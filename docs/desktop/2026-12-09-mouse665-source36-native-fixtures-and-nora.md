# Mouse65 macOS Source36 — native evidence and Nora preparation

Parent: `1f9def1ae3b543d4fe2cde66bc891609642130c5`.
Source35 [run48308085385/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48308085385)
finished FAILURE at native steps12,14,18. Both published64 upgrade scenarios,
Flash, avatars, Finder/ImageIO and portable contracts passed. Source35 remains
failed; replaying its files does not accept that source.

## Corrections

- The existing PNG decoder already returns BGRA. Remove the site-accent
  fixture's second red/blue swap, which falsely lost dark-theme title ink.
  Omit zero-area hidden descendant rectangles from its foreground inventory.
  The independent pixel reader and contrast/tolerance criteria are unchanged.
- Google Translate can resize its owned popup between the initial DOM snapshot
  and the later activation click. Preserve the historical snapshot, record the
  actual child bounds at each activation phase, and require the click point
  outside the current child immediately before the same native click.
  A destroyed child must have null bounds. Ownership, real focus/lifecycle,
  single click and the existing deadline remain required.
- Source35 Nora first movement was195.2ms against the150ms gate. Prepare the
  closed, clipped, inert card panel after sending the existing native ownership
  request, while its ACK is pending. No animation or visible modal starts in
  this interval. After ACK, reconcile current room data/geometry and retain the
  normal300ms browser autoplay. Cancel/refuse/reject/late ACK restore the
  temporary display, inert state, compositor hints, scrim and cards.

No page capture is introduced during motion. Native page ownership and geometry,
snapshot fallback, reduced motion, ordinary room rendering and post-completion
thumbnail behavior are preserved. No animation seeking or clock correction is
used; the installed150ms requirement is unchanged.

## Verification before source activation

- Site-accent Node10/10 and existing Python5/5 passed. All five original Source35
  PNG pairs replayed through the corrected producer and unchanged pixel reader.
- Google activation Node8/8 and Python5/5 passed, including actual-phase resize,
  stale/missing bounds, overlapping child and destroyed-child refusal.
- Nora/overlay/settings/native-surface focused tests90/90 passed. A renderer
  reproduction used both actual Source35 and changed production modules with
  all linked CSS and the final post-ACK renderer. Four pending/cancel/error
  scenarios had identical before/pending PNG bytes, no hit inside the tray,
  no animation players, and clean close state.
- Local renderer samples with a controlled~66ms ACK showed first movement
 167.4→98.2ms; alternating-order samples were129.9/141.3ms before and
 116.1/100.5ms after. These are diagnostics, not installed macOS acceptance.
  Actual traces place panel paint/raster work during the ACK wait; they do not
  establish a specific compositor cache mechanism.
- Independent source/evidence review approved all three corrections.

Source36 must complete its own installed and independent checks before freezing
a publication pin. Mac publication precedes Windows. Public Mac64/Windows56 and
other release channels are unchanged by this source-only commit.
