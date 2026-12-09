# Source21 proposal after Source20 native cancellation

This is a local, reviewable proposal. It does not activate CI, change a remote ref,
pin a source, publish a package, or establish a successful installed run.

## Original Source20 outcome

Source20 is commit `5340e422cf21f1052cba6e13e88152d6ca29462e`, tree
`8f05395c1851893128875589c7bb6e6ab3179bdf`,
[run 48098884010, attempt 1](https://github.com/jeep-jim/OSMINOG/actions/runs/48098884010).
Its final run API reports `completed/failure`. Public job `147592435171` and
renderer job `147592434535` report success. Their independently checked results
are retained in [public readback](source20-public/readback-receipt.json) and
[renderer readback](source20-renderer/readback-receipt.json). The renderer reader
was invoked once on the original archive; its output matched the CI acceptance
bytes. These remain Source20 results, not proof for a later source or attempt.

The native job `147606235133` reports `completed/cancelled`, `steps=[]`,
`runner_id=0`, and an empty runner name. Its API creation time is `16:11:15Z` and
completion time is `16:26:17Z` on 2026-12-08: a difference of 902 seconds. The
`started_at` field equals the creation time; it is not treated as evidence of
application execution. See the [full original job](source20-native/api/cancel-native-job.json)
and [final run response](source20-native/api/cancel-run-api.json).

The native log request returned `404 BlobNotFound`. The connector did not expose
the check-run/annotations endpoints, and the public UI fetch was inaccessible.
The cause and cancelling actor are **unknown**. The run's initiating and
triggering actor fields do not identify who or what cancelled the job. No
product defect or native runtime result is inferred from this cancellation.

The observed artifact list contains only the public and renderer archives.
There is no native proof archive, early Notebook archive, or candidate package.
No native archive was downloaded. All 22 files listed by the original native
readback manifest, plus that manifest itself, are copied without modification
under `source20-native/`. Their [original receipt](source20-native/readback-receipt.json)
and [original manifest](source20-native/manifest.json) remain unchanged.
[copied-originals.json](copied-originals.json) records every copied byte identity.
The large public/renderer ZIPs are not duplicated here; their original artifact
IDs, full archive hashes, member maps and retained locations remain in the
corresponding readback receipts/manifests.

## Why a complete invocation is needed

The governing publisher was read, without invocation, at commit
`366b99ebe8d1463cbac5f070b2baa5b3b315f4ae`, tree
`45b058e8f3384b4f57523830c2b75fcc25b93107`.
[publisher-contract.json](publisher-contract.json) binds the full source-file
hash and exact relevant function excerpts from
[`tools/mouse665-macos-publish.py`](https://github.com/jeep-jim/OSMINOG/blob/366b99ebe8d1463cbac5f070b2baa5b3b315f4ae/tools/mouse665-macos-publish.py).

`configure()` requires exactly three source jobs: `public-readiness`,
`tv-contracts`, and `mouse-arm64`. It also requires four distinct artifacts:
the macOS candidate, macOS verification, renderer contracts, and public
readiness. The three proof archive names include the pinned attempt number.
`source_provenance()` requires the entire source attempt and each of those jobs
to have completed successfully with the same source SHA, run ID and attempt.
`verify_artifact_record()` binds each artifact to that source/run and requires
its creation/update times to fall inside its exact successful job interval.

A native-only or failed-jobs-only rerun would not recreate the already successful
public and renderer jobs and proof artifacts for the new attempt. Reusing their
attempt-1 results would violate these existing requirements. The current
publisher pin remains `template=true`, `readiness=NOT_READY`, with SHA-256
`ffc1ee02a7a21e268452c3794cbcd3712119d53af03274697770f4e4c29c65c0`.
It is not modified by this proposal.

The currently exposed GitHub connector capabilities offer single-job and
failed-jobs reruns, but no callable whole-run rerun or workflow-dispatch write
method. This is an observation about the available session interface, not a
claim that GitHub has no such API. The exact capability descriptions are retained
in [workflow-tool-capabilities.json](workflow-tool-capabilities.json). No write
method was invoked. The workflow already declares `workflow_dispatch`; that
declaration is unchanged.

The only existing-file change is two documentary comment lines at the start of
`.github/workflows/mouse-macos-ui65.yml`. If the parent later activates this
reviewed proposal on the existing source branch, the unchanged push path filter
will request a fresh complete invocation. This does not establish or repair the
unknown cancellation cause, guarantee runner availability, or relax any gate.

## Exact scope and local inspection

[workflow-comment.patch](workflow-comment.patch) contains the entire workflow
change. Removing the two added comment lines restores every original workflow
byte. Both complete YAML documents and all job objects parse identically; labels,
commands, deadlines, conditions, permissions and concurrency are unchanged.
The native runner remains `macos-26`.

The actual source metadata entry point yields 509 owned files. All 508 other
owned files retain their exact Git blob, SHA-256 and file mode. The 226 packaged
files are all unchanged. Full per-file results are in
[source-comparison.json](source-comparison.json); the workflow comparison is in
[workflow-comparison.json](workflow-comparison.json). The new documentation
does not alter either metadata set.

Only file identities, source predicates and YAML structure were inspected.
No test suite, renderer fixture, browser, native input, package build, remote CI
action or publisher action was run. The existing Source20 failure remains
preserved. Actual native acceptance and all later publication gates remain
required.
