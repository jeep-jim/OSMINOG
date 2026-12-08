# Windows continuation recovery checkpoint

This is an inactive recovery envelope for the continuation team's Plugins/default Translate/native-proof/bootstrap changes and their original evidence. It does not replace or activate canonical Windows Source6. Existing header, temperature, notebook and swipe work in the base is retained.

- Base commit: `eb56117c4747d7542f48ad55d8a93692a66540bc`.
- Target commit: `590ffcef4426a73d904ca66beedc3ec12a19218f`.
- Required target tree: `96103092b6877a24a781d5657bb4ab994871d3ad`.
- Patch: `continuation-from-eb56117c.patch`, 271514 bytes, SHA256 `ac70c5283f7998fddba9f81c69b0b1df0e1fd32e03f1f06c7fdc09f664960ff4`.

The target adds all 17 original backend evidence files from `6d2c15576762f86739cadcf6a0776ca1dd252966` to the previously approved checkpoint `24a692f3935d503c1459402affdcd14ec3661b4d`. This add-only step changes no runtime. The cumulative patch contains 47 of the 48 changed paths from the base. Its only omitted path is the signed binary below. This recovery envelope itself is outside the target tree to avoid a recursive patch.

## Required exact CRX blob

- Path: `desktop/mouse/extension-defaults/google-translate.crx`
- Mode: `100644`
- Git blob: `e0070db4ae6e107d66399f641b8c55774133f343`
- Size: 1156366 bytes
- SHA256: `f2717e06e01c458959f5935c45eb2bff9286ca66cff0fc51980803f3a3dbd1fd`

The exact blob is separately retained in the inactive remote handoff. Before reconstruction, the own clone must contain the base commit and this blob. If restoring from the separate CRX bytes, check the size and SHA256 above, then require `git hash-object -w /absolute/path/google-translate.crx` to return the exact blob ID. No download or new network installation is required by the restored application.

## Reconstruct in an isolated index

Run inside an own clone containing those Git objects. Set the absolute patch path below. The subshell confines `GIT_INDEX_FILE`; these commands do not update any branch, normal index or worktree.

```sh
(
  set -eu
  recovery_patch=/absolute/path/continuation-from-eb56117c.patch
  recovery_index_dir=$(mktemp -d)
  trap 'rm -rf "$recovery_index_dir"' EXIT
  export GIT_INDEX_FILE="$recovery_index_dir/index"
  git cat-file -e eb56117c4747d7542f48ad55d8a93692a66540bc^{commit}
  git cat-file -e e0070db4ae6e107d66399f641b8c55774133f343^{blob}
  git read-tree eb56117c4747d7542f48ad55d8a93692a66540bc
  git apply --cached --whitespace=nowarn "$recovery_patch"
  git update-index --add --cacheinfo 100644,e0070db4ae6e107d66399f641b8c55774133f343,desktop/mouse/extension-defaults/google-translate.crx
  recovery_tree=$(git write-tree)
  test "$recovery_tree" = 96103092b6877a24a781d5657bb4ab994871d3ad
  printf '%s\n' "$recovery_tree"
)
```

This exact sequence was executed successfully in a separately created temporary index. The ordinary index bytes remained unchanged. Original logs retain their original whitespace; do not apply whitespace fixes to the patch. Exact tree equality establishes snapshot reconstruction, not recreation of the original commit ancestry.

No test suite, CI, source activation or publication was run for this recovery envelope. Installed combined-source acceptance remains pending.
