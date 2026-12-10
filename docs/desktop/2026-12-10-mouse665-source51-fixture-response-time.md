# Mouse65 Source51 — response-header timestamps in the owned fixture

## Original failure

Mac Source50 `a17c01d189f224f6962c79e08911eda2572162b6` completed all three source jobs in [48459911048/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48459911048). Its publisher `971ff15848fa8027989c29bb901b786b44943c89`, [48466452394/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/48466452394), remains **FAILURE**. Fresh notebook and document steps passed; owner step 12 failed in the independent fixture reader. Publication and website jobs were skipped.

The original native ZIP is artifact 16365082206, 30,317,323 bytes, SHA-256 `d1f0e5b099c0183a4b1f3eafb0b17ffd31b77c2afee885350d3690f73f46de50`. All 309 members passed CRC after complete size/hash and safe-name checks. The original log is 70,586 bytes, SHA-256 `bddba23ca70735937fa3be075a123a5c22e0f6f02187edd56e109c769e7ffa1e` (Releases blob `bcaba9940211b1bd607bb626d23e0332d058ebcf`).

In `account665-write.json`, the real PUT interval is [1796875549982, 1796875549991]. The fixture recorded accepted PUT 200 at 1796875549992: **one millisecond after the client completion**. Its actual revision GET 200 at 1796875550004 and sync GET 200 at 1796875550009 exist within the poll ending 1796875550016. Thus the strict PUT-window match is empty. All six raw owner/workspace producers reported success, but this does not override the independent reader or the whole failed publisher.

The fixture previously sampled `Date.now()` in its response `finish` listener. The installed client records completion after consuming the HTTP result. These are separate observation boundaries. The raw record does not establish a clock-adjustment cause.

## Scoped correction

Only the owned HTTP fixture and its existing transport tests change. The recorder samples time immediately before the first successful `writeHead` delegation and captures the resulting committed status. Node's implicit response-header path is covered as well. A row is still emitted only after the real response `finish`; aborted responses and failed header writes cannot manufacture accepted rows.

An internal header sequence orders completed records when finish bookkeeping runs out of order. The sequence is not archived. The five sanitized ledger fields remain unchanged. Ordering uses that sequence, not timestamp sorting, so a backwards wall clock remains visible to the unchanged chronology reader.

The independent reader, request windows, required PUT and both GETs, source/native acceptance, product code, and workflow are unchanged. There is no added production delay or input.

## Verification and limits

The existing `tools.test_mouse665_owner_fixture` suite passed **5/5** locally in 1.134s. The two new tests exercise the real HTTP transport: delayed fixture finish bookkeeping, implicit headers, committed status despite a later status-property change, aborted/throwing responses, completion reordering, and observable clock rollback.

A separate comparison uses the immutable Source50 fixture with the same real-HTTP regression. The parent fails the request-window assertion (record 1796876253030 exceeds client completion 1796876252998 by 32ms); the corrected fixture passes. The delay and release gate exist only in the regression adapter. This is not a replay accepting the original publisher evidence.

A fresh complete source run and the unchanged publisher pipeline are still required. Source50 success and publisher6 failure remain separate historical results; installed Source51 and publication are not claimed here.
