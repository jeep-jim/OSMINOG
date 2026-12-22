# Mouse — публикация Windows 6.0.149 / macOS 6.0.152

22.12.2026. Владелец разрешил публикацию обоих выпусков.

## Windows 6.0.149

[PR #248](https://github.com/jeep-jim/OSMINOG/pull/248), source `ec4c27a9df8d24ea0a372e6dc370c80e7e6eba37`, [package checks 51073025756/1](https://github.com/jeep-jim/OSMINOG/actions/runs/51073025756) SUCCESS; Office51073025943, native51073025801, regression51073025811 SUCCESS. 100/100 local tests; packaged correction, first click, long phrase and ProseMirror PASS. Publisher `343e2886b0c7d4b92abfd72152867d0d6863255e` / [51084549144](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/51084549144): fresh install and 148→149 profile PASS; public feed readback 6.0.149, actual EXE 184118846 B, sha256 e1b3973f11205cb6175dbf4778223598dff33ec7e5b025db332a88f4f21c134b, site verification currently running. Physical PC acceptance not yet performed.

## Mac 6.0.152

[PR #247](https://github.com/jeep-jim/OSMINOG/pull/247), source `e62e5a019b725c2b2259b107ea02082472b30de7`. Real CSS/Office [51071845617](https://github.com/jeep-jim/OSMINOG/actions/runs/51071845617) PASS. Mac [51071845405](https://github.com/jeep-jim/OSMINOG/actions/runs/51071845405) first attempt cancelled before tests, attempt 2 queued; publisher `756406aee693371805cf9c8a992e2878bc5e5a15` / [51084842245](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/51084842245) waits for exact attempt2, native/fresh-install/actual 151→152 Update/profile gates, then verifies bytes and advances only Mac feed. Mac151 and independent Connector0.1.0 remain published. No release claim until feed readback and site verification; no change to Windows/Linux/Android or connector channel by Mac publisher.

REG automatic package cleanup remains separate #244; do not remove active releases or updater baselines manually.
