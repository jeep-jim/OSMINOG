# Mouse — рабочая сводка

29.11.2026, KRAT (UTC+7). **6.0.45 опубликована для macOS arm64 и Windows x64; разрешение владельца на публикацию дано 28.11 в 22:56 KRAT.** Требование владельца — одинаковые функции обеих платформ. Публично Mac/Windows 6.0.45, Linux остаётся 6.0.42. Сводка ≤8000 UTF-8 байт.

## Постоянные решения

- Код: `jeep-jim/OSMINOG`, выпуски: `jeep-jim/OSMINOG-Releases`. Выпуск только после нативных проверок, сохранности профилей, Mouse ID/Flash и рабочих HTTPS-маршрутов.
- Установленное приложение — **Mouse**, домен `mouse.black`. Сохранять App ID, Chromium partitions, cookies, вкладки, столы, update paths и прежние пакеты. Mac сохраняет `Trader OS`; Windows — `Mouse Browser`, AppID `black.mouse.browser.windows`, внутренний `Mouse Browser.exe` и прежний feed. Маскот, очки и Dock без просьбы не менять.
- Tile Search, Agent Mouse/Local MCP/терминал/модельные подключения и Wallet/Web3 удалены; старые тесты их не возвращают. Сайты ИИ-панели остаются.
- АвтоЦену, её доступы, runtime и файлы не трогать. Инфраструктура — `osminog` и `/opt/osminog` с лимитами; admin-исключение закрыто.
- [Desktop-правила](desktop/AGENTS.md); большие прежние журналы целиком не загружать, история — в Git.

## Пять опор владельца

1. Сетка до 12 окон плюс отдельное AI-окно — бесплатно.
2. Пять рабочих столов бесплатно, 18 в платном тарифе.
3. Автосохранение скриншотов и текста — бесплатно.
4. Пользовательское управление сетевыми фильтрами — бесплатно.
5. Flash: приватная разовая прямая передача; бесплатно до 100 GB, платно без продуктового предела.

В 45 лимит **100000000000 B на передачу**; resume не удваивает manifest. Оплата/entitlements и 18 столов пока не реализованы; клиент сам себе платный тариф не назначает. Capture opt-in/default off, пауза private/lock. Сайт/цены сейчас не переписывать.

## Поведение 45

[Код, сервер, ограничения и проверка](docs/desktop/2026-11-28-mouse645-identity-sync-flash.md). Старый прототип/PR 227 — [история](docs/desktop/2026-11-28-mouse-flash-architecture.md).

Mouse ID необязателен: пароль, код восстановления, подписанная привязка аккаунта/устройства, pinned issuer и защищённое OS storage. ID 1 зарезервирован владельцу, регистрация ещё не выполнена. Пароли native storage не сохраняет. В ad-hoc Mac Touch ID недоступен без entitlement; fake prompt/fallback запрещены. Почтового восстановления пока нет.

Переносятся столы, сетки, обычные URL, закладки, тема и разрешённые настройки; максимум 2 MiB. Файлы, captures, history/downloads, cookies, пароли сайтов и auth callbacks не переносятся. Проверка credentials выполняется до окна; аккаунтам — отдельные профили, каждый logout открывает чистого гостя. Прежние локальные данные сохраняются отдельно. Revision каждые 30 s, полный state при изменении; offline/conflict merge. Remote state применяется явно или при перезапуске, сохраняя живые формы.

Flash — молния у боковых панелей, sandboxed native view, согласие/grants, encrypted signaling, STUN/direct RTC, bounded streaming и resume. Payload через сервер не идёт. Без TURN закрытый NAT может не соединиться. Приём требует hard links; неподдерживаемый диск отклоняется до payload. Первый тест — на внутренних дисках.

Кнопка версии снизу появляется при обновлении/загрузке. Версия и проверка — внизу настроек; внутренние identifiers сохраняются.

## Доказательства и текущая работа

- [PR230](https://github.com/jeep-jim/OSMINOG/pull/230): source `457566a0c8776f9f8d745d6321fc8add4004a5a5`, merge `4546fcc947d303659b853a932f53a4b091560238`. [Mac](https://github.com/jeep-jim/OSMINOG/actions/runs/46223264725) PASS, 10 независимых проверок; [Windows](https://github.com/jeep-jim/OSMINOG/actions/runs/46223264767) primary/modern PASS, по 14.
- Publisher `a502bc997045a0806fef986f8cfa48a5a0b3c334`: [Mac](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46227679217) и [Windows](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46227678109) PASS, включая свежую установку, прежний updater и публичные каналы.
- Опубликованы [Mac 45](https://github.com/jeep-jim/OSMINOG-Releases/releases/tag/quadro-macos-v6.0.45-arm64) и [Windows 45](https://github.com/jeep-jim/OSMINOG-Releases/releases/tag/mouse-windows-v6.0.45-x64). [Общий proof](docs/desktop/evidence/mouse645-public-release.json): полные DMG 132875239 B / EXE 114874372 B, SHA256, HEAD/GET/Range, feeds/assets, 3 страницы и стабильность каталога PASS. Linux 42 metadata неизменны; пакет Linux не скачивался.
- [Flash](https://github.com/jeep-jim/OSMINOG/actions/runs/46223260523): все 6 jobs PASS, RTC Mac/Windows; fixture 50,331,884 B. Свежие HTTPS/pinned issuer/STUN приняты при публикации. Физические устройства владельца, WAN/TB и Touch ID не подтверждены.
- DPAPI continuity, no-replace и ACL restoration проверены. PrintWindow(2) только при all-zero RGB; crop и независимые desktop/pixel/owner/time gates сохранены. Причина чёрного GetDC не установлена. Первые FAIL сохранены; Linux не активировать.

## Подпись и сайт

История: [Mac 44](https://github.com/jeep-jim/OSMINOG-Releases/releases/tag/quadro-macos-v6.0.44-arm64), [receipt](docs/desktop/evidence/mouse644-public-macos.json). Mac 45 — ad-hoc без Developer ID/notarization; защиту ОС/sandbox не отключать. Windows остаётся unsigned preview.

[mouse.black](https://mouse.black/) обновляет каталоги/пакеты независимо, проверяет asset/SHA256 и immutable paths. [Инфраструктура сайта](docs/website/2026-11-22-mouse-black-launch.md). Проверены каналы Mac 45 / Windows 45 / Linux 42; Linux не обновлялся.
