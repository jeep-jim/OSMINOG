# Mouse — рабочая сводка

03.12.2026 KRAT: **Android57 опубликован, native/55→57/public/website PASS.** Полная загрузка подтверждена13:19:43KRAT; Mac56/Windows56/Linux42 сохранены.

## Постоянные решения

- Код: `jeep-jim/OSMINOG`, выпуски: `jeep-jim/OSMINOG-Releases`. Публиковать после нативных проверок, сохранности профилей, Mouse ID/Flash и проверки публичных HTTPS-файлов.
- Установленное приложение — **Mouse**, домен `mouse.black`. Сохранять AppID, partitions, cookies, вкладки, столы, update paths и прежние пакеты. Mac сохраняет `Trader OS`; Windows — `Mouse Browser`, AppID `black.mouse.browser.windows`, внутренний `Mouse Browser.exe` и прежний feed. Маскот/очки/Dock без просьбы не менять.
- Tile Search, Agent Mouse/Local MCP/терминал/модельные подключения и Wallet/Web3 удалены. Сайты ИИ-панели остаются.
- АвтоЦену, её доступы, runtime и файлы не трогать. Инфраструктура только `osminog` и `/opt/osminog`; admin-исключение закрыто.
- [Desktop-правила](desktop/AGENTS.md). История — в Git, большие прежние журналы целиком не загружать.

## Опоры продукта и ограничения

Сетка до12 окон плюс AI-окно; пять рабочих столов; локальное автосохранение текста/скриншотов; управление фильтрами; Flash с прямой передачей бесплатно до100GB. Capture opt-in/default off, пауза private/lock. Оплата/entitlements и18 столов не реализованы. Клиент не назначает себе платный тариф. Сайт/цены этим поручением не менять.

Mouse ID необязателен: пароль, отдельный код восстановления, подписанный аккаунт/устройство, pinned issuer, OS-encrypted storage. ID1 зарезервирован; не регистрировать автоматически. Mouse ID пароль не сохранять; vault сайтов использует его же, без нового ключа. Mac ad-hoc без DeveloperID/notarization и TouchID entitlement; Windows unsigned preview. Защиту ОС/sandbox не отключать.

Sync до2MiB: столы, сетки, обычные URL, закладки, тема и разрешённые настройки. Исключены файлы/captures/history/downloads/cookies/пароли/auth callbacks. Проверка credentials до окна; аккаунтам отдельные профили, logout открывает чистого гостя. Локальные данные сохраняются отдельно. Remote state применяется явно/при перезапуске с сохранением живых форм.

Flash: sandboxed native view, явное согласие/grants, encrypted signaling, STUN/directRTC, bounded streaming и resume, лимит100000000000B. Payload через сервер не идёт, TURN отсутствует; закрытый NAT может не соединиться. Приём требует hard links. Скрытие панели не равно выходу из сессии; private/account boundary сохраняют защиту. Контакты не дают автоматического согласия.

## Android57 — опубликован

**Далее обязательно:** [подсказки запросов и сайтов при вводе на Android](docs/desktop/2026-12-03-mouse-android-search-suggestions.md). Задача открыта, в57 ещё не включена.

[Задание57](docs/desktop/2026-12-03-mouse657-android-layout.md): центральный макет/MingCute, пять действий, комнаты, сетка3×4, нижний поиск/очки; живые формы сохранены. Source `e4151647`/47038417475 build/native PASS. Publisher `6b0fd3f8`/47044576806: signed/fresh/55→57 PASS, release467312038/feed62f1f0ba; runFAIL на raw-readback. Read-only `507183ad`/47049015479: reconciliation/website PASS. [Public proof57](docs/desktop/evidence/mouse657-android-public-downloads.json):269949425B/SHA256dafd6ed5…03e3d2; прежние failures сохранены. Продуктовая ветка `mouse/android57-layout`, кодe4151647; main обновляется только документами. physical/fullAcceptance=false.

## Desktop56 — опубликован

[Задание56](https://github.com/jeep-jim/OSMINOG/blob/e41516475bbb35566db5876ce15803969668e647/docs/desktop/2026-12-02-mouse656-desktop-parity.md): Flash/Port/desktop parity завершены. Mac первым: source8d8c0421/run46909520628; publisher142f7818/run46929162594; websitebb9f58fb/run46933781040 PASS. Windows sourcec258f519/run46920857398: оба runners/common PASS; publisher4a2124bf/run46934390137 native/publish PASS, website timeout; отдельный websitebf2b88d6/run46948256643 PASS. Физический телефон не проверен.

## Предыдущий55

[Задание55](https://github.com/jeep-jim/OSMINOG/blob/e41516475bbb35566db5876ce15803969668e647/docs/desktop/2026-12-01-mouse655-home-feedback.md): приветствие/72 языка, RU/EN; Flash Service/checkpoint и новое согласие после process death; встроенный Port. Добровольный показ обычных страниц без управления/скрытых комнат, directRTC до2fps. PWA store позже. Vault — пароль MouseID или настоящая биометрия; прежние данные сохраняются. Компоновку55 заменяет57.

[Android55](https://github.com/jeep-jim/OSMINOG/blob/e41516475bbb35566db5876ce15803969668e647/docs/desktop/evidence/mouse655-android-public-downloads.json): source6ebc2150/run46729571885, publisher598e2d89/run46733434144 PASS; прежний signer, native/update/profile и полные публичные байты проверены. [Mac55 preview](https://github.com/jeep-jim/OSMINOG/blob/e41516475bbb35566db5876ce15803969668e647/docs/desktop/evidence/mouse655-macos-public-downloads.json): sourceb04f498c/run46718085795, publisher7476ddc7/run46730090964 PASS. Это тесты AVD/CI, physical/fullAcceptance=false; прежние пакеты сохраняются.

## Предыдущие Home54/Port53

[Home54](https://github.com/jeep-jim/OSMINOG/blob/e41516475bbb35566db5876ce15803969668e647/docs/desktop/2026-12-01-mouse654-android-home.md) и [Port53](https://github.com/jeep-jim/OSMINOG/blob/e41516475bbb35566db5876ce15803969668e647/docs/desktop/2026-12-01-mouse653-home-android.md): доказательства и ограничения в заданиях; пакеты сохраняются.

## Предыдущие52–49

[52](docs/desktop/2026-12-01-mouse652-stable-port-setup.md), [51](docs/desktop/2026-12-01-mouse651-port-control-route.md), [50](docs/desktop/2026-12-01-mouse650-port-connection.md), [49](docs/desktop/2026-11-30-mouse649-port-control.md): scrcpy/companion/Port. [iOS отдельно](docs/desktop/2026-12-01-mouse-port-ios-architecture.md). [Журнал сайта](docs/website/2026-11-22-mouse-black-launch.md).

## История

Выпуски44–48: exact source/run и ограничения — по ссылкам в задании56 и Git. Прежние пакеты сохраняются.
