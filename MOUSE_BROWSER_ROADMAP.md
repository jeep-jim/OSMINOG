# Mouse — рабочая сводка

## Активно: Mac93 — вернуть управление ChatGPT из 87

14.12.2026 KRAT. Решение владельца: вернуть рабочий путь ChatGPT → Mouse из 6.0.87; убрать независимые подключения других ИИ и экспериментальную оркестрацию. ChatGPT управляет разрешёнными окнами из окна13. Другие ИИ остаются обычными сайтами. [Код, проверки и выпуск93](docs/desktop/2026-12-14-mouse93-chatgpt-restore.md).

Эталон87 `e8a42bdb0d55753b353fbe7a0da48e41adc98f5a`; база93 `a3f19d60aba187c3d68afbfffe6e9e991131d88b`, ветка `mouse/chatgpt93-restore`. Сняты API/Web/draft-пути контроллеров; сохранены scope, pairing/binding, согласие на управление, private/lock guards. Control91, профили/vault, снимки92 и локальный голос сохранены.

Параллельный чат опубликовал92 без этого восстановления: source `b4baa1637c06eee0fc47db5c9b9577e27e0de3cd`, publisher `ae4ee86f80585cfcaa4fbb35cec4c36c99325b09`/run49262097815. Immutable92 не переписывать. Восстановление получает93 и настоящий переход92→93, включая signed-in/vault;91/90 проверки сохраняются. Source39a07603/run49266599114: установленный ChatGPT pairing/control/Stop PASS; whole run FAIL — native wheel whitelist не включал93. Исправляются оба точных native списка; guards сохраняются. Следующая проверка и публикация ещё не завершены. [История неуспешных проверок92](docs/desktop/2026-12-14-mouse92-chatgpt-restore.md); личные чаты и ChatGPT Voice отдельно.

## Опубликованные выпуски

**Mac92 появился в канале 14.12 в17:26 KRAT:** sourceb4baa/run49256997237; publisherae4ee86/run49262097815. Шапка/Control/снимки; восстановление ChatGPT-only в нём отсутствует. Проверка сайта его publisher ещё идёт. Предыдущая полная запись91 сохранена ниже.

**14.12. [Mac91](docs/desktop/2026-12-14-mouse91-control.md) опубликован на сайте и через «Обновить».** Control ID1 в основном приложении: прежние пароль/ключ, личный ID2 сохраняется, fullscreen не закрывает панель. Гостевой просмотр по ID с запретом записи и отзывом. В Оркестрации13 убрана форма собеседника; голос открывает ChatGPT и копирует/подставляет код до подключения.

Source `1a23ba367a62e8ce5e03a1b6e80b10335a3606ab` / run `49221671329/1` **SUCCESS**.
Publisher `850aaeb0d1f3df9b4c75df92f2e9c7a453072b19` / run `49224562513/1` **SUCCESS**, 5/5 jobs; сайт/каталог/файлы проверены. [Аудит 13:26](docs/website/2026-11-22-mouse-black-launch.md). Сервер Control91 run `49212126274` **SUCCESS**, verifier сохранён.
Native 90→91, профиль/vault, fullscreen, графики и guest/revoke PASS. Native refresh не наблюдался; отдельные server-тесты PASS. Микрофон + ChatGPT и графики рабочего ID1 требуют проверки.
**Windows90 сохранён.** Его source/publisher и 89→90 — в [выпуске90](docs/desktop/2026-12-14-mouse90-window13.md). Другие каналы и старые пакеты сохранены.

## Другие платформы и поручения

Windows90 остаётся опубликованным: [выпуск90](docs/desktop/2026-12-14-mouse90-window13.md). Android68 TEST: [проверки](docs/desktop/evidence/mouse668-test-update-publication.json), source457342092a8aedd74d0f924004e9976ca800dcc2/run48719596818; физический телефон не проверен. Linux42 и TV1.0.1 сохранять. Текущий выпуск93 — только Mac.

Сохранены задачи [Control/страны/поиск/экономика](docs/desktop/2026-12-04-mouse-control-countries-search.md), [интерфейс и данные65](docs/desktop/2026-12-08-mouse665-session-vault-fullscreen.md), [голос и72 языка](docs/desktop/voice-ru/README.md), [перевод](docs/desktop/2026-12-12-google-page-translation.md). История: [87](docs/desktop/2026-12-13-mouse87.md), [86](docs/desktop/2026-12-13-mouse86.md), [88](docs/desktop/2026-12-13-mouse88.md), [89](docs/desktop/2026-12-13-mouse89.md). Старые проверки не заменяют приёмку93.

## Постоянные правила

Код/CI `jeep-jim/OSMINOG`; каналы `jeep-jim/OSMINOG-Releases`; сайт `mouse.black`. АвтоЦена/доступы/runtime/файлы запрещены. Свои `osminog`, `/opt/osminog`; без root/sudo/старых исключений. [Правила](desktop/AGENTS.md); новое поручение важнее истории.

Бренд Mouse; Дом → комнаты → окна. Сохранять custom names/IDs, профили, partitions/cookies, signers/packages/AppIDs/update paths. Тех. Mac `Trader OS`/Windows `Mouse Browser` не переименовывать. Agent/Local MCP/терминал/модели/TileSearch/Wallet/Web3 удалены; сайты ИИ остаются. Маскот/очки/Dock без поручения не менять.

Flash: encrypted signaling/STUN/direct RTC без TURN/file relay; 100000000000B/передача, не облачная квота. NAT/firewall не универсальны; скорость по замерам. Mouse ID необязателен; пароль аккаунта не сохранять; vault локальный. Sync≤2MiB: layout/комнаты/обычные URL/закладки/вид, без файлов/captures/history/downloads/cookies/паролей/auth callbacks. Раздельные профили; logout — чистый гость; формы сохранять. Capture opt-in/default off, private/lock guards.

Mac ad-hoc без Developer ID/notarization/Touch ID entitlement. Защита ОС/sandbox обязательна. VIDAA-сайт/Store/CSP не возвращать. TV APK Android/Google TV; DLNA поддерживаемые прямые media URL. Физические устройства принимаются отдельно. История/FAILURE в Git/задачах.
