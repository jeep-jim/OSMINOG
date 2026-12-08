# Mouse65 native queue metadata diagnostic — local proposal

This proposal is based on the unchanged Source21 commit `06bc6f49ee9df9ff942dfe2199518adf735cae61`. It has not been pushed or run. It does not supply a Mouse acceptance result or change any source/native/publisher gate.

## Observed problem

Source20 run `48098884010/1` ended in failure; its native job was cancelled with an empty steps array and no assigned runner recorded. Source21 run `48110183678/1` has the same observed outcome. Source20's API created-to-completed interval is 902 seconds; Source21's is 1116 seconds. These different intervals do not establish an automatic cancellation timer. The cancellation cause and cancelling actor remain unknown. The initiating/triggering actor is not evidence of who cancelled a job.

Source21's independently verified public and renderer artifacts remain valid observations of those jobs. They do not establish native execution. Original readback receipts and terminal API observations are copied byte-for-byte under `originals/`; older Source20 originals already belong to the base commit's `mouse665-source21-queue-recovery` evidence directory.

## Proposed normal read-only route

GitHub documents `GITHUB_TOKEN` as a repository-scoped GitHub App installation token. Its Actions job/run GET endpoints support installation tokens with Actions read; the check-run and annotation GET endpoints support Checks read. The proposed workflow requests exactly those two read permissions. All unspecified permissions, including Contents, remain none. It does not create or extract a credential, request broader access, or access another repository. The existing connector's unsupported-endpoint response does not establish that GitHub itself refused this access.

The workflow is confined to push events on `mouse/diagnose65-native-queue` that change its exact workflow file. All 66 existing workflow files and their triggers were inspected at the exact base. None of their 57 push filters match that branch; no existing workflow has a chained completion/create/check event. The proposed workflow is the sole matching workflow in this tree. This inventory describes the inspected repository tree, not unknown organization-level automation.

One `ubuntu-24.04` job reads only the two fixed run IDs above, attempt 1, their complete jobs page, the one matching native job, its validated same-repository numeric check URL, and one annotations page. The observed statuses are preserved rather than required to succeed. There is no checkout, app, build, product test, native input, service probe, account action, dispatch, rerun, cancellation or publication. The only write outside the runner's fresh temporary directory is upload of the diagnostic artifact by `actions/upload-artifact@v4`.

## Bounds and privacy

The collector has a 90-second total timer, at most 12 GET calls, an 8-second request timer, and at most 1 MiB per response. Jobs and annotations are limited to one page of 100 items. A count larger than the retained page is explicitly incomplete. Requests have no body, allow only fixed/validated API paths, disable proxy discovery, and never follow redirects. The independent diagnostic job has a five-minute bound, including its artifact upload; source/native job limits are unchanged.

Each request records status, timestamps, body byte count/hash, and only Date, GitHub request ID and rate-limit/retry headers. Authorization, cookies, redirect locations, exception messages and environment dumps are excluded. Safe bounded UTF-8 response bytes, including non-JSON HTTP errors, are retained unchanged. JSON is also inspected after decoding. A response that contains credential/signed-storage indicators, is not UTF-8, or exceeds the body limit is withheld with explicit reason and observed-prefix byte count/hash. Such a response cannot produce a complete diagnostic. No claim is made that every possible response can be preserved in full. Diagnostic bodies are never printed to the job log.

The bounded endpoint may still be unavailable, denied, incomplete or contain no explanation. Those outcomes remain data; they neither prove a product defect nor authorize a source retry or publication.

## Local validation

`offline-controls.py` loads the exact embedded Python from the proposed workflow. Its transport is replaced by memory responses before any `open` call. The controls exercise both fixed run chains, raw 403 and plain-text refusals, URL/repository rejection, no redirects, header/token protection, body/time/call/page caps and strict attempt typing. They use an artificial marker and make zero network calls. They are proposal checks, not GitHub execution or Mouse tests. Source closure and the complete workflow inventory are recorded separately.

## Primary references

- GITHUB_TOKEN repository scope and installation-token identity: <https://docs.github.com/en/actions/concepts/security/github_token>
- Explicit workflow permissions and unspecified permissions: <https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#permissions>
- Workflow run and attempt read endpoints: <https://docs.github.com/en/rest/actions/workflow-runs>
- Attempt jobs and job read endpoints: <https://docs.github.com/en/rest/actions/workflow-jobs>
- Check-run and annotations read endpoints: <https://docs.github.com/en/rest/checks/runs>
- Push branch/path filters: <https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#onpushbranchestagsbranches-ignoretags-ignore>

These references establish a supported API design. They do not establish that the proposed workflow has executed or explain the cancellations.
