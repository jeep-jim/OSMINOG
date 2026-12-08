# Android63: lower site menu, Mouse controls above

08.12.2026. The owner supplied a phone screenshot showing a site bottom menu lifted too high above the browser search row. The requested order is now: site menu at the lower safe edge above the existing fade, the whole Mouse search row with both side buttons10dp above the menu. Pages without a detected bottom menu retain their prior search placement.

## Implementation

Gecko viewport bottom protection is separated from normal-flow scroll clearance. A visible fixed/root-sticky navigation menu is measured by a bounded read-only top-frame script. The native row moves as one unit; the prior inner8dp row padding and32dp extra end-scroll gap are retained. The script does not change site HTML/CSS, inspect text/pixels or persist page content.

A separate built-in `mouse_page_geometry` port supplies only numeric geometry to a session-specific delegate. Messages require the exact current session, top frame/content-script environment, current view/window/profile/private/document identity, port and revision. Background/inactive/stale ownership does not move the current controls. IME, overview and fullscreen suspend the observation. The existing `mouse_filters` policy handler still rejects content-session connections.

The built-in extension version changes from6.0.62 to6.0.63: Gecko's `ensureBuiltIn` skips reinstall when the version is unchanged, so the new script and permission must be versioned for existing-profile upgrades. Extension ID and policy storage are retained.

## Evidence contract and bounded diagnostic

`HomeViewport63NativeTest` and its evidence reader use the newv2 geometry contract. All four portrait/landscape × fixed/sticky cases retain actual page pixels, owner checks, trusted taps and scroll-rest observations. They measure the visible native editor plus both side buttons and require an actual10dp gap (density converted to physical pixels, tolerance2px). The test swipe uses the measured clear region above the raised chrome. Oldv1 evidence cannot satisfy the new layout.

The independent `mouse/android63-bottom-menu` workflow builds the original stock-Gecko debug app plus androidTest APK from basee09ed902bbeb9c541550f397327af167fac26292 and these scoped layout changes. It preserves the ordinary161.0.20261118180411 dependency and three ABIs. No Source35 CPU override or source-built engine substitution is included here. Both APK hashes are passed between jobs and checked before the original API36/Pixel6/four-core/Mesa/ASG AVD setup.

The explicit `--only-viewport63-diagnostic` selector invokes the existing viewport group and original cleanup. It emits a separate diagnostic receipt; complete-source `passed` staysfalse and `fullAcceptance=false`. Without this flag the original24-group scheduler and motion thresholds remain unchanged. This quick layout check runs in parallel with the separate corrected-Gecko build [48023262899/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48023262899); it is not full release acceptance.

## Verification at preparation

The final geometry script passed14 focused Node checks. The updated viewport reader passed11 synthetic checks;20 existing filter/page-insets checks and the original cleanup/default-scheduler checks also passed in isolated review. Both fixed/sticky fixture scripts parse. Independent static reviews found no remaining concrete blockers in the product, viewport contract and narrow diagnostic workflow. These checks are not Kotlin compilation, actual installed pixels, phone verification or a successful native run.

Actual debug build/native layout results remain pending. The full24 native groups, smooth glass, exact tested APK signing, real signed662→663 preservation and public publication checks remain part of the authorized Android63 release. Earlier failures remain recorded.
