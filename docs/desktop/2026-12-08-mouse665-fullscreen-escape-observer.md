# Mouse65: actual native Escape observation

Source8 `50c75ef2f89255d0b113bad7c91be3b14a817415`, run
[47986331926/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47986331926)
failed the installed owner gate on a `before-input-event` **keyDown** assertion.
The archived `mouse665-fullscreen.json` instead shows the original CGEvent
Escape post, the owning WebContents9 `leave-html-full-screen`, its Escape
`keyUp`, the native `leave-full-screen` and exact restoration of the four
original page views. This is a failed gate, not an accepted source run.

The ordering is explained by the exact dependency, Electron44.5.0:
[`WebContents::PreHandleKeyboardEvent`](https://github.com/electron/electron/blob/v44.5.0/shell/browser/api/electron_api_web_contents.cc)
(blob `91683b6debb9ddf17e05481431d53f3415dce2e2`) calls the exclusive-access
handler before emitting `before-input-event`. A key handled there is not
emitted a second time. Mouse must retain the normal browser Escape behavior.

The replacement observer is a **passive local AppKit monitor**, enabled only
for the installed6.0.65 owner/fullscreen CI invocation. The [Apple event
monitor contract](https://developer.apple.com/library/archive/documentation/Cocoa/Conceptual/EventOverview/MonitoringEvents/MonitoringEvents.html)
defines its own-application scope. It returns the identical original event,
does not suppress/repost it, does not request permissions and does not read
characters. It records only Escape, for the already focused Mouse NSWindow.
The short-lived observer is removed immediately after that single down/up pair.

The existing CGEvent pair is tagged in CI-only `kCGEventSourceUserData` and
bound to both actual AppKit deliveries. The installed driver and independent
reader require the exact PID/window/tag/key/flags/order, original focused
responder for keyDown, matching WebContents keyUp and actual HTML exit. The
existing native fullscreen acknowledgements, original WebContents identities,
draft/cookie preservation, all chrome invisibility, OS frame pixels and exact
geometry restoration remain mandatory. A posted key alone is insufficient.

Local refusal contracts cover absent/duplicated/foreign/modified/late delivery,
missing release and unstopped observation. They do not prove native compilation,
installed AppKit delivery or physical-device acceptance; those remain pending
the next exact package run. Windows retains its previous native input gate in
this Mac-first checkpoint and needs its own dispatch-boundary observation.

Local verification: 18 Node contracts, 2 new Escape reader contracts, 18 retained owner reader contracts and 12 native-entrypoint contracts passed. No native Mac execution was available in this editing environment.
