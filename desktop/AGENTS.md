# Mouse — Android↔macOS; совместимость других платформ

## Последнее решение владельца 05.12.2026 — только Android, макет Mouse.fig

Дополнение владельца: оригинальные иконки всех12 поисковиков и подсказки выбранного над строкой ввода; читаемый инверсный текст Пульта в тёмной теме. Android only; проверять настоящие UI/IME/выбор поисковика и обе темы.

Поручение61: исправить перекрытие формы и вертикальный текст передачи во Флэше; перенести Дом из предоставленного Figma с оригинальной норкой/подписью сверху, Пультом, Светом, именем только выбранной комнаты, стрелками комнат и компактным списком окон сверх12. Защитить начало/конец сайта от status/cutout, поиска и системной навигации, сохранив прозрачные края с настоящим градиентным blur. [Задача61](../docs/desktop/2026-12-05-mouse661-android-figma-home.md).

Новый Android6.0.61/code661, отдельный debug updater fixture662. Mac/Windows/Linux/iOS/TV APK в этом поручении не изменять и не выпускать; прежний порядок Mac-first относится к завершённому60. Сохранить подпись/package, профили/окна/комнаты/cookies/пароли, прямой files-only Flash и отдельный ТВ/Пульт. Исторические пакеты/anchors60 неизменны. До новой публикации нужны source/native proof, подписанный660→661 с сохранением данных, точные release/feed/site bytes; CI/AVD не выдавать за проверку физических телефонов.

## Последнее решение владельца 04.12.2026 — Порт и показ экрана удаляются

Это поручение60 заменяет добавление Порта/Home Share ниже. Десктоп: полностью убрать Порт и его UI/menu/IPC/runtime. Android: убрать показ экрана/Дома; оставить отдельный ТВ в Доме, без ТВ/пульта в открытой странице. Флэш только файлы, прежние consent/identity/grants/integrity/resume и Downloads сохранять. Старые59 bytes не изменять.

Mac: зазор фона вместо линии; неактивные вкладки сетки alpha50%, активная прежняя; скруглённый режим с верхним отступом/радиусами; нижние значки без постоянных фонов, норка без квадрата приhover, T+, приглушённые traffic lights. Android: страница во весь экран под нижним стеклом с blur, AD/favicon/адрес/крестик и круглым счётчиком окон комнаты; верхнее меню только в обзоре комнат. Общий фон под прозрачными системными краями, «комнаты» вместо встроенных «столов», свои диалоги с blur. Данные/имена пользователя сохранять.

[Текущая задача60 и приёмка](../docs/desktop/2026-12-04-mouse660-port-removal-glass-ui.md). Mac/Android6.0.60, новый код660; сохранить поиск/глазик из2c304. Новые gates проверяют удаление и сохранность Флэша/ТВ, не возвращают отменённый показ ради старых тестов. Mac-first и native/upgrade/public-byte gates сохраняются; физическая приёмка отдельно.

## Последнее решение04.12.2026 — Дом, Флэш и новый Порт

Последнее поручение заменяет удаление Порта/TV-only ниже. Порт — самостоятельный показ Дома из Home Share; Android также ТВ/пульт. Старый USB/ADB/companion/desktop-TV runtime не возвращать. Флэш только файлы. Большой viewer/fullscreen, после согласия свой/чужой Дом, режим, завершение; недавние собеседники/повторное соединение.

Mouse ID → запрос → согласие/совпадающий код обоими, invite резервный. Два отказа разных адресатов: серверный code-only24ч, общий для аккаунта/устройств/функций, переживает рестарт. Signed identity и свежий consent обязательны. Скорость улучшать с integrity, bounded memory, privacy/lifecycle guards.

Дом → комнаты → окна, «История окон»; custom names/IDs/technical paths не менять. Mac: MingCute/USB Flash, hover-only фон/gap1px, native glass Общие/верх/низ и точный стык drawer/footer, панели без resize/outside-dismiss. Mac/Android: полученные Flash-файлы в общей Downloads, открытие файла/папки, durable история. Всё в59; [короткая сводка](../MOUSE_BROWSER_ROADMAP.md), [задача](../docs/desktop/2026-12-04-mouse59-tv-controls.md).

## Уточнение владельца 04.12.2026 — Порт на десктопе удалён целиком

Новое прямое поручение заменяет desktop TV-sender59: на Mac нет Порта, его иконки, диалога, меню, TV IPC/service/discovery или подключения телефона. Android — отдельный интерфейс «Телевизор»: подключение, тачпад/аэромышь, пульт, явная отправка URL в Mouse TV. ТВ воспроизводит само после блокировки телефона; захват экрана не обещать. Native Mouse TV получает собственный курсор и принимает ввод только в своё окно. Bluetooth HID — штатный отдельный способ для совместимых ТВ/браузеров, требует реального сопряжения и поддержки профиля.

Кандидат по-прежнему 6.0.59 / TV1.0.1: прежний59 не опубликован, новый source в `mouse/tv59-remote-desktop-off`. Сохранять signers, packages, профили, Flash/Home Share, старые bytes и website-main. [Текущая задача](../docs/desktop/2026-12-04-mouse59-tv-controls.md). Пределы проверки не скрывать, все source/publisher gates повторить на новых exact bytes.


Дополнение владельца к этому же выпуску: кнопки окна по образцу macOS, разные стрелки разворачивания/возврата; панели температуры, текста и языка поверх страницы без изменения её размеров, включая одну вкладку. Нажатие вне панели закрывает её. Дополнение по шапке/нижней панели: инструменты без постоянного фона, фон только при наведении; вкладки режима сетки с зазором1px, без верхнего отступа и с нижним разделителем1px. Проверить реальные действия установленного Mac-пакета.


## Текущее поручение59 — TV-only Порт

Последнее прямое решение владельца03.12.2026 заменяет требования58 ниже: удалить управление/подключение телефона к ПК, включая USB/ADB/scrcpy и прежний companion/Accessibility/MediaProjection. Оставить подключение к ТВ, пульт Mouse TV и явную отправку ссылки. Воспроизведение принадлежит телевизору и продолжается после блокировки/отключения телефона. Задача всплывающего подключения к Mac отменена.

[Активная задача59](../docs/desktop/2026-12-03-mouse59-tv-only-port.md), source branch `mouse/port59-tv-only`: Android/Mac6.0.59 и native Mouse TV1.0.1. Сохранить packages/signers/profiles/Flash/Home Share, старые58 bytes/receipts и прямую Android TV-загрузку. Владелец отменил VIDAA-сайт/диагностику и Store/CSP; опубликованное удаление b432c305/run47133843796 не отменять. APK Android TV не совместим с VIDAA. Native receiver открывает страницы; DLNA — только поддерживаемые прямые media URL обнаруженного renderer. Никаких universal/physical claims без проверки. Windows/Linux/iOS вне scope.

Новые проверки должны подтверждать удаление старых служб/IPC/runtime и сохранность данных, авторизованную TV-пару, реальные действия/видео и независимость от экрана телефона. Не возвращать отменённые функции ради old58 gates. Сборка/fixture не равны публичной установке или физической приёмке.


## Предыдущее поручение58 — опубликованная история

03.12.2026 владелец разрешил реализацию/сборку Порта Android↔Mac: Wi-Fi предпочтителен, USB — постоянный резерв; бренд **Mouse** на всех языках, уменьшенный Android launcher со стеклянным оформлением. [Задача, Source1/2/3 FAIL и Source4](../docs/desktop/2026-12-03-mouse-port-android-mac-recovery.md). Остальные функции, search suggestions и макеты отложены. **Windows/Linux/iOS не изменять и не выпускать в этом поручении.** Исторические parity-поручения ниже не расширяют текущий scope.

Продуктовая ветка `mouse/port58-android-mac`, принятый source `f2a89f32f223e5033ab30336d608344054eedc31`. Android47080969317/1 build/native SUCCESS, layout3/3 и Port5/5; Mac47080969328/1 SUCCESS, native52/55/56→58/Update-button/account/vault/Flash и retained gates. Root-проверенные archive/member SHA в задаче. Изменения сайта другого чата `1f54a0f6e21ef6e67fb059877ba5c49c4da804f7` (16 website-файлов) сохранены; последующие документы не меняют этот код. Прежняя документная база/публикация бренда Mouse · Android — `4b010f8d843cdc5517c99b5f7dc19fd456e4b437`; это не продуктовый source58.

**Публикация58: Mac и Android завершены; физическая приёмка Порта PENDING.** [Итоговые доказательства](../docs/desktop/evidence/mouse658-android-macos-public-downloads.json). Подготовка1 publisher `3aea361778f7d1f00fa2f8e886ff2bf4ab3e168c`, run47084758395/1, job144177986155 — **FAILURE**: подпись/fresh signed install/production57→58/seal/upload прошли, но step14 GET метаданных отказал до size validator; исходная HTTP-причина неизвестна. Полностью проверенный artifact15708616260 и независимый raw upgrade reader подтверждают успешные этапы, но не дают допустимый publication anchor. Stage receipt `passed=true` не заменяет whole-run SUCCESS. Publication preflight47084758053 успешен с publish/website skipped; release/feed не менялись. Историю FAIL сохранять.

Подготовка2 `be788e91131c99e90291e402f8918511d5f58c58`, run47087705691/1, job144188349831 — полный **SUCCESS** после узкой metadata-reader правки, без изменения product Source4. Artifact15708583653 полностью скачан и проверен:282407549B/SHA2560b61bf758e35e8c8379b44a413a170b0e70b7bdaade2275f1999eb273b8d6d53;407 members, sealed source/payload и raw57→58 PASS. Подготовленные bytes позже опубликованы без пересборки, см. итог ниже. Не переносить PASS одного этапа на физический телефон или публичный канал.

Mac publisher `c8c6f95c0f964ce9c238dc66b2b847318149fc72`, run47091607180/1 — **FAILURE** на independent baseline52 profile WRITE readiness; реальный52→58 Update-button прошёл, publish/website SKIPPED. Причина готовности неизвестна, raw artifact15712066338 полностью проверен. Полный attempt2 с теми же source/pins/gates/observer завершён:5/5 SUCCESS; release467645633, feed2e27e565, полный сайт DMG GET PASS. Старый FAIL не переписывать.

Android final publisher `864fe5e7f3697d5b63f86b1e90f245e42e8aa77e`, run47098759547/1 —3/3 SUCCESS, release467663479, feed9feefe78. APK269978154B/SHA256 `5e83ad176c2691957e305e25129efed28ee2a8d538c5f1284fa03f65964c3400` совпадает с preparation2. Полные GitHub/site GET, raw cards/catalog, HEAD/Range и5122 остальных Git leaves проверены; Mac58/Windows56/Linux42/TV1.0.0 сохранены. Root/peer independently reviewed publication193members, website23members. Physical/Flash owner acceptance не закрыта.

Source updater658→659 не заменяет production657→658. Порядок: подготовить точный подписанный APK и проверить профиль → выпустить Mac/подтвердить сайт → те же Android bytes. Preflight v2 исключает только повторный unsigned APK, требует полный source ZIP/member restore и повторный payload/signer/profile gate; immutable pins и Mac-first не ослаблять. Завершённые receipts закреплены; production57→58 — actual signed `adb install -r` на API35 AVD, не in-app updater.

Wi-Fi ADB требует Developer Options, беспроводной отладки и обычного сопряжения; USB — резерв с явным разрешением. Маршрут через Mouse сохраняет отдельные Accessibility/MediaProjection/owner consent и password/system/private/lock guard. Скрытый API не считать гарантией, права себе не выдавать, прежние приложения не удалять. Причина серых служб Redmi13/TECNO14 не установлена. UI/H264 fixtures/API35 AVD/CI не принимают эти телефоны: `physicalPhoneVerified=false`, `fullAcceptance=false`.

Android launcher — glass-look градиент/блик, не true blur/чтение обоев. Функциональное «Дом», package/signer, профили и технические имена пакетов сохраняются. Flash58 добавляет bounded polling/codec/stage timings при прежних wire/window4/fsync/hash/resume. Измеренного ускорения пользовательского3МБ файла или гарантии WAN/любой NAT нет; время подготовки/согласия/сохранения учитывать отдельно.

**Отдельная следующая задача, PENDING:** [подключение по инициативе телефона](../docs/desktop/2026-12-03-mouse-port-phone-initiated-connection.md). По нажатию Android «Подключиться» автоматически открыть/сфокусировать Порт Mouse на Mac, использовать существующее окно без дубликатов; позднее другие ОС. Пользователь просил добавить в задачи, поэтому frozen Source4/58 не менять. Не считать текущий handshake доказательством этой возможности; сопряжение, владение и разрешения остаются явными. Завершение выпуска58 и физическая приёмка Redmi/TECNO остаются обязательными.

**Следующая интеграция Mouse TV, PENDING:** [телефонный пульт](../docs/desktop/2026-12-03-mouse-port-tv-remote.md): «Подключиться к ТВ», локальное обнаружение/QR и подтверждённая пара; Up/Down/Left/Right/OK/Back/Home; «Смотреть на ТВ» передаёт URL из поиска/страницы для full-screen. TV source7b6d5cb4 из другого чата проверен: локальные URL/D-pad/Home/fullscreen обработчики есть; сетевой receiver/pairing и протокол команд ещё требуются. Его initial build не менять. Управление своим UI без системных Accessibility/ADB/MediaProjection, Home внутри Mouse TV; не переносить cookies/пароли/профиль. Открытие URL, вход на сайте и реальное воспроизведение принимать раздельно. Не добавлять в frozen58 и не считать физически проверенным.

## История опубликованных версий

**Выполнено прямое поручение 03.12.2026:** [Mouse57 — интерфейс Android](../docs/desktop/2026-12-03-mouse657-android-layout.md) опубликован: верхние Mouse ID/Флэш/Дом/Порт/Тема, комнаты, сетка3×4, нижний поиск/очки, MingCute. [Точные public/website результаты](../docs/desktop/evidence/mouse657-android-public-downloads.json): source/native, signed55→57 и полная загрузка PASS; первоначальные publisher/observer failures сохранены отдельно. Историческая ветка57 — `mouse/android57-layout`, код `e41516475bbb35566db5876ce15803969668e647`; текущая опора58 указана выше. Package/signer сохранены; Mac/Windows56 и Linux42 неизменны. Физический телефон ещё не проверен. Предыдущее [Desktop56](https://github.com/jeep-jim/OSMINOG/blob/e41516475bbb35566db5876ce15803969668e647/docs/desktop/2026-12-02-mouse656-desktop-parity.md) завершено; его ограничения расположения Android55 заменены новым макетом.

Сначала [краткая сводка](../MOUSE_BROWSER_ROADMAP.md), затем история выпусков: [Опубликованный Mouse52: неподвижное окно настройки Port](../docs/desktop/2026-12-01-mouse652-stable-port-setup.md). [Опубликованный51](../docs/desktop/2026-12-01-mouse651-port-control-route.md). [Опубликованный50](../docs/desktop/2026-12-01-mouse650-port-connection.md). [Mouse49: управление Android и чистая плитка](../docs/desktop/2026-11-30-mouse649-port-control.md). [Опубликованный48](../docs/desktop/2026-11-30-mouse648-port-repair.md). [Предыдущий47: вход, локальные пароли и Порт](../docs/desktop/2026-11-30-mouse647-macos.md). [Опубликованный6.0.46: проверки и ограничения](../docs/desktop/2026-11-30-mouse646-macos-windows-release.md). [Опубликованный 6.0.44](../docs/desktop/2026-11-28-mouse644-filter-updates-page-themes.md) — для совместимости/релиза. История — в Git и адресных документах, не в больших журналах.

**Прямое поручение владельца 28.11.2026:** закончить Mouse 6.0.45 и выпустить macOS arm64 и Windows x64 с одинаковыми функциями. Linux пока не собирать и не публиковать. [Windows parity PR 230](https://github.com/jeep-jim/OSMINOG/pull/230) объединён; оба выпуска 6.0.45 опубликованы 29.11 после успешных нативных проверок и проверки Mouse ID/Flash HTTPS. [Точные результаты](../docs/desktop/2026-11-29-mouse645-macos-windows-release.md). Последующие публичные выпуски также требуют нативной приёмки и готовности служб; АвтоЦену не трогать.

**Выпуск6.0.46 завершён30.11.2026 (UTC+7):** Mac arm64 и Windows x64 опубликованы; source/native, свежие установленные пакеты, обновления, Mouse ID/Flash HTTPS/STUN, каналы и полные публичные загрузки проверены. Mac H содержит только проверенные CI-изменения относительно product base3b; опубликованный Windows3b неизменен. Linux остаётся6.0.42. Шесть прежних Mac-отказов и ограничения сохранены в текущей задаче; исправление их неизвестных причин не заявляется.

**Прямое поручение 30.11.2026:** [Mouse47, только Mac](../docs/desktop/2026-11-30-mouse647-macos.md): первый экран/сохранность входа, локальный vault паролей сайтов и продолжение Порта; настройки поверх неподвижной сетки без blur, alpha0.50 по теме. Windows/Linux сейчас не собирать. Новый локальный vault разрешён этим поручением, пароли сайтов не идут в sync.

## Код и совместимость

- Пользовательское имя на всех языках: **Mouse**, без Browser/«Браузер»/«Дом Мауса»/Mouse Home; домен `mouse.black`. Исторические product paths и функциональное «Дом» сохраняются. Исходники: `mouse-main.cjs`, `mouse-preload.cjs`, `mouse-update.cjs`, `mouse-build.cjs`, `mouse/`. Проверка: `../.github/workflows/mouse-macos.yml`, `../tools/mouse-verify.py`; Windows — `../.github/workflows/mouse-windows.yml`, `../tools/mouse-windows-verify.py`.
- Сохранять профиль, App ID, Chromium partition, cookies, вкладки, столы и служебные ключи. Не менять действующие адреса обновления и опубликованные подписанные/хешированные пакеты без совместимого перехода. Переименование приложения не разрешает удаление/перенос пользовательских данных или других платформ.
- Норка — знак новой вкладки; команда и Cmd+T прежние. В58 разрешено описанное выше изменение Android launcher. Маскот, очки и оформление Mac Dock без отдельной просьбы не менять.
- Плиточный поиск и встроенный Agent Mouse отменены. Не возвращать Agent runtime/IPC/UI/настройки, Local MCP, терминал, исполнителя и модельные подключения ради старых тестов. Обычные сайты боковой ИИ-панели остаются. Файлы, drag/drop, скругления и установщик — самостоятельные функции браузера.
- Старые агентские столы переводить в обычные, сохраняя вкладки, содержимое, историю и профиль. Исторические журналы и пакеты не переписывать; в новых тестах проверять отсутствие агента. [Решение и доказательства](../docs/desktop/2026-11-22-mouse637-agent-removal.md).

## Проверка и пределы

Исторический контракт Flash45 Mac/Windows сохраняется; новые58 изменения ограничены Android/Mac. Flash использует обычную боковую панель: sandboxed native view, согласие/grants, encrypted signaling, direct RTC без TURN/file relay. Лимит 100000000000 B на передачу. Resume/completion receipts не доказывают WAN/TB или две физические машины; читать exact receipts текущей задачи. Unsupported hard-link receive filesystem отклоняется до payload.

Mouse ID только из pinned signed certificate, связанного с device/name/avatar hash. ID 1 зарезервирован владельцу, реальная регистрация ещё не выполнена. Сервер HTTP/SQLite и ограниченные own-user services реализованы; public HTTPS подключён 28.11.2026 и проверен снаружи: [результат](../docs/desktop/2026-11-28-mouse645-https-activation.md). Bootstrap/issuer private key вне Git/логов. Не использовать доступы АвтоЦены или старые root-исключения.

Синхронизация строго по `mouse-sync-schema.cjs`: разрешённые сетки/столы/закладки/оформление/URL, максимум 2 MiB. Файлы, captures, history/downloads, cookies, пароли сайтов и auth callbacks не отправлять. Сохранять исходные локальные данные и раздельные account partitions; каждый logout выбирает нового чистого гостя. Проверять реальный login/logout/relaunch и второй независимый профиль.

Пароль Mouse ID в native storage не сохранять. Пароли сайтов сохранять только в отдельном зашифрованном локальном vault по поручению47. Сессии защищены OS storage; Touch ID разрешать только при доступном entitlement-backed Keychain ACL. Текущая ad-hoc сборка биометрию не поддерживает; fake prompt/fallback запрещены. Recovery code реализован, почтовое восстановление и paid billing/18 столов пока нет.

Для выпускаемой платформы проверять реальные действия установленного пакета, обе темы, инкогнито, перезапуск, сохранение профилей и обновление из опубликованных версий. Текущий58 проверяет Android и macOS arm64; Windows x64 вне поручения. Windows хранит исходный профиль `Mouse Browser`, AppID `black.mouse.browser.windows`, канал `platforms/windows/mouse-x64/latest.json` и внутренний `Mouse Browser.exe`. Сохранять обязательные gates; готовность объявлять после проверки пакета, канала и публикации.

Mac — предварительная ad-hoc сборка без Developer ID/нотариализации. Не отключать защиту macOS или sandbox. Кошелёк и web3-провайдер удалены из Mouse; не возвращать их ради старых тестов, прежние пользовательские данные сохранять.
