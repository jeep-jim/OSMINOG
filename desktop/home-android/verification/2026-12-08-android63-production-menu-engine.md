# Android63: проверенное нижнее меню и общая сборка Gecko

## Текущий повтор: наблюдение за whole-build без ослабления приёмки

08.12.2026,22:31 KRAT. Producer `8fc6ef2fe08eb0a7ab308a22fbfcbdbdb6d7687d`, [run48068502867/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48068502867), BuildID20261208132221: x86 job147487977857 завершился FAILURE в14:45:31UTC. GitHub annotation сообщает потерю связи hosted runner с сервером; конкретная причина, exit code, последняя фаза компиляции и пик памяти неизвестны. Original job stdout дважды после terminal status возвращал404 BlobNotFound. Это не подтверждённый OOM/exit143. ARM64/ARMv7 в последнем наблюдении15:22UTC продолжали compile; весь cohort уже не может пройти5/5. Три первоначальных prebuild архива и исходные resource measurements проверены, но готового движка нет.

Новый whole producer сохраняет все8 прежних recipe files побайтно, native build `./mach --no-interactive build -j1`, его deadline10800s и исходный workflow timeout180min; package/fat build/gates неизменны. Compile выполняется штатным GitHub background step с точным `id: native_build`. Параллельно foreground сохраняет максимум26 диагностических checkpoint ZIP на ABI: ограниченные resource samples, оригинальный phase JSON при наличии и последние128KiB оригинального build.log с offsets/hash. Наблюдатель только читает build inputs/output, не запускает компиляцию и не посылает signals. В каждом ZIP diagnosticOnly=true/fullAcceptance=false/wholeBuildVerified=false; partial tail не выдаётся за полный журнал или memory peak. После точного `wait: native_build` дополнительный gate требует фактический success outcome, оригинальный finished phase с exit0, исходные argv/deadline и отсутствие wrapperFailure. Неизменённый producer.phases проверяет те же ограниченно прочитанные исходные bytes через immutable PhaseSnapshot; повторное NOFOLLOW чтение должно совпасть. Stage/package остаются недоступны при отказе. Максимум90 artifact uploads во всём run укладывается в прежний receiver limit100.

Одноразовый переход к постоянной concurrency group `mouse-gecko-production-observed-${{ github.ref }}` сохраняет старые две ARM-задачи для диагностики. `cancel-in-progress: true` сохранён: последующие запуски новой группы той же ветки заменяют друг друга. Это не разрешает подмешивать старые ABI: source/run/attempt/BuildID и все5 jobs нового cohort обязаны совпасть. Runner classes, права, swap16GiB, upstream, patch и APK gates прежние. Доступная ёмкость GitHub не гарантирует немедленного старта.

Фактическая capability проверка `acbe940fac8b137190990d9d29217d6b6651b75d`, [run48088723700/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48088723700): positive overlap SUCCESS, foreground artifact upload завершён до background exit0; negative exit23 дал wait FAILURE и skipped ordinary sentinel. Общий FAILURE здесь ожидаем отрицательным случаем, не native PASS. Все3 исходных ZIP/4JSON проверены по API size/SHA/CRC. Первый canary8ed/run48088083794 отклонён сервером за timeout-minutes у wait; его failure сохранён, недопустимые2поля удалены.

Helper `build-checkpoint.py`:17211B/SHA256 `1a3d915a0383f55661aff108dd7a6c2870d4332430f969eab87552f08833753e`; tests14058B/SHA256 `c358adb269ee5f3e15a77cba14ea8fb53bc9ff5151965671f19fbeec3e76de82`. Exact `aedad6260c4983217d69bfcd7b78b5eb1eaeafbf`, [helper run48093185009/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48093185009):15 tests/0.311s/OK, job147572108324 SUCCESS. [Workflow validation48093184718/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48093184718): сервер принял YAML, все5jobs SKIPPED/steps[]/runner null, artifacts0. Проверочная дополнительная ветка удалена из production workflow; canary workflows не входят в новый production delta. Это проверка helper/оркестрации, не результат полной компиляции. Actual новый source/run/BuildID записывается после запуска.

Местная среда восстановлена после недоступности15:08–15:19UTC; exact8fc/d74/7a checkouts восстановлены из Git и хеши frozen release helpers подтверждены. Следующие обязательные этапы: единый5/5 producer → фактический engine pin вd74 → полный исходный24-group native run → подпись тех же bytes и signed662→663 с сохранением данных → публикация mouse.black. Полная приёмка и публикация пока PENDING; ранее подтверждённая геометрия меню сохранена ниже.

## Последнее решение владельца

08.12.2026, KRAT: меню сайта закрепляется у нижнего защищённого края над существующей прозрачностью; вся строка поиска Mouse с обеими боковыми кнопками находится выше меню с отступом10dp. Обычный сайт без такого меню сохраняет прежнюю геометрию. Завершить исходный Android6.0.63/code663; публикация разрешена, повторное подтверждение не требуется. Другие платформы и АвтоЦена вне scope.

## Проверенное исправление меню

Accepted source `c10ddfe94c5088098b8f9e14b7a354677e7c8278`; [run48028528473/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48028528473), build147347248638 и native147349919641 SUCCESS. Реальная установленная viewport-only проверка: fixed/sticky × portrait/landscape, initial/scrolled,16 исходных PNG/JSON; все4 случая, прокрутка и trusted taps PASS. При density2.625 измеренный зазор26.7826–26.7827px, требование round(10×2.625)=26±2px. Артефакт16153983233:5428676B, SHA256 `6c818652577549ddc60144fe566efb95128c215e219b148c85080c63445723fe`.

Наблюдение за геометрией ограничено текущим top-frame/owner/revision и приостанавливается при IME/fullscreen/обзоре. DOM/CSS сайта не переписываются. При закрытии порта геометрии сначала отзывается нативный владелец, затем закрытие выполняет extension; повторный Java/JS shutdown не вызывается. Пятнадцать JS-проверок прошли. Исходный failure run48025990279/1 с Gecko EventDispatcher NullHandle сохранён; первым геометрическим случаем он не вызван.

Viewport-only receipt остаётся diagnosticOnly=true/fullAcceptance=false/passed=false. Он не заменяет остальные23 группы. Readerv2 сохраняет PNG hashes, реальные scroll/taps и владельцев. Совпадающий publisher reader+tests: `7a3316640b56bbd37deef4a428446cfcdc110364`,18 targeted tests PASS, публикационные pins по-прежнему отключены.

## Производственный исходник приложения

Родитель production branch — `dea7361b41a01dc95de1e0d89a9481f0b0f4f31c`. Тринадцать файлов интерфейса/его тестов перенесены побайтно изc10. Сохранены прежние Source35 startup config и оригинальный motion test: только ranchu/goldfish запрашивают software WebRender через штатный config; остальные устройства сохраняют default. Это подготовленный input, не доказательство выбранного runtime backend. Диагностические native-blur probes из параллельной ветки не включены. Motion40draws/12signatures/p90≤120ms и все24 штатные группы остаются.

## Исходный Gecko и новая сборка

Публичный original AAR `org.mozilla.geckoview:geckoview:161.0.20261118180411`:249647562B, SHA256 `56523d3b98cf09a127e7ea019c674cf951d85182fd534143d3079b5344be637b`.

Original reference [run48029769062/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48029769062), source `cc1db1656294848fd0bc03167a9e54fe82f97133`: статически прочитаны исходные Java/constants и полный3ABI inventory; все3 опубликованных checksum совпали. Reference artifact16153882784:1819034B, SHA256 `08c0d8cfc236df9f8dbfe7e5ee6b81a2452d7a91e9425e4ce4bd90e4ff7d32a3`. Это не runtime-проверка. Оригинал official/release/official-branding; MOZ_REQUIRE_SIGNING=false соответствует exact Android common.override, эффективная политика проверяется приложением.

Gecko Git `9c70d5d48c866afc2e581d6b7ff6de98a1371d99`, tree `2fb72f4dc9e429ee2d51f5879021cf6555a60291`; единственный source patch исправляет RGBA8888→R8G8B8A8/R8G8B8X8 в HelpersSkia. Patch595B, SHA256 `104474c318a89fcab57f6bdb0eb5e23b96dfac8b168b2b33f9eb3cede318acc5`. Нужны3 полные source ABI builds, один новый общий BuildID, upstream compatible fat-AAR merge из собственных полных входов и штатное stage-package/strip. Подмешивание native bytes старого движка не допускается.

Предыдущие неуспешные builds сохранены: e09/run48012911542/1 — runner communication loss;44fd/run48023262899/1 — runner shutdown/exit143, причина не доказана; тот же source/attempt2 — Gradle не разрешил kotlin-dsl6.7.6. Версия существует; original attempt1 прошёл те же Gradle tasks, текущие официальные marker/implementation URLs отвечают200. Историческая HTTP-причина attempt2 неизвестна. Ни один из этих runs не дал пригодного engine artifact.

## Первый production run и исправление регистрации задачи

Producer `3c857a6d7858067aaccac401ef3893101d846bd5`, [run48035963867/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48035963867), общий BuildID20261208100501: exact source/patch/bootstrap/configure прошли у трёх ABI, затем все3 jobs завершились FAIL на dependency preflight; package SKIPPED. C++ compilation не начиналась. Original logs показывают `TaskSelectionException`: задача `:geckoview:mouseProductionDependencyPreflight` отсутствовала при выборе CLI tasks.

Причина подтверждена exact Gradle9.8.1: при Configuration on demand requested-task selection выполняется до `projectsEvaluated`, где была добавлена эта новая задача. Минимальная правка переносит только её регистрацию в `beforeProject` для exact main Gecko root и `:geckoview`. Тело проверки зависимостей и финальная публикация побайтно сохранены; прочие8 producer files, исходники Gecko/patch/config/schema/ABI и app gates не меняются. Delta review и exact3c patch apply-check прошли; фактическое исправление требует нового полного producer run.

App preparation `d74e7c8597c98351c09c85b561f1e721098e2a35` сохранена в `mouse/android63-production-app`; реальный engine pin заблокирован до получения проверенных артефактов.

## Повторный production run и ограниченные повторы зависимости

Producer `7aac732e8af07228bae83151bc3a105cda0a9880`, [run48037870781/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48037870781), общий BuildID20261208101552: ARM64/ARMv7 снова завершились FAIL на неизвестной причине разрешения exact plugin marker `org.gradle.kotlin.kotlin-dsl:org.gradle.kotlin.kotlin-dsl.gradle.plugin:6.7.6`. В оригинальных логах нет HTTP/TLS/timeout cause; смена версии или repository policy этими данными не обоснована.

В этом же run x86_64 фактически прошёл preflight за149.6128625s и начал whole C++ build10:24:01UTC. Это подтверждает исправление регистрации6fa3a721. Original prebuild artifact16158115840:24189B, полный digest сохранён в API и оригинальном monitor receipt. Artifact не является готовым движком или full acceptance. Общий producer из-за ARM failures не готов.

Новый узкий producer delta допускает максимум3 попытки того же marker в общей фазе900s, паузы10/20s; --info на всех попытках, --refresh-dependencies только на повторах. Версии/repositories прежние. Только распознанный exact UnknownPluginException до proof допускает повтор; другие ошибки и истечение бюджета остаются отказом. Все исходные попытки сохраняются отдельно; итоговый phase JSON связан с фактическим exit code и wrapperFailure, который не допускается к успешному экспорту. 13 локальных actual-log/mocked-process/clock случаев прошли; Gradle в них не запускался. Source36 остальных функций/всеABI/config/enginepatch/app-gates не менялись. HTTP-причина по-прежнему неизвестна; успех нового запуска ещё не подтверждён.

## Очередь producer и замена устаревшего запуска

Retry source `279d661df78173b8a0a26cb7eeedbeeb1554cd17`, [run48041115992/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48041115992), создан, но фактический API показывает pending/jobs=[]: dedicated concurrency group ещё занят7aac. В новом commit только scheduling меняется на `cancel-in-progress: true`: свежий push этой producer-ветки заменяет предыдущий неготовый cohort. Старый7aac x86 результат сохраняется отдельно; автоматическая отмена не является доказательством ошибки компиляции. Pending279d не компилировал ABI. Recipe wrapperf70, source/patch/config, все три ABI и проверка итоговых артефактов неизменны. Новый фактический run/BuildID записывается после наблюдения, не предсказывается.

## Полная recovery-попытка после незавершённого ARM64 job

Producer17eedf3f314b9a68a93864b4337cb45783a25d28, [run48041467761/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48041467761), BuildID20261208103729: все3 configure/dependency preflight фактически SUCCESS с первой попытки. Original3prebuild artifact16159287093/16157899188/16159706424 и90members полностью проверены. Wrapperf70/init6fa/всеrecipe/config совпадают.

ARM64job147392117854 compile step завершился FAILURE10:52:13UTC; более40мин после этого самjob остаётсяin_progress, последующиеstepspending, joblogs404BlobNotFound. Fresh connector11:32 и прямые anonymous no-cache API11:33:42–51 подтверждают это состояние; check-run title/summary/textnull, annotations0. Историческая причина неизвестна; OOM/source/compiler/network/runnerloss не утверждаются. x86 и ARMv7 в этой группе продолжалиcompile, но полного успешногоcohort из неё ещё нет.

После восстановления среды пользователя новые собственные checkout получены из точных17eed/d74commits. Private /work и /tmp отсутствовали; сохранённые workspace и Git intact. Новая полная recovery-попытка меняет только комментарий workflow для push-trigger и Android-документы. Все исполняемые workflow bytes после нового комментария,8recipe files, версии/source/patch/ABI/flags и gates неизменны. Это один повтор для выхода из неготовогоcohort без доступного причинного лога, не доказательство устранения причины. Existing cancel-in-progress заменит предыдущую группу; исходный ARM64 stepfailure сохраняется отдельно от последующей отмены. Новый actual run/BuildID фиксируется после APIнаблюдения; предыдущиеABIbytes не смешиваются.

## Резерв подкачки на трёх disposable CI исполнителях

Terminal annotation ARM64job147392117854 в предыдущем17eed подтвердила hosted runner lost communication; underlying cause не установлена. Annotation453B SHA256 `a1fc55320b4d7d710358c1bbc986634475f00cd33cc3d98fe23c06245750f1ea`. В восстановленных исходных snapshots ARM64 SwapTotal=0, у ARMv7/x86 около3GiB; все3 имели16464277504B RAM и4CPU. Это различие ресурсов, не доказательство OOM. В итоге17eed run CANCELLED; ARM64 job FAILURE, две другие ABI отменены при замене группы, финальногоengine нет.

Recovery7fdd1b1ce6facd2c02a4eda82f057101e4d7cc91/[48051494541/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48051494541) фактически стартовал11:42UTC с BuildID20261208114211; к11:48 все3configurePASS, dependency preflight выполнялся. До длинной компиляции добавляется только ресурсная настройка workflow: каждому native job новый собственный файл4GiB под RUNNER_TEMP,0600, sudo-n mkswap/swapon с bounded timeout; существующая подкачка сохраняется. Проверяются identity/size/inode/permissions, active entry4GiB−headerpage и соответствующий рост SwapTotal. Прежний preflight затем измеряет ресурсы с прежними RAM/disk gates. Package/identity jobs и все8recipefiles/source/patch/versions/nativeflags неизменны.

YAML/embedded Python syntax/bash-n и exact3 одинаковых вставки проверены; удаление новых шагов возвращает весь прежний workflow. Root/GPU/Glass static review не выявил конкретного блока. Actual swapon будет проверен только новым CI. Настройка не объявляется доказанным исправлением потери связи или успехомengine. Это новый общий cohort:7fdd не используется как набор готовыхABI, publication/application gates прежние.

## Полный повтор после e010: runner shutdown/exit143

Producer `e01005b146adba641b4b3e7215e5b7b132e9e7e5`, [run48053554676/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48053554676), общий BuildID `20261208115105`: ARM64 [job147433800491](https://github.com/jeep-jim/OSMINOG/actions/runs/48053554676/job/147433800491) сообщил `The runner has received a shutdown signal.` в 12:24:13 UTC 08.12.2026; следующая строка — exit code 143. Original stdout: 1554999 B, SHA256 `47fb32481d3d1929816113fba47430f51c6b319b804ec51b7f8c5a95b9a179fc`, сохранён в `/workspace/scratch/90d2cc84fff8/gecko-production-e010-arm64-shutdown.log`.

К отказу compile прошло 25:41 при лимите 180 мин; с начала job — 33:03 при лимите 300 мин. Источник shutdown-сигнала неизвестен. Дефект исходников/компилятора, OOM и достижение заданного timeout этими данными не подтверждены. Неуспех этого compile step сохраняется отдельно от возможной последующей отмены группы.

Решение — один полный инфраструктурный повтор с точно прежними engine/source/patch/config/versions/flags, настройкой swap и всеми gates. Для push-trigger добавлен только комментарий workflow; после его удаления весь файл побайтно равен e010. Все recipe files остаются прежними. Повтор PENDING: будущие commit SHA, run/attempt и новый общий BuildID ещё не наблюдались и здесь не задаются. Нужны все пять успешных jobs одного нового cohort; ABI из разных runs/attempts не смешиваются. Это повтор исполнения, не доказанное устранение причины.

## Консервативный режим исполнения после повторного shutdown80b

В [run48060513264/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48060513264), source `80b71815ac725dad5356484c340e1aa26f60ac2c`, BuildID `20261208123635`, ARMv7 job147460114605 завершил compile step в 13:05:08 UTC 08.12.2026 с сообщением runner shutdown signal и exit143. С начала compile прошло1282с при лимите10800с. Original log:1565031B, SHA256 `717491ea1ca36fffda31a7d2970756910a99cf72c2d74cd3225d59271fbf34ee`, `/workspace/scratch/90d2cc84fff8/gecko-production-80b71815-armv7-shutdown.log`. Источник сигнала остаётся неизвестным; нехватка памяти не доказана. Прежние e010 ARM64/x86 shutdown предшествовали его замене; они сохранены отдельно в [документе продолжения](../../../docs/desktop/2026-12-08-android63-continuation.md).

Следующий полный запуск уменьшает параллельность native compile с2 до1 и увеличивает собственный swap-файл с4 до16GiB на тех же disposable workers. Порог фактически свободного диска30GiB и памяти12GiB, сохранение существующей подкачки, guards собственного файла и проверка фактической активации остаются обязательными. Это изменение режима исполнения, не установленное исправление причины shutdown.

Wrapper добавляет ограниченные по частоте и объёму наблюдения памяти только в native build stdout: доступная RAM/подкачка и, когда доступны, cgroupv2 counters. Недоступные показатели маркируются ошибкой чтения; они не подменяют результат компиляции. Child/session/signal handling, phase schema, лимиты времени и объёма compiler log сохраняются; fat build не получает новый режим native parallelism. Дополнительных файлов в финальном Maven package нет.

Upstream engine source/tree, трёхстрочная RGBA patch, compiler optimization/configuration/reference и выпускные gates прежние. Новый wrapper входит в actual recipe hashes; существующие receiver8fe и assembler1419 проверяют новый фактический pin без изменения downstream-кода. Новый source/run/BuildID ещё PENDING; полный24/signed662→663/publish также PENDING. Нужны все5 успешных jobs и3ABI одного source/run/attempt. Сохранённые прежние prebuild observations не являются новым native PASS.

## Оставшаяся приёмка

Общая3ABI сборка движка, штатный полный source/native run с24 группами, подпись ровно проверенного APK, сохранение данных при настоящем signed662→663 и публикация с полным сравнением public bytes ещё не завершены. AVD не является физическим телефоном. Публичным проверенным Android остаётся6.0.62/code662. Не объявлять menu-only/producer success успехом всего выпуска.
