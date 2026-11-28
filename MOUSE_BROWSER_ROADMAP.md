# Mouse — рабочая сводка

28.11.2026, KRAT (UTC+7). **Mac 6.0.45 принят для теста владельцем: Mouse ID, Flash и перенос настроек.** [PR 228](https://github.com/jeep-jim/OSMINOG/pull/228) merged. Публично Mac 6.0.44 / Windows и Linux 6.0.42. Публичные каналы 45 ещё не изменены; готовность Windows проверяется отдельно. Сводка ≤8000 UTF-8 байт.

## Постоянные решения

- Код: `jeep-jim/OSMINOG`, выпуски: `jeep-jim/OSMINOG-Releases`. Новая команда владельца 28.11: довести 6.0.45 до совпадения функций macOS arm64 и Windows x64; Linux оставить 6.0.42. Выпуск только после Windows NSIS, сохранности профилей, Mouse ID/Flash и рабочих HTTPS маршрутов.
- Имя установленного приложения — **Mouse**. Сохранять App ID, исходный профиль `Trader OS`, update paths и прежние пакеты. Маскот, очки и Dock без просьбы не менять.
- Tile Search, Agent Mouse/Local MCP/терминал/модельные подключения и Wallet/Web3 удалены. Старые ТЗ их не возвращают; сайты ИИ-панели остаются.
- [Desktop-правила](desktop/AGENTS.md). Большие прежние журналы целиком не загружать. История — в Git; [архив корневых правил](docs/context/2026-11-28-root-instructions-history.md).

## Пять опор владельца

1. Сетка до 12 окон плюс отдельное AI-окно — бесплатно.
2. Пять рабочих столов бесплатно, 18 в платном тарифе.
3. Автосохранение скриншотов и текста — бесплатно.
4. Пользовательское управление сетевыми фильтрами — бесплатно.
5. Flash: приватная разовая прямая передача; бесплатно до 100 GB, платно без продуктового предела.

В 45 лимит **100000000000 B на одну передачу**. Повторные чанки/resume не удваивают размер manifest. Оплата/entitlements и 18 столов пока не реализованы; клиент сам себе платный тариф не назначает. Capture opt-in/default off, пауза private/lock. Сайт/цены сейчас не переписывать.

## Текущий релиз 45

[Код, сервер, ограничения и проверка](docs/desktop/2026-11-28-mouse645-identity-sync-flash.md). Старый прототип/PR 227 — только [историческое доказательство](docs/desktop/2026-11-28-mouse-flash-architecture.md).

Mouse ID необязателен. Пароль + код восстановления; ID 1 зарезервирован владельцу, ещё не зарегистрирован. Подписанная привязка аккаунта/устройства, pinned issuer, OS storage. В ad-hoc сборке Touch ID недоступен без entitlement; не имитировать его обычным диалогом. Почтового восстановления пока нет.

Переносятся столы, сетки, обычные URL, закладки, тема и разрешённые настройки; максимум 2 MiB. Не переносить файлы, снимки, захваченный текст, downloads/history, cookies и пароли сайтов. Аккаунтам — отдельные профили и проверка credentials до окна. Logout открывает чистого гостя; прежние локальные данные остаются отдельно. Revision каждые 30 s; полный state при изменении. Offline/conflict merge; remote state применяется явно или при перезапуске, сохраняя живые формы.

Flash — молния у боковых панелей; sandboxed native view. Согласие получателя, STUN/direct RTC, encrypted signaling, bounded streaming и resume. Файлы через сервер не идут. Без TURN закрытый NAT может не соединиться. Приём требует hard links; exFAT отклоняется до передачи. Первый тест — на внутренних дисках.

Постоянная кнопка версии снизу убрана; появляется при доступном обновлении/его загрузке. Версия и проверка обновления остаются внизу настроек. Локализованное имя **Mouse**, внутренние bundle/executable/update identifiers совместимы с 44.

## Доказательства и блокер

- [Windows parity PR 230](https://github.com/jeep-jim/OSMINOG/pull/230): код Mouse ID, sync, Flash включён на Windows; версия NSIS 6.0.45 и нативные CI gates обеих платформ. **Это кандидат, не публикация**, результаты CI/установки ещё не подтверждены. Windows сохраняет свой профиль, AppID, update feed и внутреннее имя exe.


- Source `714a7a7054b3872119e71663b7a5f270c889e178`, merge `4a19d8a0dd2004175ab75660cc6fe9e007969765`: [полный Mac 46153831409](https://github.com/jeep-jim/OSMINOG/actions/runs/46153831409) и [RTC/UI 46153826427](https://github.com/jeep-jim/OSMINOG/actions/runs/46153826427) SUCCESS, attempt 1. Независимые readers 17/17 PASS; package/source/ZIP SHA проверены. DMG 132868896 B, SHA `8d8eb3b1020b849826798753414c630a292931ddc8310f3221001141ba0434da`. Прежние бюджеты сохранены; 122 адресных теста PASS.
- Серверы source `f4fdf335e58d8ce7d33fa523f76d8d4c301a8c2c`: [deploy 46129279736](https://github.com/jeep-jim/OSMINOG/actions/runs/46129279736) SUCCESS. Отдельный osminog, `/opt/osminog/mouse-services`, systemd user limits: identity 256 MiB/25%, broker 128 MiB/15%, STUN 96 MiB/10%. Приватные ключи/SQLite вне Git; сайт 200, публичный UDP STUN PASS.
- HTTPS `/v1/accounts/` и `/v1/rooms` ещё не подключены: Mouse vhost root-owned, osminog не может его менять. Скрипт одной административной операции подготовлен; автоматический deploy его не запускает. АвтоЦена/её ключи/root-исключения не использовать.
- Account на `714a7a7`: 14 процессов A/B/guest/second-device PASS, 62 file bindings. Текущий performance PASS с прежними бюджетами. Физические два Mac, WAN/TB и Touch ID не подтверждены.

## Принятый Mac 44 и сайт

[Релиз 6.0.44](https://github.com/jeep-jim/OSMINOG-Releases/releases/tag/quadro-macos-v6.0.44-arm64), [receipt](docs/desktop/evidence/mouse644-public-macos.json). Ad-hoc без Developer ID/notarization; защиту ОС/sandbox не отключать. Имя Mouse в 56 локалях.

[mouse.black](https://mouse.black/) обновляет каталоги/пакеты платформ независимо, проверяет asset/SHA256 и immutable update paths. [Инфраструктура сайта](docs/website/2026-11-22-mouse-black-launch.md). Каналы Windows/Linux 642 сохраняются.
