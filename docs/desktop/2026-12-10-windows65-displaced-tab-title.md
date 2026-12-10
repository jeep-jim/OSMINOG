# Windows 6.0.65 — title of a tab opened under a stationary pointer

[Run 48514547534, attempt 1](https://github.com/jeep-jim/OSMINOG/actions/runs/48514547534) used execution ecaa4f3e76600443b6827e0820ee9ca9cd9113d7 and runtime 3657a8aca8591d40468ed274bbdf1ad4be266038. Evidence archive 16387544674 has SHA-256 19497604edfa02cbc3d433697478926c95b20e747a398d287dbfe49ac685fb23.

## What happened

The original room-capacity65.json records Ctrl down, T down, T up, Ctrl up and exactly one new-tab event. The first and twelfth images were saved with zero overlaps on both observation boundaries. The thirteenth case kept 12 windows in the room and 9 outside. Its first requested image was refused. The overlapping Mouse process window had class Chrome_WidgetWin_1, HWND 1311348 and screen bounds (665,39) at 97 × 25 pixels, offset (+10,+15) from the trusted click at (655,24).

In the 1200-pixel client, the plus moved from x=637 to x=612.875. The old click point (651,20) now hit an unnamed BUTTON. The new tab is at header index 12, immediately after the plus. With its width 28 and a four-pixel gap the plus ends at x=640.875 and the following tab starts at x=644.875. The click is 6.125 pixels into that tab. In icon density, mouse-613.css makes the title button cover the tab and puts the hover close control on the right. This supports a displaced title tooltip. The original evidence cannot identify the HWND role or the button class directly.

## Scope

After an actual Windows pointer click on the plus, preserve the original action and its promise. Browser rendering queues the header fit in mouse-613-ui.js. Hit-test the original client point on the next animation frame after the action resolves. Require the same room, currently selected result and a title button inside the header whose parent tab matches that result. Only then give this button an explicit empty title. Preserve the parent title used for dragging, visible text, accessible name, other labels and controls. Restore the current text as the title on pointer movement, a new press, key input, pointer cancellation, window blur, removal or selection change. Keyboard activation and other platforms retain their prior behavior.

The existing header suite exercises the real renderer and binding with a simulated DOM, action and frame queue. It covers late input, child and window blur, missing and unrelated hits, stale selection, refreshed labels, removal, keyboard activation and other platforms. The old source left the displaced title visible (16 of 17 tests passed). The candidate passes all 17. This does not prove native frame timing or a successful Windows capture. Original input, passive observation and acceptance checks are unchanged.
