# Existing backend checks included in Windows CI

The prepared Windows workflow already invoked extension UI and Web Store manager tests but omitted the existing `desktop/mouse-extensions.test.cjs` backend family. Mac Source19 explicitly includes that same family. Its current tests cover managed extension verification, enabled/pinned state and the bundled default's one-time restore, removal and normal/private profile boundaries.

The Windows mandatory Node command now includes that one existing file. Removing exactly that filename from the new YAML restores the previous workflow bytes; all six original commands, native checks, timeouts, artifacts and other test filenames remain. No test implementation, packaged runtime or dependency version changes.

The complete six-command portable step will run on the resulting frozen Windows source. This documentary change claims no new test result or native acceptance.
