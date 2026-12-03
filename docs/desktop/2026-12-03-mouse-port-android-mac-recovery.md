# Mouse 6.0.58 — Android и Mac опубликованы; физическая приёмка Порта ожидается

## Прямое поручение и границы

03.12.2026 владелец сообщил: управление через Порт не удаётся включить на двух физических Android; служба приложения серая в специальных возможностях. Показ экрана сам по себе не решает задачу: телефон должен стать управляемым окном в комнате Mouse. До решения этого блокера остановить новые функции. Рабочая пара — Android и Mac; Windows сейчас не дорабатывать и не выпускать. Подсказки поиска и дальнейшая реализация макетов остаются в очереди после Порта.

Дополнительно владелец сообщил о медленной передаче Флэш: файл около3МБ, устройства были в одной Wi-Fi-сети. Направление и длительность не указаны. Отдельно подтверждено назначение Флэша: передача между удалёнными устройствами через интернет, а не только в одной локальной сети. Сохраняется прежнее требование прямой передачи без TURN/файлового relay; его предел связности нужно обозначать честно.

**Поручение продолжено03.12.2026:** владелец разрешил реализацию и сборку Android+Mac, Wi-Fi предпочтителен, USB должен оставаться доступным резервом. Дополнительно: бренд приложения на всех языках **Mouse**, уменьшить знак внутри Android-иконки, заменить белую подложку стеклянным оформлением. Package/signer и данные сохраняются.

**Срез работы 03.12.2026, 18:50 KRAT:** Mouse6.0.58 опубликован сначала для Mac arm64, затем для Android. Принятый product Source4 `f2a89f32f223e5033ab30336d608344054eedc31` не менялся после native-проверок. Mac publisher47091607180/2 и Android publisher47098759547/1 завершились SUCCESS; публичные release/feed и полные website GET совпали с принятыми пакетами. [Машиночитаемый итог и исходные bindings](evidence/mouse658-android-macos-public-downloads.json). История Source1/2/3, подписанной подготовки1 и Mac attempt1 FAIL сохранена ниже. Управление физическими Redmi/TECNO не принято: `physicalPhoneVerified=false`, `fullAcceptance=false`.

Изменения сайта другого чата `1f54a0f6e21ef6e67fb059877ba5c49c4da804f7` (16 website-файлов) сохранены; последующие документные обновления не меняют этот код. Документная база и прежняя публикация бренда сайта — `4b010f8d843cdc5517c99b5f7dc19fd456e4b437`. Продуктовый код58 берётся только из Source4. Документ не является release receipt. История Source1/2/3 сохраняется с исходными FAIL.

### Следующая задача: подключение с телефона — PENDING, после58

03.12.2026 владелец отдельно попросил добавить в задачи: нажатие **«Подключиться» в Android** должно автоматически открыть или сфокусировать **Порт в Mouse на Mac**, используя существующее окно без дубликатов; затем распространить этот сценарий на другие ОС. [Отдельная задача](2026-12-03-mouse-port-phone-initiated-connection.md). Это backlog, не изменение frozen Source4/релиза58. Наличие такого поведения у текущего handshake не подтверждено. Сопряжение, владение устройствами и разрешения остаются явными; автоматический показ диалога не означает выдачу прав управления. Текущая работа по выпуску58 и обязательная физическая проверка Redmi/TECNO сохраняют приоритет.

### Следующая интеграция: Mouse TV — PENDING, после58

Владелец добавил [пульт Mouse TV с телефона](2026-12-03-mouse-port-tv-remote.md): Android «Подключиться к ТВ», локальное обнаружение Mouse TV или QR, подтверждение пары, Up/Down/Left/Right/OK/Back/Home и «Смотреть на ТВ» из поиска/страницы с передачей выбранного URL для full-screen. Mouse TV создаётся в другом чате; перед реализацией нужен review его фактического кода и согласование протокола. Управлять собственным UI приложения без системной Accessibility/ADB/MediaProjection; Home — главный экран Mouse TV. Cookies/пароли/профиль не переносить. Пара, открытие URL и фактическое воспроизведение — отдельные результаты; вход на сайте, autoplay/DRM и совместимость конкретного сайта проверяются на ТВ. Это следующая задача, frozen58 не изменяет и текущую физическую приёмку не закрывает.

### Реализация58

- Mac: видимые Wi-Fi/USB/«Через Mouse»; прямое беспроводное сопряжение выбрано первым. Wi-Fi использует ADB и требует включённых владельцем Developer Options / беспроводной отладки и системного сопряжения. Системный QR отладки отделён от QR приложения; USB с пользовательским разрешением отладки остаётся постоянным резервом. На Windows новые маршруты не включаются. До первого видеокадра Mac читает действительный `lan.control`, отдельно показывает состояние экрана и службы управления.
- Android: экран запрашивается независимо от Accessibility, согласие управления остаётся отдельным. Встроенная служба называется `Mouse — Порт (встроенный)`; диагностика показывает текущий пакет, версию, компонент, установленный источник, enabled/bound отдельно. Неизвестная причина системного запрета не объявляется установленной.
- Новый Mac app-route открывает именно `black.mouse.home`; установка ведёт на официальный locale-раздел `mouse.black/#downloads`, где размещается подписанный актуальный Android. Старый companion53 не подписывается и не предлагается новым Mac-мастером; совместимый legacy-path сохранён для прежних callers.
- Пользовательский бренд на всех языках — **Mouse**; функциональное название «Дом» сохраняется. Android launcher сохраняет исходный пиксельный знак в уменьшенном размере; подложка имеет стеклянный вид за счёт градиента/блика. Это графическое оформление, не настоящее размытие (true blur) и не чтение обоев. Package/signer, профили и технические имена прежних пакетов не переименовываются.
- Flash: ограниченный ускоренный опрос только на Android/Mac (не более24 пауз по250мс, затем прежняя1с), измерения этапов и native codec при поддержке WebView с прежним fallback. Строгий wire protocol, окно4блока, fsync, resume и финальные проверки хешей сохранены. Передача через интернет остаётся прямой, без TURN/файлового relay.

### Проверки до CI

Изменённые backend-маршруты Порта:73/73 host checks PASS. Полный local Port suite первоначально дал254PASS, один новый assertion о `null` исправлен и перепроверен; RTC-тест не запустился из-за отсутствия локального `werift`. Локальный Chromium launcher существует, но его бинарник отсутствует: browser/UI результаты не выдаются за PASS, обязательные проверки перенесены в CI без отключения sandbox.

Android protocol24, input22, state3; Flash targeted host/codec/transport и новые отказные readers выполнены отдельно. Эти проверки не заменяют Android instrumentation, установленную Mac-сборку, подписанное обновление57→58 или физические Redmi/TECNO. Физический телефон/USB/WAN-приёмка остаются **не подтверждены**.

### CI: первый source58

Source `2692ac416638e00dd2b53a84c257e2a1885eedee`: Android run47067203695, Mac run47067203533. Public Mouse ID/Flash readiness и Chromium Home/control/Port58 UI проверки прошли; архив UI15699907809 полностью скачан и сверён с GitHub SHA256bf532e16e041f0d8964d42ec33df1ae3013a01624ecce95f44d6d5770abad1ff. Это owned IPC/H264 fixtures, не физический телефон.

Mac остановился до packaging: bounded test selector отверг имя `mouse658-build.test.cjs`, хотя сам build-test проходит при отдельном запуске. В workflow тест вынесен в отдельную команду, прочие gates сохранены. Android сборка остановилась на lintDebug: `UserManager.isManagedProfile()` требует API30 при minSdk26; для API26–29 нужно оставить диагностическое unknown. Исходные FAIL не объявляются успехом. Повторная сборка должна иметь новый exact source.

По review/CI-снимку дополнительно уточнён ранний app-route: после подтверждения пары до первого кадра скрывается предложение повторной установки, доступно отключение текущего соединения; блокировка отображается как требование разблокировать телефон.

### CI: второй source58

Source `836ff10565aa5af97b19c4cfba039d1fdccfbc6d`: Android47068445045, Mac47068444878. Реальные compile/unit/lint и создание Android658/659 пакетов прошли. Mac DMG/ZIP создан, codesign/arm64 и installed branding/UI/account/vault/retained gates прошли; независимый reader подтвердил все52/55/56→58 профильные и Update-button проверки по19 связанных raw файлов на сценарий. Общий Mac gate всё ещё FAIL: последний Flash native producer не смог выполнить первый тестовый клик, потому что native smoke-only guard ещё не содержал точный новый658flag. Исправление добавляет только этот flag, сохраняя CI=true/absolute-owned-profile и отказные проверки.

Отдельный retained Android53 gate: все16 scrcpy/input/screen-off проверок прошли, первый readback после единственного deep link в published52 вернул `no-active-window`. Последующий независимый снимок показывает правильный Connect-dialog. Добавлен только ограниченный повтор свежего чтения этого перехода (общий caller deadline15с, максимум3), без повторного запуска/нажатия и без допуска повреждённых/устаревших ответов. Source2 proof267862B/SHA8148a0d8141cd889f102613d5914334560d4398f1e1785a6899888cfc34b69d4 сохранён как FAIL; исправление44/44 host checks и независимый review PASS не заменяют следующий native run.

Android658 native: все прежние группы, включая Flash/layout/updater658→659, прошли; новые encrypted setup/screen-permission/cancel тесты Порта также прошли. Единственный тест группыport остановился на ожидании корня лаунчера `By.pkg(launcher).depth(0)` после Home. Проверка установленного app labelMouse перед этим прошла; launcher PNG ещё не получен. Нельзя объявлять ни весь native58PASS, ни неправильную иконку на основании одного observer timeout. Архив15701153382 полностью проверен:9796886B/SHA49687e4d07c1306775ede1d5c7680369db7bc0978636123c48ef998f3cb9f631,234файла. Source3 добавляет HOME package query только в test manifest и проверяет свежий видимый active application window с точным пакетом и экранными границами. Отдельный taskbar не удовлетворяет проверке. Один реальный запуск через значок и все5 методов/11 обязательных proof файлов сохранены; перед возможным отказом сохраняются JSON/XML/PNG наблюдения. Результат исправления должен подтвердить следующий native run.

### CI: третий source58

Source `7f658ffaa9eb7e587ed910100bc958271a798948`: Mac47075290674/1 полностью SUCCESS, включая реальные52/55/56→58 и native Flash. Candidate15704587514:294110214B/SHA6cf4e251d89f1cb554d7a0e971926d7779675bc40fed26c15ffd2e75bc8087c8; Mac proof15704474343:17329974B/SHA514f7dffd8c6faf5f681fcbcb9072a5a10aca9186d7a71865994765ef8c13a2d. Port UI15703788513 и retained53/scrcpy15704248427 полностью скачаны, хеши и source binding независимо подтверждены.

Android47075290961/1: build SUCCESS, native FAIL (`layout`, `port`); остальные группы прошли. Архив15704602221:10785548B/SHAbb01f802116e62dea2a46ee601304285178a2c896e6c7ba9cad62b76642b313f,238файлов. Launcher failure теперь наблюдаем: ожидаемый resolver package=com.android.settings, фактический свежий active/focused application window=com.android.launcher3. Layout test02 отказал на отсутствии обычной плитки после входа в private: failure-time model содержит только private visibleWindows, PNG защищён/чёрный, XML не содержит обычной плитки. Эти последующие наблюдения не заменяют failed assertion и не доказывают отсутствие переходного дефекта. Точный механизм расхождения наблюдений не установлен; текущий source не принят для совместной публикации. Source4 меняет только тестовые наблюдатели: независимый bounded shell HOME resolver с сохранением обоих ответов; после реального committed frame один свежий active application tree, positive private caption/grid и строгий запрет обычной плитки. Исходный немедленный By.res assertion сохранён. Повторов до исчезновения плитки, очистки cache или повторных действий нет. Raw snapshot сохраняется до assertions; независимый review PASS, результат должен подтвердить CI.

Отдельная правка сайта main `4b010f8d843cdc5517c99b5f7dc19fd456e4b437`, run47076061684/1 SUCCESS: renderer использует Mouse · Android для всех72 языков. Live ru/en/ar, главная/ru/en и прежние installer bytes проверены; каталог Mac56/Windows56/Linux42/Android57 сохранён. Это публикация бренда сайта, не выпуск58.

### CI: четвёртый source58 — SUCCESS

Единый продуктовый source Android/Mac: [f2a89f32f223e5033ab30336d608344054eedc31](https://github.com/jeep-jim/OSMINOG/commit/f2a89f32f223e5033ab30336d608344054eedc31). [Android47080969317/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47080969317) и [Mac47080969328/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47080969328) завершились SUCCESS; Android native job144166395779 — SUCCESS. Source4 меняет только два Android test observer и историю, product runtime относительно Source3 прежний. Старые FAIL сохраняются; точная причина прежнего разновременного private-наблюдения не объявляется установленной.

Root полностью скачал архивы, сопоставил ZIP bytes/SHA-256 с GitHub API и проверил каждый member. Опоры:

| Артефакт | ID | ZIP bytes | ZIP SHA-256 | Members |
|---|---:|---:|---|---:|
| Android unsigned | 15707400109 | 268505871 | `52048454c89d1fd0056b6416b4126fe6c2dad19417367c7b0ce8673878dfe375` | 4 |
| Android native | 15707492948 | 9790046 | `2491fe7a538ffb97f26c1b40cb747440f26bf290bf08361ab519b5ea6515f621` | 237 |
| Mac candidate | 15705604989 | 294110151 | `452012b5fe109a2cb2e57df5413b945c72ffa364708b3e4e3ca8363ef2837e02` | 4 |
| Mac verification | 15708106526 | 17284531 | `76a9a8254e4a3e6f59c07b4fd51f91fc5ab2678ee1a27b6e048e968d1737df2f` | 474 |
| Retained companion53 | 15707490669 | 1973265 | `dc56ba0ce8873901a97d26f6afacc8fd6fb2b2eca9a4421a451425d1400546c9` | 150 |

Source APK `Mouse-Home-6.0.58-Android-unsigned.apk`:269965178B/SHA-256 `f730bc6a990b095ddb7c08343b114cb190fca299d50a3931e69166b171b562eb`, applicationId `black.mouse.home`, displayName `Mouse`, min26/target35. Debug APK native gate: SHA-256 `b6dedb822a5274cac306cde0572b635d174d2468908c04649176b0f2015429d5`. Это разные пакеты: source native PASS не заменяет проверку подписанного release APK.

Android `receipt.json`: `passed=true`, `failedStages=[]`; welcome3, layout3, Home native6, credentials3, web files2, Port5, icons3, share provider3, update policy3, Flash durability3/restart2/native6, Settings updater1. Логи layout3/3 и Port5/5 PASS, runtime-errors пуст. Независимый reader проверил все11 Port JSON/XML/PNG и их длины/SHA-256. Прежние profile/form/process-death/Flash/RTC gates сохранены. Settings updater здесь изолированный658→659; подписанный production657→658 ожидается отдельно.

- `home58-private-boundary.json`: один committed frame и один свежий active application tree,72 узла за54мс, `errors=[]`, `cacheCleared=false`. Приватные подписи/сетка видимы, обычных `home_grid_window_*` нет, очки предлагают `Return to normal windows`; исходный непосредственный By.res assertion прошёл. Обычные окна/несохранённая форма сохранены; private ID не попал в persisted workspace.
- `port-mouse-launcher.{json,xml,png}`: настоящий Launcher3 показывает Mouse с уменьшенным знаком и градиентной подложкой; native icon bounds `[432,609,648,924]`, после одного нажатия открыт `black.mouse.home.debug`. System HOME resolver возвращает Launcher3, instrumentation PackageManager всё ещё Settings; оба результата записаны, причина расхождения не установлена.
- `port-setup-before-capture`, `port-setup-screen-cancelled`, `port-setup-diagnostics` и настоящий `com.android.systemui` MediaProjection prompt подтверждают независимые screen/control статусы. При паре доступны показ экрана/настройка управления; Accessibility enabled/bound и input consent/ready остаются false. Отмена экрана сохраняет пару и не выдаёт управление. Fixture не включает службу автоматически.

Mac `mouse58-native/summary.json`: PASS, все13 фаз с exitCode0, включая реальные52/55/56→58 и Update-button, установленный branding, UI/account/vault/retained и Flash. DMG `Mouse-Browser-6.0.58-mac-arm64.dmg`:147306651B/SHA-256 `14344bc1ea663be29daaf424d7061ea1fba2b15207d57d46385d24057eacc9eb`. Port UI проверяет маршруты/ранние разрешения/Windows boundary на owned IPC/H264 fixtures; retained companion53/scrcpy — отдельный API35 emulator gate. Эти проверки не принимают новые разрешения58 на телефонах владельца: `nativeUSBVerified=false`, `physicalPhoneVerified=false`, `fullAcceptance=false`.

### Подписанная подготовка1 — успешные проверки APK, общий FAILURE

Publisher `3aea361778f7d1f00fa2f8e886ff2bf4ab3e168c`, [run47084758395/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/47084758395), job144177986155. Подпись точного Source4 APK, свежая установка подписанного пакета, production57→58, seal и upload прошли. Финальный step14 отказал на GET метаданных артефакта **до выполнения size validator**; исходная HTTP-причина неизвестна, поскольку wrapper не сохранил подробности. Общий результат остаётся **FAILURE**, а `passed=true` внутри stage receipt не заменяет успешный результат всего workflow. Такой run нельзя закреплять как publication anchor.

Повторное чтение API подтвердило существование артефакта15708616260:282409928B/SHA-256 `5ea52d001f646cc96384c76e939722f543213bf0e2d7b31249f5a0bc02d9eefc`, меньше лимита536870912B. Root скачал весь ZIP, сверил полный hash и полностью извлёк407 members /300499484 expanded bytes. `signed-preflight.json` имеет schema `mouse-home58-signed-preflight/v2`; его карта406 members вместе с самим receipt образует407 файлов архива. Это независимое последующее наблюдение, не изменение первоначального FAIL. Первоначальная неполная распаковка из-за ENOSPC не использовалась для проверки; review выполнен после полного подтверждённого извлечения.

Подписанный `Mouse-Home-6.0.58-Android.apk`:269978154B/SHA-256 `5e83ad176c2691957e305e25129efed28ee2a8d538c5f1284fa03f65964c3400`, signer SHA-256 `d0f552cda0525bb67de53c8dabd5452f3ad84afe5f0bc2746d506f310f4497bf`. Raw `signed/apk.json`, `signed/receipt.json` и `signed/upgrade57/receipt.json` согласованы; source unsigned SHA-256 остаётся `f730bc6a990b095ddb7c08343b114cb190fca299d50a3931e69166b171b562eb`. Root отдельно подтвердил точное равенство payload entries signed/unsigned ZIP и карту sealed members. Свежий signed smoke прошёл welcome, явный выбор языка, первый native Home, новое окно и перезапуск без повторного welcome.

Независимый `verify_upgrade_evidence` прошёл по полным raw данным. На изолированном owned API35 AVD реальный опубликованный657 заменён точным подписанным658 посредством `adb install -r`; `inAppUpdaterUsed=false`. Сохранились UID10148, два исходных window ID/URL, активная страницаB, закладкаA, тёмная тема, English, cookie и localStorage; процесс заменён2400→3633, welcome не повторился. Installed APK readback совпал с обоими точными пакетами. После sealed boundary сервер не записывал cookie заново; восстановленные запросы/ответы связаны отдельными challenges и приняты reader. Native PNG/XML `new-restored-home`, `new-windows`, `restored-a`, `new-appearance`, `new-bookmarks`, `bookmark-opened` визуально и структурно согласованы с сохранёнными данными. Надписи `Upgrade55-*` — прежние имена synthetic fixtures; фактические versionCode/readback подтверждают именно57→58. `runtime-errors.txt` пуст.

Во всех итоговых границах сохранены `published=false`, `feedAdvanced=false`, `physicalPhoneVerified=false`, `fullAcceptance=false`. Ни physical phone, ни пользовательский updater этим запуском не приняты. Отдельный publication preflight47084758053 завершился SUCCESS, но publish и website jobs были skipped; публичные release/feed не менялись. На этом этапе требовался новый полностью успешный signing preflight после узкой правки metadata reader, без изменения product Source4. История этой неудачной подготовки сохраняется.

### Подписанная подготовка2 — workflow SUCCESS, независимый raw review PASS

Publisher `be788e91131c99e90291e402f8918511d5f58c58`, [run47087705691/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/47087705691), job144188349831 — полный SUCCESS. Изменён только metadata reader подготовки; product Source4 не менялся. Артефакт15708583653:282407549B/SHA-256 `0b61bf758e35e8c8379b44a413a170b0e70b7bdaade2275f1999eb273b8d6d53`. Root полностью скачал и проверил ZIP и все407 members/300407732 expanded bytes. Независимый повторный reader подтвердил sealed source, source unsigned omission, actual signed/unsigned664 payload entries и raw production57→58; подпись по действующему сертификату проверена в CI. UID10148 сохранён, процесс2431→3653; окна/закладка/тема/язык/cookie/localStorage сохранены, welcome не повторяется. Подписанный APK имеет прежние269978154B/SHA2565e83ad176c2691957e305e25129efed28ee2a8d538c5f1284fa03f65964c3400. Финальный reader нового run зафиксировал HTTP404, затем после1с HTTP200/verified; весь цикл1.636с. Это не устанавливает причину старого failed GET. На момент этого этапа release/feed/website ещё ожидались; завершённые результаты записаны ниже. Signing run SUCCESS сам по себе не означает публичную публикацию или physical acceptance.

### Mac publisher58, attempt1 — FAILURE до публикации

Publisher `c8c6f95c0f964ce9c238dc66b2b847318149fc72`, [run47091607180/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/47091607180/attempts/1). Preflight144201736672 и prepare144201964444 прошли; свежий native job144202808486 завершился FAILURE. Publish144205421328 и website144205420851 — SKIPPED. Публичные release/feed58 этим attempt не изменены.

В свежей установленной сборке настоящий сценарий **52→58 Update-button прошёл**: `mac52-update-button` exitCode0 и raw profile readback сохранены. Следующий, независимый сценарий исходного Mac52 profile WRITE остановился: за20с внешний reader не подтвердил совместное условие `dataset.mouseReady === "true" && MouseTest`. В app log позже присутствует `MOUSE_READY 6.0.52`, но время строки и отдельные значения predicate не записаны. Native summary имеет `status=FAIL` и указывает `mac52-upgrade.log`. Успех Update-button не заменяет этот отдельный gate; причина задержки готовности не установлена.

Root полностью скачал и проверил raw artifact15712066338: **2554001B**, SHA-256 **`ef49277fbd3a8f05f8e7d5896147b3c16a70a2a188bab8f56976e7438938e65a`**, **71 members**. Локальные доказательства: `/tmp/mouse58-macpub1-native/verified-artifact.json`, `files/mouse58-native/summary.json`, `mac52-upgrade.log` и `upgrades/mac52/mouse-637-update-button.json`. Исходный FAIL сохраняется; поздний успех другого запуска не должен его переписывать.

Запущен **один полный attempt2** на новых runners через rerun первого preflight. Product Source4 `f2a89f32f223e5033ab30336d608344054eedc31`, publisher/pins, gates и observer неизменны; проверки не пропущены и не ослаблены. Attempt2 впоследствии завершился полным SUCCESS: все5 jobs, включая fresh-macos144209579590, publish144217791734 и website144219175606. Подробные публичные результаты записаны ниже; исходный attempt1 остаётся FAILURE.

`physicalPhoneVerified=false`, `fullAcceptance=false`. Native evidence также сохраняет `physicalUserDeviceVerified=false`, `publicChannelDownloadVerified=false`. Ни этот CI attempt, ни подписанный Android over-install не являются проверкой телефонов владельца.

Проверяемые источники: [attempt1 jobs](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/47091607180/attempts/1), [полный failed native artifact](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/47091607180/artifacts/15712066338). Размер и SHA выше сверены по полным загруженным байтам и каждому member.

### Mac58 — attempt2: native, release, канал и сайт PASS

Publisher `c8c6f95c0f964ce9c238dc66b2b847318149fc72`, [run47091607180/attempt2](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/47091607180/attempts/2): **все5 jobs SUCCESS**, завершение03.12.2026 11:34:29UTC (18:34:29KRAT). Root принял свежие installed DMG/native/RTC и профильные52/55/56→58 проверки; source/pins/gates/observer при полном повторе не менялись. Product Source4 остаётся `f2a89f32f223e5033ab30336d608344054eedc31`.

Опубликован Mac release **467645633**, tag **`quadro-macos-v6.0.58-arm64`**, tag target — тот же publisher commit. Канал `channels/mouse/macos-arm64.json` продвинут commit **`2e27e565eb9674d69be2baf44704675d9032a922`**, parent `5a7bbbf718790a558250d476b7d0c9df1421a38c`. Publication receipt: `pass=true`, `channelsActivated=true`, `freshPublisherInstallVerified=true`, protected feeds/predecessors сохранены.

Публичный `Mouse-Browser-6.0.58-mac-arm64.dmg`: **147306651B**, SHA-256 **`14344bc1ea663be29daaf424d7061ea1fba2b15207d57d46385d24057eacc9eb`**. Полные анонимные GET из [GitHub release](https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.58-arm64/Mouse-Browser-6.0.58-mac-arm64.dmg) и [сайта](https://mouse.black/downloads/Mouse-Browser-6.0.58-mac-arm64.dmg) совпали по bytes/SHA. Website reader подтвердил main/ru/en страницы, видимые ссылки, script/catalog/feed, HEAD/range и полный installer GET без редиректа; `pass=true`.

| Проверенный архив | ID | ZIP bytes | SHA-256 | Members |
|---|---:|---:|---|---:|
| Publication2 | 15713298229 | 610525 | `011ea627d5d1e4804a654a86b5f9f0440a916f53e76790cffe39cad9e78cccaa` | 2 |
| Website2 | 15714086884 | 53802 | `53bfc14ff346c048d042a19822f229130c5d322a8ed94f8e5b4fc3ed71509f91` | 17 |

В этом Mac website snapshot сохранились Windows6.0.56, Linux6.0.42 и Android6.0.57. Optional **Mouse TV1.0.0** сохранён: metadata before/after одинаковы, `optionalMetadataPreserved=true`, `optionalInstallerRequests=0`. Это сохранность отдельного канала другого чата; публикация Mac не принимала TV-пульт или физический телевизор. Первые6 website-read attempts записали `Public catalog schema/version differs`; итоговый проверенный readback прошёл, история наблюдений сохранена.

**Attempt1 остаётся FAILURE:** после успешного52→58 Update-button независимый baseline52 profile WRITE остановился на `real installed shell ready:false`; причина задержки неизвестна. Его publish/site SKIPPED и raw artifact15712066338/71 members сохранены. Успех attempt2 не устанавливает причину первого отказа и не переписывает его исход.

`physicalPhoneVerified=false`, `fullAcceptance=false` остаются в публикационном receipt. Работа на физических Redmi/TECNO ещё не подтверждена; измеренной скорости пользовательского3МБ Flash-файла или гарантии WAN нет. Автоматическое открытие Порта с Android и Mouse TV remote остаются **следующими PENDING-задачами**, не функциями58.

### Android58 — release, канал и website PASS после Mac58

Publisher `864fe5e7f3697d5b63f86b1e90f245e42e8aa77e`, [run47098759547/attempt1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/47098759547/attempts/1): **все3 jobs SUCCESS**, включая publish144226927199 и website144228017178. Website receipt завершён **03.12.2026 11:50:20.851248UTC** (18:50:20.851248KRAT), `passed=true`, `stage=complete`. Product Source4 остаётся `f2a89f32f223e5033ab30336d608344054eedc31`.

Опубликован release **467663479**, tag **`mouse-home-android-v6.0.58`**. Все4 assets — APK, `mouse-home58-evidence.zip`, `SHA256SUMS.txt`, `verification.json` — проверены полным анонимным GET по bytes/SHA. Publication receipt содержит `published=true`, `feedAdvanced=true`.

Подписанный [Mouse-Home-6.0.58-Android.apk](https://github.com/jeep-jim/OSMINOG-Releases/releases/download/mouse-home-android-v6.0.58/Mouse-Home-6.0.58-Android.apk): **269978154B**, SHA-256 **`5e83ad176c2691957e305e25129efed28ee2a8d538c5f1284fa03f65964c3400`**. Сохранены package `black.mouse.home`, version6.0.58/code658 и signer SHA-256 `d0f552cda0525bb67de53c8dabd5452f3ad84afe5f0bc2746d506f310f4497bf`; `payloadUnchangedAfterSigning=true`. Опубликованы те же bytes принятой подготовки2, без пересборки продукта.

Канал `channels/mouse/home-android.json` обновлён commit **`9feefe78d47caa80990d18c03aa1a613fbd3a617`**, parent **`2e27e565eb9674d69be2baf44704675d9032a922`**. Это единственный изменённый feed; `allOtherLeavesPreserved=true`, root отдельно подтвердил Git diff. Feed `publishedAt=2026-12-03T11:46:06Z`.

Mac-first принят раньше: Mac release467645633 и сайт6.0.58 прошли; завершённый Mac website job имеет `completed_at=2026-12-03T11:34:28Z`. Перед Android снова проверен полный Mac installer GET, HEAD/range и exact bytes/SHA. Публичный выпуск Android не предшествовал Mac.

Проверка **production57→58 выполнена через `adb install -r` точного подписанного APK на изолированном owned API35 AVD**. Это **не встроенный updater57→58**: raw receipt содержит `inAppUpdaterUsed=false`. Сохранены UID10148, оба window ID/URL, закладка, тёмная тема, язык, cookie/localStorage; welcome не повторился, процесс2431→3653. Отдельный свежий signed smoke прошёл запуск/новое окно/перезапуск. Source fixture658→659 также не подменяет проверку встроенного updater57→58.

Root полностью проверил publication artifact **15715486487**, ZIP **286487015B**, SHA-256 **`9529bba82df1f3c0f389bd69e1642eff223d87478aca722d0f1654573fcec946`**, **193 members**. Raw receipt, signed acceptance и Mac-first proof включены в проверенный артефакт.

Website artifact **15714487258** полностью скачан и сверён: ZIP **113719B**, SHA-256 **`396ae5b5a8a031379c3dc5a865425acccbcf8ef384d37ad6253161096ff3a5ad`**, **23 members**. Raw `mouse-home58-website/v1` receipt подтверждает exact Android6.0.58 catalog, RU/EN карточки и ссылки, release/tag/verification digest binding. После3 наблюдений ожидания каталог совпал на4-м чтении; исходные observations сохранены.

[APK на mouse.black](https://mouse.black/downloads/Mouse-Home-6.0.58-Android.apk) проверен **одним полным анонимным GET**:269978154B/SHA-256 `5e83ad176c2691957e305e25129efed28ee2a8d538c5f1284fa03f65964c3400`. HEAD и два Range (начало/конец), тот же домен без redirect — PASS. Зафиксированные13.879с относятся только к этой загрузке APK, **не к скорости Flash**.

`desktopBefore == desktopAfter`: Mac6.0.58, Windows6.0.56, Linux6.0.42 сохранены. Optional Mouse TV1.0.0 metadata before/after также одинаковы; `optionalMetadataPreserved=true`, `optionalInstallerRequests=0`, `desktopInstallerRequests=0`, `publicationOperations=0` в website-reader. Этот read-only этап не публиковал TV и не подтверждает его пульт/физическую приёмку. Raw website receipt закреплён размером/SHA и идентификатором артефакта в итоговом JSON.

`physicalPhoneVerified=false`, `fullAcceptance=false` сохраняются. Работа Порта на Redmi/TECNO и пользовательская скорость Flash ещё не приняты; нет WAN-гарантии. Phone-initiated Port и TV remote остаются PENDING после58. История Source1/2/3, signing preparation1 и Mac publisher attempt1 FAIL сохраняется отдельно и не переписывается успехом публикации.

[Полный итог публикации и привязки доказательств](evidence/mouse658-android-macos-public-downloads.json). Root дополнительно проверил23 файла website artifact, все21 raw evidence identity, release/tag/feed, карточки/catalog/script и совпадение двух Range с реальным APK.

### Публикация58 — итог

| Этап | Фактический результат | Закреплённое доказательство / оставшаяся проверка |
|---|---|---|
| Android signed preflight | Подготовка1 **FAILURE**; подготовка2 workflow **SUCCESS**, независимый raw review **PASS** | Полный ZIP id/size/SHA/all members; точный signed APK size/SHA/signer; закреплённый anchor |
| Подписанный production57→58 | Raw gate подготовки1 **PASS**; независимый raw review подготовки2 **PASS** | Проверены receipts/raw файлы успешной подготовки; исходные receipts и FAIL сохранены |
| Mac58 release + feed + website | **PASS** | Run47091607180/2, release467645633, feed2e27e565, полный DMG GET/website receipt |
| Android58 после Mac58 | **PASS** | Run47098759547/1, release467663479, feed9feefe78, exact preflight2 APK и полный website GET |
| Физические Redmi13 / TECNO14 | **НЕ ПОДТВЕРЖДЕНО** | Обычная установка/сопряжение/управление и повторное подключение каждого телефона |

Порядок: подписать точный успешный unsigned APK без пересборки и проверить57→58; затем выпустить Mac и подтвердить сайт; только после этого опубликовать те же подготовленные Android bytes. Preflight v2 исключает только повторный unsigned APK, явно ссылаясь на исходный успешный artifact/job/member. Restore проверяет полный исходный ZIP/all members/APK, повторяет signature/payload/profile и Mac-first gates. Полный preflight ZIP <536870912B; финальная проверка размера выполняется после upload. Начало signing job или tag сами по себе не означают выпуск.

Ни интерфейсный кадр, ни AVD с тестовым разрешением не являются доказательством пользовательского управления. Требуется реальный ввод, прокрутка, русская строка, Home/Back, поворот и повторное соединение на телефонах владельца.

## Подтверждённые телефоны

| Телефон | Android | Оболочка / сборка |
|---|---|---|
| Redmi Note11S | 13, TP1A.220624.014 | HyperOS1.0.8.0.TKERUXM; патч безопасности2024-12-01 |
| TECNO SPARK Go1, KL4 | 14 | HiOSV14.0.1 (OS14.0.1-U-P81-231129); KL4-F201ABCU-UGo-RU-260708V538 |

Источник этих сведений — присланные владельцем снимки «О телефоне»03.12.2026. На первом снимке настроек включено «Разрешить приложения от непроверенных разработчиков». На снимке доступности две серые строки «Дом Мауса — управление с вашего Mac». По ним нельзя определить пакеты обеих строк, версию установленного приложения, источник установки или точное основание системного запрета. QR и другие данные сопряжения из снимков в отчёт не переносятся.

Android15QPR1 не является версией ни одного из этих телефонов и не объясняет их текущую блокировку службы. Ограничения этой версии можно учитывать отдельно для будущей совместимости.

## Исторический диагноз Android57 / Mac56

Следующие пункты описывают исходное состояние Android57 `e41516475bbb35566db5876ce15803969668e647` и опубликованного Mac56 `8d8c0421ff6ca612912556c731fb9bf75b5d973b`. Их нельзя переносить на Source4: изменения58 и принятые проверки приведены выше. Продуктовый source и документационный main — отдельные опоры.

### 1. Вход в прямое управление скрыт

В [Mac56 port-ui.js](https://github.com/jeep-jim/OSMINOG/blob/8d8c0421ff6ca612912556c731fb9bf75b5d973b/desktop/mouse/port-ui.js) существующие USB/Wi-Fi/QR-элементы выбора переносятся в `.port-legacy` с `hidden=true` и `inert=true`. На экране остаётся путь через Home. `openControlConnection()` снова выбирает этот путь и прокручивает к его разрешениям. Blob этого файла `20c1a99804532b95c728176779a2bbfec9621a7d` одинаков в Mac56 и Android57-ветке.

При этом [прямой Android backend](https://github.com/jeep-jim/OSMINOG/blob/8d8c0421ff6ca612912556c731fb9bf75b5d973b/desktop/mouse-port-android.cjs), [scrcpy transport](https://github.com/jeep-jim/OSMINOG/blob/8d8c0421ff6ca612912556c731fb9bf75b5d973b/desktop/mouse-port-scrcpy.cjs) и [wireless pairing](https://github.com/jeep-jim/OSMINOG/blob/8d8c0421ff6ca612912556c731fb9bf75b5d973b/desktop/mouse-port-wireless.cjs) сохранены. Поэтому совет искать «Другие способы» в текущем опубликованном окне неверен. Возврат доступного входа требует изменения Mac UI; наличие backend ещё не доказывает управление конкретными Redmi/TECNO.

### 2. Подсказки Mac и Android расходятся

Mac `renderLan()` до появления `captureId` показывает просьбу разрешить экран, не учитывая реальную готовность службы управления в этом промежуточном состоянии. Android57 [PortActivity.nextStep()](https://github.com/jeep-jim/OSMINOG/blob/e41516475bbb35566db5876ce15803969668e647/desktop/home-android/app/src/main/java/black/mouse/home/port/PortActivity.java) сначала открывает Accessibility, затем требует согласие на управление и только затем запрашивает экран. Отдельная кнопка экрана до начала показа скрыта.

Это подтверждённая последовательность кода, объясняющая противоречивые инструкции; она не доказывает причину серого пункта ОС. Разрешения и готовность экрана/управления нужно отражать раздельно уже после сопряжения. Просмотр без управления может служить диагностическим состоянием, но не выполнением поручения.

### 3. Имена служб неоднозначны

В [Home manifest](https://github.com/jeep-jim/OSMINOG/blob/e41516475bbb35566db5876ce15803969668e647/desktop/home-android/app/src/main/AndroidManifest.xml) объявлена одна `black.mouse.home.port.PortAccessibility`. Release-пакет — `black.mouse.home`, debug — `black.mouse.home.debug`. Старый companion `black.mouse.port` имеет собственную службу с таким же русским названием. Это подтверждает возможность одинаковых строк при совместной установке, но состав приложений на телефонах ещё не прочитан.

Нужны точное имя службы текущего Home и собственная диагностика package/version/component, установленного источника, системного включения и фактического подключения службы. Переход в сведения о текущем приложении должен использовать его package. `ACTION_ACCESSIBILITY_DETAILS_SETTINGS` нельзя считать гарантированным публичным SDK API: в проверенном AOSP Android35 он скрытый/SystemApi; адресные варианты требуют проверки обработчика и fallback. Прежнее приложение и данные автоматически не удалять.

### 4. Пределы текущего Home-управления

[PortAccessibility.java](https://github.com/jeep-jim/OSMINOG/blob/e41516475bbb35566db5876ce15803969668e647/desktop/home-android/app/src/main/java/black/mouse/home/port/PortAccessibility.java) реализует жесты, Back/Home/Recents и ввод в доступное редактируемое поле, но закрывает чувствительные/парольные поля, системные настройки/разрешения и собственный интерфейс вне разрешённой области браузера. [PortService](https://github.com/jeep-jim/OSMINOG/blob/e41516475bbb35566db5876ce15803969668e647/desktop/home-android/app/src/main/java/black/mouse/home/port/PortService.java) при погашенном/заблокированном экране приостанавливает этот способ управления. Нельзя обещать произвольные системные действия через этот существующий канал.

## Проверенные ограничения Android и альтернативы

- Google отдельно описывает [установку приложений от непроверенных разработчиков](https://support.google.com/android/answer/17588095?hl=ru), включая расширенную процедуру с24часами, и [разрешение ограниченных настроек](https://support.google.com/android/answer/12623953?hl=ru). Включение первого параметра не является выдачей Accessibility. Сходство нынешнего экрана с documented install-flow не устанавливает точную причину блокировки обоих телефонов.
- Обычное приложение не должно самостоятельно включать свою службу или выдавать себе согласие. Для текущего Home следует проверять системное ограничение в сведениях именно об установленном приложении, затем пользовательское включение службы. Успех через тестовый ADB-grant не подтверждает этот пользовательский сценарий.
- [Официальный scrcpy](https://github.com/Genymobile/scrcpy) управляет Android мышью/клавиатурой с Mac через USB/TCP-IP. [ADB](https://developer.android.com/tools/adb) требует разрешённую пользователем отладку; беспроводное сопряжение поддерживается начиная с Android11. Это другой путь привилегий, а не новый API без настройки. На некоторых Xiaomi есть дополнительное системное разрешение ввода. Проверка обычного первого соединения обязательна.
- [MediaProjection](https://developer.android.com/media/grow/media-projection) требует согласия на новую сессию. На Android15QPR1+ блокировка останавливает показ; это будущая совместимость, не диагноз нынешних Android13/14. Погашение физического дисплея в scrcpy и снятие защитной блокировки — разные действия.
- Действительно иной ограниченный эксперимент: существующее видео MediaProjection плюс USB HID-ввод через [AOAv2](https://source.android.com/docs/core/interaction/accessories/aoa2). [scrcpy OTG](https://github.com/Genymobile/scrcpy/blob/master/doc/otg.md) умеет такой ввод без ADB; сам OTG-режим видео не передаёт и требует кабель. Поддержка обоих телефонов, совмещение каналов и UX не проверены. Это не готовая беспроводная замена и не выбранная реализация.
- Системный [Companion app streaming](https://source.android.com/docs/core/permissions/app-streaming) с виртуальными устройствами требует предустановленного привилегированного OEM-приложения. Обычная установка Mouse APK не даёт эту роль. Проверка разработчика/пакета по [официальной процедуре](https://developer.android.com/developer-verification) относится к распространению и не выдаёт автоматически Accessibility или OEM-права.

## Оставшийся путь к приёмке на телефонах

1. Проверить подготовленный Wi-Fi ADB-маршрут на обоих телефонах: Developer Options / беспроводная отладка, системный QR или код, явный выбор устройства и живое управляемое окно. USB остаётся постоянным резервом с обычным подтверждением владельца. Optical QR/native USB/телефоны этим CI не приняты.
2. Для маршрута «Через Mouse» проверить точное приложение/службу и обычные системные разрешения. Screen/control раздельны; QR и первый кадр не подтверждают ввод. Серый Accessibility требует точного системного сообщения на каждом телефоне; удалять другие приложения или выдавать себе права нельзя.
3. На Redmi Android13 и TECNO Android14 проверить мышь, удержание/перетаскивание, прокрутку, русскую строку, Back/Home, поворот, Stop/private/lock и переподключение. Сохранность профилей/живых форм обязательна. При конкретном отказе `INJECT_EVENTS` на некоторых Xiaomi [scrcpy README](https://github.com/Genymobile/scrcpy#prerequisites) указывает отдельную настройку `USB debugging (Security Settings)` и перезапуск; условная подсказка уже есть в Mac `inputPermissionDenied`. Такой отказ на Redmi владельца не воспроизведён и не установлен как причина его проблемы.
4. Сценарий через приложение без Developer Options требует штатно разрешённых Accessibility/MediaProjection и согласия владельца. Магазин/developer verification сами по себе эти разрешения не выдают. Универсальное подключение без системных действий не заявляется.

Изменения общих desktop-файлов ограничивать поведением Mac и его проверками. Windows/Linux/iOS и новые экраны Home в эту работу не входят. Проверенные package/signer, профиль, окна, формы и старые установщики сохраняются.

## Флэш: исходный диагноз и текущие пределы измерений

Общие [transfer.js](https://github.com/jeep-jim/OSMINOG/blob/8d8c0421ff6ca612912556c731fb9bf75b5d973b/desktop/mouse/flash/transfer.js), [flash.js](https://github.com/jeep-jim/OSMINOG/blob/8d8c0421ff6ca612912556c731fb9bf75b5d973b/desktop/mouse/flash/flash.js) и [Mac file I/O](https://github.com/jeep-jim/OSMINOG/blob/8d8c0421ff6ca612912556c731fb9bf75b5d973b/desktop/mouse-flash-files.cjs) в опубликованном Mac56 совпадали с Android57-веткой при исходном аудите. Следующий список относится к тому состоянию; Source4 добавляет описанные выше bounded polling/codec/timings.

- Установление соединения ждёт завершения ICE gathering перед SDP, опрашивает signaling с интервалом1с до аутентификации; поиск приглашения MouseID имеет интервал4с.20с/45с в коде — пределы ожидания, не безусловные паузы. Эти интервалы нельзя приписывать каждому блоку файла.
- Передача использует блоки1MiB, сетевые фрагменты16KiB и до4 неподтверждённых блоков. Файл около3МБ помещается в такое окно: само значение4 не доказывает причину задержки и не является stop-and-wait для каждого блока.
- Приём последовательно сохраняет блок и контрольную точку. На Mac/Android присутствуют синхронные подтверждения записи на накопитель. Изменять эти гарантии без сохранения корректного возобновления нельзя.
- [Android FlashFiles](https://github.com/jeep-jim/OSMINOG/blob/e41516475bbb35566db5876ce15803969668e647/desktop/home-android/app/src/main/java/black/mouse/home/flash/FlashFiles.java) перед отправкой копирует выбранный источник во временный приватный файл. При завершении приёма проверяет его хеш, копирует в выбранное пользователем хранилище и проверяет результат до и после переименования. Также используется Base64-мост между native и WebView. Это подтверждённая дополнительная работа, не измеренная причина жалобы владельца.

В58 добавлены stage timings; native receipts содержат CI/AVD-измерения и проверки данных. Скорость пользовательского файла около3МБ, сравнительное ускорение в МБ/с или разах, физическая Android↔Mac передача и WAN throughput не измерены. Замер на устройствах должен разделить подготовку файла, установление соединения, ожидание пользовательского согласия, передачу полезных байтов и окончательное сохранение. Нужны направление, точный размер, длительности этапов, выбранная пара ICE-кандидатов/транспорт и задержка ACK; приватные файлы, IP и токены в публичный отчёт не попадут. Нельзя подменять эти данные индикатором скорости всей сети из строки состояния телефона.

Приёмка Флэша: оба направления Android↔Mac, повторимый файл около3МБ и более крупный файл, отдельные испытания в одной сети и через разные подключения к интернету, совпадение исходного/полученного хеша. Обещанное ускорение в разах или МБ/с до измерения не заявляется. [Документация WebRTC](https://webrtc.org/getting-started/turn-server) объясняет необходимость relay при невозможности прямого соединения: без TURN нельзя гарантировать связность каждой пары NAT/firewall. Это предел соединяемости; он не объясняет автоматически медленный файл3МБ в общей сети.

## Условие закрытия блокера

Для каждого из двух телефонов нужна запись фактической версии/пакета, способа обычного сопряжения и разрешений, реального управляемого приложения, успешного ввода/жестов и восстановления соединения. Результаты emulator/CI, отправленная команда и первый видеокадр не заменяют её. До такого подтверждения пользовательский блокер открыт: `physicalPhoneVerified=false`, `fullAcceptance=false`; успешные CI и будущая публикация сами по себе не объявляются решением проблемы Redmi/TECNO.
