# Mouse — рабочая сводка

01.12.2026 (KRAT). **Android Home54 опубликован на mouse.black; полная загрузка PASS.** Дом Мауса53 — тест Port; каналы Mac52/Windows46/Linux42. ≤8000UTF-8байт.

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

## Тестовый54 — самостоятельный Android Home

[Задание54](docs/desktop/2026-12-01-mouse654-android-home.md): ежедневные сайты; адрес/поиск, окна, новая страница как наПК, Норка снизу с той же геометрией; один логотип. Светлая/тёмная/системная темы и инкогнито обязательны. Комнаты/окна/Дом — термины продукта. Пароли сайтов локально по MouseID, тот же пароль аккаунта или настоящая биометрия; отдельный новый master/recovery onboarding отменён. Старые desktop vault сохраняются. Sync и прямой Flash совместимы сПК; переносится фактический desktop matcher/list updates. PWA-модель заложена, магазин позже. Взаимный показ только с согласия владельцев; TURN/file/media relay запрещён.

Android `desktop/home-android`: Kotlin/Compose/GeckoView, `black.mouse.home`6.0.54/code654/min26. Port сохранён отдельно. Source0318f22/run46657507183 SUCCESS: build/exact3 ABI, Home6/restart/credentials3/files2/Flash3. Signed268952411B/SHA3cbc3151…a9652; release464842592. Publisher22ca006/run46659462999 прошёл signed smoke, завершился FAIL после feed048ce903 на raw-readback wait. Read-only reconciliation и [GET/HEAD/Range сайта](docs/desktop/evidence/mouse654-public-downloads.json) PASS; original FAIL сохранён. История/полные SHA — в задании54. Physical/fullAcceptance=false; биометрия и launcher tint требуют телефона. Flash foreground без process-death resume; показ Дома позже.

## Тестовый53 — Дом Мауса

[Задание53](docs/desktop/2026-12-01-mouse653-home-android.md): один экран Port; «Дом Мауса» RU/EN, QR, разрешения, управление. APK с сохранёнными package/подписью выдаёт Mac. Sourcef3960bda/run46591284247 SUCCESS: native14, отказ без изменения полей3/8, Home9/control7, RTC5/4, Mac/Android52→53/profile. Publisher42157dd6/run46592582262 SUCCESS; prerelease464377696. [Public receipt53](docs/desktop/evidence/mouse653-public-downloads.json):10 assets; DMG147195951B/SHA75a7dbd5…b7926, HEAD/Range/GET PASS. Main/feed/сайт и52/51/50/49 сохранены. На Mac требуется «Включить управление в Mouse». TECNO/opticalQR/browser-install/fullAcceptance=false; экран включён и разблокирован. Тест владельца ожидается после ограничения Android; самостоятельный Дом54 развивается параллельно. Только Mac+Android; прежние отказы сохранены в задании.

## Предыдущие52–49

[52](docs/desktop/2026-12-01-mouse652-stable-port-setup.md), [51](docs/desktop/2026-12-01-mouse651-port-control-route.md), [50](docs/desktop/2026-12-01-mouse650-port-connection.md), [49](docs/desktop/2026-11-30-mouse649-port-control.md): scrcpy/companion/Port. Exact source/run, прежние отказы, public receipts и физические ограничения сохранены в заданиях. [iOS отдельно](docs/desktop/2026-12-01-mouse-port-ios-architecture.md). [Журнал сайта](docs/website/2026-11-22-mouse-black-launch.md).

## Предыдущие выпуски

[Mac48](docs/desktop/2026-11-30-mouse648-port-repair.md), [Mac47](docs/desktop/2026-11-30-mouse647-macos.md), [Mac/Windows46](docs/desktop/2026-11-30-mouse646-macos-windows-release.md), [Mac/Windows45](docs/desktop/2026-11-29-mouse645-macos-windows-release.md) опубликованы. Exact source/run, результаты и ограничения — в заданиях; прежние пакеты и история неизменны.
