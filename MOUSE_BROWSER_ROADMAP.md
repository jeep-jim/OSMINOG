# Mouse — рабочая сводка

02.12.2026 (KRAT). **В работе desktop56: Mac/Windows parity и updater.** Home55/Mac55 preview опубликованы; пока feeds Mac52/Windows46/Linux42. ≤8000UTF-8байт.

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

## Desktop56 — текущее поручение

[Задание56](docs/desktop/2026-12-02-mouse656-desktop-parity.md): Флэш **Отправить · Принять · Показать**, показ текущего стола с согласием/остановкой; телефонные функции Mac и Windows. Поручение02.12 заменяет «только Mac»47. Windows Port/onboarding/vault/settings overlay, без смены AppID/профиля. Обязательны native Mac52/55→56, Windows46→56, установленный UI/RTC/кадры и оба Windows runners; затем56 в feeds и mouse.black. Android55/Linux42 не менять. **Сборки/публикация56 пока не подтверждены.**

## Тестовый55 — отзыв после телефона

[Задание55](docs/desktop/2026-12-01-mouse655-home-feedback.md): компактный стеклянный UI, верх52dp, внизу только Норка, шторка от краёв, исходная голова Mouse, приветствие/язык до браузера; каталог72, реальные RU/EN. Флэш: pipeline, Service, durable checkpoint и новое согласие после process death. Port внутри Home; ПК предпочитает установленный совместимый Home. Взаимный добровольный показ видимых обычных страниц, без управления/скрытых комнат; directRTC до2fps. PWA store по решению владельца позже. Пароли сайтов — пароль MouseID или настоящая системная биометрия, без нового master onboarding; старые vault сохраняются.

[Android55 опубликован](docs/desktop/evidence/mouse655-android-public-downloads.json): source6ebc2150/run46729571885 и publisher598e2d89/run46733434144 SUCCESS. Native38/actual button655→656/профиль, signed54→55 окна/закладка/theme/lang/cookie/localStorage PASS. Exact APK269916079B/SHA85c3a52f…/прежний signer;4 public files и website full GET проверены. Release main124dc211 изменил только Android feed. Флэш17файлов3.34MB: protocol4.037с,invite→full audit6.349с; background32MiB/ACK/OS stop/HomeRTC PASS в AVD, не телефон. С54 один over-install APK; далее кнопка Settings. [Mac55 owner preview](docs/desktop/evidence/mouse655-macos-public-downloads.json): sourceb04f498c/run46718085795, publisher7476ddc7/run46730090964 SUCCESS;52→55 профиль и10 публичных файлов проверены. Mac feed52/Windows/Linux сохранены. Full/physical acceptance=false.

## Предыдущие Home54/Port53

[Home54](docs/desktop/2026-12-01-mouse654-android-home.md) и [Port53](docs/desktop/2026-12-01-mouse653-home-android.md): SHA/runs, публичные receipts, отказы и пределы в заданиях. Пакеты сохраняются.

## Предыдущие52–49

[52](docs/desktop/2026-12-01-mouse652-stable-port-setup.md), [51](docs/desktop/2026-12-01-mouse651-port-control-route.md), [50](docs/desktop/2026-12-01-mouse650-port-connection.md), [49](docs/desktop/2026-11-30-mouse649-port-control.md): scrcpy/companion/Port. Exact source/run, прежние отказы, public receipts и физические ограничения сохранены в заданиях. [iOS отдельно](docs/desktop/2026-12-01-mouse-port-ios-architecture.md). [Журнал сайта](docs/website/2026-11-22-mouse-black-launch.md).

## Предыдущие выпуски

[Mac48](docs/desktop/2026-11-30-mouse648-port-repair.md), [Mac47](docs/desktop/2026-11-30-mouse647-macos.md), [Mac/Windows46](docs/desktop/2026-11-30-mouse646-macos-windows-release.md), [Mac/Windows45](docs/desktop/2026-11-29-mouse645-macos-windows-release.md) опубликованы. Exact source/run, результаты и ограничения — в заданиях; прежние пакеты и история неизменны.
