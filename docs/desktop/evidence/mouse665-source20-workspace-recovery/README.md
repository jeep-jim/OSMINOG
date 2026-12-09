# Source20 workspace recovery

These are new readbacks after the execution environment restarted on2026-12-08. Frozen Git objects survived; temporary working directories and uncommitted popup work did not. The two original owned worktrees were reconstructed from their unchanged saved indices, then every tracked file was checked against its Git blob. Their own metadata/index backups were preserved first. No foreign worktree metadata was changed.

The Windows fixture review records a scoped test-harness repair and its byte-identical integrated tree. It does not turn failed attempt1 into a pass or accept a native build. The later complete preflight has separate original evidence. Popup reconstruction is owned by the original author and requires a new freeze and independent review. Erased logs are not reconstructed and presented as originals.
