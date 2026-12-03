# Mouse — рабочая сводка

03.12.2026 KRAT. **Source4 6.0.58 Android↔Mac принят по CI; публикация PENDING.** Приоритет — управление телефонами владельца через Порт: Wi-Fi, USB как резерв. Windows/Linux/iOS сейчас не менять и не выпускать. [Задача и история FAIL](docs/desktop/2026-12-03-mouse-port-android-mac-recovery.md).

## Постоянные решения

- Код `jeep-jim/OSMINOG`, выпуски `jeep-jim/OSMINOG-Releases`, сайт `mouse.black`. Бренд **Mouse** во всех языках; функциональное «Дом» сохраняется.
- AppID/package/signer, partitions, cookies, окна, столы, профиль, update paths и прежние пакеты сохранять. Mac сохраняет `Trader OS`, Windows — `Mouse Browser` и прежние AppID/feed. Точные правила — в [desktop/AGENTS.md](desktop/AGENTS.md).
- Android launcher58: уменьшенный знак, glass-look градиент/блик, не true blur/чтение обоев. Остальные маскот/очки/Dock без просьбы не менять.
- Tile Search, Agent Mouse/Local MCP/терминал/модельные подключения, Wallet/Web3 удалены; сайты ИИ-панели остаются.
- АвтоЦену, её доступы/runtime/файлы не трогать. Инфраструктура только `osminog` и `/opt/osminog`; admin-исключение закрыто.

## Source4 и публикация58

Source `f2a89f32f223e5033ab30336d608344054eedc31`, ветка `mouse/port58-android-mac`. Android47080969317/1 SUCCESS: layout3/3, Port5/5, прежние группы/updater658→659. Mac47080969328/1 SUCCESS: installed/52/55/56→58/Update-button/account/vault/Flash/retained. Artifacts и Source1/2/3 FAIL — в задаче.

Prep1 47084758395/1 **FAILURE**: signed install/57→58/seal/upload PASS, step14 metadata GET отказал до size validator; HTTP-причина неизвестна. Anchor запрещён. Prep2 47087705691/1 **SUCCESS**; независимые полный ZIP/raw/57→58 проверки **PASS**,407 members; подписанный APK закреплён. Релиз ещё не опубликован.

Mac publisher47091607180/1 **FAILURE** до публикации: actual52→58 Update-button PASS, затем baseline52 profile WRITE не подтвердил готовность за20с; причина неизвестна. Один полный attempt2 идёт с прежними source/pins/gates; исходный FAIL сохранён.

Порядок: exact signed APK/57→58 → Mac58+канал+сайт → те же Android bytes. Release/feed/website58 **PENDING**. Preflight v2 исключает только повторный unsigned APK; полный source ZIP/member restore, payload/signer/profile и Mac-first gates обязательны. ZIP <512MiB; только successful immutable anchors.

Main `1f54a0f6e21ef6e67fb059877ba5c49c4da804f7` меняет только16 website-файлов; сохранить. Документная база/бренд Mouse · Android — `4b010f8d`, website47076061684/1 PASS. Это не выпуск58.

## Порт и Флэш: пределы

Mac58 открывает Wi-Fi/USB/«Через Mouse». Wi-Fi ADB требует Developer Options, беспроводной отладки и явного сопряжения; USB — резерв. Android screen/control независимы. Причина серых служб Redmi Note11S Android13 и TECNO KL4 Android14 неизвестна. Не выдавать себе права, не удалять приложения, кадр не считать управлением.

Телефоны/USB/WAN **не приняты**: `physicalPhoneVerified=false`, `fullAcceptance=false`. Нужны ввод/жесты, русская строка, Home/Back, поворот, Stop/lock/private, reconnect.

Flash: явные grants, encrypted signaling, STUN/directRTC без TURN/file relay, streaming/resume, лимит100000000000B; приём требует hard links. Некоторые NAT/firewall не соединятся. В58 bounded polling/codec/stage timings при прежних wire/window4/fsync/hash/resume. Ускорение пользовательского3МБ файла не измерено; WAN-гарантии нет. Скрытие панели не завершает сессию; private/account guard сохраняется.

## Mouse TV1 — опубликован

[Задание/доказательства](docs/desktop/2026-12-03-mouse-tv.md): `black.mouse.tv`1.0.0, Android TV/Google TV (Android8+), поиск, RU/EN, темы, фильтры, HID-курсор. Source7b6d5cb4/47092555674 native5/5; signed5/5, release/feed/site PASS. Publisher5acf7bf4/47093653354 FAIL только upload отчёта; read-only435b9f95/47097509480 SUCCESS. Hisense/аэропульт физически не проверены; fullAcceptance=false.

## Следующие задачи — PENDING, после58

- [Запрос с телефона](docs/desktop/2026-12-03-mouse-port-phone-initiated-connection.md): Android «Подключиться» должен открыть/сфокусировать Порт Mouse на выбранном Mac без дублей; затем другие ОС. Текущий handshake этого не подтверждает.
- [Пульт Mouse TV](docs/desktop/2026-12-03-mouse-port-tv-remote.md): «Подключиться к ТВ», локальное обнаружение/QR, подтверждённая пара; Up/Down/Left/Right/OK/Back/Home. «Смотреть на ТВ» передаёт URL из поиска/страницы для full-screen. TV7b6d5cb4 проверен: местная навигация есть, сетевой receiver/pairing ещё требуется. Управление своим приложением без Accessibility/ADB; cookies/пароли не переносить. Открытие URL и реальное воспроизведение — разные gates.
- [Подсказки поиска](docs/desktop/2026-12-03-mouse-android-search-suggestions.md) обязательны после Порта;58/57 их не добавляют. Новые макеты отложены.

## Общие опоры и история

До12 окон плюс AI-окно, пять столов. Capture opt-in/default off, пауза private/lock. Billing/18 столов не реализованы; цены не менять. Mouse ID необязателен, ID1 не регистрировать автоматически; пароль Mouse ID не хранить, vault сайтов локальный. Mac ad-hoc без DeveloperID/notarization/TouchID entitlement; защиту ОС/sandbox не отключать.

Sync ≤2MiB: сетки/столы/обычные URL/закладки/тема/настройки; без файлов/captures/history/downloads/cookies/паролей/auth callbacks. Credentials до окна, отдельные account profiles; logout — чистый гость. Живые формы сохранять, remote state применять явно/при перезапуске.

[Android57](docs/desktop/2026-12-03-mouse657-android-layout.md): опубликован, source/native/signed55→57 PASS; исходный publisher FAIL сохранён, reconciliation/website PASS. [Public proof](docs/desktop/evidence/mouse657-android-public-downloads.json). Mac56/Windows56, Linux42 и прежняя история — в [desktop/AGENTS.md](desktop/AGENTS.md)/Git; [iOS отдельно](docs/desktop/2026-12-01-mouse-port-ios-architecture.md).
