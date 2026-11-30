# Mouse — рабочая сводка

30.11.2026. **Mac48 опубликован предварительно, fullAcceptance=false.** Windows46/Linux42. ≤8000UTF-8байт.

## Постоянные решения

- Код: `jeep-jim/OSMINOG`, выпуски: `jeep-jim/OSMINOG-Releases`. Публиковать после нативных проверок, сохранности профилей, Mouse ID/Flash и проверки публичных HTTPS-файлов.
- Установленное приложение — **Mouse**, домен `mouse.black`. Сохранять AppID, partitions, cookies, вкладки, столы, update paths и прежние пакеты. Mac сохраняет `Trader OS`; Windows — `Mouse Browser`, AppID `black.mouse.browser.windows`, внутренний `Mouse Browser.exe` и прежний feed. Маскот/очки/Dock без просьбы не менять.
- Tile Search, Agent Mouse/Local MCP/терминал/модельные подключения и Wallet/Web3 удалены. Сайты ИИ-панели остаются.
- АвтоЦену, её доступы, runtime и файлы не трогать. Инфраструктура только `osminog` и `/opt/osminog`; admin-исключение закрыто.
- [Desktop-правила](desktop/AGENTS.md). История — в Git, большие прежние журналы целиком не загружать.

## Опоры продукта и ограничения

Сетка до12 окон плюс AI-окно; пять рабочих столов; локальное автосохранение текста/скриншотов; управление фильтрами; Flash с прямой передачей бесплатно до100GB. Capture opt-in/default off, пауза private/lock. Оплата/entitlements и18 столов не реализованы. Клиент не назначает себе платный тариф. Сайт/цены этим поручением не менять.

Mouse ID необязателен: пароль, отдельный код восстановления, подписанный аккаунт/устройство, pinned issuer, OS-encrypted storage. ID1 зарезервирован; не регистрировать автоматически. Mouse ID пароль не сохранять; локальный vault сайтов — по заданию47. Mac ad-hoc без DeveloperID/notarization и TouchID entitlement; Windows unsigned preview. Защиту ОС/sandbox не отключать.

Sync до2MiB: столы, сетки, обычные URL, закладки, тема и разрешённые настройки. Исключены файлы/captures/history/downloads/cookies/пароли/auth callbacks. Проверка credentials до окна; аккаунтам отдельные профили, logout открывает чистого гостя. Локальные данные сохраняются отдельно. Remote state применяется явно/при перезапуске с сохранением живых форм.

Flash: sandboxed native view, явное согласие/grants, encrypted signaling, STUN/directRTC, bounded streaming и resume, лимит100000000000B. Payload через сервер не идёт, TURN отсутствует; закрытый NAT может не соединиться. Приём требует hard links. Скрытие панели не равно выходу из сессии; private/account boundary сохраняют защиту. Контакты не дают автоматического согласия.

## Выпуск48, только Mac

[Задание48](docs/desktop/2026-11-30-mouse648-port-repair.md). Исправлена постоянная подсказка раскладки: обновляется при наборе без скрытия, «ОК» применяет, «Оставить»/Esc закрывают; границы документа/профиля сохраняются. Port: крупные подписи, hover/focus-подсказки, обе темы; Android не зависит от захвата окон Mac.

Android: QR обычной камерой→приложение Port→сравнение кода→системное разрешение экрана. Новый путь без ADB/USB, только изображение без звука/управления. Старый ADB остаётся дополнительным. iPhone открывает отдельный системный «Видеоповтор iPhone»; встроенные iPhone QR/видео/управление не реализованы. Физические телефоны владельца ещё не проверены.

Source `3cd1efb98`, Mac26 run46448358437 SUCCESS: реальный APK, UI/decoder/sticky, native47→48 и чтение сохранённого тестового профиля. Прежние отказы — в задании. Publisher2063ae63/run46452691347 SUCCESS; выпуск48 опубликован15:39:25UTC, feed30a99c7. Public updater47 полный DMG/SHA PASS; сайт48/HEAD/Range/полныйDMG/3страницы PASS15:48:42UTC. [Доказательство](docs/desktop/evidence/mouse648-public-downloads.json). Win46/Linux42: feed/site 3/3 PASS. Срок30мин сорван. Далее: проверка телефонов, управление Android и встроенный iPhone.

## Опубликованный47

[Задание47](docs/desktop/2026-11-30-mouse647-macos.md), [публикация](docs/desktop/evidence/mouse647-online-publication.json), [независимая проверка](docs/desktop/evidence/mouse647-independent-public-verification.json). SourceF0 `f0e0e019`, PR237/mergeae327. Mac push46424345273 иPR46424354807 SUCCESS. Native46→47 owned profile сохранил cookies/localStorage/bookmark/tab/preferences.

Канонический47 опубликован13:39:48UTC, publisher46430446461/feeddd7770d; публичные GitHub/site DMG полныйSHA+каналы PASS. По прямому поручению владельца выпущен как есть через встроенный updater; fullAcceptance=false, свежий полный Mac26 не прошёл, физический телефон прежде не проверялся. Пользователь подтвердил обновление, затем сообщил реальные проблемы Port. Windows46/Linux42 неизменны. [Журнал сайта](docs/website/2026-11-22-mouse-black-launch.md).

## Выпуск46 — завершён

[Задание/6FAIL](docs/desktop/2026-11-29-mouse646-account-flash-polish.md), [итоговый отчёт](docs/desktop/2026-11-30-mouse646-macos-windows-release.md), [машинный прогресс](docs/desktop/evidence/mouse646-publication-progress.json). Сохранённые прежние отказы не объявлены исправленными без доказательства.

Mac46 H `ac28a51c`, source46285912007, publisher46291156730: native/source/fresh/public PASS; Windows46 `3b6971d7`, publisher46270981247 PASS. Полные SHA, проверки и шесть исторических отказов — в отчёте46.


## Уже выпущенный45

[Полный отчёт45](docs/desktop/2026-11-29-mouse645-macos-windows-release.md), [машинные результаты](docs/desktop/evidence/mouse645-public-release.json), [публичные файлы](docs/desktop/evidence/mouse645-public-downloads.json). Source457566a/merge4546fcc, publishera502bc9: Mac/Windows native и publication SUCCESS; public29.11 12:49:51KRAT PASS. Полные SHA, runs и ограничения — в отчёте.
