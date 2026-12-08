# Windows65 Source4 original failure

Exact source `01314e9cfb65e332fb5c41753e7e1797d4feaac2`, run `48020559676/1`, completed FAILURE. Public job succeeded; UI job failed at mandatory portable step7; both installed Windows jobs were skipped. Chromium, Windows SDK compilation and installed-native acceptance did not execute.

The full decoded original job log retains Node totals: 934 tests, 930 passed, one failed, three skipped. It does not retain the failing test's name/assertion. The workflow redirected the complete TAP to a runner-local file, printed only its last100 lines, and uploaded only the not-yet-created renderer directory. The original warning confirms that no UI artifact was uploaded. This missing assertion is an evidence limitation, not a claim that the failure was a transient CI problem.

The sole available artifact is the public readiness ZIP. Its complete687 bytes and every member CRC/size/SHA were checked. Original ZIP, JSON, API metadata and full decoded job log are preserved here.

The separate Source5 preflight records a full-command local reproduction of a concrete missing helper in the existing Windows test VM. Its single-failure totals match Source4, but the lost CI assertion itself cannot be identified directly. Subsequent local success does not change this original run's FAILURE or prove installed Windows acceptance.
