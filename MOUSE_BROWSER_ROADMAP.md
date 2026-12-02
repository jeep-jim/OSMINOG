# Mouse — рабочая сводка

03.12.2026 KRAT: **Mac/Windows56, Linux42 — public PASS**: Mac [46933781040](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46933781040) 00:34:51; Windows [46948256643](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46948256643) 02:11:08 (publisher46934390137 website timeout). [Детали](docs/website/2026-11-22-mouse-black-launch.md).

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

## Опубликованный52 — неподвижная настройка Port

[Задание52](docs/desktop/2026-12-01-mouse652-stable-port-setup.md): убран меняющий высоту busy-placeholder; сохраняются раскрытие, фокус, параметры и прокрутка. Изменения телефонов продолжают отображаться, late-response не возвращает удалённый телефон.

Sourceca1a125d/run46578026737 SUCCESS: UI38 на обоихMac,11циклов/0px; native16/10, RTC4/5, actual51→52/profile. Первый872/run46576321834 упал на phoneRTT после UI38 PASS; пассивный trace не меняет продукт/deadlines/gates, причина прежнего timeout не установлена.

Publisher0b5b79a2/run46579603227 SUCCESS; release464303008/feed8ea2da12. [Full public receipt52](docs/desktop/evidence/mouse652-public-downloads.json):146938734B/SHA25656892cc6…aa48bca4, HEAD200/Range206/GET200, завершён12:02:21KRAT. СтарыеMac51/50/49 и Windows46/Linux42 сохранены. physicalPhoneVerified/fullAcceptance/freshPublisherInstallVerified=false; управление при Off проверено API35-эмулятором, физическийTECNO ещё не проверен.

## Опубликованный51 — управление Android

[Задание51](docs/desktop/2026-12-01-mouse651-port-control-route.md): «Подключить управление» ведёт кscrcpy; companion явно требует включённый экран, исправлены диагностика/доступ кQR при stale saved phone. Sourcef5654127/run46570426243 SUCCESS; publishere0ae38d1/run46573148370 SUCCESS, release464266736/feed0167930d. [Full public receipt51](docs/desktop/evidence/mouse651-public-downloads.json). Причина отказа физическогоUSB/TECNO не установлена; прежние отказы и ограничения сохранены.

## Опубликованный50

[Задание50](docs/desktop/2026-12-01-mouse650-port-connection.md): startup error, «Открыть телефон», retry/cancel и Wireless debugging QR. Причина USB-сбоя владельца не установлена.

Sourcebf38a755/run46550455084 SUCCESS, actual49→50/profile. Publishere6dd8857/run46552395019: release464151999/feed1280d2d3 опубликованы, overall FAILURE из-за GitHubAPI403 вpublic verifier. [Отдельный полный аудит](docs/desktop/evidence/mouse650-public-downloads.json) PASS08:39:08KRAT. Исходный failure сохранён, publisher не повторялся; позднее замечание владельца обработано в51.

## Опубликованный49 — только Mac

[Задание49](docs/desktop/2026-11-30-mouse649-port-control.md): scrcpy5.0.1, USB/Wi-Fi, встроенная плитка, ввод/гашение, WebRTC без перекодирования H.264. [iOS отдельно](docs/desktop/2026-12-01-mouse-port-ios-architecture.md): системный iPhone Mirroring; межприложенческого ввода через ReplayKit нет.

[Журнал сайта](docs/website/2026-11-22-mouse-black-launch.md). Пакеты49/50 и прежние physical/fullAcceptance=false сохранены.

## Предыдущие выпуски

[Mac48](docs/desktop/2026-11-30-mouse648-port-repair.md), [Mac47](docs/desktop/2026-11-30-mouse647-macos.md), [Mac/Windows46](docs/desktop/2026-11-30-mouse646-macos-windows-release.md), [Mac/Windows45](docs/desktop/2026-11-29-mouse645-macos-windows-release.md) опубликованы. Exact source/run, результаты и ограничения — в заданиях; прежние пакеты и история неизменны.
