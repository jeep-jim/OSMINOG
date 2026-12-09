# Windows65 opaque room drawer and complete control evidence

Base: `590ffcef4426a73d904ca66beedc3ec12a19218f`. This isolated port changes nine existing source/test files. No source activation or publication is performed. The active Mac19 source is unchanged.

## Product change

Only `:root[data-platform=win32] #room-tabs-panel` and its `:is(button,select)` descendants receive `backdrop-filter:none` and `-webkit-backdrop-filter:none`. The existing opaque panel palette, geometry, opening animation, shared dialog blur22 and ordinary button blur14 are preserved. Removing these two rules recovers the exact original stylesheet. Their effect on installed Windows pixels is pending actual Windows acceptance.

## Existing proof paths

The Windows fullscreen producer passively records the actual computed styles of the dialog and every button/select, including offscreen cards. Its paired independent reader requires exact ordered coverage and actual control bounds. Expected native cards come from the existing hundred-tab header minus the twelve actual placed IDs after the native drag: 88 before and after End, then 87 after the one native close. The existing native identity ledger must contain every hundred-tab header ID; unrelated original account pages are retained, not counted as room cards. No new OS input or scenario was added.

The existing renderer appearance scenario records light/light, light/glass, dark/dark and dark/glass. The required three cards are independently fixed by the existing RoomHost/production DesktopBank transition: `fixture-new-1`, `room-a-extra-1`, `room-a-extra-3`. Twelve placed IDs, before/opened/dismissed state, host ownership, slots and epoch are checked separately from DOM rowIds. Every state requires three header controls plus all nine card controls. Ordinary dialog/button material remains observed. The shared driver's new observations are guarded by its existing Windows platform selector on this base.

The Windows renderer uses the same pure control reader as its installed proof. Both source lists add the three required Python dependencies. The room summary additionally binds its exact producer and mac-polish stylesheet. Existing 20 scenario names/order, Windows header gap 125.5–134, four fullscreen transitions, eight captures, User32 input, native geometry/identity and pixel tolerance2 are retained.

## Verification and limits

Five focused Node checks and five focused Python checks passed. The final narrow CSS selector check and shared helper naming check also passed separately after integration-friendly test refinements. The original five-test logs are retained; no broad suite was repeated. Tests execute source-extracted observers and synthetic refusal data; they are not browser or installed-app acceptance.

`before-after.json` replays the exact original590 independent drawer function and the new reader on the same clearly synthetic baseline. Both accept the complete baseline. Original590 accepts actual-style fields containing generic blur and self-consistent omitted/foreign cards; the new reader refuses each. The original stylesheet lacks both required Windows resets; the new stylesheet contains them. The raw synthetic input is preserved for reproduction.

`closure.json` records all nine changed hashes, source2202 / packaged622 / renderer309 inventories and the matching CJS/Python renderer lists. Reversing only the additive drawer checks yields the byte-identical old native scenario. Reversing only Windows observations yields the byte-identical original shared driver. All old shared Node tests remain an exact prefix. Unchanged input adapters, native pixel readers, compositor helper, shared material CSS and source workflow are hashed. Native compiled outputs remain subject to the unchanged Windows build/package/native gates.

Actual Chromium rendering, installed Windows, native pixels and release acceptance remain pending. The Mac comparison and synthetic checks do not substitute for those gates.
