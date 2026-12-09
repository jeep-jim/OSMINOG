# Windows drawer close lifetime

This is the explicit Windows port of reviewed Mac fix `0bbb1602733ae731701a6bdf855c0d8dece5fc68`, applied to frozen Windows assembly `49d34dc335bc04d874d3d031bee902fc16dd2f6d`.

Mac Source19 actually closed the selected outside tab and then its old proof dereferenced `target.view.webContents` after the view had released that property. Windows had the same source-level predicate; no actual Windows failure is claimed. The Windows native helper now retains the selected original WebContents before the native click and requires both absence of its tab ID and destruction of that same retained object. All other native input, geometry, pixels, expected membership, deadlines, cleanup and reader checks remain unchanged.

The existing test family receives the exact Mac lifecycle regression, with only its title and helper filename adapted to Windows. It executes the actual Windows helper close block and the actual production Browser close/destroy code across five lifecycle modes: immediate destruction, delayed destruction, no destruction, foreign current contents and a still-listed tab. The unmodified Windows helper failed with the original TypeError; the repaired helper passes. Both logs are retained. This is a portable boundary test, not Windows or Electron execution.

Exactly two existing paths change. All prior test bytes are preserved as a prefix. All 2200 other source hashes match the previous reviewed assembly; total source2202/package622 remain unchanged. The native smoke helper is one of the packaged files and its changed hash is explicitly included. No accepted Mac parent, remote ref, source CI or publisher activation is added.

`mac-origin-receipt.json` remains the original Mac evidence with its own scope. `receipt.json`, the complete after-source map and `manifest.json` record the Windows port. Final Windows native acceptance remains pending.
