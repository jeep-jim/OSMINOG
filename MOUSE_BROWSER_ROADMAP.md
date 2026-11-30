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

Mouse ID необязателен: пароль, отдельный код восстановления, подписанный аккаунт/устройство, pinned issuer, OS-encrypted storage. ID1 зарезервирован; не регистрировать автоматически. Mouse ID пароль не сохранять; локальный vault сайтов — по заданию47. Mac ad-hoc без DeveloperID/notarization и TouchID entitlement; Windows unsigned preview. Защиту ОС/sandbox не отключать.

Sync до2MiB: столы, сетки, обычные URL, закладки, тема и разрешённые настройки. Исключены файлы/captures/history/downloads/cookies/пароли/auth callbacks. Проверка credentials до окна; аккаунтам отдельные профили, logout открывает чистого гостя. Локальные данные сохраняются отдельно. Remote state применяется явно/при перезапуске с сохранением живых форм.

Flash: sandboxed native view, явное согласие/grants, encrypted signaling, STUN/directRTC, bounded streaming и resume, лимит100000000000B. Payload через сервер не идёт, TURN отсутствует; закрытый NAT может не соединиться. Приём требует hard links. Скрытие панели не равно выходу из сессии; private/account boundary сохраняют защиту. Контакты не дают автоматического согласия.

## Сейчас — 47, только Mac

[Задание47](docs/desktop/2026-11-30-mouse647-macos.md): язык/Mouse ID/гость, сохранение профилей, encrypted local vault с паролем/recovery/согласием; Android Port. Словарь: «ладно». Settings поверх неподвижной сетки: непрозрачная панель, снаружи чёрный/белый alpha0.50 без blur. Windows/Linux не собирать. [Port1a](docs/desktop/2026-11-30-port-macos-core.md) — история.

Source `3e16f32` принят; [PR236](https://github.com/jeep-jim/OSMINOG/pull/236) merged `fd08eefb`. [Mac46400475947](https://github.com/jeep-jim/OSMINOG/actions/runs/46400475947), a1/job141786029703 SUCCESS; retained19 (18+targeted1), new647,624/638/639 PASS. [Flash46400467514](https://github.com/jeep-jim/OSMINOG/actions/runs/46400467514):RTC9/profile9 PASS.

Publisher failures46410662121/46414750718: checker bytes/source graph; исправлены `9c88248`/`25edfcf`. Offline import PASS:87 structured+32 flat,15 inputs unchanged; не native PASS.

[Fresh46416514398](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46416514398), `25edfcf`, a1/job141841252845 — FAILED step10: `#settings-language`, trusted click→BODY. Import PASS; new647/publish/channel skipped. Chromium ACK-order A/B подтвердил chooser pointerdown race. Правка переносит открытие на completed primary click; нативно ещё не проверена. Нужен новый source candidate, полные native/fresh gates и новые package bindings. Public47 не принят; Mac46/Windows46/Linux42 сохраняются. SHA/история — в задании47.

## Выпуск46 — завершён

[Задание/6FAIL](docs/desktop/2026-11-29-mouse646-account-flash-polish.md), [итоговый отчёт](docs/desktop/2026-11-30-mouse646-macos-windows-release.md), [машинный прогресс](docs/desktop/evidence/mouse646-publication-progress.json). Сохранённые прежние отказы не объявлены исправленными без доказательства.

- Аккаунт: Copy/TXT в Downloads, recovery/hide/reopen, отдельный ACK, глазики; аватар над именем, редактор в Mouse ID. Full-window settings backdrop/outside click; Flash/library без затемнения.
- Flash: hide сохраняет файл/форму/сессию; файлы/папки, defaultDownloads, зелёный progress/success, полка/close-session; история без удаления файлов, проверенные контакты с новым согласием. Windows→Mac45 на физических ноутбуках — сообщение владельца.
- Mac H `ac28a51ccf8504d7788fe69679924fdd7ecd6869`, PR233/42dabec: [source46285912007](https://github.com/jeep-jim/OSMINOG/actions/runs/46285912007)16/16, [Flash46285902606](https://github.com/jeep-jim/OSMINOG/actions/runs/46285902606)6jobs/RTC9+9 PASS. ZIP/DMG inventories и retained/fresh проверки — в отчёте.
- Windows46 `3b6971d74985c83369549c075ff7d1d8f0c7d432`, [publisher46270981247](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46270981247) SUCCESS. Mac activation PR119/5cf5038: свежий publisher46291156730 a1/job141435655086 SUCCESS, независимые16/16+47markers и seals PASS. Release462565158/feed1fbc5e1.
- Public29.11 18:30:19UTC: DMG/EXE fullsize/SHA, HEAD/GET200/Range206,0redirects,3pages/catalog PASS; обаfeed/9old45metadata сохранены. Linux остаётся42.


## Уже выпущенный45

[Полный отчёт45](docs/desktop/2026-11-29-mouse645-macos-windows-release.md), [машинные результаты](docs/desktop/evidence/mouse645-public-release.json), [публичные файлы](docs/desktop/evidence/mouse645-public-downloads.json). Source457566a/merge4546fcc, publishera502bc9: Mac/Windows native и publication SUCCESS; public29.11 12:49:51KRAT PASS. Полные SHA, runs и ограничения — в отчёте.
