# Mouse — рабочая сводка

29.11.2026, KRAT (UTC+7). **Поручение владельца: закончить и опубликовать 6.0.45 для macOS arm64 и Windows x64 с одинаковыми функциями; разрешение на публикацию дано 28.11 в 22:56 KRAT.** Linux остаётся 6.0.42. Публично пока Mac 6.0.44 / Windows и Linux 6.0.42. Сводка ≤8000 UTF-8 байт.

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

- [PR 230](https://github.com/jeep-jim/OSMINOG/pull/230), `13b6b5be529d21f86cd557e4d83051e1bcb3df7b`: [Windows](https://github.com/jeep-jim/OSMINOG/actions/runs/46214869420) installed/629/642/UI645 PASS; [Mac](https://github.com/jeep-jim/OSMINOG/actions/runs/46214869430) —1 TTL fixture FAIL. Пара не принята, выпуск не опубликован.
- [Ранний Windows13b](https://github.com/jeep-jim/OSMINOG/actions/runs/46214865478/job/141196538625): UI645/sync644 PASS;643 glyph readback, ACL restore и account fs.link EBUSY FAIL. Следующий кандидат: WindowDC reference, raw DACL restore, общий DPAPI key с guard/no-replace и разрешённым share-write, единый timestamp fixture. Нужны новые native runs; installer/modern gates сохранены.
- Локально:2105 tests,2092 pass,0 fail,13 skips. Требовать original outcomes и Require.
- Физические устройства владельца, WAN/TB и Touch ID не подтверждены.
- [Собственный deploy](https://github.com/jeep-jim/OSMINOG/actions/runs/46129279736): osminog, identity 256 MiB/25% CPU, broker 128 MiB/15%, STUN 96 MiB/10%; ключи/SQLite вне Git.
- **HTTPS подключён.** [Проверка 46214865478](https://github.com/jeep-jim/OSMINOG/actions/runs/46214865478/job/141196538913) 29.11 в 09:14:42 KRAT: `ready=true`, pinned issuer и UDP STUN. Аккаунты/комнаты/файлы не создавались. [Применение HTTPS и закрытие admin-доступа](docs/desktop/2026-11-28-mouse645-https-activation.md). Повторное административное подключение не нужно; fresh probe обязателен при выпуске.
- Неактивный [publisher PR 107](https://github.com/jeep-jim/OSMINOG-Releases/pull/107): готовится актуальный exact-source snapshot и Windows-проверка с сохранением независимых старых gates; Linux не активировать.

## Принятый Mac 44 и сайт

[Релиз 6.0.44](https://github.com/jeep-jim/OSMINOG-Releases/releases/tag/quadro-macos-v6.0.44-arm64), [receipt](docs/desktop/evidence/mouse644-public-macos.json). Ad-hoc без Developer ID/notarization; защиту ОС/sandbox не отключать. Windows остаётся unsigned preview.

[mouse.black](https://mouse.black/) обновляет каталоги/пакеты независимо, проверяет asset/SHA256 и immutable paths. [Инфраструктура сайта](docs/website/2026-11-22-mouse-black-launch.md). До успешного выпуска каналы Mac44 / Win42 / Linux42 сохраняются.
