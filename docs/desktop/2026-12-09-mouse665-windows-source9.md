# Mouse65 Windows Source9 — original PNGs and causal Nora observations

Base: Windows Source8 `4507f914aba9c02d58169b292e4d02bf04a2cb31`, tree
`06dc6ac4f5a279c80597341651edfdd04d7a16f5`.

## Original PNG channel order

The site-accent fixture decoded original PNGs into BGRA and then swapped red
and blue a second time before the shared foreground matcher, which also expects
BGRA. Black/white title ink concealed the mismatch; an asymmetric dark-theme
neutral title exposed it. The producer now passes the decoded original bitmap
directly to that matcher. Native and shell PNG bytes, dimensions, provenance,
capture ordering, ink/contrast requirements and the per-channel tolerance of 2
are unchanged.

The same DOM producer now excludes zero-width or zero-height foreground
rectangles. Hidden descendants can report such empty bounds despite inherited
visible computed styles. Actual text, icons and controls with positive measured
areas remain in the foreground list. The independent reader still requires
positive rectangles; its predicates are unchanged.

The two-file donor patch is SHA256
`fc566229513269682281752fcc919b2c986d6b875a5fb25e0a64264eb433c657`.
Its Windows adaptation changes only the two fixture filenames. The existing
User32 inputs and own-HWND capture adapter remain intact. This two-file port
does not change product runtime or Nora first-frame budgets.

Local verification: all 10 site-accent Node tests passed. The added tests encode
real PNG bytes, use the actual BGRA decoder and glyph matcher at DPR1/DPR2,
preserve asymmetric light/dark neutral ink, and reject missing, channel-swapped
or solid false glyph regions. The DOM test retains positive visible bounds
while excluding a hidden zero-sized descendant. All 6 existing independent
Windows site-accent reader tests passed, including changed-pixel and native
provenance refusals. Syntax/whitespace checks passed. These portable tests do
not establish installed Windows acceptance.

## Source8 failure and causal observation intervals

Source8 run `48309969704`, attempt 1, failed in primary installed job
`148331570502`, step 11. Both published56 update paths passed, as did the
retained634/636 native capture phases. Candidate retained631 stopped during
the 20-page Nora phase, before restore, the 50-page workload, retained637 and
the new UI matrix. Renderer/contracts and public readiness jobs succeeded;
the dependent modern runner was skipped. Source8 remains failed.

The actual refusal was an invalid cross-process clock-order assumption.
The renderer before-read wall value was `1796823507024`, while the main
ledger start, recorded after that awaited read, was `1796823507019`.
Likewise, the renderer remained-read wall value was `1796823508084` and
the later main ledger end was `1796823508079`. Each own-process paired
clock series was consistent. A fixed allowance cannot establish a common
epoch between those processes.

The fixture now brackets each existing awaited renderer observation with
actual main paired clock readings. The producer and independent reader
require one main origin and monotonic ordering from the before-read through
ledger start, opened-read, remained-read and ledger end. There is no added
IPC, wait, retry or time allowance. Renderer clock integrity, fresh motion
generation, request/complete identity, native owners, complete bounded
capture counts, passive thumbnail arguments, streams and restoration guards
remain required.

Capture phase is now proved by the existing preview IPC. In the test-enabled
live path, its payload includes the actual current motion diagnostic and the
exact request/complete events. The trusted native handler observes the real
sender/frame and stamps receipt before serial work can wait. The original
frozen context follows each queued preview work; a later request for an
already pending page cannot relabel that work. The actual capture wrapper
reads this context only during the original synchronous native invocation.
It is cleared before awaiting that invocation's unchanged promise.

The independent reader joins the original motion trace and native owner and
requires strict causal order: renderer complete → observed send → actual
IPC receipt → original-work capture. Complete/send use one renderer origin;
receipt/capture use one main origin. Send must also precede the last observed
settled renderer state. Wall clocks remain raw diagnostics and are not used
to order those different processes. Missing, early, stale or foreign proof
is refused. A malformed diagnostic never suppresses the underlying preview
IPC or capture. No marker enters saved preferences, user profiles or UI
responses. The ordinary non-test path keeps its preview payload and policy.

Local clock verification passed 8 focused Node tests, 8 independent Python
phase tests and all 4 existing performance groups (47 controlled scenarios).
The shared burrow, preview and desktop suites had 117 passing tests and one
local dependency failure: the old transport snapshot test cannot load the
Electron module. The same single test, command and environment reproduce
that exact error at browser.cjs line 2 on immutable Source8. All new runtime
and service tests passed, including queued request A versus later request B,
cleanup before awaiting a native promise, trusted receipt before serial work,
and preservation of a request when its diagnostic throws. No dependency or
test gate was replaced. The phase tests accept independent renderer wall
offsets with valid causal proof and reject reversed same-process boundaries.

Original Source8 has neither the new brackets nor the IPC context and is not
reclassified. The original native artifact is `16288808965`,
51,810,173 bytes, SHA256
`f48876a2f32ac29e7455c18cecf345782532e6163e8a789c20ff44d567ab7501`;
the original candidate stress report is 521,377 bytes, SHA256
`9861871a48fab697f48818a5e3c2f7a87971c2cb2072019eaefb6a4a531b1b10`.

## Nora layer preparation

The reviewed shared three-file donor patch is SHA256
`0f72faa058229b31e7afe600e4b2bd229430f15694014749984e9f2b8cc6acdd`.
Its exact Windows port prepares the closed, clipped, inert layer and room
cards while the already-started native ownership acknowledgement is pending.
After that acknowledgement, it reconciles the latest room model and starts
the original animation. Refusal, cancellation and stale cleanup release only
their own preparation. No native page is captured, moved or replaced for
this preparation. The 300ms animation and 150ms native first-moving-frame
gate remain unchanged. Local controller tests passed; installed timing still
requires the new native run.

A new installed run must exercise the complete native matrix before release
acceptance. This preparation does not relabel earlier runs or original bytes.

## Mac36 ancestry and platform integration

The source commit merges the reviewed Windows9 tree with actual Mac36
`562be098748b3fa7879c83ce574ef44278f10748`. The ordinary three-way merge retains
Windows platform adaptations where historical feature ports overlap; reviewed
resolutions restore the complete Darwin capture lease, passive wheel callbacks,
Mac native export inventory and exact Mac-only native headers. Windows User32,
WIC/HEIF, acrylic/high-contrast, settingsReady, profile and private-window paths
remain intact. The shared drawer also retains the verified Mac no-blur rules.

Mac-only fixtures, original evidence and helper files are retained from the Mac
parent. Source-specific Windows fixtures remain authoritative for Windows.
The current main roadmap was read separately and preserved without replacing
concurrent Android work. Host resolutions passed114 focused tests with one
Windows-native-only skip on Linux, and received independent Windows review.

This ancestry merge is not a Mac publication claim. Both complete source runs
must succeed; the actual final Mac65 publication remains a Windows prerequisite.

### Integrated validation before activation

The existing 65-file Windows UI unit command was run once on the combined tree:
1120 passed, 4 failed and 3 skipped. All four failures were reproduced using
immutable Windows8 dependency bytes in the same local Node environment:
missing Electron in the transport test and its three capture-preservation
consequences. No package, mock or acceptance bypass was added. The hosted
workflow with its exact dependencies must still pass in full.

Two additional automatically merged native-contract test files were checked.
The current Mac native allowlist contains three Mouse65 owner/fullscreen flags
which the initial conflict resolution omitted from the expected test list.
Restoring exactly those three expectations preserved every CI/profile/version
guard; the affected file then passed all 15 tests. The native key test had
already passed. Existing original evidence logs retain their exact bytes,
including their historical whitespace; changed text passed whitespace checks.
