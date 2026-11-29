# Mouse6.0.46 — account, settings and Flash polish

**PUBLISHED_AND_VERIFIED — 30 November2026, UTC+7.** Mac H and Windows3b are published. Complete source/native acceptance, independent fresh publisher replay, exact package/feed preservation, public full downloads and service checks passed. The public checkpoint completed29November18:30:19.920878UTC confirms Mac46/Windows46/Linux42. Final aggregate recorded at18:40:52.894893UTC.

[30 November release report](2026-11-30-mouse646-macos-windows-release.md). Evidence: [source/native](evidence/mouse646-public-release.json), [assets/feeds](evidence/mouse646-published-assets.json), [public downloads](evidence/mouse646-public-downloads.json), [previous45 preservation](evidence/mouse645-predecessor-preservation-after-mouse46.json). The [progress receipt](evidence/mouse646-publication-progress.json) preserves the earlier checkpoints and records the final outcome separately. The [concurrent website history](../website/2026-11-22-mouse-black-launch.md) is preserved. Times below are UTC unless explicitly labelled.

## Final release checkpoint — 30 November2026

### Accepted Mac H, immutable published Windows3b

The product base and published Windows source remain `3b6971d74985c83369549c075ff7d1d8f0c7d432`. Mac uses the explicitly reviewed CI-harness derivative **`ac28a51ccf8504d7788fe69679924fdd7ecd6869`**, tree **`1abb6cce7dcf5a054b276d204135f04437506bb9`**. [PR233](https://github.com/jeep-jim/OSMINOG/pull/233) merged as **`42dabec6a2e70e394d478179a09b90f49f261751`**; exact head and complete ancestry were verified. Different source identities are recorded explicitly; the published Windows EXE/feed/asset identities are unchanged.

The complete source delta is exactly `desktop/mouse-637-features-smoke.cjs`, `desktop/mouse-637-features-drag.test.cjs`, `desktop/mouse-645-account-smoke.cjs`, `desktop/mouse-645-account-input.test.cjs`, and one exact additional branch in `.github/workflows/mouse-flash.yml`. The package excludes both regression files. Build configuration, native source, dependencies, production modules and the macOS15 source workflow are unchanged. The actual fresh publisher retains the macOS26 runner and all native criteria.

| Actual H source evidence | Result |
| --- | --- |
| [Mac run46285912007](https://github.com/jeep-jim/OSMINOG/actions/runs/46285912007), attempt1/job141418379407 | Full source job SUCCESS; independent16/16 groups PASS, including native update/whole-scope CI Keychain. |
| Candidate15320324557 |265319766B, SHA256 `15ba1d1dcdaa19f45049442bf55c15765c223f3a0eede7436eed4da406cf1087`. |
| Verification15320852452 |123768691B, SHA256 `8a7ee4cbcf8ae21313f2bf4f6dd686555768fa2ce933dd361f26098d60fe64d2`. |
| Source16-reader summary |SHA256 `8d2236542cdd067617321d0827a16cd183aa8766e6d78cd1d0350878a5fb529b`; explicitly `freshPublisherInstallVerified=false`. |
| [Flash run46285902606](https://github.com/jeep-jim/OSMINOG/actions/runs/46285902606), attempt1 |All6 jobs SUCCESS; independent9/9 RTC phases per platform. |
| Mac RTC job141418348036/artifact15319873739 |1262432B, SHA256 `09c996e60c1f15863dd4c0fe46668e7b4704b30c14a93f9bdbc006f67c7ea7e0`. |
| Windows H RTC job141418348118/artifact15319873776 |91013B, SHA256 `48dbd05a4d21e18aefa7dcd87b441968cfaf52835392120bf816f21b91cfcb70`; additional H coverage, not replacement of published Windows3b. |
| [Additional Windows H run46285912019](https://github.com/jeep-jim/OSMINOG/actions/runs/46285912019), attempt1 |Primary141418379530 and modern141427192014 both SUCCESS. Complete logs and GitHub artifact metadata were checked; no additional independent archive replay is claimed. Published Windows3b is unchanged. |

The divider observation preserves the same trusted down/up predicates and native gesture, waits within the original fixture deadline, retains failed raw events and removes listeners in `finally`. Account input preserves one12s operation budget and one native click: it waits for real focus/selection/deletion effects before the one insertion, skips redundant select/delete for empty inputs, never resends and never assigns `DOM.value`. The Mac H raw stage1 receipt observes trusted `deleteContentBackward`→empty/focused→`insertText`/exact expected value for both profile edits, in74ms and110ms with cleanup acknowledged. Its witness SHA256 is `ab0029bcc373fce776950dc8cbeecc8c33fc7611e866fcc448e05d9c00a7da0a`. The additional Windows H packaged account witness independently records the same sequence in249ms/247ms. These source-native witnesses are distinct from the successful fresh publisher proof recorded below. Earlier failure artifacts did not establish whether the lost observation was late delivery, routing or another cause.

### Exact package and product-content comparison

| Package | Bytes | SHA256 |
| --- | ---: | --- |
| Mac H DMG |132906840|`3891072a05cebe2e571f669150dfb0911b039942ec80e8465372e562a56c89cb`|
| Mac H app ZIP |132951504|`199395bc69b7c826fdb548e6cb3a0ca0f9d46e888135dbf21886bc87a4dea0de`|
| Published Windows3b EXE |114883735|`28cd623f6d848f906940da88081ec26ced1d67a25520fb83fcc50158a42e4808`|

Independent full ZIP3b↔H comparison passed: all659 entries were inventoried;320 regular files,321 directories and14 symlinks remain exact. Only ASAR, root Info.plist, root CodeResources and root executable differ. Among797 ASAR entries, only the two reviewed CI smoke modules changed; all three signed native `.node` files remain byte-identical. The executable retains all code/load-command/entitlement bytes; exactly64 bytes change at `[33856,33888)` and `[33920,33952)`, the independently recomputed SHA256 slots for CodeResources and Info.plist. No native rebuild, signature-wide normalization or production-code exception was allowed. Complete comparison receipt:523015B, SHA256 `b9177cc7fa6707789cae6bf1fe89e0d55a03e272167a158f8bf32dcc677e49ce`. This Linux comparison did not mount either DMG.

[Publisher protocol PR118](https://github.com/jeep-jim/OSMINOG-Releases/pull/118) merged as `1212e36e9a4089048bff4a4c9d25c8afdc490e99`. [Activation PR119](https://github.com/jeep-jim/OSMINOG-Releases/pull/119) is merged as `5cf50384718efd3bf78131c84c02dd51a1fd097f`, tree `6b8bee9daee9f6d050482362b8453142ffa86dfb`; all four PR workflows succeeded. The exact ready Mac pin SHA256 is `0af65044e0a8147bb83764b0c45db7619befca5003c4b27d2771fefe82e210aa`. The activated plan permits Mac publication and disables Windows publication; a ready pin is not fresh acceptance. The actual fresh run is [46291156730](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46291156730); attempt1/job141435655086 completed the installed native/upgrade step and entered publish on29November at18:16:34UTC. Publish completed successfully at18:24:40UTC; channel completed18:25:44UTC and the native job completed18:26:02UTC. The overall run and job both succeeded on exact5cf. The13 saved GitHub GET observations at18:27:50–18:27:52UTC confirm release462565158 (published18:24:39UTC) and feed commit `1fbc5e1d63e8f51f54e1f4355e9126c452713136`. Public full-download verification passed29November18:30:19.920878UTC. Independent fresh replay passed all16 readers and47 native markers. Complete source trees, production payload, readonly baseline-DMG↔ZIP and copied current-DMG↔ZIP inventories passed; all retained native predicates were preserved. The exact feed/seal collector passed at18:40:35.119383UTC. Windows source/pin/owner/schema/feed and public full-stream byte identities are sealed; this mode cannot schedule its publisher.

### Completed final evidence

| Verified result | Actual value |
| --- | --- |
| Final both-platform release status | `PUBLISHED_AND_VERIFIED` |
| Exact Mac activation commit / pin SHA256 | `5cf50384718efd3bf78131c84c02dd51a1fd097f` / `0af65044e0a8147bb83764b0c45db7619befca5003c4b27d2771fefe82e210aa`; exact ready pin bound to the successful fresh run. |
| Actual fresh publisher run / attempt / job / commit | Run46291156730/attempt1/job141435655086 at `5cf50384718efd3bf78131c84c02dd51a1fd097f`. |
| Installed native/upgrade step | SUCCESS,29November17:56:42–18:16:34UTC; publish began18:16:34UTC. Independent replay of the completed raw archive also passed. |
| Mac publish step | SUCCESS,29November18:16:34–18:24:40UTC; channel began18:24:40UTC. The later independent official asset/feed collector passed. |
| Complete fresh publisher result | Run46291156730/attempt1 and job141435655086 SUCCESS; job completed29November18:26:02UTC. Channel completed18:25:44UTC; old629 anonymous updater step completed18:25:45UTC. |
| Actual native OS, build, image and environment receipt | macOS26.7.2, build25G332, arm64, image `macos-26-arm64/20261123.0526.1`; raw environment bound to completed GitHub job metadata and full log, SHA256 `f72fb80905524b0f17cfd76a7e535fa32032731946f8bd140e05ac16e76c33d5`. |
| Fresh archive ID / size / full SHA256 | Artifact15323284356,121622371B, SHA256 `24ed7aa81ae64b9fa9836993ad8d92247dd97ddcf8c9d10ea6f15945477b8693`; full archive and CRC1149 entries verified. |
| All16 independent fresh readers /47 native markers | PASS16/16 and47 markers. Strict summary21143B, SHA256 `58bcc1ae185e4651e04bc0525e17bf667375bb700b344a665a9b6fa28a0af07f`; `freshPublisherInstallVerified=true`. |
| Baseline and current full DMG inventories; three immutable Windows public receipts | PASS: complete source tree/payload recomputation, baseline DMG matched base ZIP, installed H DMG matched H ZIP; all3 Windows stream/seal receipts verified before import/publish/channel. Native modules remain byte-identical. |
| Mac released assets and static feed commit | Release462565158, published29November18:24:39UTC; feed `1fbc5e1d63e8f51f54e1f4355e9126c452713136`. Mac DMG asset809398256 and ZIP809398528 metadata match accepted H sizes/SHA256. Final byte-level feed/seal collector PASS; all5 Mac assets and all4 sealed Windows assets checked. |
| Public catalog/pages and complete DMG/EXE | PASS,29November18:30:19.920878UTC; full sizes/SHA256, HEAD/GET200, Range206 and32-byte prefix,0 redirects; all3 pages/catalog/JS correct and metadata stable. Receipt4422B, SHA256 `d84fd9287149dd842572825d44725d49bc64ed7dc29a13a03b7a883e45968ae1`. |
| Both exact feed bytes/seals and retained prior packages | PASS: Mac feed370B/SHA256 `2987c9293259b562c8bf38cd50665985f717ecdf723b67e0c995307c185647c3`; Windows feed368B/SHA256 `41d342f51dbb1d3394580ca8fe3133b858bd5db4277da6b5635956b4e4e50aef`, unchanged. Exact returned UTF-8 text reproduces each committed Git blob; all9 prior45 asset metadata remain exact. This preservation audit did not repeat complete old45 package downloads. |

All six previous publisher failures below remain FAIL. H does not change the product readback/layout code or establish the underlying macOS15 capture/performance cause. The successful Mac26 fresh run does not establish that those earlier causes were repaired. Its native acceptance was independently recomputed, not inherited from the base source or previous Windows publication.

### Final receipts and public-service audit

| Receipt | Bytes | SHA256 |
| --- | ---: | --- |
| `mouse646-public-release.json` |162616|`91f298a2c11ca6f50cb7314b52573f9999878ba4a578af8d61e11ef1f8510eb0`|
| `mouse646-published-assets.json` |17438|`2df4a0ecee4651267a1b31c94026d41f1fc5935b7bec3f9decd5673e24bd14c1`|
| `mouse646-public-downloads.json` |4422|`d84fd9287149dd842572825d44725d49bc64ed7dc29a13a03b7a883e45968ae1`|
| `mouse645-predecessor-preservation-after-mouse46.json` |9269|`8852a5660ce1ae352e1543cae16501d2ea7abdb6befc3df70059b75a41541371`|

The final assembler independently checked all six raw public receipts against the later actual release/feed metadata. Real shipped629 and645 updaters performed anonymous discovery/download; the current646 updater reported current. Both readonly service receipts were bound to the actual publish/channel step timestamps: website HTTPS200, exact pinned Mouse ID issuer200/JSON, broker404/JSON and public UDP STUN passed; accountsCreated/transferRoomsCreated/filesUploaded were zero. Windows3b's four asset identities and feed bytes/commit remain unchanged. GitHub asset digests remain labelled metadata; the separate public verifier streamed the complete current Mac DMG and Windows EXE.

The following29November checkpoint is retained as dated history. Its planned/in-progress statements describe that earlier checkpoint; the accepted H facts above supersede those plans without rewriting failures.

## Interim publication checkpoint — 29 November 2026

### Accepted source

The complete accepted source is `3b6971d74985c83369549c075ff7d1d8f0c7d432`; [source PR232](https://github.com/jeep-jim/OSMINOG/pull/232) merged as `e8f14d233b665b8449fc4e1ad7843f2340a9e550`. All source runs below are attempt1 on that same exact source. Their independent evidence replay passed; it does not substitute for fresh publisher installation acceptance.

| Source gate | Run and native jobs | Result |
| --- | --- | --- |
| macOS arm64 | [46265460599](https://github.com/jeep-jim/OSMINOG/actions/runs/46265460599), job `141354312162` | PASS;16/16 independent groups, including the actual45→46 updater and whole-scope disposable CI Keychain. |
| Windows x64 | [46265460878](https://github.com/jeep-jim/OSMINOG/actions/runs/46265460878), primary `141354313242`, modern `141362172957` | PASS;13/13 independent groups for each native job. |
| Flash | [46265455768](https://github.com/jeep-jim/OSMINOG/actions/runs/46265455768) | All6 jobs PASS; all9 RTC phases independently accepted on both Mac and Windows. |

Publisher Keychain receipt validation was completed in [PR114](https://github.com/jeep-jim/OSMINOG-Releases/pull/114); [activation PR116](https://github.com/jeep-jim/OSMINOG-Releases/pull/116) merged as `cf3af76e9a28964c4bcb31108c9b2dcd5ba405e1`. The activated pins identify this accepted source and its exact candidate/verification artifacts.

### Windows46 published and website mirror verified

[Windows publisher46270981247](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46270981247), attempt1, job `141372193802`, completed with **SUCCESS**, including fresh installed acceptance, publication and channel verification. The official `Mouse-Browser-6.0.46-Windows-x64.exe` is **114883735 bytes**, SHA256 `28cd623f6d848f906940da88081ec26ced1d67a25520fb83fcc50158a42e4808`. The Windows feed was updated by [commit d45037bdf03b1ea4b8f279ac5582dbacd3464e5d](https://github.com/jeep-jim/OSMINOG-Releases/commit/d45037bdf03b1ea4b8f279ac5582dbacd3464e5d).

The [website catalog](https://mouse.black/downloads.json) identifies Windows46, Mac45 and Linux42; its observed Last-Modified is **29 November2026,15:12:57UTC**. The [Windows mirror EXE](https://mouse.black/downloads/Mouse-Browser-6.0.46-Windows-x64.exe) was independently verified at15:14UTC: HEAD200, full GET200 with exactly114883735 bytes and the SHA256 above, and Range206 for bytes0–1023. The1024-byte prefix matches the full download; no redirects occurred. The receipt is retained in the linked publication progress evidence. This public mirror PASS applies to Windows only; Mac and Linux installer bytes were not downloaded in that check. The reason for the earlier catalog lag is not established.

### macOS 15: four preserved publisher failures; Mac remains publicly45

[Mac publisher46270981212](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46270981212) has four preserved failed attempts on the same accepted package and criteria:

| Attempt | Job | Fresh acceptance result |
| --- | --- | --- |
| 1 | `141372234567` | Account stage0 `guest-register-a`: `Account fixture timeout: account Nora fully open`. Artifact `15314228731`. |
| 2 | `141376374159` | Account PASS:14 installed processes and2 logical devices. Later20-page performance comparison failed. Artifact `15314877798`. |
| 3 | `141382298122` | Same account stage0 Nora-open timeout; performance comparison was not reached. Artifact `15315683490`. |
| 4 | `141394823567` | Account14-process and identity PASS; later20-page performance comparison failed. Artifact `15318000897`. |

In attempt2 the20-page median was **141.040833ms** against the unchanged predecessor45 median **56.390458ms** plus one frame (`1000/60ms`), giving a limit of **73.057125ms** and an excess of **67.983708ms**. The50-page median **47.549125ms** was within its **58.949208ms** limit. Both stress sequences completed and restored their state; the comparison rejected the recorded timings. No timing budget, assertion or native-click requirement was weakened.

A later externally observed attempt 4 started at 15:26:16 UTC (job 15:26:21 UTC); its initiator is not established, and this working team did not request it. The native step failed at 15:42:37 UTC; the job completed at 15:42:49 UTC. The 20-page median was **105.110834 ms** against predecessor 45 **73.604625 ms** plus `1000/60 ms`: limit **90.271292 ms**, excess **14.839542 ms**. The 50-page median **61.525084 ms** was within **85.720833 ms** (baseline **69.054166 ms**). Account acceptance independently passed all 14 installed processes; stage 0 completed in 8115 ms with Nora ready. Identity acceptance also passed. Publication and channel steps were skipped; the performance cause is not established.

The complete archives for all four failed attempts were verified against their artifact metadata:

| Attempt/artifact | Bytes | SHA256 |
| --- | ---: | --- |
|1/15314228731|1161302|`f3cd365b835d4c089de0fdc9a107a40050765974229bba7b017dcb72163a969d`|
|2/15314877798|58610316|`fc9c87eecb36605a0911bc47363ce42ff8d351c3776195cb749e7920837ae4cf`|
|3/15315683490|1161343|`3119fd5a1191dce77ce72416bb5617c58ef3a9dea657109981195f3155524dc0`|
|4/15318000897|59130212|`134442811257af32bdf9a356de16cc5c2e25b5129d2eb7b97a751bbb72907352`|

Attempts1 and3 retained a delivered trusted CGEvent on `#desktops-button`, a closed Nora snapshot, and responses from both main process and renderer. Their receipts do not contain the backdrop events needed to distinguish cancelled opening from a rejected native readback. The cause is not established by these publisher receipts; unchanged reruns are not fixes and do not turn earlier failures into successes.

### Additional macOS 26 verification: two failed attempts preserved

[Publisher PR117](https://github.com/jeep-jim/OSMINOG-Releases/pull/117) merged as `3f368ee37226f0a4ed408957957df89601fdc8ea`. It changes the standard runner to `macos-26` and adds a read-only environment receipt. The accepted source3b, exact package bytes, imported helpers, assertions, timeouts and full native gates remain unchanged. This is additional OS coverage; it neither replaces the preserved Mac15 failures nor establishes a product correction.

[Run46279321764, attempt1/job141398306725](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46279321764/job/141398306725) ran on **macOS 26.7.2, build 25G332**, arm64; image `20261123.0526.1`. The native environment receipt was independently matched to the complete job log. The fresh native step failed at 16:00:54 UTC; the job completed at 16:01:06 UTC. Artifact `15318407407`, **58817068 bytes**, SHA256 `989673d3d21edc08917e7fd7548d80c56cc04620ab443d3ee72314324743269e`, was fully verified.

Account acceptance and the performance comparison independently passed in this attempt. The unchanged median limit is the fresh predecessor45 median plus `1000/60 ms`:

| Pages | Predecessor45 median ms | Candidate46 median ms | Limit ms | Comparison |
| --- | ---: | ---: | ---: | --- |
|20|80.362875|94.904333|97.029542|PASS|
|50|78.049708|79.591125|94.716375|PASS|

The later `native-unpacked-extension` stage failed in `dragDivider(60,0)` because its snapshot did not satisfy `events.some(e=>e.type==='pointerup'&&e.trusted)`. The preceding trusted matching `pointerdown` assertion passed. The extension was installed, pinned and opened; its real button recorded a trusted click. Two earlier divider drags in the same native PID28438 retained trusted down/up receipts. The failed drag event array was not saved: the helper records the successful input only after its assertions. Full features restoration, updater/Keychain and publication were not reached; **the complete publisher result remains FAIL**.

Code review found an observation race risk: [the packaged drag helper](../../desktop/mouse-637-features-smoke.cjs) posts mouse-up, awaits only two animation frames, reads events, then removes its observer before asserting. [The native implementation](../../desktop/mouse-native-menu.mm) queues `CGEventPost` and returns without a DOM delivery acknowledgement. This identifies a possible premature observation boundary; the retained artifact cannot distinguish late delivery from routing loss or another lower-level input cause. No product, helper, predicate or deadline was changed, and no cause is claimed as established.

A single complete control, **attempt2/job141406571533** of [the same run](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46279321764/job/141406571533), was requested at **16:06:52 UTC**. Its immutable import passed. The native step ran **16:17:32–16:18:56 UTC** and failed at account stage1, `account-a-write`: `Account fixture timeout: account fixture field input`. Publisher/source/package remained unchanged. Artifact **15319026839**, **747980 bytes**, SHA256 `a3cbbc10fe04584cac6bbf76a4a079b294bddeb6cb88a062dbbdfaeee36cd01e`, was fully checked against GitHub metadata; all44 archive files were retained.

Stage0 completed in10696ms with Nora ready and normal exit. In stage1, the two input calls edit `#settings-profile-name-input` and then restore the original. The verified failure PNG shows the saved edited profile, the saved-profile notice, and an empty focused editor. Combined with source order, this points to the restore call; an exact call marker and failed input sequence were not retained. The app/window and renderer were active and focused. Available evidence cannot distinguish failed insertion from late deletion or event ordering. Full native acceptance, publication and channel update remain failed/skipped. **All six Mac publisher failures are retained; no further unchanged retry is planned.**

### Bounded CI input corrections in progress — not release acceptance

The isolated branch `mouse/646-native-input-observation-fix` starts at exact accepted3b. Its planned delta is two CI smoke modules, two focused regression files, and one branch trigger in the Flash workflow. Product code, build recipe, native sources, dependencies, identifiers and profile rules remain byte-identical in source. The source Mac build stays on its original macOS15 runner; fresh publisher stays on macOS26.

The divider fixture retains its observer until the same real trusted pointerup arrives within the existing deadline, preserves raw failed receipts, and removes the listener in `finally`. Its10 focused tests pass, including late-up, absent/untrusted-up and error/cleanup cases; the late-up regression fails against original3b. Account input work adds acknowledgement of focus, selection and deletion before insertion, sharing one12s deadline without repeated input or DOM value assignment. Failed proof must be saved without text or secrets. These local changes are not native acceptance and do not establish the cause of previous failures.

A reviewed Mac harness-derivative publication contract is being prepared with the real new source/package hashes, exact allowed changes and independent production-payload comparison. Published Windows46 bytes/provenance remain fixed; complete new Mac source/RTC/fresh evidence remains mandatory. No derivative pin is activated at this checkpoint.


### Separate macOS 15 Nora diagnostic


The separate branch `mouse/646-nora-diagnostic`, commit `4d1912326294599162afe984acf5813db7dc2d08`, started [diagnostic run46277203658](https://github.com/jeep-jim/OSMINOG/actions/runs/46277203658) on two fresh Mac runners. It downloads the accepted package unchanged, checks package/executable/ASAR identity, and reads the existing Nora/backdrop diagnostics around the original installed account stage0. It does not pre-open Nora, replace its native click, pause the debugger, or change the application ASAR, source assertions or deadlines. Inspector startup and readback add diagnostic overhead; these receipts explicitly set `diagnosticOnly=true` and `releaseAcceptance=false`.

Diagnostic trial b reproduced the original account stage0 timeout. Its backdrop trace captured an empty native-page list successfully, then entered `surface-present` before taking a hold. The renderer recorded the rejected readback after **1506.8ms**; it never reached `hold` or `done`, and no `previews-cleared` event occurred after opening began. The first post-error main observation still had `painting=true`, one active capture and952800 reserved pixels, with zero pins/regions and the same generation2; the following observation showed that capture released.

In `DesktopSurfaces.present`, the1500ms deadline can return failure while `shellContents.capturePage()` is still pending; returns from the native work itself release the reservation and clear `painting` before reaching the renderer. Together, these raw observations localize trial b to a pending shell readback at the deadline. The returned `reason` was not directly recorded because detailed main tracing was disabled; this mapping is an inference from the unchanged code and recorded states. The underlying cause of the native readback delay remains unknown. Trial a recorded a hold and an opening animation completion, then ended as a bounded observation without completed original account acceptance; **it is not a PASS**.

The next step is to read the complete controlled Mac26 attempt and independently verify its native evidence; only a full accepted publisher can proceed to released-package, feed and complete public-download verification. The macOS15 readback and performance failures remain unresolved observations. Windows46 is already published with fixed artifact identities; a product rebuild or replacement requires coordinated release handling and cannot silently replace those bytes. Windows publication does not complete the remaining Mac work.

## Observed problem and owner feedback

The owner reports a successful real transfer from his Windows laptop to his Mac using45. This is owner-reported physical success, not an independently observed run. He also reports difficulty preserving the recovery code, finding his MouseID after logout, editing his profile, hiding settings/Flash, selecting ordinary files, and identifying completed downloads. User screenshots contain private content and must not be copied to test data, reports or source.

## Requested behavior and implementation

| Area | Behavior |
| --- | --- |
| Recovery | Native Copy button with truthful feedback; explicit TXT download to the same OS Downloads directory used by Mouse; code and MouseID clearly labelled; copying/exporting never acknowledges the recovery step automatically. |
| Lifecycle | Settings hide clears visible secrets/passwords, preserves safe drafts, and rehydrates pending recovery from existing OS-protected native storage. A hidden in-flight registration is not abandoned. Privacy/account boundaries still cancel and clear. |
| Profile | Avatar above name in the navigation summary. Name/photo edit lives beside the initiating button in the main MouseID card. No bright white hover on the summary; Flash shortcut fits. |
| Passwords | Accessible show/hide eye controls; visible passwords are cleared on hide just like masked passwords. |
| Backdrop | Settings alone have6px blur and14% shade across the complete shell, including top tabs and tray, matched by owned native-page layers. Outside press hides settings without activating the underlying native page. Flash and library do not dim the workspace. |
| Flash lifecycle | Native view and grants survive ordinary hide/reopen. Lightning toggles visibility. Close session is separate and releases the transfer/draft explicitly. |
| File choice | Separate any-file and folder native pickers, including images; no combined Windows folder-only dialog. |
| Receiving | Configured OS Downloads is default; explicit alternative folder remains. Green progress and success; verified native file completion updates Mouse's existing library/activity/unread/bounce mechanism. |
| History and contacts | Remove a transfer record without deleting its source or received files. Successful authenticated exchanges remember verified ID/name/avatar locally; contacting again resolves fresh identity and still requires acceptance. |
| Copy | Shorter Flash headings/help with ordinary system typography. |

### Native exports and downloads

`mouse-account-export.cjs` accepts action names only, reads the pending native key and accountID, and rechecks availability/epoch through asynchronous file work. TXT uses exclusive creation, mode0600 on POSIX, avoids collisions and removes only its own incomplete export on failure. The renderer supplies neither the secret nor a destination. Download records contain metadata, not file contents or the recovery key.

`mouse-646-downloads.cjs` accepts native verified receive/export events, exposes a path only after completion, deduplicates completed callbacks, and permits interrupted transfers to resume. Active Flash records link back to Flash rather than exposing unavailable DownloadItem pause/resume methods. Removing metadata never deletes a file.

Native sidebar dismissal uses Electron's `before-mouse-event` for the selected owned view; arbitrary page code receives no close-panel IPC capability. The shell handles its own outside press. Existing modal barriers remain in force.

## Validation

Local full desktop Node suite:2135 tests,2122PASS,13platform skips,0FAIL (29November2026,17:18KRAT). Targeted account/profile tests cover delayed replies, hide/reopen, Copy/TXT success/failure, explicit ACK, password visibility and private mode. Native bridge tests cover exclusive output, collisions, symlinks, cancelled epochs, verified bytes, duplicate completion, resumption and outside dismissal.

Installed Mac/Windows fixtures extend the retained acceptance rather than replacing it. Account checks use synthetic identities, real native clicks, actual clipboard/TXT comparisons inside the process, and a secret-free profile screenshot. Reports/logs/screenshots never contain pending keys or passwords. Flash fixtures verify any-file choice, the same retained WebContents/grant after hide, explicit session close, green receive progress/success, default-folder publication, continued hidden receiving and metadata deletion with file hashes intact.

Full-window acceptance includes native-page, browser-owned start-page, top and tray OS pixel witnesses in light/dark. The settings native press is recorded before dispatch and must be prevented; page click counters and live document identities must remain unchanged. Library clicks remain functional without dimming. The zoom fixture keeps its open-settings OS capture, then uses actual close/reopen controls to measure the unblurred native ruler at the same zoom factor; the pixel density, geometry and ownership predicates remain strict.

### Native findings and corrections before publication

- Electron44 clipboard writes and reads are asynchronous. Native Copy now awaits the write, rechecks the account/epoch, and reports success only after completion. Cancelled cleanup clears only the exact key written by that request. Native Mac account acceptance verified the actual clipboard, exclusive TXT, pending recovery and Downloads feedback.
- Hidden settings clear secrets synchronously through the owning close handler; the generic dialog binding no longer replaces that handler. Explicit toolbar actions preserve Flash while a temporary modal is shown.
- Flash history cleanup tolerates only a receipt concurrently removed with ENOENT. Receive publication compares exact BigInt file identities; neighboring64-bit identities cannot be treated as the same file. Existing destination bytes remain intact.
- Full-window blur required an unblurred theme witness inside settings. The current opaque heading, its actual text bounds, glyph pixels and complete independent OS crop are all checked. A bounded one-CSS-pixel vertical font overhang is accepted only when actual Range/element geometry proves it; viewport/horizontal and raw-pixel assertions stay strict.
- Windows atomic JSON writes retry only transient EPERM/EBUSY rename failures for at most1000ms. They preserve the fsynced temporary file and old target; no delete-and-replace fallback is used. Python readers explicitly decode the existing Cyrillic evidence as UTF-8.
- At source `73166b0e8b9a88b1ad99d59c6cb2936ceb27efd0`, [Flash/native diagnostics](https://github.com/jeep-jim/OSMINOG/actions/runs/46254826160) passed Mac installed UI, Windows packaged UI/account/chrome/sync, modern Windows chrome, Windows RTC and public readiness. The whole run was **not accepted**: Mac RTC sampled the durable journal before the last1MiB write settled. A deterministic real-file regression reproduces the empty-map/unsettled-write interval. The smoke now waits for native capability release after awaited disk pause before sampling; exact missing-byte equality and final hashes are unchanged.
- The full installed Mac candidate on source `123fca89d490218bf215f1f5a037766f9bc3de69` passed account/UI gates but stopped on the retained `#download-a` native-click scenario. The existing receipt does not establish its cause. The same product code on731 passed the complete retained636 native scenario without changing click handling, retries or deadlines.
- [Mac source731](https://github.com/jeep-jim/OSMINOG/actions/runs/46254830097) then stopped because the performance fixture still expected predecessor44 while the verified baseline runner correctly installed published45. Mac and Windows fixture expectations now match the exact published45 baseline; Linux and all workload/latency/document predicates are unchanged. The regression first reproduced the mismatch;16/16 Node and10/10 Python provenance checks pass after correction. Local replay of saved raw measurements is diagnostic only; a new complete native candidate remains mandatory.
- Source `d7044180e5a691a179774cf87f01d5b1e3082f56` passed the [entire six-job Flash run](https://github.com/jeep-jim/OSMINOG/actions/runs/46256129447); both immutable RTC archives also passed the independent646 reader. Its [full Mac run](https://github.com/jeep-jim/OSMINOG/actions/runs/46256133676) passed retained636, performance and settings-only sidebar proof, then rejected library-action screenshots because the retained fixture still expected14% dim. The unchanged raw PNG contains the exact undimmed guest RGB37/143/191 required by46, while the old expected32/123/164 fails all six acquisitions. The library witness now requires the original color; geometry, native ownership, acquisition count, tolerance3 and opaque-alpha requirements remain unchanged. A regression using the real pixel sampler rejects the former dimmed color, channel error4 and alpha254;22/22 related checks pass. This corrects the fixture expectation, not the captured result or product behavior.

- Source `c0367aeabaff45c22878ebd92d616ac22512378c` passed the [six-job Flash run](https://github.com/jeep-jim/OSMINOG/actions/runs/46257600852). The full [Mac run](https://github.com/jeep-jim/OSMINOG/actions/runs/46257607099) passed the corrected library proof and76 of79 required markers, then stopped at the actual published45 update route. Its native log proves a trusted Settings click; the subsequent inspector read timed out. The archive contains no post-click OS screenshot or stack, so neither Keychain blocking nor a renderer stall is established by that run. The two later profile-replacement checks were not reached.
- The same-source [Windows run](https://github.com/jeep-jim/OSMINOG/actions/runs/46257607064) passed installed acceptance and the installed account/profile/Flash step. Publication stayed blocked because an earlier unit test failed while capturing temporary-directory DACLs before applying denial. The subsequent ACL test and both same-source isolated Flash ACL tests passed, including real create/unlink denial and exact restoration. The original error omitted subprocess termination metadata; a timeout cause is not established. No candidate from either failed full run is accepted for publication.
- The Windows runner now executes the complete account-client test file before the other concurrent test files. It retains the shared300000ms budget,90000ms per test,15000ms native ACL timeout, all denial/restoration assertions and failure propagation. Bounded native termination metadata replaces the truncated encoded-command error. The [Windows diagnostic job](https://github.com/jeep-jim/OSMINOG/actions/runs/46261616749/job/141342373892) on `5d214712b412e9bc86c31373acff95ccd6c47914` passed the complete2162-test suite (2147 passed,15 unchanged conditional skips,zero failures),212 targeted tests and182 retained tests. Both real ACL tests passed in both invocations. This validates test orchestration; it is not installer or publication acceptance.

- A [controlled Mac diagnostic](https://github.com/jeep-jim/OSMINOG/actions/runs/46261908658) on `7edba99f7230e5fcbf4a643110c8125d2ffa5132` used the identical published45 executable and archive in two fresh runners. Fresh45 opened Settings and answered main-process probes. After the existing native46 storage acceptance, the same45 stopped inside `safeStorage.isEncryptionAvailable`; independent OS samples show the main thread waiting in `SecItemCopyMatching` / `SecKeychainItemCopyContent` / Security.framework IPC. No visible permission dialog was captured, so the specific ACL or prompt cause is not claimed. An owned disposable CI Keychain isolates the updater scenario; production storage and access rules are unchanged. Native isolation acceptance was pending at that checkpoint; the later complete source acceptance is recorded above.

- Continuation review found that the prepared Keychain scope switched storage between the old profile writer and the native updater. That could invalidate Chromium cookie encryption inside the profile being tested. The corrected scope keeps one disposable Keychain for the complete published45 write → actual45/46 updater → installed46 read sequence, and verifies all native processes have exited before restoring the original selection. Cookie/profile assertions and production storage remain unchanged. The focused native diagnostic uses actual packaged46 storage followed by published45 Settings; its receipts are diagnostic only and cannot replace full candidate acceptance.

The prepared646 publisher and independent source snapshots were merged in [publisher PR108](https://github.com/jeep-jim/OSMINOG-Releases/pull/108), [PR109](https://github.com/jeep-jim/OSMINOG-Releases/pull/109), [PR110](https://github.com/jeep-jim/OSMINOG-Releases/pull/110) , [PR111](https://github.com/jeep-jim/OSMINOG-Releases/pull/111) and [PR112](https://github.com/jeep-jim/OSMINOG-Releases/pull/112). Its646 readers require the published45 predecessor, all nine RTC phases and undimmed library pixels. PR112 registers the new Keychain helper for exact accepted-source import; its contracts and native Windows reader passed. Both pins initially remained unready pending complete native acceptance on the same source. The subsequent accepted source, activation and separate actual publication outcomes are recorded in the interim checkpoint above.

## Release procedure and boundaries

Base source main:ecf72652eb67718033dcb4d4588ad1bf1b6892cf. Branch:mouse/646-account-flash-polish. Build and native test only inOSMINOG. Publication only inOSMINOG-Releases, through a new646 staging/reader layer; frozen645 validators/packages remain unchanged. Retain true45→46 profile-preserving installation/update and29 compatibility. Bind exact sourceSHA/run/artifact/size/SHA256 before activation. Do not announce46 until installed acceptance, released files, update feeds and full public download checks agree.

No infrastructure, AvtoЦена, pricing, account issuer, crypto/consent rules or billing changes are part of this task. The browser's internal application identifiers and persistent profile paths remain unchanged. Mac remains ad-hoc and Windows remains an unsigned preview; this work does not claim physical installation on the owner's two laptops.
