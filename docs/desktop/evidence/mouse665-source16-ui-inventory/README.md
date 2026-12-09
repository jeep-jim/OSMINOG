# Source16: full UI inventory refused after installed WRITE and READ

The original source is `a72dcbd306abd3969b5366917fdba0dd3cb436fd`,
[run 48023281778, attempt 1](https://github.com/jeep-jim/OSMINOG/actions/runs/48023281778).
Native job `147334010080`, step 12, failed. Both original installed app reports
record `pass: true`; their logs contain the WRITE/READ success markers. These
component results do not change the failed UI step or accept the source run.

The complete early UI archive is artifact `16151474797`,
`mouse65-macos-ui-failure-diagnostics-1`, 15,157,959 bytes, SHA-256
`898bc35638ed3a6008a654a933f80eb4be3c3a0b66c872128a27a695a3767806`.
All 130 member CRCs, SHA-256 values and extracted bytes were checked. Original
member metadata is retained in
[`mouse665-ui-source16-inventory.json`](../../../../tools/fixtures/mouse665-ui-source16-inventory.json).

## Reproduced refusal and narrow repair

The unchanged Source16 `inventory()` raises
`Mac62 native: missing/bloated proof inventory` on these exact 130 files. Its
limit of 106 counted the retained 100 files and six new temperature PNGs but
omitted the already required Glass and room-capacity PNGs:

| Required category | Files |
| --- | ---: |
| Retained UI, profile, connections, previews and inspection | 100 |
| Glass paint/under pairs: four WRITE and five READ | 18 |
| Capacity 1/12/13 captures in WRITE and READ | 6 |
| Light/dark/Glass temperature captures in WRITE and READ | 6 |
| Total | 130 |

The repair derives the finite limit from these categories. It retains every
file, every identity/hash, the regular-file and size checks, the root-only
summary exclusion and all required native assertions. The first extra file,
number 131, is refused. No UI/runtime file or workflow condition changes.

Source16 calls `inventory()` before writing `summary.json`, and repeats it in
the exception handler. Both calls refuse the same file count; the original
archive has no summary. At this diagnostic checkpoint the running job-log
endpoint returned `BlobNotFound`; the CI traceback was not available. The
failure above is an exact local replay of the original function on the original
bytes, not a claimed quotation of an unavailable CI traceback.

After the native job finished, its complete original log became available.
The retained `../mouse665-source16-originals/native-job-147334010080.log`
now confirms both exact106-file refusals, first in the normal path and then in
the exception handler. This later evidence supports the earlier reproduction;
it does not alter the historical checkpoint or create a successful summary.

## Verification

The six focused tests passed:

```sh
python3 -B -m unittest discover -s tools -p test_mouse665_ui_inventory.py -v
```

They use the actual original member names with explicitly synthetic small
bodies, require all 130 identities, refuse an additional ordinary file or
nested summary, and retain symlink, size and SHA-256 checks. The test and original
manifest are included in the source fingerprint closure and the existing
`test_mouse665_*.py` discovery.

[`receipt.json`](receipt.json) separately records a replay on all original file
bytes. The patched inventory equals every original name, byte count and SHA-256.
A temporary complete copy plus a 131st file is refused; the originals remain
unchanged and the temporary copy is removed. Reproduce it with the original
archive extraction and a clean exact Source16 checkout:

```sh
python3 -B docs/desktop/evidence/mouse665-source16-ui-inventory/replay.py \
  --original /path/to/original-source16-ui/files \
  --original-source-tree /path/to/exact-a72dcbd3-checkout \
  --output /path/to/new-inventory-replay.json
```

This replay does not run the test suite or create a candidate summary. It does
not accept Source16, activate a source branch, update a pin or publish a release.

Before the inventory repair, separate unchanged component readers passed on
the original installed evidence: 16 room transitions in each process, 12 tone
edits in WRITE, six theme PNGs and guest bindings, distinct-process restoration,
nine Glass paint/under pairs, native material observations and both first native
Nora frames/footer joins. The separate component receipt is 25,852 bytes,
SHA-256 `86899cafee97cdc65fc0b2169f813caed2f8e09cf0663ba5378bfd18c57561fb`;
its `wholeUIAcceptance` remains false.
