# Mouse — рабочая сводка

30.11.2026 (UTC+7). **46 опубликован и проверен:** Mac H/Windows3b, native/source/fresh/public PASS. Linux42. ≤8000UTF-8байт.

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

## Выпуск46 — завершён

[Задание/6FAIL](docs/desktop/2026-11-29-mouse646-account-flash-polish.md), [прогресс](docs/desktop/evidence/mouse646-publication-progress.json), [итоговый отчёт](docs/desktop/2026-11-30-mouse646-macos-windows-release.md).

- Аккаунт: Copy/TXT в Downloads, recovery/hide/reopen, отдельный ACK, глазики; аватар над именем, редактор в MouseID. Full-window settings backdrop/outside click; Flash/library без затемнения.
- Flash: hide сохраняет файл/форму/сессию; файлы/папки, defaultDownloads, зелёный progress/success, полка/close-session; история без удаления файлов, проверенные контакты с новым согласием. Windows→Mac45 на физических ноутбуках — сообщение владельца.
- Product base/Windows `3b6971d74985c83369549c075ff7d1d8f0c7d432`, PR232/e8f14d2: Mac15 source16/16, Windows13/13+13/13, Flash6jobs/RTC9+9 PASS.
- Mac H `ac28a51ccf8504d7788fe69679924fdd7ecd6869`, PR233/42dabec: [source46285912007](https://github.com/jeep-jim/OSMINOG/actions/runs/46285912007)16/16, [Flash46285902606](https://github.com/jeep-jim/OSMINOG/actions/runs/46285902606)6jobs/RTC9+9 PASS. Ровно5 CI-source paths; вASAR только2 smoke modules. Trusted input ACK подтверждён Mac raw; budgets/predicates прежние. H Windows46285912019 primary/modern SUCCESS — дополнительное coverage.
- ZIP3b↔H PASS:659entries,320обычных файлов/3.node точны; ASAR только2CI delta, executable только64байта производных hashes. ProtocolPR118/1212e36 фиксирует Windows3b. Оба DMG full inventories и fresh16/47markers PASS.
- Windows46 [publisher46270981247](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46270981247) SUCCESS; [сайт](docs/website/2026-11-22-mouse-black-launch.md)29.11,15:14UTC: HEAD/GET200, Range206, fullsize/SHA PASS,0redirects. Опубликованные bytes неизменны.
- Сохранены6FAIL: Mac15 run46270981212 a1/3 Nora; a2 median20=141.040833>73.057125ms; a4=105.110834>90.271292ms (инициатор неизвестен). Mac26 run46279321764 a1 missing trusted pointerup; a2 stage1 field timeout. Diagnostic46277203658 b: pending capturePage/deadline1500ms; a неPASS. Причины capture/perf неизвестны, product fix не заявлен.
- Activation PR119/`5cf50384718efd3bf78131c84c02dd51a1fd097f` merged. Fresh46291156730 a1/job141435655086: SUCCESS18:26:02UTC; независимые16/16+47markers, оба DMG/3Win seals PASS. Release462565158/feed1fbc5e1. Public29.11 18:30:19UTC: DMG/EXE fullsize/SHA, HEAD/GET200/Range206,0redirects,3pages/catalog PASS; обаfeed/9old45metadata сохранены.

- Контроль30.11 02:36KRAT: 3/3 feeds=public receipt01:30:19; fresh GET DNS blocked. [Журнал](docs/website/2026-11-22-mouse-black-launch.md).

## Уже выпущенный45

[Полный отчёт45](docs/desktop/2026-11-29-mouse645-macos-windows-release.md), [машинные результаты](docs/desktop/evidence/mouse645-public-release.json), [публичные файлы](docs/desktop/evidence/mouse645-public-downloads.json).

Source `457566a0c8776f9f8d745d6321fc8add4004a5a5`, merge `4546fcc947d303659b853a932f53a4b091560238`. [Mac source](https://github.com/jeep-jim/OSMINOG/actions/runs/46223264725) PASS; [Windows source](https://github.com/jeep-jim/OSMINOG/actions/runs/46223264767) primary/modern PASS; [Flash](https://github.com/jeep-jim/OSMINOG/actions/runs/46223260523)6 jobs PASS.

Publisher merge `a502bc997045a0806fef986f8cfa48a5a0b3c334`. [Mac publish](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46227679217), [Windows publish](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46227678109) SUCCESS. Public gate29.11 в12:49:51KRAT: DMG/EXE size/SHA256, HEAD/GET200, Range206, feeds/catalog/pages matchMac45/Win45/Linux42. На этом gate предыдущие пакеты были неизменны;46 ещё не был опубликован.
