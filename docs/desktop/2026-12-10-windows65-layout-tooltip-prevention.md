# Windows65 — layout button hover popup prevention

## Observed failure

Source `b950fea4f937a599da63f0810fb2702b0a96f3ea`, run [48472751412/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48472751412), installed job `148906552004` failed in `notebook-write` during the native menu capture. The modern runner job `148921610610` was skipped. No sealed candidate or publication acceptance exists for this source.

Original verification artifact `16369289360` is 156209330 bytes, SHA-256 `3764c01184f0516c06783083de4bd5de601a09639a2cad0545f06646921428fd`; all 1252 members pass ZIP CRC and safe-path checks. Its candidate EXE is 121073551 bytes, SHA-256 `22ac0e5c26e945de3d98cea979d9500e3df7c4c7f32c6abcbd955b46f6618e64`.

The unchanged native observer rejected a second visible `Chrome_WidgetWin_1`, PID5824/TID3760, at `(170,861,258,25)`. The owned popup was `(109,519,279,352)` and its owner chain led to the source window. The last actual layout-button click was at `(160,846)`; the later observation sampled the pointer at `(1071,846)`. These observations establish the repeated overlap. They do not identify the second HWND's runtime role or title.

## Scoped change

Source28 clears the layout button's HTML `title` only after awaiting `MouseFlush` and restores it when the native menu closes. Its ordinary layout synchronization also sets a nonempty title whenever the menu is closed. Clearing during an already open menu therefore leaves a period in which the button can arm an HTML hover popup.

Keep the Windows layout button's title empty from its ordinary synchronization onward. Preserve the full localized `aria-label`, visible layout count, icon, native popup promise and layout flush. Remove the now redundant open/close title mutation. Mac and Linux title behavior stays unchanged.

This is a targeted prevention of the known title source. The extra HWND remains a tooltip hypothesis until the next actual installed run proves the overlap is absent. No observer, window-ownership predicate, input, capture reader, deadline, package identity or profile behavior changes.

## Verification

The existing footer-menu tests exercise the actual `browser.js` functions. The revised Windows cases cover initial synchronization, a pending layout flush, menu-open layout changes, Russian/English labels, close, transport rejection and subsequent layout refresh. Every title write is checked; the accessible name remains current. Other-platform title and switching checks remain.

The new checks against original Source28 pass9/fail3. The candidate passes12/fails0/skips0. This is local contract evidence only. The full installed Windows workflow and modern runner remain required before publication, and the final accepted Mac source must remain a genuine ancestor.
