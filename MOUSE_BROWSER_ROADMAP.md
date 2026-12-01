# Mouse — рабочая сводка

01.12.2026 (KRAT). **Mac50 опубликован; по отзыву владельца исправляем маршрут управления в Mac51.** Windows46/Linux42. ≤8000UTF-8байт.

## Постоянные решения

- Код: `jeep-jim/OSMINOG`, выпуски: `jeep-jim/OSMINOG-Releases`. Публиковать после нативных проверок, сохранности профилей, Mouse ID/Flash и проверки публичных HTTPS-файлов.
- Установленное приложение — **Mouse**, домен `mouse.black`. Сохранять AppID, partitions, cookies, вкладки, столы, update paths и прежние пакеты. Mac сохраняет `Trader OS`; Windows — `Mouse Browser`, AppID `black.mouse.browser.windows`, внутренний `Mouse Browser.exe` и прежний feed. Маскот/очки/Dock без просьбы не менять.
- Tile Search, Agent Mouse/Local MCP/терминал/модельные подключения и Wallet/Web3 удалены. Сайты ИИ-панели остаются.
- АвтоЦену, её доступы, runtime и файлы не трогать. Инфраструктура только `osminog` и `/opt/osminog`; admin-исключение закрыто.
- [Desktop-правила](desktop/AGENTS.md). История — в Git, большие прежние журналы целиком не загружать.

## Опоры продукта и ограничения

Сетка до12 окон плюс AI-окно; пять рабочих столов; локальное автосохранение текста/скриншотов; управление фильтрами; Flash с прямой передачей бесплатно до100GB. Capture opt-in/default off, пауза private/lock. Оплата/entitlements и18 столов не реализованы. Клиент не назначает себе платный тариф. Сайт/цены этим поручением не менять.

Mouse ID необязателен: пароль, отдельный код восстановления, подписанный аккаунт/устройство, pinned issuer, OS-encrypted storage. ID1 зарезервирован; не регистрировать автоматически. Mouse ID пароль не сохранять; локальный vault сайтов — по заданию47. Mac ad-hoc без DeveloperID/notarization и TouchID entitlement; Windows unsigned preview. Защиту ОС/sandbox не отключать.

Sync до2MiB: столы, сетки, обычные URL, закладки, тема и разрешённые настройки. Исключены файлы/captures/history/downloads/cookies/пароли/auth callbacks. Проверка credentials до окна; аккаунтам отдельные профили, logout открывает чистого гостя. Локальные данные сохраняются отдельно. Remote state применяется явно/при перезапуске с сохранением живых форм.

Flash: sandboxed native view, явное согласие/grants, encrypted signaling, STUN/directRTC, bounded streaming и resume, лимит100000000000B. Payload через сервер не идёт, TURN отсутствует; закрытый NAT может не соединиться. Приём требует hard links. Скрытие панели не равно выходу из сессии; private/account boundary сохраняют защиту. Контакты не дают автоматического согласия.

## Текущая задача51 — управление Android

[Задание51](docs/desktop/2026-12-01-mouse651-port-control-route.md): владелец подключилTECNO поWi-Fi, но ввод недоступен и гашение дисплея останавливает показ. Снимок относится кcompanion; отсутствие Accessibility или отказ USB им не доказаны. Требование: довести управление с погашенным дисплеем, иначе убрать функцию.

Исправляем переход кпрямому scrcpy, причины паузы/недоступности ввода, удержание настройки при возобновлении старогоLAN, фактический transport и узкую диагностику отказаINJECT_EVENTS. Ветка `mouse/port51-control-route`, база4540322a; adapter/input53/53 PASS. До native/UI/RTC, actual50→51/profile/binder и публикации51 не готов. physicalPhoneVerified=false/fullAcceptance=false.

## Опубликованный50

[Задание50](docs/desktop/2026-12-01-mouse650-port-connection.md): устранена потеря startup error приcleanup; «Открыть телефон», retry/cancel, success после первого кадра; Android11+ Wireless debugging QR безUSB, companion отдельно. Причина физического USB-сбоя49 не установлена.

Sourcebf38a755/run46550455084 SUCCESS: scrcpy16/companion10, UI7/7/8/7, RTC4/5, actual49→50/profile/binder. Publishere6dd8857/run46552395019: readiness/публикация PASS, release464151999, feed1280d2d3; overall FAILURE из-за GitHubAPI403 вpublic verifier. [Отдельный анонимный full audit](docs/desktop/evidence/mouse650-public-downloads.json) PASS08:39:08KRAT: HEAD200/Range206/GET200,146946395B, SHA/feeds/страницы совпали. Исходный failure сохранён, publisher не повторялся. Проверки50 не закрыли новую жалобу владельца; работа выше.

## Опубликованный49 — только Mac

[Задание49 и подключение](docs/desktop/2026-11-30-mouse649-port-control.md): scrcpy 5.0.1, первый USB→Wi-Fi, сохранённые телефоны, встроенная плитка, погашенный дисплей, pointer/scroll/Unicode, локальный WebRTC без перекодирования H.264. QR-компаньон требует включённого дисплея. [iOS отдельно](docs/desktop/2026-12-01-mouse-port-ios-architecture.md): системный iPhone Mirroring; встроенного iPhone/input через ReplayKit нет.

Source2655fa43/run46511186951 attempt3, publisher025f6597/run46521646140 SUCCESS; release463994420. Native/updater48→49/profile/public PASS. [Публикация49](docs/desktop/evidence/mouse649-online-publication.json), [журнал сайта](docs/website/2026-11-22-mouse-black-launch.md). Пакеты49 сохранены. fullAcceptance=false, physicalPhoneVerified=false; ad-hoc без нотариализации. Успешный CI49 не подтвердил подключение TECNO владельца; продолжение выше.

## Предыдущие выпуски

[Mac48](docs/desktop/2026-11-30-mouse648-port-repair.md): source3cd1efb98, native46448358437/publisher46452691347, update47→48/public PASS; fullAcceptance=false. [Mac47](docs/desktop/2026-11-30-mouse647-macos.md): sourcef0e0e019, publisher46430446461; пользователь подтвердил обновление и ошибкиPort. [Mac/Windows46](docs/desktop/2026-11-30-mouse646-macos-windows-release.md): sourceMacac28a51c, publisher46291156730; Windows3b6971d7/publisher46270981247; проверки/public PASS, прежние6отказов сохранены. [Mac/Windows45](docs/desktop/2026-11-29-mouse645-macos-windows-release.md): опубликованы. Прежние пакеты и история неизменны.
