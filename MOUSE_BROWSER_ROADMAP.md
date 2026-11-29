# Mouse — рабочая сводка

29.11.2026. **Выпуск46: Windows опубликован, mirror PASS; Mac публично45, Linux42. Mac arm64/Windows x64 и публикация разрешены.** Сводка ≤8000 UTF-8байт.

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

[Задание46](docs/desktop/2026-11-29-mouse646-account-flash-polish.md), [машинный прогресс](docs/desktop/evidence/mouse646-publication-progress.json).

Владелец сообщил о передаче Windows→Mac на45 и восстановленном входе; физические устройства нами не проверены.

- Аккаунт: Copy/TXT в Downloads, recovery после hide/reopen, отдельный ACK, глазики паролей; аватар над именем, редактор имени/фото в main MouseID, слева summary.
- Настройки: outside click, backdrop всего окна с tabs/tray/native pages; native press поглощается. Flash/library не затемняются.
- Flash: hide сохраняет файл/форму/сессию; файлы/папки отдельно, defaultDownloads, зелёный прогресс/успех, полка/bounce, close-session; удаление истории без файлов, проверенные контакты после обмена.
- Source `3b6971d74985c83369549c075ff7d1d8f0c7d432`, [PR232](https://github.com/jeep-jim/OSMINOG/pull/232), merge `e8f14d2`: [Mac15](https://github.com/jeep-jim/OSMINOG/actions/runs/46265460599)16/16, [Windows](https://github.com/jeep-jim/OSMINOG/actions/runs/46265460878)13/13+13/13, [Flash](https://github.com/jeep-jim/OSMINOG/actions/runs/46265455768)6/6 и RTC9/9 обе платформы — PASS.
- Windows46 [publisher46270981247](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46270981247) SUCCESS; EXE/feed и [сайт](docs/website/2026-11-22-mouse-black-launch.md): HEAD/GET200, Range206, 0 redirects, полный size/SHA256 PASS15:14UTC.
- [Mac15 run46270981212](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46270981212): четыре FAIL. a1/3 Nora stage0; a2 median20=141.040833>73.057125ms; a4=105.110834>90.271292ms, инициатор неизвестен. a2/4 accountPASS.
- Mac26.7.2/25G332: [run46279321764](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46279321764) a1/job141398306725 FAIL — native-unpacked-extension, trusted pointerup не наблюдён. Account/performance независимо PASS. Observer снимается после2rAF; риск гонки есть, поздняя доставка не доказана.
- Mac26 a2/job141406571533 FAIL: timeout ввода имени, stage0 PASS. Причина не доказана. Повторов нет; CI fixes ожидают ACK ввода и сохраняют raw. Budgets/predicates прежние; новый Mac source требует полной приёмки.
- [Nora diagnostic46277203658](https://github.com/jeep-jim/OSMINOG/actions/runs/46277203658): b pending capturePage при1500ms deadline, причина неизвестна; a неPASS. Все шесть FAIL сохранены; продуктового fix нет. Далее — полный Mac native PASS и public gate.

## Уже выпущенный45

[Полный отчёт45](docs/desktop/2026-11-29-mouse645-macos-windows-release.md), [машинные результаты](docs/desktop/evidence/mouse645-public-release.json), [публичные файлы](docs/desktop/evidence/mouse645-public-downloads.json).

Source `457566a0c8776f9f8d745d6321fc8add4004a5a5`, merge `4546fcc947d303659b853a932f53a4b091560238`. [Mac source](https://github.com/jeep-jim/OSMINOG/actions/runs/46223264725) PASS; [Windows source](https://github.com/jeep-jim/OSMINOG/actions/runs/46223264767) primary/modern PASS; [Flash](https://github.com/jeep-jim/OSMINOG/actions/runs/46223260523)6 jobs PASS.

Publisher merge `a502bc997045a0806fef986f8cfa48a5a0b3c334`. [Mac publish](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46227679217), [Windows publish](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46227678109) SUCCESS. Public gate29.11 в12:49:51KRAT: DMG/EXE size/SHA256, HEAD/GET200, Range206, feeds/catalog/pages matchMac45/Win45/Linux42. На этом gate предыдущие пакеты были неизменны;46 ещё не был опубликован.
