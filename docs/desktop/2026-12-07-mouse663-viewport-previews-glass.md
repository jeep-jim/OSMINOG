# Mouse Android63 — края страницы, превью окон и плавное стекло

## Поручение и границы

07.12.2026 KRAT владелец после проверки Android62 просит три точечных изменения:

- Верхняя закреплённая панель сайта должна оставаться видимой у нижнего края верхнего полупрозрачного перехода; нижнюю панель сайта опустить ближе к нижнему поиску Mouse.
- Сохранять последний кадр окна и загружать содержимое пустых карточек до выбора окна.
- Устранить задержку обновления сайта под стеклянным поиском при прокрутке.

Остальной интерфейс одобрен. Сохраняются package `black.mouse.home`, подпись, профили/комнаты/окна, cookies, локальный vault, Flash files-only и TV. macOS62, Windows56, Linux42 и TV1.0.1 не входят в этот выпуск. Ранее данное разрешение владельца на выпуск сохраняется. Физическая приёмка и гарантия конкретной частоты кадров на телефоне не заявляются.

База продукта: опубликованный Android62 source `0594914c7bf36b3c24127d4a962067a37d8a527b`, [source run47664164687/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47664164687). [Публикация62](https://github.com/jeep-jim/OSMINOG/blob/9b43f4b09a1dd965427c5c3f0fb3f1c39eb77d9f/docs/desktop/2026-12-06-mouse662-android-publication.md), [publisher47673021334/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/47673021334). Production version663/6.0.63; isolated debug updater fixture664.

## Изменения

### Отступы

Реальная Gecko surface остаётся на всю доступную область, включая участки под стеклом. Нижняя динамическая граница рассчитывается от видимого края панели, с учётом её внутреннего отступа. Прежний дополнительный32dp запас остаётся только для прокрутки конца обычного документа; он больше не поднимает закреплённые элементы сайта. Верхняя защита соответствует фактически рисуемой высоте полупрозрачного перехода.

Расширение учитывает верхние fixed/sticky элементы основного документа, сохраняя authored offsets, вложенные scrollports, локальные containing blocks и размеры полноэкранных слоёв. Поиск кандидатов выполняется ограниченными порциями до256 элементов в кадр. Изменение цвета/фона не запускает геометрический обход; постоянного scroll/polling таймера нет.

### Карточки окон

Последние удачные изображения сохраняются локально, отдельно по профилю/окну/URL/desktop-mode, вне backup и sync. Ограничения:96 файлов/24MiB на диске,32 изображения в RAM, до360×720 pixels. Atomic replacement и checksum защищают предыдущий кадр от незавершённой записи. Private, secure, locked и auth callback страницы не получают ключа сохранения.

Сначала восстанавливаются сохранённые изображения; затем по одному загружаются только пустые карточки текущей комнаты, максимум12. Для ещё не выбранного окна используется его собственный GeckoSession и одна временная surface. Выбор карточки передаёт тот же сеанс в видимую страницу. Существующие пользовательские формы, плееры и открытые сеансы не перезагружаются для получения превью. Предварительная загрузка не открывает prompts/popups/downloads и не запускает звук.

### Стекло

Удалён фиксированный интервал200ms, ограничивавший обновление пятью копиями в секунду. Копирование следует frame clock, без параллельных копий и накопления очереди. Область выборки ограничена384×192; blur и выбор контрастного цвета выполняются вне UI thread. Новый кадр инвалидирует отрисовку стекла; весь интерфейс не пересобирается на каждую копию. Проверки принадлежности профилю/окну/документу и private/secure/lock/lifecycle выполняются до и после обработки.

## Проверка в процессе

Локально проверены12 DOM regressions и11 отказов независимого reader плавности. Это синтетические проверки логики, не установленный Android и не публичный выпуск. Первая локальная Gradle попытка остановилась до компиляции: использован уже устаревший адрес временного сетевого proxy при разрешении Android plugin9.4.0. Public POM проверен обычным HTTPS client; адрес меняется между отдельными scratch-командами. Для локальной сборки используется временный loopback transport неизменных публичных зависимостей в процессе самой сборки. Product dependencies и CI repository rules не менялись.

Обязательная приёмка source63 включает прежние21 группы и три новые: viewport63, previews63, glass-motion63. Нужны исходные PNG/XML/DOM, реальные native gestures, raw frame timings и независимые readers. Затем подписанная свежая установка, production662→663 с сохранением данных, публикация тех же проверенных bytes, полный public APK GET, канал и сайт. До завершения этих этапов выпуск63 не объявляется готовым.

Первая общая локальная проверка `python -B -m unittest discover -s tools -p 'test_home63_*.py' -q`:122/123 PASS, один FAIL в `Cleanup.test_actual_scheduler_stops_known_blockers_and_preserves_all_success_gates`. Новый63 тест ещё ожидал21 операцию, фактический scheduler уже исполнял24. Исправлен только ожидаемый порядок теста; отдельно проверена остановка при отказе каждой из трёх новых групп. Scheduler и обязательные native gates не изменены. Повтор той же команды:123/123 PASS за22.880s. Проверки publisher preview reader с его PNG decoder:15/15 PASS; bindings исходных файлов трёх новых групп:7/7 PASS. Это локальные проверки логики, не результат native63.

## Source1, Source2 и исправления перед Source3

Source1 `c3c8240fcea7194af2ccc712d5c39be1c862a0da`, [run47730048830/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47730048830): build job146337088437 завершён SUCCESS. Реальные unit XML из artifact16020974737 подтверждают126 tests,0 failures/errors/skips, включая5 viewport63 и5 preview-store. Полный ZIP143715B/SHA256 `3294b8688690cc73b9ce3335679b4b6f18767075bb218ac62900075ea271c23f` проверен независимо. APK/native compilation и lint прошли; whole source/native63 этим не подтверждён.

Дополнительное чтение кода выявило пропуск истории при выборе уже полностью загруженной preview-карточки: её прежний PageStop намеренно не создавал visit, а после выбора нового PageStop уже не было. Source2 записывает visit только при показе выбранного обычного окна, успешной законченной загрузке и совпадении фактического URL. Ввод другого адреса явно исключён; если загрузка ещё идёт, visit по-прежнему записывает обычный успешный PageStop. Background preview не создаёт историю.

Native fixture дополнен исходными UTF-8 bytes реального AtomicFile до/после tap, с size/SHA256 и независимым разбором сохранённых окон/выбора/истории. До tap история содержит только A; после — B,A с неизменённой прежней записью A, без C. Schema и14 original PNG/XML/cache files сохранены. Обновлённый reader:19/19 локальных проверок PASS.

Source1 завершился **FAILURE**: native job146341399593 остановился07.12.2026 в01:54:18Z на `portrait-sticky-taps`, `HomeViewport63NativeTest.kt:148`, assertion `The owned page must acknowledge one trusted header tap`. Это реальный отказ до создания Source2, не cancellation. Portrait-fixed initial/scrolled прошли; portrait-sticky initial прошёл, но после одного свайпа единственный header tap не получил trusted acknowledgement. Последующие native группы не считаются пройденными.

Полный native ZIP9492468B/SHA256 `b366eb8f4910ff570dc27c74b99bcdee8581c509c192c715e2f5e75f58b2ec48` и246 members сохранены и проверены. Исходный failed PNG показывает header y180..304 и footer y2002..2126 при измеренном document `[0,180,1080,2127]`. Положение панелей соответствует границам; это не доказывает причину пропущенного tap. После свайпа producer ожидал только `scrollY>0` и совпадение закреплённых границ, что не подтверждает завершение инерции. Post-swipe scroll/pointer events в этом запуске не сохранялись; подавление касания при инерции остаётся гипотезой.

Source2 `abd877e1d6368231cef13c4f646632452e790973`, [run47732080169/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47732080169), содержит поправку истории. Build job146343538659 завершён SUCCESS; native идёт отдельно. Для Source3 readiness дополнен в пределах прежнего20s ожидания: не менее трёх новых DOM reports и500ms стабильного scrollY с допуском0.25 CSS px при неизменном требовании `matches`. Число свайпов/taps, trusted ack и независимые geometry readers не ослабляются. Bounded passive pointer diagnostics и lastDom сохраняются при отказе.

Source3 также исправляет конкретный дефект отбора превью:25 sparse probes могли не заметить короткий текст у края белой страницы. Проверяется весь уже уменьшенный кадр, максимум360×720, одним `getPixels` и линейным проходом с ранним выходом. Только действительно целиком белые/чёрные/прозрачные buffers не заменяют прежнее изображение; непрозрачная цветная страница и текст в любом углу принимаются. Формат хранения,14 native originals, история и UI не меняются. Добавлены три JVM regression cases для крайних пикселей и пустых/цветных buffers; их выполнение подтверждается отдельно результатом сборки, не самим наличием тестов.

Source2 native146346193450 **CANCELLED** после запуска Source3: остановлен на welcome, до viewport63 не дошёл. Partial ZIP1743900B/SHA256 `fe1c28a995121bf8e7bfdc1ac12168a850e0048219c279cce795a55eb89308c0` сохранён отдельно. Это не меняет Source1 FAILURE.

Source3 `42b2e615d63db395931b0e57e409617d4eb5f721`, [run47733265060/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47733265060): build146347343328 SUCCESS. Независимо скачанный build-report artifact16023241380,144984B/SHA256 `252a375fad7744d27f37eac4115c4864412a67db5184ba7c408f6f8d2b0e1faa`, содержит26 реальных JUnit XML:129 tests,0 failures/errors/skips, включая3 new preview pixels tests. Lint завершён без Error/Fatal;46 Warning и4 Hint не скрываются.

Source3 native146350461476 **FAILURE**: welcome/avatars/chrome прошли. Viewport instrumentation завершён `OK (1 test)` за70.183s: все4 cases, реальные свайпы/taps и8 PNG+8 JSON созданы. Независимый reader правильно отклонил original PNG: `original PNG does not display the reported clear header interior`. Полный native artifact16023531714,10083033B/SHA256 `57ed438264414dd5ea7d41c89c9af433e7019ecbcc8198fcf34b397f9d02d495`,266 members проверен и сохранён. Portrait-fixed initial — белый кадр; portrait-sticky и landscape-sticky initial содержат предыдущий cyan fixed header. Все4 scrolled PNG и landscape-fixed initial показывают ожидаемые цвета. DOM новой страницы уже был доступен, но initial capture ещё не дождался её изображения. Это новый отказ producer readiness, не повтор прежнего tap assertion. Source3 не является publication anchor; новые preview/glass native группы не запускались. Следующая поправка ожидает фактический сигнал отрисовки перед единственным PNG; reader, pixel tolerance и gestures сохраняются.

Source4 меняет только viewport test producer и этот журнал. Observer установлен в том же UI turn, что и навигация, с сохранением штатных delegates: ожидаемый URL/onPageStart связывает generation, onFirstContentfulPaint и CompositorController draw подтверждают её paint/draw, следующий реальный Choreographer frame завершает readiness. Независимые paint/draw notifications не требуют искусственного порядка; listener восстанавливается после compositor restart. Paint status reset инвалидирует ожидание; callbacks/delegates снимаются/восстанавливаются в finally. Native geometry,8 одиночных PNG, trusted taps, reader и RGB tolerance прежние; повторных снимков и pixel polling нет. Bounded paint diagnostics сохраняются отдельно. Одна целевая offline компиляция `:app:compileDebugAndroidTestKotlin` с фактическим Gecko161 завершилась BUILD SUCCESSFUL за23s; продуктовая логика и publisher не изменялись.

Source4 `6feaf258f4e6d340a377693308f8e13d4958f177`, [run47736060058/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47736060058): build146356277546 SUCCESS; native146358448341 **FAILURE**. Native artifact16024756761,9327367B/SHA256 `9abb43e697d17212e35bdb907827a9ffb809407688a9d28d8f40b4329ebdd0c0`,234 members полностью проверен. Отказ на portrait-fixed-initial: `Current document paint and actual compositor draw must precede its one original capture`. Paint diagnostics фиксируют ожидаемый URL/navigation2, FCP228260ms и несколько onFirstComposite; addDrawCallback ни разу не доставлен. Failed original PNG уже показывает правильные header/footer и страницу. Значит введённое ожидание layer-update callback блокирует producer при нарисованной странице; причина отсутствия callback не установлена. Нативные previews/glass всё ещё не запускались. Build report16024820000,144984B/SHA256 `cef53d63acd42899493ece92754ded2c2fcbf1db286becc6975b25dc94d2108b`, сохраняет129 unit results без failures/errors/skips; whole workflow этим не принимается.

Source5 убирает только недоставленный addDrawCallback из observer. Готовность ожидает FCP текущей навигации и два последующих реальных Choreographer frames; onFirstComposite остаётся пассивной диагностикой. Штатные delegates, ownership/generation/reset checks, один PNG на фазу, реальные gestures и неизменные независимые pixels/geometry readers сохраняются. Source4 остаётся FAIL, его артефакты не заменяются.

Одна целевая offline компиляция Source5 `:app:compileDebugAndroidTestKotlin` прошла за19s, exit0; файл до/после имеет SHA256 `ac65bb587c5fc283e2cc5000ce99d702c619a66b0c5a35d1e6e7cff9ff8570b5`. Это проверка компиляции observer, не native acceptance.

Source5 `5bb5e7247d61e3de89d1a4f7346b0c1025eabbd1`, [run47737966970/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47737966970): build146362355754 SUCCESS; native146364163795 **FAILURE**. Producer `OK (1 test)` за50.667s; независимый PNG reader снова отклонил initial images. Artifact16025166872,10014111B/SHA256 `222611dff9c48bcc7905e8b0a7e961feee869cb250db862b891a675d67221819`,268 members проверен. Все4 initial PNG stale; все4 scrolled правильные. Теперь raw paint timeline устанавливает порядок непосредственно: FCP→initial capture start→onFirstComposite для каждого case. ElapsedRealtime ms: portrait-fixed186218→187027→188589; portrait-sticky192688→193226→193819; landscape-fixed203026→203617→204609; landscape-sticky209722→209961→210900. Следовательно, использованные FCP+Android frames здесь предшествовали compositor presentation. Это не допускается как успешная приёмка; previews/glass не запускались.

Source6 ожидает фактически наблюдённое во всех4 cases событие: FCP текущей навигации → последующий onFirstComposite → два реальных Android frames. Это bounded readiness данного native fixture, не заявление, что onFirstComposite гарантирован для каждой навигации произвольного сайта. Только test producer;20s budget, одна исходная PNG на фазу, DOM/native geometry, gestures и независимые readers неизменны. Pixel polling и повторного выбора снимков нет.

Целевая offline компиляция Source6 `:app:compileDebugAndroidTestKotlin`: одна попытка, BUILD SUCCESSFUL за19s, exit0. SHA256 тестового файла до/после `239890ba9ed7e5e5971a3575030e812b69bfbcd939c0b6c1b8e4b1320930f7fb`. Реальное native поведение остаётся отдельным обязательным этапом.

Отдельная локальная сборка после восстановления Maven transport остановилась до Kotlin compilation: системный Java21 был JRE без JAVA_COMPILER. Установлен официальный Temurin17 JDK17.0.21.1+2 с проверкой release API digest и отдельного checksum. Повтор идёт отдельно; это настройка scratch-среды, не изменение продукта или CI. Исходные логи не переписаны.

Локальный повтор на JDK17 завершил main/AndroidTest compilation и129 unit tests без failures/errors/skips, затем daemon исчез во время lint analysis; полный локальный BUILD SUCCESSFUL не заявляется, причина исчезновения не установлена. Сохранены original log, daemon log и26 XML; повтор не запускался. Независимая серверная Source3 сборка выше завершила lint успешно.

## Публичная база и сохранность каналов

На начале работы Android feed остаётся62:2889B, SHA256 `c2eb1f3196e616186911555cecef21765933bb5bd4729a1f66b5f2e02be240ff`, Git blob `f4cea15a0d6e319dbf5c4d39c9b9bee4a0f7d98c`. Production APK62:272947606B, SHA256 `2e068bbe0835602e5c795eab071195880c708a0c46932edd374cba1f52b8669c`; signer SHA256 `d0f552cda0525bb67de53c8dabd5452f3ad84afe5f0bc2746d506f310f4497bf`.

Свежий main `9b43f4b09a1dd965427c5c3f0fb3f1c39eb77d9f` и Releases main `95bc2e3e26e3a8d5312527d69e438e80f8aa5637` уже содержат опубликованный Mac62 из параллельной задачи. Android63 публикуется с новым lease и сохраняет эти изменения; старый parent Android62 нельзя использовать для замены текущего дерева каналов. Истории failures и ранее опубликованные bytes не переписываются.
