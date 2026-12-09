# Mouse65 Windows Source14: observe document WebContents allocations

Source13 `23b84d6a4844823675c6d775ade2205f74dd4476`, run
`48362535802/1`, failed in native job `148521058783` at the retained632
document assertion `PDF/Word/Excel allocate no additional WebContents`.
The original global inventory diff removes expected ID12; it shows no added
ID. ID12 is already absent from the browser-owned inventory in the earlier
`shellBefore` receipt. All14 tab/WebContents pairs in that receipt remain in
the failure observation. The original producer did not save global object
metadata or a creation/retirement ledger, so ID12's origin is unknown. This
change does not retrospectively accept Source13 or assign that object a role.

Source13 retained631 and retained637 passed complete20/50-page workloads.
The median differences from published56 were +1.5859ms and +0.6458ms, within
the unchanged16.6667ms allowance. Retained638 completed both processes and
all six new-tab cases; the repaired grid-light collector observed six SVG
icons. The outer new65 feature sequence and modern Windows job were not
accepted by the failed whole run.

The current Windows65 document fixture now observes `web-contents-created`
from before its original baseline snapshot through the final PDF/Word/Excel
snapshot. It requires zero allocations, including objects created and closed
inside that interval. Strong references and object identity tokens retain
the exact shell and all initial browser tab/provider objects and their
WebContents. Existing browser tab, page identity, view-only, native input,
geometry, restoration and timing checks remain in place.

The raw report records both global inventories and actual `destroyed` events
with metadata from each object's first observation. A pre-existing unowned
object may leave only with its matching retirement event. A missing owned
object, replacement, unobserved departure or new object fails. Surviving
objects retain their actual type and session identity; ordinary URL changes
remain diagnostic. Observer errors are recorded without throwing into native
creation, and listeners are removed synchronously after the final read or on
failure, before fixture cleanup changes the inventory.

The existing retained-write Python consumer independently checks these raw
facts against the actual process PID and execution identity, and binds them
to the document pane inventories and report digest. A successful-looking old
report without the new observation is refused. No standalone gate, workflow,
runtime, historical632/664/Mac fixture or publication authority changes.

Local verification: the existing Windows documents Node suite passed9 tests;
its Windows-only PowerShell ABI test was skipped on this Linux host. The
existing Python documents suite passed10 tests. Controls cover transient
creation during either snapshot and document work, owned loss and same-ID
object replacement, valid observed unowned retirement, strict identity types,
initial/final observation errors and listener cleanup. These are controlled
unit fixtures, not installed Windows acceptance.

Source14 retains Source13's actual Mac39 ancestry. A fresh complete source
run with all four required jobs is still necessary before publication; the
original Source13 failure and original archive remain unchanged.
