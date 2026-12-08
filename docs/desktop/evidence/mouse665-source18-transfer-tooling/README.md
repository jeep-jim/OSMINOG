# Local Source18 transfer preparation

`prepare_transfer.py` reads pinned local Git objects and verifies the tracked
working tree. It writes only a fresh output directory outside the checkout.
It makes no network calls, uploads, commits, index changes, ref changes, or
activation decisions. It uses the Python standard library and local Git.

## Run after the final evidence commit

Pass the full final commit explicitly; the script has no default HEAD or
automatic ref resolution. Use a new output directory for every preparation.

```bash
python3 /mouse65-artifacts/source18-transfer-tooling/prepare_transfer.py \
  --repo /mouse65-artifacts/source18-prep \
  --base 3be3fd9179bef4f51c083b4a8d33d51bbf9208d8 \
  --expected-head FINAL_40_HEX_COMMIT_SHA \
  --output /mouse65-artifacts/source18-transfer-tooling/final-NEW_COMMIT_LABEL
```

Replace both placeholders with the frozen final commit and a fresh directory
label. A mismatched HEAD, dirty index, changed tracked file, wrong file mode,
unmerged index, unsupported tree entry, changed source during preparation, or
existing output directory causes refusal. Git is invoked with optional locks
disabled. The script independently hashes every tracked working file twice
and verifies the index bytes and HEAD remain unchanged. Untracked files are
not source entries; final evidence must be committed before final preparation.

## Output

- `manifest.json`: exact base/final commit and tree identities, every changed
  path, previous/current metadata, and a deduplicated blob inventory.
- `manifest.sha256`: SHA-256 of the exact serialized manifest.
- `chunks/<Git-blob-SHA1>/<six-digit-index>.json`: ordered content fragments.
- `report.json`: `verified-local-preparation` only after successful complete
  blob reconstruction and exact final Git-tree reconstruction.
- `FAILED.json`: an incomplete preparation, if a failure occurs after the new
  output directory is created. Such an output must not be used for transfer.

Every changed path is included, without documentation or filename filters.
Each path records its Git mode, blob SHA-1, full content byte count, SHA-256,
and deletion flag. Deleted entries have null current-content fields and retain
all previous metadata. New and modified entries reference full-file blobs,
not patches. Mode-only changes are retained. Equal blob IDs share one chunk
sequence while every path remains in the manifest.

UTF-8 content is split at no more than **15,000 decoded Unicode codepoints**
per fragment. ASCII JSON escaping preserves control characters, CRLF, and
astral characters; serialized JSON may be longer than the decoded content.
Binary or NUL-containing content uses base64, with at most **12,000 base64
characters** per fragment. Join decoded `content` strings in numeric index
order, then encode UTF-8 or decode base64 once. The saved JSON chunks are
individually byte-counted and hashed. Complete reconstructed blobs must match
both their Git blob SHA-1 and SHA-256 before use.

The script then applies every manifest path to the complete pinned base tree,
recreates Git tree objects with Git's directory ordering and file modes, and
requires the resulting root tree SHA-1 to equal the pinned final tree. This
also catches an omitted changed path or altered mode.

## Retained dry preparation

`dry-4ade95b8/` is the completed local dry preparation for
`4ade95b88a961eb7b6b983cc641b6a213c9d3d5c`, tree
`bc207113fe548e78f2c6397210f38b900018da98`, against the original `3be` base.
It contains 127 changed paths, 123 unique blobs, and 447 chunks. All 3,428
tracked working files (83,651,996 bytes) were verified twice.

Its manifest SHA-256 is
`f42f7af85bf30edd34978f340612404fe9339ca0962b9505f6cb71df1ce9df82`.
This is an old-source dry receipt, not a preparation or acceptance of the
future final Source18 commit. The integration owner must run a fresh
preparation after the final evidence commit and owns every subsequent API
write and activation decision.
