# Android63: продолжение после восстановления рабочей среды

## 09.12.2026 — три native ABI успешны; исправление fat bootstrap и полная диагностическая упаковка

Исходный [producer48199628181/attempt1](https://github.com/jeep-jim/OSMINOG/actions/runs/48199628181), source `5b872215fd2d606ec667114785db36781dffe0b8`, BuildID20261209005154 завершён **FAILURE**. Identity и все 3 native jobs SUCCESS: ARM64 завершён 04:06:53UTC, ARMv7 04:49:44UTC, x86_64 05:22:38UTC. Package job148069585354 отказал на configure: `ERROR: Cannot find embedded-uniffi-bindgen`. Build/stage/publish финального fat AAR не выполнялись; готового production package/APK нет.

Причина подтверждена original stdout и exact Gecko9c70d5d: fat отключает compile environment, поэтому host tools embedded-uniffi-bindgen иnimbus-fml должны быть скачаны в режиме bootstrap artifact mode. Старый producer выбирал mobile_android для всех jobs.

**Подготовленный фикс host tools (пока недостаточен для выпуска):** отдельная ветка `mouse/android63-fat-tools-candidate`, [source90bc73e0c7f9669cbd13baa1a874cd6b6804e2de](https://github.com/jeep-jim/OSMINOG/commit/90bc73e0c7f9669cbd13baa1a874cd6b6804e2de), tree `5b52467c7c2c1a58a19519c8ac8bcd92a201184b`, потомок 5b. В production branch фикс ещё не активирован. Изменена только функция bootstrap: fat→mobile_android_artifact_mode, native→прежний mobile_android; в checkpoint helper обновлён frozen producer hash. Producer SHA256 `4aab421f7f3a1a8f8d341d32745c8325c2e4343bea938cb09f50a736a2f1b6b6`, checkpoint `3dadbcb4042f7e235cab1aafffca54bcbe65ad2e09eda1e4fc038cacaef7f00f`. Bootstrap — 7 PASS, dependency retry — 13 PASS с исходным 429, checkpoint — 16 PASS. AST/byte review подтвердил отсутствие других code changes. Все 4 remote files сверены; owned worktree android63-fat-bootstrap-fix чистый.

[Configure diagnostic48237700348/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48237700348), source 57cdc13, **whole SUCCESS**: оба host tools найдены, прежний fat configure и resolved policy PASS. Artifact 16253332833 / 11941 B/SHA256 `72420a7e7c3cb56dc026902942b34b0cbe497e159927f07171bd8c10c4556801` полностью скачан, SHA/CRC verified. Это не проверяло следующие packaging phases.

**Полная диагностическая упаковка:** branch `mouse/android63-fat-bootstrap-check`, source `dfbd14a6cf2bb82c7da260860d9eef1f017ab7ef`, [run48240479026](https://github.com/jeep-jim/OSMINOG/actions/runs/48240479026). Используются сохранённые неизменённые 3 native inputs 5b/48199628181/1 с проверкой manifest/target/Maven-member SHA. Runner выполняет bootstrap/configure/dependencies/build/stage/publish, затем Maven/AAR/baseline-constants и exact native linkage. Original recipe из 10 файлов хешируются. Только две отдельные Gradle-копии имеют точный diagnostic branch/workflow/job/fat guard; CI identity и original manifests не подменяются. Receipt diagnosticOnly=true,productionQualified=false,releaseCandidate=false; такие bytes не могут быть release anchor.

Attempt1/job148086009961: bootstrap 110.817 s и configure 11.004 s завершились с exitCode 0, затем три ограниченные попытки dependency preflight отказали по одному причинному HTTP 429 от Maven Central при запросе kotlin-serialization 2.4.10 POM. Все 57 конечных исключений каждого лога повторяют тот же HTTP 429; остальные 56 ошибок каскадные. Паузы — 60 и 120 s, общий preflight — 231.136 s; после третьей попытки выполнена остановка. Root и независимый reviewer повторно проверили classifier на всех 3 originals. Полный artifact 16254478758 / 870831 B/SHA256 `7e8023565a5e8e6e2e0539f1e3298a3a1992352b942fe54fcc0d471ccb5f08ee`,35 members, SHA/CRC verified.

**Attempt2 завершён FAILURE на следующем этапе build**, job148089988190 в06:17:29UTC. Bootstrap, configure и dependencies прошли; зависимости разрешились с первой попытки. Поэтому HTTP429 первой попытки больше не текущий blocker. Upstream strict fat compatibility check отверг разный `geckoview/chrome/toolkit/content/global/license.html`: ARMv7/ARM64 SHA1 `620a2b99f944d7b2bff61a641ffa94c185beb300`; x86_64 `f604f000d695b5e20764ac4e561af30780b080f7`. Полный diagnostic artifact16255091260:144993B/SHA256 `e4f31c763fc6137473aa25e0b72f19dda7941caf2f0a1376b514e42cef006c02`,34 members, download/SHA/CRC проверены.

Root получил полностью два original native artifact: ARMv7 16250416647/86276783B/SHA256 `1ad78b41752ffb7a57d722050f86749292b85bb0a2c45bcab4b6ad954f050567`, x86_64 16251288052/96062091B/SHA256 `5c65aaf3d6981db014f2bf9e2727015bf3365c544392bc6f7fa6f15bc13e75cc`. Проверены вложенные target Maven/AAR/omni CRC и manifest hashes. **Единственное различие HTML — одна54B строка `<li><code>libonnxruntime.so</code></li>` в MIT coverage list x86.** Все остальные bytes совпадают. Во всех трёх bootstrap скачан ONNX x86_64; native configure распознал его только для x86_64. Exact upstream `toolkit/content/licenses/moz.build` добавляет имя библиотеки при CONFIG.ONNX_RUNTIME. Самой библиотеки нет в native JNI inventory и Android package manifest.

Выявлена также проблема полноты финальной страницы: artifact-mode `gen_license_html.py` читает `dist/licenses.artifact.json` только при наличии, а explicit Maven inputs этого файла не содержат. Некоторые declarations (например libyuv) обходятся только при COMPILE_ENVIRONMENT. Поэтому одного выравнивания ONNX строки недостаточно: финальная fat HTML должна побайтово совпасть с полной общей native HTML.

Сейчас готовится source fix: единый консервативный Android ONNX notice без изменения native функций/флагов; fat-only generator получает общую HTML из всех трёх explicit local Maven ZIP→AAR→omni и требует полного равенства. Upstream strict checker не ослабляется. Новый составной source patch сохранит HelpersSkia RGBA и явно закрепит оба изменения лицензирования через точные original/fixed hashes и numstat. Producer и receiver дополнительно проверят actual `licensePage` records и финальные HTML bytes. Работа ведётся в отдельных worktrees android63-license-patch, android63-license-integration и android63-license-app; remote исправление ещё не готово. Старый90bc нельзя активировать как достаточный фикс.

Следующая полная диагностика будет использовать отдельно сохранённые originals и явно помеченные диагностические копии с единственным добавлением ONNX notice в ARM HTML; native binary bytes сохранятся. Эти копии не выдаются за новый source-built cohort и не получают поддельных production manifests. Production по-прежнему требует новый полный успешный cohort после проверки всего исправления.

После успеха полной диагностической упаковки проверить актуальный production ref и активировать потомка полного исправления host tools и лицензирования с новым lease. Существующий приём v1 требует пяти SUCCESS jobs одного source/run/attempt; обычныйrerun старого package не применит новый код и несовместим с names/identity новой attempt. Сохранённые ABI используются для диагностики. Скрытого исключения для выпуска из разных runs нет. После нового production SUCCESS — прежняя цепочка **appcebc→25native→publisher08dc→signed662→663→publicGET**; pull-to-refresh сохраняется. Разрешения уже даны. Hourly continuation включена и содержит текущую диагностику и первичный отказ; основной чат временно владеет remote-изменениями до 07:15 UTC для предотвращения гонки. Другие платформы не менять.

## 09.12.2026 — pull-to-refresh добавлен в тот же выпуск63; актуальные app/publisher refs

Новое поручение Антона: добавить отсутствующее обновление страницы жестом вниз. Оно входит в текущий6.0.63/code663. Ниже указаны новые подготовленные исходники; прежние ссылки на appd74/publisher7a и полный набор24 групп в исторических разделах больше не описывают текущую приёмку.

- App branch `mouse/android63-production-app`, source [cebcf122ae2666b144fe2548e1bfafe3fde7d90f](https://github.com/jeep-jim/OSMINOG/commit/cebcf122ae2666b144fe2548e1bfafe3fde7d90f), tree `af4f35178622d4d804237e2a24d43edc55beef94`, потомок110ce8b иd74. Все14 изменённых файлов повторно получены из Git и побайтово сверены с проверенными файлами. Worktree `android63-pull-refresh` чистый.
- Publisher `jeep-jim/OSMINOG-Releases`, branch `mouse/publish63-android`, source [08dc6a11885ce6ef773307312628e105fd9965db](https://github.com/jeep-jim/OSMINOG-Releases/commit/08dc6a11885ce6ef773307312628e105fd9965db), tree `6ad47ebaab456b62c1298cbf6025fba868836d3f`, потомок7a. Все7 файлов повторно получены/сверены, worktree `android63-pull-refresh-publisher` чистый. Signing/publication pins не активированы.
- [Описание изменения и проверки исходников](https://github.com/jeep-jim/OSMINOG/blob/cebcf122ae2666b144fe2548e1bfafe3fde7d90f/desktop/home-android/verification/2026-12-09-android63-pull-refresh.md).

Жест разрешает реальный Gecko InputResultDetail исходного DOWN: только верхняя граница текущего scroll target с разрешённым vertical overscroll, без CONTENT/IGNORED. DOWN отправляется один раз, UP до reload; session/document/binding/foreground проверяются повторно. Индикатор — пассивный Compose Box; geometry/lifecycle/multiple pointers/long press/горизонтальное движение отменяют распознавание. Метод не меняет Gecko touch listeners или обработчики выделения.

### Что уже выполнено

[Source-check48218898676/attempt1](https://github.com/jeep-jim/OSMINOG/actions/runs/48218898676) на110ce8b завершён SUCCESS: настоящая Android-компиляция, lint и161 JVM-тест в29 классах, включая17 новых. Failures/errors/skipped=0. Original stdout `BUILD SUCCESSFUL in 5m 25s`; полный reports artifact16244058983/149084B/SHA256 `2e91af5c3a5caaeffde3424cf75508d7ce74997b520d1d5372fcd9be9f28f3df` проверен по API size/digest, ZIP CRC и JUnit XML. Эта первая компиляция ещё не содержала новый native-класс следующего коммита.

[Source/public-baseline run48220625826/attempt1](https://github.com/jeep-jim/OSMINOG/actions/runs/48220625826) на точномcebcf122 теперь **whole SUCCESS**: compile job148019563796 и native job148021366395. Новый instrumentation-класс действительно скомпилирован, два debug APK собраны; original build stdout `BUILD SUCCESSFUL in 2m 42s`. JUnit XML содержит161/29, failures/errors/skipped=0; во втором run неизменённые JVM-тесты получены FROM-CACHE, первое выполнение подтверждено выше.

На установленном debug APK выполнен ровно `HomePullRefresh63NativeTest#nativePullRefreshRespectsPageOwnership`, original log775B/SHA256 `c77e56520cd5364134a375fbfcecf311d9d39598fdfefb31eef3ad75ae127f16`, `OK (1 test)`. Независимый reader повторно проверен root и вторым reviewer на оригинальных файлах: **7 сценариев PASS,2 same-session/window reloads,5 excluded gestures**,12 raw captures и13 совпадающих host/native mirrors. Top/short: HTTP GET1→2 и новое поколение документа; остальные пять: GET1→1 и прежний документ; midpage/inner-scroll реально прокрутились. Исходные PNG обоих индикаторов просмотрены. `diagnosticsComplete=true`, failedStages/diagnosticFailures пусты.

| Проверенный полный artifact | ID | ZIP bytes | SHA256 |
|---|---:|---:|---|
| mouse63-page-refresh-public-baseline-apks | 16244344382 | 299184727 | `c542311076c98aa2ed580fbf79d5d586e3441587d771375dc465712ba660f18a` |
| mouse63-page-refresh-source-reports-1 | 16244234427 | 149086 | `f2dd81169f3388920d7ca339c4fc11d7a94b3a3e808a248037b5563b42092efc` |
| mouse63-page-refresh-public-baseline-evidence-1 | 16245347694 | 2740141 | `0847f778b1a48c25354cb3496bc952537f838228b95a69594fe86be64309ec9c` |

Все три ZIP получены полностью, API size/digest и CRC проверены. Native receipt привязан к тем же APK из build artifact: app-debug298881120B/SHA256 `3ddf27d98b522758acc041d52d0e54f656a1051f47f23607b712b88857f4aa0a`; test2051394B/SHA256 `468bf804e0e119fad6df1ba882e32269a7c6eca2a6f321143055754281518dc1`. Main proof2003B/SHA256 `5405d4dd621c4c2d2191881ee649878a66d61fdc3a00e97f9158e845d5dccb92`.

Это **public Gecko baseline**, отдельный workflow `.github/workflows/mouse-android63-page-refresh-check.yml`, отдельные artifacts, `publicGeckoBaseline=true`, `productionQualified=false`, `productionEngineVerified=false`, `fullAcceptance=false`, `physicalPhoneVerified=false`. Выпускной APK, custom engine и полный25-group production runtime этим результатом не подтверждены. При неизменённом исходном коде повторять этот ранний run не требуется.

Локальные проверки: helper17, app reader9, scheduler/cleanup12, publisher reader9/current archive10/contracts36/site10 PASS. Новый ранний runner:8 проверок сохранения исходного вывода/первичной ошибки PASS, независимая проверка также завершена. Readers app/publisher побайтово одинаковы:18546B/SHA256 `1ceb19a555915b29694466985d7f66269a997c92e405a832a184241ce9c2c2e2`.

### Изменение обязательной приёмки

Прежние24 группы сохранены, добавлена25-я `pull-refresh63` с receipt field `pullRefresh63`. Семь реальных UiDevice-gestures: top/short дают ровно+1 HTTP GET и новый documentEpoch при прежнем session/window; midpage/inner-scroll/overscroll-none/prevent-default/horizontal дают+0. Два удержанных no-store HTTP-ответа позволяют снять исходные PNG/XML работающего индикатора; независимый reader проверяет original request journal, captures, ownership и события. Publisher требует все25 stages,50 current63 raw files, их mirrors и actual instrumentation, в том числе `pullRefresh63Verified=true`. Старый24-stage success теперь правильно отказывается.

### Выпускной движок и продолжение

Producer остаётся `5b872215fd2d606ec667114785db36781dffe0b8`, run48199628181/attempt1, BuildID20261209005154. Проверка03:35:13UTC/10:35:13KRAT: identity SUCCESS; ARMv7/ARM64/x86_64 compile и checkpoint13 IN_PROGRESS, failed/cancelled steps отсутствуют. Package ещё не создан. Ради изменения приложения producer не перезапускался.

Ранний baseline run проверен успешно. Продолжить выпуск с текущего здорового producer; при terminal failure получить исходный лог и исправить установленную причину. После SUCCESS всех5 producer jobs пройти прежний exact artifact/manifest intake, заполнить реальными фактами app producer pin и literal SHA на потомке **нового appcebcf122**, затем свежим lease активировать canonical `mouse/android63-viewport` (его текущий ref перечитать). Дождаться **всех25** canonical native groups. Подготовку подписи начинать от **publisher08dc6a1** с реальными source/native artifacts, затем настоящий signed662→663, sealed preflight и публикация тех же APK bytes. Все production native/sign/upgrade/publish на момент этой записи PENDING. Разрешения Антона на всю эту цепочку уже даны; повторно не спрашивать. Другие платформы не менять.

## 09.12.2026, 08:02 KRAT — все три preflight успешны, native compile выполняется

[Текущий run48199628181/attempt1](https://github.com/jeep-jim/OSMINOG/actions/runs/48199628181), source `5b872215fd2d606ec667114785db36781dffe0b8`, общий BuildID `20261209005154`. Проверка01:02:29UTC: ARM64 job147948937618, ARMv7 job147948937664 и x86_64 job147948937568 прошли dependency preflight SUCCESS и остаются IN_PROGRESS на native compile/checkpoint01. Последний compile стартовал115s до этой проверки; terminal failures нет. Native SUCCESS, package и663APK ещё не подтверждены.

| ABI | Dependency preflight UTC | Native compile старт UTC | Prebuild artifact | ZIP bytes | ZIP SHA256 |
|---|---|---|---:|---:|---|
| ARM64 | 00:57:44–00:59:40 SUCCESS | 00:59:42 | 16236600644 | 131188 | `abc359b43fb9f79ca35fe83985bc1fe26e64c6828c8e6efc772e97ad3a92e60b` |
| ARMv7 | 00:57:40–01:00:02 SUCCESS | 01:00:03 | 16235337124 | 131146 | `32a180ddd67f2d69ad6e5f990c2d90317fade9a43cc1f2532daf06a6bbe2da13` |
| x86_64 | 00:57:48–01:00:32 SUCCESS | 01:00:34 | 16237215245 | 132593 | `098471c5976809158f313fa0aa0b67efaab11ab956e5cbc29f0b2c7f241eb918` |

Все3 ZIP полностью скачаны, API size/SHA совпали, CRC всех30 members каждого PASS. Raw identity подтверждает source/run/attempt/BuildID/ABI/job и reviewed producer/checkpoint SHA. Во всех3 originals: attemptCount1, backoff0, refreshDependencies:false, retryableDependencyFailure:false, finished:true, exitCode0, wrapperFailure:null. Исходные phase/log byte counts и hashes совпали с aggregate receipts; raw logs не содержат429 и заканчиваются BUILD SUCCESSFUL. В этой группе реального retry не было: live evidence подтверждает успешный preflight, а recovery после429 по-прежнему проверен отдельным original-failure→synthetic-success тестом.

Все3 dependency proof побайтно одинаковы:33546B/SHA256 `b9cfa4cf888bf41f70fa7c2ce93905229b34d62f3b5a10b853242bc2f95d386a`,99 artifact entries, dependenciesResolved:true, endpoints/versions unchanged. Эти prebuild ZIP не заменяют финальные package/evidence ZIP.

Hourly continuation включена и сверена на текущий5b/run48199628181; следующая назначенная проверка08:42:54KRAT. Пока задания здоровы, не перезапускать producer. При любом FAILED job немедленно читать original terminal log; после всех5 SUCCESS продолжить app d74 и publisher7a по инструкции ниже. APK, полные24 native группы, signed662→663 и публикация остаются PENDING. Физический телефон не проверен.

## 09.12.2026, 07:50 KRAT — проверенное исправление implementation429 запущено

Новый producer `5b872215fd2d606ec667114785db36781dffe0b8`, tree `c5f316719fef7d24b2f41181e391615236a03625`, [run48199628181/attempt1](https://github.com/jeep-jim/OSMINOG/actions/runs/48199628181) создан09.12.2026 в00:50:42UTC. Branch обновлён expected9c0/force:false; все4 remote changed-file bytes сверены с проверенным local candidate, local worktree clean. При чтении00:51UTC статус PENDING до освобождения прежней concurrency group. Старый ARM64 уже CANCELLED, ARMv7 ещё завершает отмену; исходный FAILURE9c0 остаётся x86 dependency429, не native compiler failure.

[Отчёт исправления](https://github.com/jeep-jim/OSMINOG/blob/5b872215fd2d606ec667114785db36781dffe0b8/desktop/home-android/verification/2026-12-09-android63-dependency-throttling.md): finite dependency-resolution429 grammar проверяет все terminal summary leaves и numbered exception chains для прежних HTTPS endpoints, original phase/log SHA+size, finished positive non-signal exit и отсутствие proof. Parser16MiB покрывает подлинный2.75MiB log. Marker classifier сохранён. Три попытки/900s/паузы60+120s и native18000s/background305min/job360min/j1/swap не изменены. Receipt field теперь retryableDependencyFailure; downstream gates не ослаблены.

13 retry tests с оригинальным failure и16 checkpoint tests PASS, root повторил весь этот набор на final bytes. Исходный failure→синтетический success второй попытки проверяет реальный control flow, но не обещает сетевое восстановление. Независимый review final producer SHA `ac51dd7830e0128b4e5e251e441882fc3d43f5122e27bff8c42dfd43b407da9f`/checkpoint SHA `79ac43c2eac5e7d1de66b09616c083f215720dba8dce3e1954960ce2d33a4939` PASS. Неизменённые routing fixtures повторно не запускались.

Существующая hourly automation снова следует5b872215/run48199628181 без временной блокировки мутаций. Проверяет каждое задание, сразу разбирает failure, продолжает полную авторизованную цепочку app d74→24native→publisher7a→signed662→663→публикация. До фактического SUCCESS всех5 producer jobs и финальных ZIP поля app/publisher pin остаются незаполненными; готового663APK нет. Ниже сохранены исходные наблюдения/отказы и инструкция приёма без утраченного helper.

## 09.12.2026, 07:42 KRAT — установлен новый временный отказ зависимости

В run48196790059/1 source `9c0a92add069ea9ebc531a9e3cb36a0d2ed472fd` x86_64 job147939156180 завершён FAILURE на dependency-preflight (00:38:19–00:38:48UTC), до C++ compilation. Original terminal cause: HTTP429 от прежнего `https://repo.maven.apache.org/maven2/org/jetbrains/kotlin/kotlin-serialization/2.4.10/kotlin-serialization-2.4.10.pom`. Это implementation dependency, а не plugin marker: прежний exact-marker classifier не разрешал retry; raw log2754928B также больше его2MiB parser bound. Aggregate подтверждает attemptCount1/backoff0. Новая bounded обработка именно dependency-resolution429 сейчас разрабатывается и проверяется; нового corrected source пока нет.

Оригинальный full ABI evidence artifact16234223131: ZIP300403B/SHA256 `472e2a4447b57c8a78f63bd595cb0d6f9e54784fc04e37bb6e38fec1098acfc8`, CRC всех32 members PASS. Raw dependency log2754928B/SHA `5cbd2b71805d00b7fefdcc78789ee2b9933c006b95a051fcb5c931cb71cf7c48`; raw attempt phase635B/SHA `f64d303853c2216c8eef42bd5d9d55b7d642609f2735d7bb3749c2d2d8140e72`. Full job log3520061B/SHA `9dd98015b131faf532201efb8af35b2696cb88dee0a6b9bed12b1d98871f7fdf`.

ARM64 job147939156338 и ARMv7 job147939156223 прошли dependencies с первой попытки (оба около120s), без429 или backoff, скачав тот же serialization2.4.10 из прежнего Central. Компиляция реально началась00:40:25/00:40:27UTC. Это не спасает неуспешную общую группу и не является доказательством успеха будущего retry. Оба dependency proof одинаковы:33546B/SHA `5960614c312693879a1d03c515779fef6a69cb98212082a008e555e8d914104d`,99 artifact entries, BuildID20261209003238, endpoints/versions unchanged. Не смешивать результаты разных source/run/attempt. Следующий полный producer запускать только после проверенного исправления; его push отменит оставшиеся старые задания отдельно от исходного x86 отказа.

Для предотвращения конкурирующих изменений существующая hourly automation включена, но до09.12.2026 01:10UTC при неизменном head9c0 действует короткая координационная блокировка её мутаций: она только читает текущий статус, пока основная сессия готовит исправление. После истечения продолжает обычную работу; после смены head следует новому ref. APK/sign/upgrade/publish всё ещё PENDING.

## Приём успешного producer: старый локальный assembler не требуется

Точный app-кандидат `d74e7c8597c98351c09c85b561f1e721098e2a35` содержит весь receiver: `tools/receive-gecko-production.py` (52054 B, SHA256 `8fe6f0be5215f44999bf3fcb9c41fa128bcc02e1972e45d7feeb3482d89665a3`). Утраченный `ci-production-pin-assembly` не является runtime dependency. После полного SUCCESS pin можно заполнить прямо из исходных REST JSON и raw `producer-manifest.json` финальных ZIP.

Для следующего полного успешного run нужны семь оригинальных JSON через github_fetch: `/actions/runs/{successful_run_id}`, `/actions/runs/{successful_run_id}/attempts/{successful_attempt}`, `/actions/runs/{successful_run_id}/attempts/{successful_attempt}/jobs?per_page=100`, `/actions/jobs/{actual_package_job_id}`, `/actions/runs/{successful_run_id}/artifacts?per_page=100`, `/actions/artifacts/{actual_package_artifact_id}`, `/actions/artifacts/{actual_evidence_artifact_id}` (база api.github.com/repos/jeep-jim/OSMINOG). Сокращённый fetch_workflow_run_jobs не заменяет raw REST: требуются run_attempt/head_sha/started_at/completed_at каждого job.

В `production-producer-pin.json` перенести producer.source/runId/attempt/jobId из успешных API; buildId и manifest.bytes/sha256 — из исходных байтов manifest, одинаковых в двух ZIP; artifacts.package/evidence.id/name/sizeInBytes/digest — из финальных API (digest сохраняет префикс sha256:). Остальные поля шаблона, включая fullAcceptance:false, сохранить. BuildID брать у identity нового успешного запуска и окончательно сверить с обоими финальными manifest и тремя ABI. Отсутствующие IDs/размеры/хеши не заполнять до появления артефактов.

Исходный disabled pin: 928 B, SHA256 `bcc5253beec17f5f4fa0cb1ae1be8679a9c4c4895e24e35387a5e1a851cb349e`. После заполнения заменить этот literal SHA также в `.github/workflows/mouse-android-home63.yml`; не вычислять expected digest из того же входа во время CI. Сначала existing pin_input/api_provenance и `python3 -B tools/test_home63_gecko_production.py -q`. Полный неизменённый receiver выполняется штатным source workflow с Temurin17 и github.token/actions:read; местный Java21 не удовлетворяет java17-javap-required. Всего receiver читает 11 API (7 первичных + 3 ABI artifacts + final run recheck), проверяет оба полных ZIP, Maven, AAR и равенство native bytes. Выходной каталог должен быть новым. Успешный приём продолжает штатную app-сборку и все24 native группы; источник/publisher ветки и Android62 feed дополнительно сверены неизменными 09.12.2026 около07:37 KRAT.


## 09.12.2026, 07:31 KRAT — исправлен новый отказ загрузки плагина

Producer `9c0a92add069ea9ebc531a9e3cb36a0d2ed472fd`, tree `536445b29e09ee20a6e7e3787085450e881b5b50`, [run48196790059/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48196790059) создан09.12.2026 в00:31:32UTC; при последнем чтении PENDING, ожидает освобождения прежней concurrency group. Remote bytes всех6 changed files сверены с reviewed candidate. Ещё нет successful engine или нового APK.

У предыдущего b432/run48188766421 ARMv7 job147910797886 завершён FAILURE в23:45:21UTC на dependency preflight: exact Kotlin serialization2.4.10 marker получил Maven Central429×3. Full original log174799B/SHA97bc3d000e57c3b49902a2f8d12f300851e9a2f02d648368d7e5a92ecde90fac; finalZIP16231257589,27867B,SHAd1c54942823021bdf9c1c9e9a17fc7c64e0c66b983e58dddafba4aadf69f9297 проверен. Это не C++ отказ и не повторный180min timeout. ARM64/x86 продолжали compile; новый push заменяет неуспешный cohort и отменяет оставшиеся jobs. Их отмена не является compiler failure.

[Точная правка и проверка](https://github.com/jeep-jim/OSMINOG/blob/9c0a92add069ea9ebc531a9e3cb36a0d2ed472fd/desktop/home-android/verification/2026-12-09-android63-plugin-markers.md): пять exact plugin markers добавлены к прежнему DSL routing через уже настроенный Portal; версии, Google Android plugins и implementation routes сохранены. Реальный Gradle9.8.1:14 ожидаемых результатов PASS, raw receipts/logs independently checked; retry7/7 и checkpoint16/16 PASS. Actual original b432 failure распознаётся, signal/proof variants отклоняются. Retry только exact known marker+matching429, максимум3 в900s, backoff60/120s. KSP Portal redirect возвращает к Central; гарантии отсутствия будущего429 нет. Native18000s/background305min/job360min,j1,16GiBswap и все release gates сохранены.

Контроль должен проверять каждый job, а не ждать terminal всего run: при partial FAILURE сразу получить original log и исправить доказанную причину; healthy run не прерывать. Автоматическое продолжение существующей задачи обновлено. После всех5 producer SUCCESS одной source/run/attempt путь прежний: оба finalZIP/API → фактический engine pin в appd74 → полный source/native24 → reviewed publisher7a preparation pin → exact signed APK/fresh install/реальный662→663 → sealed publication pin → public bytes/HEAD/Range/catalog. APK63 пока не опубликован; разрешение владельца на выпуск сохраняется. Mac/Windows/АвтоЦена вне задачи.

## 09.12.2026, 06:39 KRAT — исправлен подтверждённый трёхчасовой обрыв, новый producer

Producer `b43264481c9c55a25a78320efdb9f81c1eb38178`, tree `8c039f045afe34e878c93c8e1f6f3b7088d28e35`, [run48188766421/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48188766421) начат08.12.2026 в23:39:27UTC. Readback branch/source подтверждён; identity SUCCESS, все3 ABI jobs выполняются. Новый полный engine ещё не получен.

Предыдущий a442/run48099405591 завершился FAILURE на всех3ABI: original logs показывают `Phase deadline exceeded: build` и timeout180min. ARM64 original phase:10800.341s,exit-15; полный final evidence ZIP16201468499 проверен по API size/SHA/CRC. Это подтверждённый лимит времени, не установленный compiler/source bug. [Полные факты и изменение](https://github.com/jeep-jim/OSMINOG/blob/b43264481c9c55a25a78320efdb9f81c1eb38178/desktop/home-android/verification/2026-12-09-android63-build-deadline.md).

В новом producer native hard deadline18000s, background305min, job360min; j1,16GiBswap, upstream/patch/config/dependencies сохранены.26 checkpoints×720s и bounded1204 stdout samples покрывают новое окно.16 helper tests PASS, включая полный720s simulated-clock window с реальными file I/O. Receiver d74 и publisher7a не требуют старого10800s. Это верхние границы времени, не обещание завершения за указанное время. Повторный запуск, пока этот cohort работает, не нужен.

Авторизованное продолжение: дождаться всех5 SUCCESS одной source/run/attempt; скачать оба finalZIP и original API; заполнить фактический engine pin и literal hash в app d74; fresh-lease push `mouse/android63-viewport`; все24 native группы; populate reviewed preparation pin в publisher7a; подпись exact APK и настоящий signed662→663 с сохранением данных; reviewed sealed publication pin; публикация тех же bytes и полный anonymous public GET/HEAD/Range/catalog. Старый assembly helper отсутствует; существующие receiver/validators и pin templates сохранены в репозиториях. Не ослаблять проверки, не смешивать attempts/ABI, не повторять разрешение владельца на выпуск. Mac/Windows/AvtoCena вне задачи. Android62 остаётся опубликованным до завершения этих этапов.

## Текущая точка: точное Gradle routing, новый producer a442 — 08.12.2026

Новый source `a4423ce2e8df143b90e7101cea5339fb4dbe39ba`, parent `3b395a2060c548f64067047fb5135da01d83e23f`, tree `e337c9bf43631b22212f4c5c7c63e688f13ac3d8`: [run48099405591/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48099405591), workflow445330276. Push/readback подтверждён15:54:56UTC; run создан15:54:58UTC. При чтении API run имеет `in_progress`, conclusion=null, updated_at15:56:09UTC (22:56:09 KRAT). Identity job [147594743181](https://github.com/jeep-jim/OSMINOG/actions/runs/48099405591/job/147594743181) SUCCESS: actual BuildID `20261208155546`, original output15:55:46.392642UTC, referenceBuildIdReused=false. Полного успешного producer нет. [Точная задача, исходные отказы и проверки](https://github.com/jeep-jim/OSMINOG/blob/a4423ce2e8df143b90e7101cea5339fb4dbe39ba/desktop/home-android/verification/2026-12-08-android63-production-menu-engine.md).

Причина отказа ARM64 у предыдущего3b теперь установлена по original stdout: step9 dependency preflight завершён15:39:36UTC до C++ compile; Maven Central ответил HTTP429 для Kotlin DSL marker6.7.6 во всех3 попытках. Original271987B/SHA256 `af30296b386910830cc91c21aa1ea29ef9475ef80d37f217f5d4fb2327135f74`. Run3b завершён cancelled: ARMv7/x86 отменены15:55:11/12UTC после нового push15:54:56UTC. Это управляемая отмена при замене observed-группы, отдельно от более раннего ARM64 HTTP429; дефект компиляции ею не установлен. Старые8fc ARM находятся в другой concurrency group, их результаты не смешиваются с новым cohort.

Изменены ровно7 файлов. Dedicated init `a89e0bed…` через configured GRADLE_FLAGS добавляет beforeSettings filters только для exact marker и implementation6.7.6 в прежних Google/Central plugin repositories; Portal, endpoints, порядок и остальные версии/модули сохраняются. Producer `bffae052…`, production.init `d0040a46…`, checkpoint helper `b8c2e472…`; workflow `a20f7b82…`, common/native/fat config, native compiler policy и трёхстрочный Gecko RGBA patch неизменны. Helper изменил только hash binding producer.

Реальный Gradle9.8.1 fixture с неизменённым init и синтетическим plugin JAR: root+included exit0, Google/Central запросов0; версия6.7.7 и другой module отдельно exit1 с Central429×3, без обращения к Portal. Это3 проверки маршрута, не production plugin/native acceptance. Receipt5127B/SHA256 `8f9ec33fb359ca2233de1de5e58e73e627f8ec5af82a040b1309d648593a56eb`. Portable harness и15 helper regressions сохранены в точной задаче. Исходные3b checkpoints подтвердили сохранение resource/tail evidence до завершения build; они не означают native PASS.

Меню c10:4 viewport PASS; app preparation `d74e7c8597c98351c09c85b561f1e721098e2a35`, publisher `7a3316640b56bbd37deef4a428446cfcdc110364`, engine pin BLOCKED. Необходимы все5 producer jobs одной source/run/attempt с общим новым BuildID и всеми3ABI; затем full24 native, подпись, реальный signed662→663 с сохранением данных и публикация. Эти этапы PENDING; опубликованный662 сохранён. Вся предыдущая история ниже оставлена дословно.

## Текущая точка: новый полный producer запущен 08.12.2026,22:32 KRAT

Дополнение по фактическому API: ARM64 job147577677677 завершился FAILURE на step9 «Resolve unchanged Gradle dependencies before compilation»; completed_at этого шага —08.12.2026,15:39:36UTC. Это отказ до C++ compile. Исходная причина пока не установлена; оригинальный stdout разбирается. Полного успешного producer нет.

Exact source `3b395a2060c548f64067047fb5135da01d83e23f`, tree `aa4fbeb4a2d8309ab5a89844279987d86c343549`, parent8fc. [Run48094723294/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48094723294) создан15:32:03UTC, фактический status in_progress. Identity job147577608854 SUCCESS: фактический общий BuildID `20261208153208`. Original stdout3019B, SHA256 `6cb25003c7696ca5b5e0c06f7356ce24e89c09d72543d5c020037d1750e6333c`. Успешный полный результат producer ещё не получен. Branch `mouse/android63-gecko-production` прочитан обратно на3b395a20. Ровно5 changed paths подтверждены; все8 прежних recipe files, исходный Gecko/patch, -j1/deadline10800s,16GiB swap, package и release gates сохранены.

Новый workflow94534B SHA256 `a20f7b828b5c0d02979c4a3caad7a14de889319d6c28d8e196e33b774852a0ae` запускает compile штатным background step и сохраняет максимум26 bounded diagnostic checkpoints на ABI. После точного wait требуется фактический success outcome и неизменённая проверка оригинального phase JSON/exit0/argv/deadline. Helper17211B SHA256 `1a3d915a0383f55661aff108dd7a6c2870d4332430f969eab87552f08833753e` читает phase bytes однократно через bounded NOFOLLOW, передаёт их неизменённому producer.phases в immutable PhaseSnapshot и проверяет стабильность повторным чтением. Checkpoints не доказывают native PASS или memory peak; максимум90 uploads не меняет receiver limit100.

Actual canary `aedad6260c4983217d69bfcd7b78b5eb1eaeafbf`: [helper48093185009/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48093185009) SUCCESS,15 tests/0.311s/OK. [Parser48093184718/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48093184718): все5 jobs SKIPPED, steps[], runner null, artifacts0. CI receipt6760B SHA256 `50410e647b6072cefa3006ce5e6d4fadbea45c2a8cc23e81f95884592796bef5`. Отдельный ранее выполненный acbe overlap/exit23 canary описан ниже. Проверочный trigger не вошёл в production; дополнительные canary workflows не перенесены.

Одноразовый переход к постоянной group `mouse-gecko-production-observed-${{ github.ref }}` оставляет cancel-in-progress:true для дальнейших запусков новой группы. Старые8fc ARM64/ARMv7 ещё Compile по API15:32:18UTC; их сохраняют отдельно для диагностики, а не как входы3b. Старый8fc x86 уже terminalFAIL/lost runner; underlying cause неизвестна. Source/run/attempt/BuildID и все5 jobs нового cohort должны совпадать, иначе engine pin не создаётся.

Среда после недоступности15:08–15:19UTC восстановлена. Exact producer/app d74/publisher7a checkouts и frozen release helpers проверены; recovery receipt7978B SHA256 `4a1c92e42fb7bb87088c3f53f59bcec5348f4744a07d158b87c2c2db4c371702`. Авторизованный следующий путь прежний: успешный whole producer → actual engine pin вd74 → все24 native группы → подпись exact APK → реальный signed662→663 с сохранением данных → mouse.black. Полный native/sign/upgrade/publish пока PENDING. Подробный текущий recipe/task — [в exact3b](https://github.com/jeep-jim/OSMINOG/blob/3b395a2060c548f64067047fb5135da01d83e23f/desktop/home-android/verification/2026-12-08-android63-production-menu-engine.md). История отказов ниже сохранена без изменения.


## Текущая точка: 08.12.2026, 22:09 KRAT / 15:09 UTC

Поручение прежнее: завершить Android6.0.63/code663 и публикацию mouse.black. Она уже разрешена; повторное согласование не требуется. Mac/Windows/AvtoCena вне этой задачи. Ни готовый APK63, ни полный24 native PASS, ни подпись/signed662→663/публикация пока не получены.

### Фактический отказ текущей сборки

Producer `8fc6ef2fe08eb0a7ab308a22fbfcbdbdb6d7687d`, [run48068502867/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48068502867), BuildID `20261208132221`. Все три original prebuild ZIP/90 members сверены; исходники, patch/config/recipe совпали; dependencies завершились с первой попытки. Активация собственного16GiB swap подтверждена до build; это не измерение пика памяти компилятора. Prebuild receipt16783B SHA256 `f63e8f1bd9dc1a73ee0af55335394ac269a0768564441c1f1d3dd00da0052906`.

x86 job147487977857 завершён FAILURE08.12.2026 в14:45:31UTC. GitHub annotation сообщает потерю связи с hosted runner. В terminal API compile step остался in_progress с completed_at=null; failed steps[] пуст. Original stdout в14:45:51 и14:49:58 отвечал404 BlobNotFound, поэтому exit143, последняя compiler phase, MOUSE_BUILD_RESOURCES, OOM или конкретный дефект исходника в этом запуске не установлены. Native-j1/16GiBswap не предотвратили наблюдаемый отказ. Annotation453B SHA256 `a9fe5b44811006d6233ad5c09a2b652d0b750e242347936f433add254c1335e7`; check-run3047B SHA256 `cbf194220d183b4b057f1a1e32bebee8d558ba2c0723e2c00bea0ca4d2d99c56`; failure receipt2205B SHA256 `cd89886b34e5c4adfc33a7cbdadc9fdf6e14bc1c0eea96ef66a27a77d620f66b`. Copies и API originals сохранены в `/workspace/scratch/90d2cc84fff8/gecko-production-8fc6ef2f-*`.

ARM64 job147487977947 иARMv7 job147487977996 ещё Compile по remote API15:08:12UTC; новых failures у них нет. Их не отменяли новым producer push. Пять успешных jobs одной группы уже невозможны из-за x86 failure; входы разных runs/attempts не смешивать. Требуется новый полный producer после проверенной подготовки.

### Проверенный способ сохранять промежуточные данные

Отдельная ветка `mouse/android63-background-capability` не меняет producer. Первый source `8ed6f965c46cbab0f129259ce2fde1421c374c7f`, [run48088083794/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48088083794), получил validation FAILURE/0jobs/0artifacts: два control wait не поддерживают timeout-minutes. Original receipt4714B SHA256 `294d1e2092067a1c0e8e9dee80ab20890a2a816d5f6a523a13c2994e10498af2`; исходная ошибка сохранена.

Исправленный source `acbe940fac8b137190990d9d29217d6b6651b75d`, tree `f57d90327fa9d02ddff62bdaab9d227357129ab8`, [run48088723700/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48088723700): удалены только два wait timeout. Positive job147556207205 SUCCESS; actual checkpoint upload завершён до выхода background worker, exact wait/outcome success. Negative job147556207099 фактически вышел23; exact wait FAILURE, следующий обычный шаг SKIPPED. Общий FAILURE здесь ожидаем от отрицательной проверки. Оба actual runners2.338.2. Все3ZIP/4JSON members сверены по API size/SHA/CRC; observation7684B SHA256 `53c752fcd0304d162e042762dfc2ed79fcfd0e2a2b166ce44d50953406c49b5d`. Полные originals в `/workspace/scratch/90d2cc84fff8/gecko161-rgba-source-fix/background-capability-canary/ci-run48088723700/`.

Эта проверка подтверждает короткий background→foreground upload→точный wait и передачу ошибки. Она не проверяет надёжность многочасовой компиляции, потерю VM, отмену или завершение всех вложенных процессов. Production draft ещё не применён: один штатный background produce.py build с прежними180min, максимум26 контрольных снимков наABI, затем exact wait и проверка actual outcome success плюс original phase-build finished/exit0/no wrapperFailure. Максимум90 artifacts всей группы укладывается в неизменный receiver bound100. Checkpoint helper/финальный workflow требуют завершения review/проверки; готовыми не считать. Existing8 recipe files/engine flags/sourcepatch не планируется менять; добавляется отдельный readonly helper, входящий в recipe inventory. Ни custom PID supervisor, ни tokens/API bypass не нужны.

### Рабочая среда и продолжение

После15:08UTC текущий executor `/workspace/scratch/90d2cc84fff8` объявлен OFFLINE; exec-server transport disconnected/recovery timeout подтверждён. Это отдельный отказ локальной рабочей среды, не новый факт о двух GitHub ARM jobs. GitHub tools доступны; remote monitoring продолжается. Новые local edits/tests/archive intake до восстановления недоступны; не объявлять их выполненными. Временные файлы `/work-android63-90d2cc84fff8` после восстановления нужно проверить, не предполагать их сохранность. Не запускать повторные recovery requests по кругу и не трогать другие roots.

App preparation `d74e7c8597c98351c09c85b561f1e721098e2a35`, publisher `7a3316640b56bbd37deef4a428446cfcdc110364`; оба actual pins остаются disabled/null. Frozen receiver8fe6f0be и assembler1419b7e3 неизменны. Canonical source branch при metadata-проверке14:02–14:03UTC оставалсяdea7361b, publisher branch7a331664; Android feed/release6.0.62/code662 прежний, APK заново не скачивался. Перед любой записью refs нужны свежие leases.

После нового whole producer SUCCESS: семь original API snapshots и два original finalZIP → frozen assemble-production-pin → actual pin и его SHA в sourceworkflow → полный24 native source run → подпись точно проверенного APK → настоящий signed662→663 с сохранением данных → публикация/полная public-byte проверка. Старый frozen source review/prepare helper по умолчанию указывает579e: передавать явно publisher7a и восстановленные checkout paths. Не ослаблять gates и не выдавать диагностический/producer успех за выпуск.

## Предыдущая точка продолжения: история до этого снимка

Точка продолжения: запуск от 08.12.2026, 20:17:16 KRAT (13:17:16 UTC). Поручение владельца прежнее: завершить Mouse Android6.0.63/code663, включая нижнее меню сайтов, viewport/retained previews/glass, полные24 native группы, подпись точного APK, настоящее signed662→663 с сохранением данных и публикацию mouse.black. Публикация уже разрешена; повторное согласование не требуется. Mac/Windows/AvtoCena вне этой задачи.

## Текущая попытка: одно задание компиляции и расширенный резерв

Producer [8fc6ef2fe08eb0a7ab308a22fbfcbdbdb6d7687d](https://github.com/jeep-jim/OSMINOG/commit/8fc6ef2fe08eb0a7ab308a22fbfcbdbdb6d7687d), [run48068502867/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48068502867), создан 08.12.2026 в 13:17:16 UTC; последнее подтверждённое состояние PENDING. Новый общий BuildID пока неизвестен. Native build теперь `-j1`, fat сохраняет `-j2`; workflow настроен добавить собственный swap 16 GiB. В native build добавлены только stdout-записи `MOUSE_BUILD_RESOURCES`: первая до build, примерно каждые 15 с и последняя после, максимум 724 записи по 4096 B. Наблюдатель читает ограниченный набор kernel counters; недоступные метрики не становятся отказом сборки. Actual activation swap/telemetry в этом запуске ещё не подтверждена.

Из recipe изменён только `produce.py`; остальные семь recipe files и Gecko source/patch/config прежние. Receiver 8fe6f0be и frozen assembler 1419b7e3 не менялись. Это ограничение параллелизма, дополнительный резерв и наблюдение; подтверждённого устранения причины shutdown пока нет.

В [80b/run48060513264/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48060513264) получены два полных original job logs с runner shutdown signal и exit143:

| ABI | Shutdown, UTC 08.12.2026 | Размер журнала, B | SHA256 |
|---|---|---:|---|
| ARMv7 | 13:05:08 | 1565031 | `717491ea1ca36fffda31a7d2970756910a99cf72c2d74cd3225d59271fbf34ee` |
| x86_64 | 13:16:16 | 1544696 | `0c3c246991bd59db9a7fd05dba4bb5ebbaaaa0f0ca803a92cbea1e7e405762be` |

Оба сообщения предшествуют времени создания нового run 8fc, 13:17:16 UTC. Источник сигнала, OOM и дефект исходников/компилятора не установлены. Нужны все пять успешных jobs одной новой группы с общим фактическим BuildID; входы разных runs/attempts не смешиваются. App preparation d74 и publisher 7a прежние; полный source/native run 24, подпись, signed662→663 и публикация остаются PENDING. Все предшествующие наблюдения ниже сохранены как история.

## История 80b и уточнение e010: снимок на 12:34:28 UTC

На 12:32:10 UTC 08.12.2026 новый producer [80b71815ac725dad5356484c340e1aa26f60ac2c](https://github.com/jeep-jim/OSMINOG/commit/80b71815ac725dad5356484c340e1aa26f60ac2c), [run48060513264/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48060513264), наблюдался в PENDING. Новый общий BuildID пока неизвестен. Это один полный повтор: после удаления нового комментария workflow побайтно равен e010; engine/source/patch/config/flags и все восемь recipe files прежние. Требуются все пять успешных jobs одной группы; входы разных runs/attempts не смешиваются. Полный source/native run 24 групп, подпись, signed662→663 и публикация остаются PENDING.

В предыдущем e010/run48053554676/1 ARM64 [job147433800491](https://github.com/jeep-jim/OSMINOG/actions/runs/48053554676/job/147433800491) в 12:24:13 UTC сообщил runner shutdown signal и exit143. Original stdout: 1554999 B, SHA256 `47fb32481d3d1929816113fba47430f51c6b319b804ec51b7f8c5a95b9a179fc`, `/workspace/scratch/90d2cc84fff8/gecko-production-e010-arm64-shutdown.log`. Источник сигнала неизвестен; OOM, дефект исходников/компилятора и достижение заданного timeout не доказаны. Этот отказ сохраняется отдельно от последующей замены группы; повтор не объявляется устранением причины. Предшествующий снимок ниже оставлен как история.

Позже получен original log x86_64 [job147433800567](https://github.com/jeep-jim/OSMINOG/actions/runs/48053554676/job/147433800567): shutdown signal и exit143 в 12:30:39 UTC, ещё до создания нового run80b в 12:31:27 UTC. Это второй отказ прежнего исполнения, а не отмена от нового запуска. Полный журнал: 1538977 B, SHA256 `5adf43fe2f76ce72b329f15c79a456fa936c5d09bda38b9f11af74fcfd4ccda4`, `/workspace/scratch/90d2cc84fff8/gecko-production-e010-x86_64-shutdown.log`. Источник сигнала также неизвестен.

## История восстановления: снимок e010 на 11:59:54 UTC

Рабочая среда восстановлена; прежний OFFLINE ниже сохранён только как датированная история. Активный producer — [e01005b146adba641b4b3e7215e5b7b132e9e7e5](https://github.com/jeep-jim/OSMINOG/commit/e01005b146adba641b4b3e7215e5b7b132e9e7e5), [run48053554676/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48053554676), общий фактический BuildID `20261208115105`. На 11:59:54 UTC все три swap steps, bootstrap/configure и dependency preflight SUCCESS; все три ABI компилируются: ARMv7 с 11:58:09, ARM64 с 11:58:32, x86_64 с 11:59:12 UTC. Завершённого общего движка ещё нет.

Для 17eed последующее наблюдение установило тип отказа: runner потерял связь. OOM и ошибка компилятора не доказаны. Восстановительный [7fdd/run48051494541/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48051494541) отменён заменяющим запуском; это не compiler failure. App preparation d74 и publisher 7a остаются указанными ниже; полная проверка 24 групп source/native, подпись, signed662→663 и публикация PENDING.

## Нижнее меню выполнено и отдельно проверено

Меню сайта закреплено у нижнего защищённого края над существующей прозрачностью. Вся строка поиска Mouse с обеими боковыми кнопками располагается выше меню с зазором10dp. Accepted source [c10ddfe94c5088098b8f9e14b7a354677e7c8278](https://github.com/jeep-jim/OSMINOG/commit/c10ddfe94c5088098b8f9e14b7a354677e7c8278); [run48028528473/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48028528473) — build147347248638 и native147349919641 SUCCESS.

Фактические четыре случая fixed/sticky × portrait/landscape, initial/scrolled,16 исходных PNG/JSON, реальные scroll/trusted taps прошли. Artifact16153983233:5428676B, SHA256 `6c818652577549ddc60144fe566efb95128c215e219b148c85080c63445723fe`. При density2.625 наблюдённый зазор26.7826–26.7827px соответствует round(10×2.625)=26±2px. Это viewport-only проверка, не все24 группы и не физический телефон.

13 точных файлов этой правки интегрированы в app preparation [d74e7c8597c98351c09c85b561f1e721098e2a35](https://github.com/jeep-jim/OSMINOG/commit/d74e7c8597c98351c09c85b561f1e721098e2a35), ветка `mouse/android63-production-app`, parentdea7361b41a01dc95de1e0d89a9481f0b0f4f31c. Production engine pin остаётся null/BLOCKED; этот source ещё не проходил полный source/native CI. Source35 CPU startup и оригинальные motion gates сохранены; diagnostic blur probes не включены.

## История 17eed: снимок до отключения, 11:02 UTC

Producer [17eedf3f314b9a68a93864b4337cb45783a25d28](https://github.com/jeep-jim/OSMINOG/commit/17eedf3f314b9a68a93864b4337cb45783a25d28), ветка `mouse/android63-gecko-production`, treeba0c20a8a722cba015b51fd1edfc0291fa97e88e. [Run48041467761/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48041467761), workflow445330276, общий фактический BuildID20261208103729.

| Роль | Job ID | Последнее подтверждённое состояние |
|---|---:|---|
| identity | 147392058478 | SUCCESS; исходный журнал содержит общий BuildID |
| native_x86_64 | 147392117693 | preflight SUCCESS; compile начат10:44:49 UTC |
| native_armv7 | 147392117762 | preflight SUCCESS; compile начат10:44:50 UTC |
| native_arm64 | 147392117854 | preflight SUCCESS; compile10:45:11–10:52:13 UTC, step FAILURE; job ещё in_progress |
| package | — | не запущен; готового общего движка нет |

Все три исходных prebuild ZIP проверены целиком: API size/SHA,90 member CRC/SHA, единые source/BuildID/recipe/config. Реальные dependency attempts=1/1/1, exit0, без refresh/backoff/wrapperFailure;99rows/51unique в каждом proof. Восстановление после retry в этом run не наблюдалось.

| ABI | Prebuild artifact | ZIP SHA256 |
|---|---:|---|
| x86_64 | 16159287093 | `ab5e664ed17a89a807938d8cdaceffd7a27602d15b279272bdeb1ce286114d97` |
| armeabi-v7a | 16157899188 | `ad0daad082aa8ced3193b8c3566d7896522c1bd50cfd87e4506aad5d73289c96` |
| arm64-v8a | 16159706424 | `7bc03ab7a3801898de7cc6c5252be6d175f1c7af9808565d372bd4ee99bfef23` |

Wrapper `produce.py` SHA256 `f70cc8062474407590d93706240b2a691f8e83b1afd75c57caad360f69c026a4`; init `6fa3a721e06145ec41d833b08e39df905c1f58e42a770ba95c74fb3fb095f60f`. Exact Gecko source9c70d5d48c866afc2e581d6b7ff6de98a1371d99/tree2fb72f4dc9e429ee2d51f5879021cf6555a60291. Единственный engine patch — RGBA mapping в HelpersSkia, SHA256 `104474c318a89fcab57f6bdb0eb5e23b96dfac8b168b2b33f9eb3cede318acc5`.

## Архив 11:02 UTC: прежняя неизвестная причина и OFFLINE

Причина ARM64 compile failure пока неизвестна. Прямой job-log connector10:54:57 UTC вернул404 BlobNotFound, stdout не получен. Check-run/annotations API10:56:17–18 UTC: statusin_progress, conclusionnull, output summary/textnull, annotations[]. Нельзя объявлять OOM, compiler/source bug, сетевой сбой или исправление причины без исходного журнала.

Рабочая среда этого чата затем перешла reconnecting→OFFLINE. Локальный exec завершился ошибкой `exec-server transport disconnected; recovery timed out after45s`; браузерный транспорт также недоступен. Это отдельная недоступность инструментов, а не доказанная причина ARM64 CI failure. GitHub API продолжает работать. Последние snapshots доступны в tool state; запись/чтение локальных файлов и новых архивов после отключения не подтверждены. Не заявлять, что локальные файлы удалены либо успешно восстановлены.

Старые результаты сохранены отдельно:3c857a6d/run48035963867 — missing preflight task, исправлен порядок регистрации.7aac732e/run48037870781 — два ARM plugin-resolution failures; x86 preflight PASS, затем compile CANCELLED из-за замены старого cohort.279d661d/run48041115992 — CANCELLED до jobs.17eed изменил только scheduling на cancel-in-progress:true относительно279d, чтобы устаревший run не блокировал новую полную группу. Отмена прежнего x86 не является compiler failure. [Подробная история producer](https://github.com/jeep-jim/OSMINOG/blob/17eedf3f314b9a68a93864b4337cb45783a25d28/desktop/home-android/verification/2026-12-08-android63-production-menu-engine.md).

## Подготовленный путь выпуска

Publisher source [7a3316640b56bbd37deef4a428446cfcdc110364](https://github.com/jeep-jim/OSMINOG-Releases/commit/7a3316640b56bbd37deef4a428446cfcdc110364), ветка `mouse/publish63-android`: viewport reader v2 и18 targeted checks, pins disabled. Подпись и публикация663 не выполнялись.

1. Завершить наблюдение текущего 8fc6ef2f/run48068502867/1. При отказе сохранить его original terminal log/phase evidence и действовать по подтверждённой причине; не объявлять OOM или compiler bug по одному прекращению связи. Не создавать догадочный source patch.
2. Получить один полный успешный producer cohort: все5 jobs, все3 ABI, общий реальный BuildID/source/run/attempt. Не смешивать успешные ABI разных attempts/runs.
3. Проверить оба финальных ZIP и native manifests; заполнить фактический production pin в d74 и его literal SHA в source workflow. Null нельзя заменять выдуманными identities. Receiver `tools/receive-gecko-production.py` SHA256 `8fe6f0be5215f44999bf3fcb9c41fa128bcc02e1972e45d7feeb3482d89665a3` проверяет complete Maven/AAR и API.
4. Fresh-lease обновить canonical `mouse/android63-viewport` (последний проверенный headdea736…) новым потомком d74. Выполнить штатный source/native run всех24 групп; motion40draws/12signatures/p90≤120ms, PNG/owner/privacy/scroll/tap gates остаются.
5. Проверить исходные полные unsigned/native/flashLayout artifacts и build stdout. Сформировать reviewed preparation pin, подписать именно проверенный APK без rebuild; проверить fresh install и настоящий signed662→663 с сохранением данных.
6. По полному sealed evidence подготовить publication pin; опубликовать те же APK bytes и проверить полный anonymous public download, HEAD/Range, каталог/карточки, сохранив остальные каналы.

Восстановленные helpers находятся в `/workspace/scratch/90d2cc84fff8/android63-release-review/`. `assemble-production-pin.py` восстановлен побайтно, SHA256 `1419b7e300d5b1f7277c17a6cb9e82f9f629d995b2f0c6856ae2ff3b4da2ef62`: explicit source/run/attempt, 7 actual API originals и 2 actual ZIP; полный receiver остаётся обязательным. `receive-release-archive.py` — восстановленная реализация, SHA256 `a623712997ca6211520b0d1f2bee9e2adfc6e180dedeb230a29097a693d9fcc2`; режимы producer/source/signed, проверка целых bytes по API size/SHA. На старом artifact 16142114555 подтверждён только live transport через штатный proxy, без native/release acceptance. Receipt: `recovered-helpers-producer-transport-receipt.json` в том же каталоге.

`review-source.py`, `assemble-preparation-pin.py` и `assemble-signed-preflight-anchor.py` сохранились. Для восстановленного publisher явно передавать `--publisher-source 7a3316640b56bbd37deef4a428446cfcdc110364` и `--publisher-checkout /work-android63-90d2cc84fff8/publisher-candidate`; прежние defaults 579e3e2 не использовать.

Основной локальный checkpoint: `/workspace/scratch/90d2cc84fff8/ANDROID63_ACTIVE.json`. Собственные candidate checkouts: `/work-android63-90d2cc84fff8/{production-producer-candidate,production-source-candidate,publisher-candidate}`. Работы других roots не изменять. Последний проверенный публичный Android —6.0.62/code662; готовый подписанный663 пока отсутствует.
