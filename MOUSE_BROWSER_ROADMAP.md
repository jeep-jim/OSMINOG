# Mouse — рабочая сводка

01.12.2026 (KRAT). **Mac51 опубликован; новое поручение52 — убрать прыжки настройки Port.** Windows46/Linux42. ≤8000UTF-8байт.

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

## Текущая задача52 — неподвижная настройка Port

[Задание52](docs/desktop/2026-12-01-mouse652-stable-port-setup.md): пользователь не может настроить телефон из-за прыжков окна. В51 подтверждено: periodicADB временно добавляет84px busy-placeholder, auto-centeredдиалог смещается; перерисовка сбрасывает USB-help и DOM-кнопки. Исправляем геометрию, раскрытие, фокус и прокрутку, сохраняя обнаружение. Ветка mouse/port52-stable-setup; новые behavioral/native/package проверки и выпуск52 ещё не выполнены.

## Опубликованный51 — управление Android

[Задание51](docs/desktop/2026-12-01-mouse651-port-control-route.md): снимок владельца относился кcompanion с паузой при погашенном дисплее. Причина отказа физического USB/TECNO не установлена.

«Подключить управление» открывает прямой scrcpy; старыйLAN не закрывает настройку. Companion явно требует включённый экран. Исправлены причины недоступности ввода, transport, диагностикаINJECT_EVENTS и доступ ксистемномуQR при stale saved phone.

Source `f5654127b6e4da2e790de7f358cd66aafa052cd5`/run46570426243 SUCCESS: native16/10, UI34, RTC4/5, actual50→51/profile/binder. Publisher `e0ae38d147b55bbfd0e30201b2cbb82497e4d037`/run46573148370 SUCCESS; release464266736/feed0167930d. [Полный public receipt51](docs/desktop/evidence/mouse651-public-downloads.json):146944770B, SHA256 `6aecac29c823c25f5f1dea93f24e27c6c0334b96ee85b8e5fe39ae85e5229c52`.

physicalPhoneVerified=false/fullAcceptance=false: ввод при SurfaceFlingerOff проверен API35-эмулятором, физическийTECNO недоступен. Старые отказыCI сохранены. Следующая фактическая приёмка — прямой сеанс владельца после исправления52.

## Опубликованный50

[Задание50](docs/desktop/2026-12-01-mouse650-port-connection.md): startup error, «Открыть телефон», retry/cancel и Wireless debugging QR. Причина USB-сбоя владельца не установлена.

Sourcebf38a755/run46550455084 SUCCESS, actual49→50/profile. Publishere6dd8857/run46552395019: release464151999/feed1280d2d3 опубликованы, overall FAILURE из-за GitHubAPI403 вpublic verifier. [Отдельный полный аудит](docs/desktop/evidence/mouse650-public-downloads.json) PASS08:39:08KRAT. Исходный failure сохранён, publisher не повторялся; позднее замечание владельца обработано в51.

## Опубликованный49 — только Mac

[Задание49](docs/desktop/2026-11-30-mouse649-port-control.md): scrcpy5.0.1, USB/Wi-Fi, встроенная плитка, ввод/гашение, WebRTC без перекодирования H.264. [iOS отдельно](docs/desktop/2026-12-01-mouse-port-ios-architecture.md): системный iPhone Mirroring; межприложенческого ввода через ReplayKit нет.

[Журнал сайта](docs/website/2026-11-22-mouse-black-launch.md). Пакеты49/50 и прежние physical/fullAcceptance=false сохранены.

## Предыдущие выпуски

[Mac48](docs/desktop/2026-11-30-mouse648-port-repair.md), [Mac47](docs/desktop/2026-11-30-mouse647-macos.md), [Mac/Windows46](docs/desktop/2026-11-30-mouse646-macos-windows-release.md), [Mac/Windows45](docs/desktop/2026-11-29-mouse645-macos-windows-release.md) опубликованы. Exact source/run, результаты и ограничения — в заданиях; прежние пакеты и история неизменны.
