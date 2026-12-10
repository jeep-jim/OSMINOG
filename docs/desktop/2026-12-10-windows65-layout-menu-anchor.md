# Windows65: footer menu anchor clearance

Scope: local product candidate on canonical Windows29 `588f0e449d31441ac3e27a30af11ebd1d1f5a3c1`. Preserve its Mac53 ancestry and `layoutNow` export. This changes the Windows footer layout-menu anchor and its renderer regression only. Native acceptance remains pending.

## Original failure and exact geometry

The isolated diagnostic [run48481992511/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48481992511), source `53703e85bfc42d70b46dab6bb26638bb9a4cb576`, used approved runtime `4b47079acce8f4981a2e826ba6c6adaa6afff268`. Its complete original evidence artifact `16370003418` has 82 members, 8623511 bytes and SHA256 `5b905196695e4aebccf9c9b5dcd2a30e1a7f4f0d32b43a5a8e924851d75e6ae4`. The notebook WRITE failed the unchanged foreign-window overlap guard.

`evidence/notebook/native-menu-capture65.json` records the button's actual client rectangle `(133.375,835,54,22)`, content `(0,0,1280,860)`, zoom1 and anchor `(133,835)`. The original job log records the owned menu's complete `GetWindowRect` rectangle `(109,519,279,352)` and `Shell_TrayWnd` `(0,860,1440,40)`. The display receipt records 1440×900 pixels, work area `(0,0,1440,860)`, DPI96 and scale1. Thus the complete popup ends at `519+352=871`; its taskbar intersection is 279×11 pixels.

The first observer failed before the first open-menu desktop capture. The available closed-menu desktop frame and post-failure shell frame do not show the open popup's content. This evidence does not establish that menu text was obscured, and does not directly measure its client rectangle.

## Cause supported by the pinned implementation

[Electron44.5.0 DEPS](https://github.com/electron/electron/blob/v44.5.0/DEPS) pins Chromium152.0.7977.130, commit `2c592105bbcd9490a9894df48d0fe59b2c512651`. [Electron PopupAt](https://github.com/electron/electron/blob/v44.5.0/shell/browser/api/electron_api_menu_views.cc) adds the native content origin to supplied x/y, then uses a zero-size top-left anchor. The renderer already supplies client coordinates; adding the window origin again would be incorrect.

Chromium's [menu configuration](https://github.com/chromium/chromium/blob/2c592105bbcd9490a9894df48d0fe59b2c512651/ui/views/controls/menu/menu_config.h) sets top-level bubble shadow elevation12. Its [shadow math](https://github.com/chromium/chromium/blob/2c592105bbcd9490a9894df48d0fe59b2c512651/ui/gfx/shadow_value.cc) yields top12, left24, bottom36 and right24 insets. [CalculateBubbleMenuBounds](https://github.com/chromium/chromium/blob/2c592105bbcd9490a9894df48d0fe59b2c512651/ui/views/controls/menu/menu_controller.cc) positions an above-anchor outer window at `y=anchorY-outerHeight+bottomInset` and allows its shadow outside the work area. The recorded geometry matches both axes exactly: `133-24=109`, `835-352+36=519`, outer bottom `835+36=871`.

## Product policy and validation limits

For Windows only, open the footer layout menu at `round(max(0,button.top-button.height))`. Measure the button after the existing layout flush. The current `mouse-635-controls.css` explicitly sets height22px and min-height22px, matching the actual 22px witness; its narrow-window rule changes width and padding, not height. The button remains in the bottom status bar. In the recorded geometry, the new anchor is `835-22=813`; the same native above-anchor formula predicts outer bottom849, leaving 11px before the taskbar.

This is a measured-button placement policy, not a universal native-shadow guarantee for arbitrary zoom, menu size, display layout or future Electron versions. There is no observed-overlap pixel literal in the product change. The complete existing native observer remains responsible for acceptance.

The renderer regression executes the actual `syncLayoutControl` and `openLayoutMenu` bodies. It checks the original 279×11 intersection against the independent pinned native formula, the corrected anchor, current geometry after a pending flush, a nonnegative anchor near the top, one popup, and unchanged Mac/Linux coordinates. Existing accessible-label, title-prevention, rejection cleanup and switching tests remain. With the new regression, original canonical29 gives 11 PASS / 4 FAIL; the candidate gives 15 PASS / 0 FAIL / 0 SKIP (`node --test desktop/mouse-context-menu-ui.test.cjs`). No observer, ownership predicate, screenshot input, taskbar state, native budget, workflow or acceptance label changes.

These local checks do not establish installed native success, full source acceptance, a public release or physical-device acceptance. The original diagnostic remains failed and explicitly unaccepted.
