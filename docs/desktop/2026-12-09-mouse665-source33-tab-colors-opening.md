# Mouse65 Source33 — active website colors and one room render on opening

Source32 `50b4fdd935235d417ae1025a6e36501f24761bbc`, run
[48251112950/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48251112950),
finished FAILURE. Public readiness and portable contracts succeeded. The only
failed native functional step was owner continuity: the Nora gesture scenario
recorded first motion 176.8 ms after the trusted click, above the existing
150 ms limit. The original trace records 107.0 ms before the motion request.
The other native steps, including notebook, Finder drops and both published64
upgrades, succeeded. Later owner assertions were not reached, and the source
was not accepted for publication.

This successor removes duplicate room rendering before the native live-page
acknowledgement and a redundant layout request. It renders the latest room
state once after that acknowledgement, then starts the existing player.
Cancellation, native page ownership, masking, duration and the 150 ms budget
are unchanged. New page previews remain deferred until opening finishes.

The owner's active-tab color request is included: current-document theme color,
then existing favicon palette, with contrasting foreground. Only the active
tab is colored; internal and neutral pages retain their ordinary appearance.
Navigation and late favicon callbacks cannot repaint the wrong document.
Color metadata remains in memory. The installed native fixture checks actual
pixels and contrast in both themes and classic/grid layouts with an independent
reader. Its sources and runtime assets are included in the existing inventories.

Local preparation passed 75 runtime tests, 28 integrated JS checks, 4 independent
color-reader tests, 6 retained inventory checks, and 95 focused Nora/overlay
checks. Syntax and diff checks passed. These are local source results: native
latency, installed color acceptance and publication remain pending the new run.

Keep the original failed run and raw diagnostics. Publish macOS first, then
Windows using the same shared product changes, preserving existing profiles,
public predecessors and the other platform channels.
