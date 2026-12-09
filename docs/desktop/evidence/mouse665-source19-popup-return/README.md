# Source19 Google popup return: bounded installed-fixture repair

## Original result and scope

The immutable source is `4d664d3677bb49662e9d2eeecb906164f7aa5b69`, run
`48077834775/1`, native job `147525559077`. Its Notebook step failed before the
native-menu scenario. The failing semantic manager click is input index57 of58:
`posted:false`, no click events, and the original twelve-second trusted-pointer
wait expired. The owner window and WebContents were unfocused. The native key
window remained263, while the measured owner was209. The recorded pointer hit
the exposed own window; the data do not establish popup occlusion.

The real packaged Google popup had already been observed in the same process
and session: extension `aapbdbdomjkkjkaonfhkkikfgjllcleb`, version2.0.18,
BrowserWindow3, parent2, popup WebContents6 and owner WebContents2. Failure
screenshots were taken after the existing failure cleanup; they cannot prove
the popup's earlier visibility. No Control+A delivery conclusion follows from
this failure, because that later scenario was not reached.

Lossless originals are preserved by commit
`853b341ec533fa38c1fa3027869d51ccbb859e37` under
`docs/desktop/evidence/mouse665-source19-original-results/`. The compact facts
here identify the stored and decompressed SHA256 for each original used. The
early artifact is16176432648, 16,288,783bytes, SHA256
`2488a18aeceee10eec642e56196a79fb245f5d38f211a2058447a5118892993e`.
All92 early members agree with the corresponding committed full-native member
map. All509 original source hashes and226 packaged-source hashes were replayed
against exact source4d during recovery. Archive verification metadata is
preserved; this recovery did not download or rescan the full ZIP again.

## Change

Only the installed65 Google-popup return gains an activation phase. One normal
CGEvent click targets the existing inert toolbar drag handle. Before posting,
the helper requires the exact Google child, parent, session, URL, own PID,
native window IDs, current DOM/native geometry and actual WindowServer hit.
Native geometry is read again after the final awaited DOM read, with no await
between that final ownership check and the click.

Four passive lifecycle observations must confirm owner focus, child blur,
child-window closure and child-WebContents destruction. Native key-window and
geometry readbacks must agree. The activation is explicitly **not** a trusted
DOM click. Only then does the original strict manager-click helper run, with its
unchanged trusted DOM pointer/click acknowledgements. Both phases share one
absolute12000ms deadline. The generic helper accepts an optional earlier
deadline; callers which omit it retain their original behavior.

There is no programmatic focus, Escape fallback, success-path popup close,
deadline increase, input retry, product/native-addon change or pixel relaxation.
The independent reader requires the added activation record, identities,
chronology, lifecycle events and the bound original manager input.

## Verification and reconstruction provenance

The environment reset deleted the uncommitted original WIP and redirected test
logs. The original Git index matched4d. Peer-observed source fragments and the
documented final controls were used to reconstruct the patch. Exact equality
with the lost final WIP is not claimed. The peer fragment provenance and hashes
are preserved here. The old Python session55201 later returned exit0, but its
lost redirected output is not presented as a recovered raw log.

Fresh reconstructed checks are retained:

- Six focused Node tests pass: retained inactive-owner refusal before any click;
  native activation followed by the original semantic click; foreign-child,
  PID, hit and stale-geometry refusals; late-focus and surviving-popup refusals;
  shared-deadline enforcement; and actual inert DOM readback.
- Three focused Python methods pass, including the retained signed-source/icon
  checks and mandatory activation/lifecycle/deadline refusal controls.
- The actual new helper's portable output is accepted by the independent new
  reader. This executes explicit EventEmitter/native fixtures, not OS input.
- A controlled in-memory reordering demonstrates the geometry issue: reading
  native bounds before the last awaited DOM read allows one stale click before
  refusal; the fixed order refuses before any click. These are freshly
  reconstructed controls, not the lost earlier log or native Source19 output.
- The full old Node test file remains a byte-identical prefix. All20 existing
  Python test-method bodies remain AST-identical. Other reader bytes are exact
  after removing the new function and its single mandatory call. All five
  changed files were already in source ownership; the two installed helpers
  were already packaged-source-bound. No new runtime file is introduced.

The original Source19 activation absence is still refused. Actual execution of
this new activation route on macOS remains pending the next installed run.
These portable results do not establish whole-source acceptance, native-menu
capture success, physical-device verification or publication.
