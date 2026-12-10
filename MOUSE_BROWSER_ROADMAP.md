# Mouse — рабочая сводка

10.12.2026 KRAT. **Поручение65: сохранять вход/страницы/пароли; исправить fullscreen, вкладки, превью, жесты и Дом; раздельные температуры; убрать счётчик блокнота; граница «+»; свайп — в свою комнату; постоянная кнопка плагинов и Google Переводчик по умолчанию; фон активной вкладки — цвет сайта; выпустить Mac→Windows.** [Задача65](docs/desktop/2026-12-08-mouse665-session-vault-fullscreen.md). Windows64 не публиковать.

- Mac65 Source50 `a17c01d1`/[48459911048/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48459911048) — CI идёт. [Локальное владение пипеткой](docs/desktop/2026-12-10-mouse665-source50-sampler-lifetime.md). Source49: owner/Update/signed64-vault PASS, notebook FAILURE. Publisher5 `fb438473` FAILURE;65 не опубликован.

**Опубликованный Mac64 и сохранённая подготовка Windows64.** [Mac: изменения и проверки](docs/desktop/2026-12-07-macos-colors-capture-extensions.md), [audit](docs/desktop/evidence/mouse664-macos-publication.json), [Windows: перенос и история](docs/desktop/2026-12-07-windows64-parity.md).

Mac64 source e5c7d8a/47779692131 SUCCESS; publisher e7189de4/[47783699273/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/47783699273):5/5 SUCCESS. Установка/63→64/Update/independent/public bytes PASS; детали в audit. [DMG](https://mouse.black/downloads/Mouse-Browser-6.0.64-mac-arm64.dmg). Ad-hoc; физический Mac не проверен.

Windows65 Source25 `7369cfe7`/[48460272303/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48460272303) — CI идёт; [24+Mac50, v5 owner сохранён](docs/desktop/2026-12-10-mouse665-windows-source25.md). [Цепочка выпуска P/R/Q/T](docs/desktop/2026-12-10-windows65-site-accent-release-notes.md). Выпуск после Mac65.

[Предыдущий Mac63](docs/desktop/2026-12-07-macos-input-correction-stability.md).

## Android64 — упрощение интерфейса

10.12: единый Дом/настройки, жесты, тема, инкогнито, прежний фильтр. [Задача64](docs/desktop/2026-12-10-android64-interface-simplification.md). `mouse/android64-simplify`, прежний TEST Gecko. `8d06f7c5`/[48474392972](https://github.com/jeep-jim/OSMINOG/actions/runs/48474392972): build/filter PASS; native FAIL (чёрный кадр). Исправляется передача поверхности в эмуляторе и статус защиты. Signed663→664/Update pending; не опубликовано.

## Android62/63

63 TEST/code663 опубликован через «Обновить». Реальный662→663 через кнопку и установщик Android — [PASS](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/48332300783). [Audit](docs/desktop/evidence/mouse663-test-update-publication.json); [история](docs/desktop/2026-12-08-android63-continuation.md). Физическая приёмка не заявлена; следующая версия≥64/code664.

## Предыдущие выпуски

[Релиз60](docs/desktop/2026-12-04-mouse660-port-removal-glass-ui.md): удалены Порт и показ экрана; TV/files-only Flash сохранены. Source, подпись, сайт и профиль PASS в CI/AVD; исходные failures в задаче. [Релиз59: audit/хеши/история](docs/desktop/evidence/mouse659-final-publication.json). Старые пакеты и чужие каналы сохранять; физическая приёмка не заявлена.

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

