# Windows65: native menu tooltip lifecycle and HTTP response timestamps

## Original observations

Source26 `e3d35cbab7c480c22a08990b912f2478db7d4ed8`, run48462867276/1, passed the actual56 upgrades, retained/account checks and avatar, then failed the first native notebook menu observation. Its original artifact16364856192 is155748748 bytes, SHA-256 `dc5e07e1b2588e791c130a40c69f0909b8f3ebc68f0f822069f51e4b3b12a759`. The failure does not establish acceptance of the whole source.

The isolated diagnostic `20a04852da47e560d23eb551b6dfe6f6979325da`, run48470424249/1, reproduced the original overlap refusal. Its exact metadata JSON is2578 bytes, SHA-256 `3c2f32e1709c1b33065abbac2b252ae35f47b23a1d92acc2afe77321b5cf7049`. Main HWND197008 and menu459326 belong to PID1196/TID2360. The separate overlapping HWND328244 has the same process/thread, class `Chrome_WidgetWin_1`, no GW_OWNER, bounds{x:170,y:861,width:258,height:25}, style0x96000000 and extended style0x08000028. It intersects the lower10 pixels of the menu, not the source client. The canonical Source27 diagnostic48470536464 independently recorded the same geometry and window class. Both failed runs remain historical evidence.

The source layout button has a dynamic HTML title. Its recorded pointer position{x:160,y:846}, Chromium tooltip cursor offsets and native style match the observed auxiliary window. This is a strong working hypothesis about its tooltip role, not a runtime role identifier read from the HWND. The actual new installed run must still establish whether the overlap is resolved.

## Narrow product correction

On Windows, opening the layout native menu temporarily clears the button title while preserving its accessible label. Layout or locale refreshes keep the title suppressed while aria-expanded is true. The existing menu promise resolves on menu-will-close or its close callback; its finally handler restores the current accessible label as the title even after a transport error. Other platforms retain their previous title behavior. Native overlap guards, observer, screenshot input, capture ownership, geometry and deadlines are unchanged.

The existing context-menu UI suite passes11/11 including the three new lifecycle cases. The two affected Windows cases fail with the old production functions. These controlled tests validate the lifecycle behavior; they do not replace the installed native notebook checks.

## Shared Mac51 source and Windows fixture counterpart

The successor retains canonical Windows27 `0606f3858cf68d446615821df8556c11fcd593e2` and includes actual Mac51 `74d2facb781dd7f5337223f9f1a3792f7d5cc09e` as a genuine second parent. The three incoming Mac51 paths are unchanged: its fixture, existing transport tests and scope document. They correct the previously observed publisher timestamp boundary without changing schema1 or independent readers.

The separate Windows fixture receives the identical response recorder: timestamp immediately before the first successful writeHead, committed status, and a sanitized ledger row only after actual finish. Header sequence retains actual header order, including visible backwards clocks. The explicit Windows finish route, schema, reader predicates, required accepted PUT and subsequent polling reads are preserved. New transport cases exercise delayed finish, implicit headers, status mutation, abort, failed writeHead and clock ordering.

Only the two Windows fixture/test files, two Windows UI/test files, three incoming Mac51 files and this document are intended for this successor. Existing Source27 diagnostic changes and all other tracked source files are preserved. Complete actual Windows source acceptance is still required; Mac65 publication must complete first, and Windows then uses the existing R/P/Q publication chain and update channel.

## Actual activation

Root activated commit `b950fea4f937a599da63f0810fb2702b0a96f3ea`, tree `0c59614a4e334416ee779a078863d7c4bf51630d`, with ordered parents Windows27 and Mac51 above. The actual push run is [48472751412/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48472751412). At this handoff public readiness passed and the renderer job was in progress; no native or publication acceptance is claimed. The Windows fixture/owner/signed56 controlled suite passed 57/57; the incoming Mac fixture suite passed 5/5. Preserve this active combined candidate instead of launching another successor for the same two fixes.
