# Mouse — рабочая сводка

30.11.2026, KRAT. **Активное поручение: закончить правки Mouse ID/настроек/Флэша на Mac и Windows. Продолжение — общий6.0.47. Публично: Windows46, Mac45, Linux42.** Сводка ≤8000 UTF-8байт.

## Постоянные решения

- Код: `jeep-jim/OSMINOG`, выпуски: `jeep-jim/OSMINOG-Releases`. Публиковать после нативных проверок, сохранности профилей, Mouse ID/Flash и проверки публичных HTTPS-файлов.
- Установленное приложение — **Mouse**, домен `mouse.black`. Сохранять AppID, partitions, cookies, вкладки, столы, update paths и прежние пакеты. Mac сохраняет `Trader OS`; Windows — `Mouse Browser`, AppID `black.mouse.browser.windows`, внутренний `Mouse Browser.exe` и прежний feed. Маскот/очки/Dock без просьбы не менять.
- Tile Search, Agent Mouse/Local MCP/терминал/модельные подключения и Wallet/Web3 удалены. Сайты ИИ-панели остаются.
- АвтоЦену, её доступы, runtime и файлы не трогать. Инфраструктура только `osminog` и `/opt/osminog`; admin-исключение закрыто.
- [Desktop-правила](desktop/AGENTS.md). История — в Git, большие прежние журналы целиком не загружать.

## Опоры продукта и ограничения

Сетка до12 окон плюс AI-окно; пять рабочих столов; локальное автосохранение текста/скриншотов; управление фильтрами; Flash с прямой передачей бесплатно до100GB. Capture opt-in/default off, пауза private/lock. Оплата/entitlements и18 столов не реализованы. Клиент не назначает себе платный тариф. Сайт/цены этим поручением не менять.

Mouse ID необязателен: пароль, отдельный код восстановления, подписанный аккаунт/устройство, pinned issuer, OS-encrypted storage. ID1 зарезервирован; не регистрировать автоматически. Пароль не сохранять. Mac ad-hoc без DeveloperID/notarization и TouchID entitlement; Windows unsigned preview. Защиту ОС/sandbox не отключать.

Sync до2MiB: столы, сетки, обычные URL, закладки, тема и разрешённые настройки. Исключены файлы/captures/history/downloads/cookies/пароли/auth callbacks. Проверка credentials до окна; аккаунтам отдельные профили, logout открывает чистого гостя. Локальные данные сохраняются отдельно. Remote state применяется явно/при перезапуске с сохранением живых форм.

Flash: sandboxed native view, явное согласие/grants, encrypted signaling, STUN/directRTC, bounded streaming и resume, лимит100000000000B. Payload через сервер не идёт, TURN отсутствует; закрытый NAT может не соединиться. Приём требует hard links. Скрытие панели не равно выходу из сессии; private/account boundary сохраняют защиту. Контакты не дают автоматического согласия.

## Общий выпуск47 — подготовка

[Задача47](docs/desktop/2026-11-29-mouse647-native-input-completion.md). Владелец ожидал46 на обеих платформах. Windows46 опубликован; исправление встроенных fixtures требует нового пакета и общего source. Для завершения поручения выбран47, о решении сообщено владельцу. Старый Windows46 не переписывать.

- Все UX-правки46 сохраняются: Copy/TXT и pending recovery после скрытия, глазики паролей, профиль; outside click и полный settings-only blur. Flash: сохранение скрытой сессии, файлы/папки, Downloads, зелёный результат/bounce, close-session, история и контакты.
- Fixtures: ACK Select All/Backspace перед insertText; bounded trusted down/up до disposal. Сроки/предикаты прежние, failure ledger сохраняется. Focused24/24 PASS — не native acceptance и не доказательство причин старых отказов.
- Кандидат47 в работе; полная приёмка/публикация ещё не выполнены. Same-source pair rule сохраняется; скрытые ASAR/memory overrides запрещены.
- Нужны свежие same-head Mac/Windows/Flash, modern Windows того же EXE, RTC, full-scope Mac Keychain и оба publisher. Mac45→47; Windows46→47 плюс45→47; retained29→47. Реальные четыре кнопки updater, distinct processes и сохранность профиля обязательны.
- Mac CI — macos-26 с actual OS/build/image receipt, прежними native/performance gates. Успех26 не доказывает исправление задержек15. Финал: assets/feeds, штатные updater downloads и public DMG/EXE size/SHA проверка.

## Выпуск46 и сохранённые отказы

[Итог46](docs/desktop/2026-11-29-mouse646-macos-windows-release.md), [machine46](docs/desktop/evidence/mouse646-public-release.json), [требования](docs/desktop/2026-11-29-mouse646-account-flash-polish.md).

Source46 `3b6971d74985c83369549c075ff7d1d8f0c7d432`, [PR232](https://github.com/jeep-jim/OSMINOG/pull/232), merge `e8f14d2`. Source Mac/Windows/Flash прошли; Windows [publisher46270981247](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46270981247) SUCCESS. EXE/feed и полный GitHub/website download PASS: [Windows46 predecessor](docs/desktop/evidence/mouse646-windows-public-release.json).

Mac46 не опубликован. [Mac15 run46270981212](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46270981212): a1/3 Nora timeout, a2/4 median20 выше допуска. [Mac26 run46279321764](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46279321764): a1 pointerup не наблюдён, a2 account stage1 field timeout. Все шесть FAIL сохранены; [прежний checkpoint](docs/desktop/evidence/mouse646-publication-progress.json) оставлен без изменений. Причины задержек/порядок потерянных событий не установлены; fixture fixes их не доказывают. Слепые повторы46 прекращены.

Предыдущая пара45: [полный отчёт](docs/desktop/2026-11-29-mouse645-macos-windows-release.md). Владелец сообщил о передаче Windows→Mac на45; физические устройства нами не проверены.
