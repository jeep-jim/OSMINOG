# Mouse — рабочая сводка

01.12.2026 (KRAT). **Mac48 опубликован предварительно; исправление49 в работе.** Windows46/Linux42. ≤8000UTF-8байт.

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

## Исправление49 — в работе, только Mac

[Задание49](docs/desktop/2026-11-30-mouse649-port-control.md). Владелец требует доделать встроенный телефон с полным вводом и погашенным физическим дисплеем Android. Главный путь: scrcpy5.0.1, первый USB→Wi-Fi, сохранённые телефоны, локальный WebRTC без перекодирования H.264. Baseb2cb6abb, ветка mouse/port49-scrcpy-control; прежний checkpoint49 сохранён.

Добавлены scrcpy display-power, live pointer/scroll/Unicode, сверка личности Wi-Fi, чистая плитка, RU/EN. QR-компаньон — с включённым экраном. [iOS отдельно](docs/desktop/2026-12-01-mouse-port-ios-architecture.md): Mirroring управляет заблокированным iPhone, включая MacT2; публичного API встраивания/глобального ввода ReplayKit нет. Source2655fa43, run46511186951 attempt2: Android protocol22/input18, scrcpy16 и companion10 PASS; после паузы5 новых кадров и nativeTAPS2, raw/source SHA сверены. Fast-lock epoch и снимок истории исправлены. Mac ещё queued; attempt1 GitHub отменил из-за нехватки ARM64 runner. Publisher95307cff подготовлен, pin/выпуска49/physical49/fullAcceptance нет. Звук/звонки/уведомления не готовы.

## Опубликованный48

[Задание48](docs/desktop/2026-11-30-mouse648-port-repair.md). Постоянная подсказка раскладки, обычный AndroidQR безADB (изображение безinput/audio), отдельный Apple iPhoneMirroring. Source3cd1efb98, Mac26run46448358437 и publisher46452691347 SUCCESS; release15:39:25UTC/feed30a99c7. Native47→48 сохранил тестовый профиль; полный publicupdaterDMG и [сайт](docs/desktop/evidence/mouse648-public-downloads.json) PASS. FullAcceptance=false. Пакет48 не менять.

## Опубликованный47

[Задание47](docs/desktop/2026-11-30-mouse647-macos.md), [публикация](docs/desktop/evidence/mouse647-online-publication.json), [независимая проверка](docs/desktop/evidence/mouse647-independent-public-verification.json). SourceF0 `f0e0e019`, PR237/mergeae327; native46→47 сохранил тестовый профиль.

47 опубликован13:39:48UTC, publisher46430446461/feeddd7770d; publicSHA/каналы PASS. По поручению владельца выпущен через updater; fullAcceptance=false, свежий полный Mac26 не прошёл, physical phone не проверялся. Пользователь подтвердил обновление и сообщил ошибки Port. [Журнал сайта](docs/website/2026-11-22-mouse-black-launch.md).

## Выпуск46 — завершён

[Задание/6FAIL](docs/desktop/2026-11-29-mouse646-account-flash-polish.md), [итоговый отчёт](docs/desktop/2026-11-30-mouse646-macos-windows-release.md), [машинный прогресс](docs/desktop/evidence/mouse646-publication-progress.json). Сохранённые прежние отказы не объявлены исправленными без доказательства.

Mac46 H `ac28a51c`, source46285912007, publisher46291156730: native/source/fresh/public PASS; Windows46 `3b6971d7`, publisher46270981247 PASS. Полные SHA, проверки и шесть исторических отказов — в отчёте46.


## Выпущенный45

[Отчёт45](docs/desktop/2026-11-29-mouse645-macos-windows-release.md): source457566a/merge4546fcc, publishera502bc9; Mac/Windows native/publication SUCCESS. Полные SHA, evidence и ограничения — в отчёте.
