# Mouse — рабочая сводка

29.11.2026, KRAT (UTC+7). **Поручение владельца: закончить и опубликовать 6.0.45 для macOS arm64 и Windows x64 с одинаковыми функциями; разрешение на публикацию дано 28.11 в 22:56 KRAT.** Linux остаётся 6.0.42. **PUBLIC VERIFIED: Mac/Windows 6.0.45, Linux 6.0.42; проверка сайта 29.11 в 12:49:51 KRAT.** Сводка ≤8000 UTF-8 байт.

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

[Полный отчёт выпуска](docs/desktop/2026-11-29-mouse645-macos-windows-release.md), [машиночитаемые результаты](docs/desktop/evidence/mouse645-public-release.json).

- [PR230](https://github.com/jeep-jim/OSMINOG/pull/230): source `457566a0c8776f9f8d745d6321fc8add4004a5a5`, merge `4546fcc947d303659b853a932f53a4b091560238`; проверенное дерево совпало. [Mac](https://github.com/jeep-jim/OSMINOG/actions/runs/46223264725) PASS, 10 независимых проверок; [Windows](https://github.com/jeep-jim/OSMINOG/actions/runs/46223264767) primary и modern PASS, по14 проверок того же EXE.
- Windows: DPAPI continuity, no-replace, ACL restoration и независимые проверки изображения приняты; прежние обязательные gates сохранены.
- [Flash, UI и HTTPS/STUN](https://github.com/jeep-jim/OSMINOG/actions/runs/46223260523): все6 jobs PASS; RTC Mac/Windows приняты. Fixture50331884 B. Физические устройства владельца, WAN/TB и Touch ID не подтверждены.
- [Publisher PR107](https://github.com/jeep-jim/OSMINOG-Releases/pull/107) объединён как `a502bc997045a0806fef986f8cfa48a5a0b3c334`; [Mac publish](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46227679217) и [Windows publish](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46227678109) SUCCESS: установка, профили, assets, feed и анонимная загрузка приняты.
- [HTTPS подключён, admin-доступ закрыт](docs/desktop/2026-11-28-mouse645-https-activation.md). Каждый publisher повторяет fresh read-only probe перед выпуском и обновлением feed. АвтоЦену не использовать.

## Опубликованный 45 и сайт

[Mac45](https://github.com/jeep-jim/OSMINOG-Releases/releases/tag/quadro-macos-v6.0.45-arm64), [Windows45](https://github.com/jeep-jim/OSMINOG-Releases/releases/tag/mouse-windows-v6.0.45-x64). Mac ad-hoc без Developer ID/notarization; Windows unsigned preview. Защиту ОС/sandbox не отключать.

[mouse.black](https://mouse.black/): Mac45/Windows45/Linux42. [Public gate](docs/desktop/evidence/mouse645-public-downloads.json) 12:49:51: DMG/EXE size/SHA256, HEAD/GET200, Range206, no redirect; feeds/catalog/pages match. [Контроль 13:48](docs/website/2026-11-22-mouse-black-launch.md): feeds/assets совпали, прямой GET curl 6. Выпуск45 завершён; ID1/физическая приёмка отдельно. Контроль постоянный.
