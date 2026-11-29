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

- [PR230](https://github.com/jeep-jim/OSMINOG/pull/230), `31a8c513a32682460b6f5ee5936c0eb3ad65559e`: [Mac attempt2](https://github.com/jeep-jim/OSMINOG/actions/runs/46217576784) полный installed/update/profile PASS и10 readers PASS; [Windows attempt2](https://github.com/jeep-jim/OSMINOG/actions/runs/46217576929) primary NSIS/update/profile629/642 PASS и14 readers PASS. Первые FAIL сохранены.
- Windows2025: retained install/update и UI645 PASS;643 получил чёрный GetDC reference при нормальном desktop, совпавших HWND/PID/geometry. Backend-причина не доказана. Правка: PrintWindow(flags2) только после all-zero RGB; полный framebuffer, точный client crop. Desktop/pixel/owner/time gates сохранены. Нужен новый source/publisher PASS;45 ещё не опубликован.
- Исправлены DPAPI continuity, descriptor guard/no-replace и non-AI DACL restoration. [Ранний Windows](https://github.com/jeep-jim/OSMINOG/actions/runs/46217574021/job/141205028696): ACL18/18 и645/643/644/account PASS. Требовать original outcomes/Require.
- [RTC Mac/Windows и HTTPS/STUN](https://github.com/jeep-jim/OSMINOG/actions/runs/46217574021) PASS на31a; fixture50,331,884 B. Физические устройства владельца, WAN/TB и Touch ID не подтверждены.
- [HTTPS подключён, admin-доступ закрыт](docs/desktop/2026-11-28-mouse645-https-activation.md). Fresh read-only probe обязателен при публикации. АвтоЦену не использовать.
- Неактивный [publisher PR107](https://github.com/jeep-jim/OSMINOG-Releases/pull/107), `7e2174f40aadbe1a11a67dd7af593e6c05892f05`:4 CI PASS. Windows predecessor42: реальный upgrade принят, pixel/geometry gates сохранены. Оба ready=false. Принять exact source/пакеты, затем парная активация; Linux не активировать.

## Принятый Mac 44 и сайт

[Релиз 6.0.44](https://github.com/jeep-jim/OSMINOG-Releases/releases/tag/quadro-macos-v6.0.44-arm64), [receipt](docs/desktop/evidence/mouse644-public-macos.json). Ad-hoc без Developer ID/notarization; защиту ОС/sandbox не отключать. Windows остаётся unsigned preview.

[mouse.black](https://mouse.black/) обновляет каталоги/пакеты независимо, проверяет asset/SHA256 и immutable paths. [Инфраструктура сайта](docs/website/2026-11-22-mouse-black-launch.md). До успешного выпуска каналы Mac44 / Win42 / Linux42 сохраняются.
