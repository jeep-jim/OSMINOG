# Mouse — рабочая сводка

03.12.2026 KRAT. **Новое решение владельца: удалить телефон→ПК из Порта; оставить ТВ, пульт и отправку ссылок.** Работа59: Android/Mac6.0.59 и Mouse TV1.0.1; телевизор воспроизводит сам при погашенном телефоне. USB/ADB/Accessibility/MediaProjection и всплывающее подключение к Mac отменены. [Текущее задание59](docs/desktop/2026-12-03-mouse59-tv-only-port.md). Windows/Linux/iOS не менять.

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

В58 телефонный Порт не прошёл проверку владельца: обнаружение/трансляция не дали нужного управления. В59 этот путь удаляется вместе со службами, разрешениями, IPC и ADB/scrcpy. Не восстанавливать ради исторических тестов. Пакеты58/их FAIL и доказательства неизменны.

Flash: явные grants, encrypted signaling, STUN/directRTC без TURN/file relay, streaming/resume, лимит100000000000B; приём требует hard links. Некоторые NAT/firewall не соединятся. В58 bounded polling/codec/stage timings при прежних wire/window4/fsync/hash/resume. Ускорение пользовательского3МБ файла не измерено; WAN-гарантии нет. Скрытие панели не завершает сессию; private/account guard сохраняется.

## Mouse TV

[Android TV1](docs/desktop/2026-12-03-mouse-tv.md): `black.mouse.tv`1.0.0, Android8+, source7b6d5cb4, native/signed5/5, release/feed/site PASS. Publisher upload FAIL сохранён; read-only reconciliation SUCCESS.

[VIDAA](docs/desktop/2026-12-03-mouse-tv-vidaa.md): Hisense55E7NQ — U7. Выбор платформы и `/tv/vidaa/` реализованы; Store/SDK и PWA ещё не приняты. Физический ТВ/аэропульт не проверены; fullAcceptance=false.

## Текущая работа59 и следующие задачи

- [TV-only Порт](docs/desktop/2026-12-03-mouse59-tv-only-port.md): native Mouse TV получает HTTP(S) ссылку и команды своего пульта; encrypted QR pair/local approval. Получение команды, открытие страницы и воспроизведение — разные состояния. Телефон при блокировке отключает только пульт.
- Встроенный DLNA-приёмник показывать только после проверки реальных возможностей; прямое видео не равно произвольной странице. Поддержку физического Hisense/VIDAA не объявлять по эмулятору.
- [Запрос подключения телефона к Mac](docs/desktop/2026-12-03-mouse-port-phone-initiated-connection.md) **CANCELLED** новым решением. [Старый TV backlog](docs/desktop/2026-12-03-mouse-port-tv-remote.md) включён в59.
- [Подсказки поиска](docs/desktop/2026-12-03-mouse-android-search-suggestions.md) остаются после Порта; новые макеты отложены.

## Общие опоры и история

До12 окон плюс AI-окно, пять столов. Capture opt-in/default off, пауза private/lock. Billing/18 столов не реализованы; цены не менять. Mouse ID необязателен, ID1 не регистрировать автоматически; пароль Mouse ID не хранить, vault сайтов локальный. Mac ad-hoc без DeveloperID/notarization/TouchID entitlement; защиту ОС/sandbox не отключать.

Sync ≤2MiB: сетки/столы/обычные URL/закладки/тема/настройки; без файлов/captures/history/downloads/cookies/паролей/auth callbacks. Credentials до окна, отдельные account profiles; logout — чистый гость. Живые формы сохранять, remote state применять явно/при перезапуске.

[Android57](docs/desktop/2026-12-03-mouse657-android-layout.md): опубликован, source/native/signed55→57 PASS; исходный publisher FAIL сохранён, reconciliation/website PASS. [Public proof](docs/desktop/evidence/mouse657-android-public-downloads.json). Windows56, Linux42 и прежняя история — в [desktop/AGENTS.md](desktop/AGENTS.md)/Git; [iOS отдельно](docs/desktop/2026-12-01-mouse-port-ios-architecture.md).

Контроль сайта 03.12 19:15 KRAT: Mac58/Windows56/Linux42 PASS на 18:50; прямой DNS недоступен. [Журнал](docs/website/2026-11-22-mouse-black-launch.md).
