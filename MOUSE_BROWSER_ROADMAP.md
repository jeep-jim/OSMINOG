# Mouse — рабочая сводка

[Как устроено](docs/desktop/2026-12-11-adblock-disclosure.md): не выпущено.

**11.12 KRAT. [Выпуск](docs/desktop/2026-12-11-link-capture.md), [системная мышка](docs/desktop/2026-12-11-macos-system-icon.md).** Mac66 опубликован, publisherf5edde8b/48727852990 PASS5/5, сайт и обновление проверены. Win65 source#56 a9815a34/48725215842 остановился на OS file drop; разбирается исходный отчёт. Затем Win R/P/Q/T с защитой Mac66/Home68.

10.12.2026 KRAT. **Поручение65: сохранять вход/страницы/пароли; исправить fullscreen, вкладки, превью, жесты и Дом; раздельные температуры; убрать счётчик блокнота; граница «+»; свайп — в свою комнату; постоянная кнопка плагинов и Google Переводчик по умолчанию; выпустить Mac→Windows.** [Задача65](docs/desktop/2026-12-08-mouse665-session-vault-fullscreen.md). Windows64 не публиковать.

- **Mac65 опубликован.** [DMG arm64](https://mouse.black/downloads/Mouse-Browser-6.0.65-mac-arm64.dmg) · [проверка 3/3](https://github.com/jeep-jim/OSMINOG/actions/runs/48507388767) · [выпуск и сайт 5/5](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/48516148711). Сайт 17:22 KRAT: 27/27, Win56/Linux42; [audit](docs/website/2026-11-22-mouse-black-launch.md).

**64.** [Mac: изменения и проверки](docs/desktop/2026-12-07-macos-colors-capture-extensions.md), [audit](docs/desktop/evidence/mouse664-macos-publication.json), [Windows: перенос и история](docs/desktop/2026-12-07-windows64-parity.md).

Mac64 source e5c7d8a/47779692131 SUCCESS; publisher e7189de4/[47783699273/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/47783699273):5/5 SUCCESS. Проверки в audit. [DMG](https://mouse.black/downloads/Mouse-Browser-6.0.64-mac-arm64.dmg). Ad-hoc; физический Mac не проверен.

Windows65: [Разбор](docs/desktop/2026-12-10-mouse665-publication-followup.md), [P/R/Q/T](docs/desktop/2026-12-10-windows65-site-accent-release-notes.md).

[Предыдущий Mac63](docs/desktop/2026-12-07-macos-input-correction-stability.md).

## Android68 TEST

**6.0.68 доступна через «Обновить».** [Цвет настроек](docs/desktop/2026-12-11-android68-settings.md), [проверки](docs/desktop/evidence/mouse668-test-update-publication.json). Код 457342092a8aedd74d0f924004e9976ca800dcc2, выпуск 48719596818. На API 36 проверены обе темы и обновление с 6.0.67. Физический телефон не проверен.

## Предыдущий опубликованный релиз60

[Задача60 и приёмка](docs/desktop/2026-12-04-mouse660-port-removal-glass-ui.md): Mac/Android6.0.60, code660; fixture661. Source `9641b69d560d044e3833b3259818e9432f78d31a`, [база поиска/глазика — PR241](https://github.com/jeep-jim/OSMINOG/pull/241). Порт удалён с десктопа, показ экрана — с Android; TV и files-only Flash сохранены. Source21, подпись, сайт и сохранение профиля — PASS в CI/AVD. Исходные failures в задаче; физическая приёмка не заявлена.

## Предыдущая публичная база59

Mac/Android6.0.59, TV1.0.1. [Хеши, подписи, проверки и исходные failures](docs/desktop/evidence/mouse659-final-publication.json). Старые пакеты и чужие каналы сохранять; CI/AVD не подтверждают физические устройства.

## Сохранённые поручения

[Control, страны, поиск и экономика](docs/desktop/2026-12-04-mouse-control-countries-search.md).

- Сайт: Дом/комнаты/окна; «Свобода действий» / «Freedom of action» опубликованы RU/EN, run48321509403/1 SUCCESS. [Проверка](docs/website/2026-12-09-home-rooms-copy.md); [ранее без $3](docs/desktop/evidence/mouse-free-site-publication.json).
- Подготовлены 12 вариантов поиска: прежние4 + Baidu/Naver/Seznam/Cốc Cốc/Ecosia/Brave/Yahoo US/Yahoo JP. Новые8 ID локальные, syncv1 сохранён. Android: 11 адаптеров подсказок проверены на fixture; YahooJP — ручной поиск; native preview ещё открыт. Глазик входа/регистрации: пароль скрыт по умолчанию, сохранение курсора, remask в фоне, FLAG_SECURE.
- Control: вход из Дома desktop/mobile; серверная роль владельца управляет ID1. Права/отзыв устройств/recovery/audit ещё не реализованы; ID1 автоматически не активировать.
- Новая вкладка: страна/категории/сайты; личные закладки и выбор поиска сохранять; детали в поручении выше.
- Экономика: 5 бесплатных/18 максимум, до одной дополнительной комнаты в день; earned/purchased/admin Сыр отдельно, idempotency/day cap; рейтинг earned. Покупка в обход дневного ограничения не решена. Billing/18 комнат пока не работают.
- Метрики: показывать подтверждённые данные со свежестью; отсутствие — «—».

## Постоянные правила

Код/CI: `jeep-jim/OSMINOG`; каналы: `jeep-jim/OSMINOG-Releases`; сайт: `mouse.black`. АвтоЦену, её доступы/runtime/файлы не трогать. Свой `osminog` и `/opt/osminog`, без root/sudo/старых административных исключений. [Правила](desktop/AGENTS.md); последнее прямое поручение важнее истории.

Бренд Mouse; Дом → комнаты → окна. Сохранять custom names/IDs, профили, partitions/cookies, signers/packages/AppIDs/update paths. Технические Mac `Trader OS`/Windows `Mouse Browser` не переименовывать. Agent/Local MCP/терминал/модели/TileSearch/Wallet/Web3 удалены; сайты ИИ остаются. Маскот/очки/Dock без поручения не менять.

Flash: encrypted signaling/STUN/direct RTC без TURN/file relay; 100000000000B на передачу, не облачная квота. Не все NAT/firewall соединяются; неизмеренную скорость не обещать. Mouse ID необязателен; пароль аккаунта не сохранять; vault локальный. Sync≤2MiB: layout/комнаты/обычные URL/закладки/вид, без файлов/captures/history/downloads/cookies/паролей/auth callbacks. Account profiles раздельные; logout — чистый гость; формы сохранять. Capture opt-in/default off, private/lock guards.

Mac ad-hoc: нет Developer ID/notarization/Touch ID entitlement. Защиту ОС/sandbox не отключать. VIDAA-сайт/Store/CSP не возвращать. TV APK для Android/Google TV; DLNA для поддерживаемых прямых media URL. Совместимость с физическим Hisense не подтверждена. История и исходные FAILURE остаются в Git и адресных задачах.

