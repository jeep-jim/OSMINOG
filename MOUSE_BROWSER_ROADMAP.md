# Mouse — рабочая сводка

29.11.2026, KRAT (UTC+7). **Активное поручение: исправить UX аккаунта/настроек/Flash и выпустить 6.0.46 для macOS arm64 и Windows x64.** Владелец явно разрешил обе сборки и публикацию. **Публичный выпуск пока6.0.45; Linux остаётся6.0.42.** Сводка ≤8000 UTF-8байт.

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

## Выпуск46 — текущее состояние

[Задание, реализация и проверка46](docs/desktop/2026-11-29-mouse646-account-flash-polish.md). Начальная main `ecf72652eb67718033dcb4d4588ad1bf1b6892cf`, рабочая ветка `mouse/646-account-flash-polish`.

Владелец сообщил об успешной реальной передаче Windows→Mac на45. Это пользовательское подтверждение, не собственная проверка его физических устройств. Вход после выхода удалось восстановить; новый выпуск устраняет неудобства сохранения кода и панелей.

- Аккаунт: Copy/«Скопировано», TXT в Downloads, pending recovery после hide/reopen; отдельный ACK. Глазики паролей. Аватар над именем, редактор имени/фото в main MouseID, слева summary.
- Настройки: outside click закрывает, backdrop всего окна включая tabs/tray; Flash/library не затемняются. Нативный outside press поглощается до страницы.
- Flash: hide сохраняет файл/форму/сессию; отдельные файлы/папки, defaultDownloads, зелёный прогресс/успех, общая полка и bounce, явный close-session, удаление записей без удаления файлов, проверенные контакты после обмена.
- [PR232](https://github.com/jeep-jim/OSMINOG/pull/232): реализация готова; полная нативная приёмка ещё не завершена. На73166b0 Mac UI и Windows UI/account/sync/modern/RTC прошли. Mac RTC выявил раннее чтение журнала; ожидание native pause исправлено без изменения bytes/SHA. Retained native click731 прошёл; performance fixture исправлен на опубликованный45 вместо44/42.
- Publisher646 подготовлен в PR108/109, main89dd7e2; оба pins unready, публикация не активирована. Следующий шаг: полный PASS одного нового source на Mac/Windows/RTC, затем точные pins, install/upgrade45→46, assets/feeds и публичные файлы.

## Уже выпущенный45

[Полный отчёт45](docs/desktop/2026-11-29-mouse645-macos-windows-release.md), [машинные результаты](docs/desktop/evidence/mouse645-public-release.json), [публичные файлы](docs/desktop/evidence/mouse645-public-downloads.json).

Source `457566a0c8776f9f8d745d6321fc8add4004a5a5`, merge `4546fcc947d303659b853a932f53a4b091560238`. [Mac source](https://github.com/jeep-jim/OSMINOG/actions/runs/46223264725) PASS; [Windows source](https://github.com/jeep-jim/OSMINOG/actions/runs/46223264767) primary/modern PASS; [Flash](https://github.com/jeep-jim/OSMINOG/actions/runs/46223260523)6 jobs PASS.

Publisher merge `a502bc997045a0806fef986f8cfa48a5a0b3c334`. [Mac publish](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46227679217), [Windows publish](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46227678109) SUCCESS. Public gate29.11 в12:49:51KRAT: DMG/EXE size/SHA256, HEAD/GET200, Range206, feeds/catalog/pages matchMac45/Win45/Linux42. Предыдущие пакеты неизменны;46 ещё не объявлен опубликованным.
