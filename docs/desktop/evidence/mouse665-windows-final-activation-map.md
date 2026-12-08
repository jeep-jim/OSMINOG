# Windows65 — conditional final activation map

This map binds the completed inactive preparation handoffs. Actual native source acceptance and release publication remain **PENDING**.

| Preparation authority | Actual immutable commit | Exact inactive ref |
| --- | --- | --- |
| Final twelve notes / publisher reader | `08109caf186093de86adff734a3fd40d953fca58` | `refs/heads/fix/mouse65-windows-final-notes-20261208` |
| R4 source reviewer | `b7c88b3d8c6d10bda914726b69aa5120e607eae1` | `refs/heads/fix/mouse65-windows-final-source-review-20261208` |
| Q4 publication reviewer | `688fc21a7ccb68bcd2828f97f223273601a226c1` | `refs/heads/fix/mouse65-windows-final-publication-review-20261208` |
| T4 final audit | `98a35bc900708e041860475a60822389dc2b5028` | `refs/heads/fix/mouse65-windows-final-audit-20261208` |

The final preparation base is **98a35bc9**, tree `1a490e4c3319b4934ad6393d9b340a05571f589d`, sole parent Q4 `688fc21a…`. It supersedes preparation `080938dd32ea0d3b3147b8bfbd2175e73b296844` for the final notes and reviewer metadata. Application code remains **f9448d9d741d7e432004980e0fc583facb0b08a6**, with staged tree **1afb60f8f51b55ce1793bec5b09a8016cad09e6b**.

## Required sequence

1. Complete and independently accept the **actual Mac publication**, including its exact source and release evidence.
2. Review any relevant Mac delta against Windows f944/tree1afb. Add the **actual accepted and published Mac source as a real ancestor before Windows CI**, using fresh active-ref checks; the later source commit is an observed future value.
3. Complete the **four Windows source jobs** and independently verify all five original archives, including both native runner generations, owner continuity, actual56 update and signed56 migration.
4. Execute **R4 b7**, using **publisher reader081** and actual source/Mac bindings. Its successful accepted-pin carries all **twelve notes**.
5. Use that **exact pin** for all **five Windows publisher jobs**, including fresh installed and public/site evidence.
6. Execute **Q4 688**, preserving full activated-pin versus accepted-pin equality and every native/raw/public check.
7. Assemble with **T4 98** only from complete actual R4/Q4 outputs and original API/log observations. Missing evidence stays `PENDING_EVIDENCE`.

Execution branches remain `mouse/windows65-session-continuity`, `mouse/review65-windows-source`, `mouse/publish65-windows-session` and `mouse/review65-windows-publication`. The inactive handoff refs above do not activate them.

## Closed template and evidence bindings

`tools/mouse665-windows-pin.json` remains **NOT_READY**, `template: true`, with null source/run/attempt and twelve entries. Exact readback: **4,349 bytes**, SHA256 `5f4ddfa4e0731defcd47376ac7a9747e58b161c117eb62d42e964bdc37e7d2b7`, Git blob `1f18e09126104c4048d833b05ae9e371082c20ca`.

The adjacent JSON binds each actual commit/tree/parent and exact ref to the preserved root readback records, with original file size/SHA256 and selectors. It also binds every changed-file readback. All four preserved push-run observations are empty; these are recorded observations, not a claim about future runs.

This map was written from existing local records. No fetch, history operation, test, source change, CI, publication, readiness promotion or remote mutation was performed. The previous frozen maps and evidence remain unchanged.
