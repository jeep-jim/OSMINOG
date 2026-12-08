# Source18: close the observed new tab by identity

The original installed macOS UI scenario remains **FAILED**. Run `48056171123/1`, source `2d9230e32e9f6a58782b0db0c313d2c172363121`, artifact `16164724781` is fully downloaded and independently checked: 1,997,025 bytes, SHA256 `6e10766eb8106a5327b64c0c28b69ff302b052fc98d77bd29c74c80c35540189`, 35 members, all ZIP CRCs and extracted member SHA256 values verified. Original files remain under `/mouse65-artifacts/source18/ui-early/`. The manifests and exact small failure observations are retained here.

The failure precedes Home69. The last three trusted native clicks are new tab, return to grid, and open the outside-room drawer. The native probe then compares its last row with the new tab's ID. That last row is the pre-existing outside tab. No native close click occurred, and `roomTabs` did not return its completed receipt. Capacity, Home, the subsequent Glass matrix, temperature matrix and READ were not reached by this UI scenario. No installed stack was retained; the location is determined by the last recorded input, the exact bound source and the equality values.

The accepted product change inserts a fresh tab at the room boundary before the old outside tab. Once the temporary tab is deliberately released from the grid, the real `MouseTabOrder` and `MouseRoomTabs.partition` functions produce `[new, old]`. `causal-replay.json` reconstructs this order with the original Source18 UUIDs and source hashes. It is a source-level replay, not a fabricated native state receipt. Source17's original complete room-tabs receipt shows its former append order and successful tail close; Source17 still failed later at its original Home witness.

The repair changes only the existing installed probe and independent reader. It derives the sole fresh ID from the complete before/after identity delta, checks every old ID, placement and the correct new boundary order, preserves that order when returning to the original two-pane grid, requires exactly one matching row control, and issues the existing real click to that ID. The reader independently requires the same ID-bound selector. Original count, layout, pins, cached page, live-state restoration, source/package, input-delivery and deadline guards remain. Product code, Home, native input helpers, workflow and pixel tolerances are unchanged.

Two focused cases in existing test files were run. The unchanged native probe reproduces the old-ID/new-ID mismatch; its corrected counterpart passes and rejects five invalid identity/row cases before close input. The unchanged reader refuses the new target; the corrected reader passes and rejects twelve identity, order, selector and exact-count mutations. The original test bodies remain byte-for-byte unchanged. A preliminary fixture chronology failure is also preserved and explicitly excluded from product/acceptance conclusions. No broad suite or installed rerun was executed here.

The original-source replay can be repeated with:

```bash
node causal-replay.cjs /mouse65-artifacts/source18-prep /mouse65-artifacts/source18/ui-early/files/installed-write.json /mouse65-artifacts/source18/ui-early/files/summary.json
```

The two focused commands are recorded with exact return codes and log hashes in `before-node.json`, `after-node.json`, `before-python.json`, and `after-python.json`. The final source/package closure is unchanged at 491/226 paths; all four modified code/test files are already covered. This checkpoint supports integration review only. It does not relabel either original failed source run or approve publication.
