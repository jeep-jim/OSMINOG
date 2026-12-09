# Source19 actual owner close failure and Source20 proof repair

Original source `4d664d3677bb49662e9d2eeecb906164f7aa5b69`, run48077834775/1, owner PID37709. Early artifact16176204586 is exactly1,386,303bytes with SHA-256 `3db4178b99b4b6d07cbeb8aaf106ab52b86f7cdb4331d6ed5b63c33126cc951b`. All48 ZIP members, CRCs, safe paths, extracted bytes and518 source hashes were independently checked. Relevant originals are preserved byte-for-byte, using deterministic gzip for larger files; the original full ZIP and PNGs remain in the shared verified Source19 archive.

## Actual first failure

The native close click was posted and observed as trusted/matching on the last outside card. The subsequent helper predicate threw `TypeError: Cannot read properties of undefined (reading 'isDestroyed')` at installed `mouse-665-fullscreen-smoke.cjs:258:416`. It was evaluating `!browser.tabs.has(last.id) && target.view.webContents.isDestroyed()`. Reaching the right operand establishes that the ID was already absent from the browser map; the exact error establishes that the subsequently read `target.view.webContents` was undefined. It does not establish the destroyed state of a retained WebContents, because this helper had not retained that object here.

The production close branch removes the tab, calls `Browser.destroy`, removes its native view and closes its WebContents. Those product methods are unchanged. The repair captures the actual selected WebContents before the existing click, records its same ID, and checks `isDestroyed()` on that retained object after the click. The independent requirement that the tab be absent from the map remains in the same predicate. There is no optional-access success fallback, new input, wait extension or reader change.

## Completed component evidence and incomplete owner gate

The unchanged Source19 reader independently accepts all8 original OS crops/masks/PNG witnesses, both actual Escape deliveries, four page/native-view identity transitions and exact restored geometry, headers13/100/101, and both drawer style/control observations. The sidebar first attempt compares243,694 pixels with0 mismatches at unchanged tolerance2, including84 alpha pixels bound to the current native/guest underlay proof. All267 drawer controls have the required material. The old Source18 sidebar attempts had6212,6212,5260,5260,5260,5260 mismatches and remained rejected.

The original whole fullscreen/owner receipt is still rejected. Its `passed:false` and missing `completedAt` are unchanged. No after-close identity snapshot, full input interval, later gesture sequence, later account launch or A/B/A workspace acceptance is invented.

## Focused regression

One existing-family Node test executes the actual source-extracted installed close block plus the actual production Browser close/destroy methods. Its native-view stand-in models the undefined post-close property observed in Source19. It covers immediate and delayed destruction, and refuses an undestroyed retained object, a foreign current WebContents and a still-listed tab. It also preserves the other account page and the single original click/receipt.

Exact original Source19 producer bytes fail this test with the same TypeError. The repaired producer passes all five modes. Original negative and positive logs and the bounded original-source hook are retained. This is a portable regression, not a fresh installed Mac run.

Only two existing source/test files change. Reversing the three identifier substitutions recovers the exact original producer; removing the one new test recovers all original tests. Source509/owner518/package226 closure already covers both paths and the Browser dependency. Product code, independent readers, source workflow, inputs, geometry, pixels and deadlines remain unchanged. Actual successor native execution is pending.

The Windows3add predicate was compared and has the same lifetime risk in its Windows helper. The frozen Windows branch was not modified; its owner received the exact scope for explicit integration. No actual Windows failure is claimed.
