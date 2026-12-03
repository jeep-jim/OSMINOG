# Mouse — рабочая сводка

03.12.2026 KRAT. **Mouse6.0.58 опубликован: Mac, затем Android; физический Порт ещё не принят.** Приоритет — управление телефонами владельца через Порт: Wi-Fi, USB как резерв. Windows/Linux/iOS сейчас не менять и не выпускать. [Задача и история FAIL](docs/desktop/2026-12-03-mouse-port-android-mac-recovery.md).

## Постоянные решения

- Код `jeep-jim/OSMINOG`, выпуски `jeep-jim/OSMINOG-Releases`, сайт `mouse.black`. Бренд **Mouse** во всех языках; функциональное «Дом» сохраняется.
- AppID/package/signer, partitions, cookies, окна, столы, профиль, update paths и прежние пакеты сохранять. Mac сохраняет `Trader OS`, Windows — `Mouse Browser` и прежние AppID/feed. Точные правила — в [desktop/AGENTS.md](desktop/AGENTS.md).
- Android launcher58: уменьшенный знак, glass-look градиент/блик, не true blur/чтение обоев. Остальные маскот/очки/Dock без просьбы не менять.
- Tile Search, Agent Mouse/Local MCP/терминал/модельные подключения, Wallet/Web3 удалены; сайты ИИ-панели остаются.
- АвтоЦену, её доступы/runtime/файлы не трогать. Инфраструктура только `osminog` и `/opt/osminog`; admin-исключение закрыто.

## Source4 и публикация58

Source `f2a89f32f223e5033ab30336d608344054eedc31`, ветка `mouse/port58-android-mac`. Android47080969317/1 SUCCESS: layout3/3, Port5/5, прежние группы/updater658→659. Mac47080969328/1 SUCCESS: installed/52/55/56→58/Update-button/account/vault/Flash/retained. Artifacts и Source1/2/3 FAIL — в задаче.

Prep1 47084758395/1 **FAILURE** на финальном GET метаданных; HTTP-причина неизвестна. Prep2 47087705691/1 **SUCCESS**; полный ZIP/407 members и raw57→58 приняты. Опубликован тот же signed APK, без пересборки.

Mac47091607180/1 **FAILURE** на readiness исходного52; причина неизвестна. Attempt2 **5/5 SUCCESS**, release467645633/feed2e27e565/сайт PASS. Android47098759547/1 **3/3 SUCCESS**, release467663479/feed9feefe78/сайт PASS после Mac. Пакеты и полные публичные bytes закреплены в [итоговом JSON](docs/desktop/evidence/mouse658-android-macos-public-downloads.json). Старые FAIL сохранены.

Production Android57→58 проверен через `adb install -r` на owned API35 AVD, не in-app updater. Source fixture658→659 — отдельная проверка. Immutable source/payload/signer/profile и Mac-first gates не ослаблены. Общий каталог сохраняет Windows56/Linux42/TV1.0.0; внешние website16files `1f54a0f6` и TV-docs `1fc98cb0` сохранены.

## Порт и Флэш: пределы

Mac58 открывает Wi-Fi/USB/«Через Mouse». Wi-Fi ADB требует Developer Options, беспроводной отладки и явного сопряжения; USB — резерв. Android screen/control независимы. Причина серых служб Redmi Note11S Android13 и TECNO KL4 Android14 неизвестна. Не выдавать себе права, не удалять приложения, кадр не считать управлением.

Телефоны/USB/WAN **не приняты**: `physicalPhoneVerified=false`, `fullAcceptance=false`. Нужны ввод/жесты, русская строка, Home/Back, поворот, Stop/lock/private, reconnect.

Flash: явные grants, encrypted signaling, STUN/directRTC без TURN/file relay, streaming/resume, лимит100000000000B; приём требует hard links. Некоторые NAT/firewall не соединятся. В58 bounded polling/codec/stage timings при прежних wire/window4/fsync/hash/resume. Ускорение пользовательского3МБ файла не измерено; WAN-гарантии нет. Скрытие панели не завершает сессию; private/account guard сохраняется.

## Mouse TV

[Android TV1](docs/desktop/2026-12-03-mouse-tv.md): `black.mouse.tv`1.0.0, Android8+, source7b6d5cb4, native/signed5/5, release/feed/site PASS; publisher upload FAIL сохранён, reconciliation SUCCESS.

[VIDAA](docs/desktop/2026-12-03-mouse-tv-vidaa.md): 55E7NQ/U7. Выбор ОС и `/tv/vidaa/` опубликованы. CSP блокирует видео/PWA; admin-патч готов, не применён. Store/SDK, PWA и физический ТВ/аэропульт не приняты; fullAcceptance=false.

## Следующие задачи — PENDING, после58

- [Запрос с телефона](docs/desktop/2026-12-03-mouse-port-phone-initiated-connection.md): Android «Подключиться» должен открыть/сфокусировать Порт Mouse на выбранном Mac без дублей; затем другие ОС. Текущий handshake этого не подтверждает.
- [Пульт Mouse TV](docs/desktop/2026-12-03-mouse-port-tv-remote.md): «Подключиться к ТВ», локальное обнаружение/QR, подтверждённая пара; Up/Down/Left/Right/OK/Back/Home. «Смотреть на ТВ» передаёт URL из поиска/страницы для full-screen. TV7b6d5cb4 проверен: местная навигация есть, сетевой receiver/pairing ещё требуется. Управление своим приложением без Accessibility/ADB; cookies/пароли не переносить. Открытие URL и реальное воспроизведение — разные gates.
- [Подсказки поиска](docs/desktop/2026-12-03-mouse-android-search-suggestions.md) обязательны после Порта;58/57 их не добавляют. Новые макеты отложены.

## Общие опоры и история

До12 окон плюс AI-окно, пять столов. Capture opt-in/default off, пауза private/lock. Billing/18 столов не реализованы; цены не менять. Mouse ID необязателен, ID1 не регистрировать автоматически; пароль Mouse ID не хранить, vault сайтов локальный. Mac ad-hoc без DeveloperID/notarization/TouchID entitlement; защиту ОС/sandbox не отключать.

Sync ≤2MiB: сетки/столы/обычные URL/закладки/тема/настройки; без файлов/captures/history/downloads/cookies/паролей/auth callbacks. Credentials до окна, отдельные account profiles; logout — чистый гость. Живые формы сохранять, remote state применять явно/при перезапуске.

[Android57](docs/desktop/2026-12-03-mouse657-android-layout.md): опубликован, source/native/signed55→57 PASS; исходный publisher FAIL сохранён, reconciliation/website PASS. [Public proof](docs/desktop/evidence/mouse657-android-public-downloads.json). Windows56, Linux42 и прежняя история — в [desktop/AGENTS.md](desktop/AGENTS.md)/Git; [iOS отдельно](docs/desktop/2026-12-01-mouse-port-ios-architecture.md).

Контроль сайта 03.12 19:15 KRAT: Mac58/Windows56/Linux42 PASS на 18:50; прямой DNS недоступен. [Журнал](docs/website/2026-11-22-mouse-black-launch.md).
