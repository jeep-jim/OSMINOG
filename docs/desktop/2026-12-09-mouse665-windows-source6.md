# Mouse65 Windows Source6 — retained preparation, active tab colors and Nora

This successor preserves all staged preparation in tree
`dd3f8f64dbf1f97ffcc123f7d2b15b6f14801f01` over Source5
`71abc086ce584a3b3da14e8fed21038137f3bc4e`.

The latest complete Source5 run48024764129 failed in retained641 WRITE at
`Only the ordinary new tab is created`. The existing preparation already fixes
the logical inventory used by that fixture and separately verifies native page
retention. That correction remains unchanged; its two existing regressions
passed again. Later native phases still require this successor run.

Shared product changes match Mac Source33 `ffb6f3ae62ec61c664f7be0e4a7ab803365878c7`:
active tabs use current-document theme color or the existing favicon palette;
neutral/inactive tabs retain their ordinary paint; contrast and late-navigation
guards remain. Nora renders rooms once after its native acknowledgement and
starts the existing animation without duplicate DOM work. The original150ms
first-motion limit and page-preservation checks remain.

The Windows installed fixture uses the existing User32 input and own-window
capture paths, with its independent source reader. Windows-specific input,
package, AppID and published56 upgrade paths remain intact. Source and package
inventories include the new runtime and fixture files.

Local preparation:129 Node checks and5 independent Windows color-reader checks
passed; syntax and diff checks passed. This is not installed acceptance. The
source verification runs in parallel with Mac verification as allowed by the
task65 source plan. Final publication remains strictly Mac65 then Windows65,
using complete successful source and publisher runs with actual artifacts.
