# Mouse — рабочая сводка

08.12.2026 KRAT. **Поручение65: сохранять вход/страницы/пароли; исправить fullscreen, вкладки, превью, жесты и Дом; раздельные температуры; убрать счётчик блокнота; граница «+»; свайп — в свою комнату; постоянная кнопка плагинов и Google Переводчик по умолчанию; выпустить Mac→Windows.** [Задача65](docs/desktop/2026-12-08-mouse665-session-vault-fullscreen.md). Публичные Mac64/Win56 сохранены; отдельный Windows64 не публиковать.

- Mac65 Source23 `67e63a3c`/[48194013826/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48194013826) IN_PROGRESS. Source22: notebook FAIL до клика. [Исправление](https://github.com/jeep-jim/OSMINOG/blob/67e63a3cfeb737cd70013d3ea81b7caa2be44fa5/docs/desktop/2026-12-09-mouse665-source23-native-drag.md). Pin NOT_READY; Win tree`1afb60f8` сохранено.

**Опубликованный Mac64 и сохранённая подготовка Windows64.** [Mac: изменения и проверки](docs/desktop/2026-12-07-macos-colors-capture-extensions.md), [audit](docs/desktop/evidence/mouse664-macos-publication.json), [Windows: перенос и история](docs/desktop/2026-12-07-windows64-parity.md).

Mac source e5c7d8a/run47779692131: весь source/native SUCCESS. Publisher e7189de4/[47783699273/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/47783699273):5/5 SUCCESS. Чистая установка,63→64, кнопка Update, independent readers, полные GitHub/site GET и HEAD/Range PASS. Release472043820; feed13ed6ddd. [DMG](https://mouse.black/downloads/Mouse-Browser-6.0.64-mac-arm64.dmg). Ad-hoc; физический Mac не проверен.

Windows65: source `f9448d9d`, review `98a35bc9`. [Продолжение](docs/desktop/evidence/mouse665-windows-final-activation-map.md). Native PENDING; Win56.

[Предыдущий Mac63](docs/desktop/2026-12-07-macos-input-correction-stability.md).

## Android62/63

62/code662 опубликован; [audit/история](docs/desktop/evidence/mouse662-final-publication.json). Mac61/Win56/Linux42/TV1.0.1 сохранены.

63: меню c10 — 4 viewport PASS. Producer b4326448/[48188766421/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48188766421) RUNNING. a442:3ABI timeout180min; исправлен deadline,16 tests PASS. App d74/publisher7a pin BLOCKED; full24/signed662→663/publish PENDING. [Продолжение](docs/desktop/2026-12-08-android63-continuation.md).

## Предыдущий опубликованный релиз60

[Задача60 и приёмка](docs/desktop/2026-12-04-mouse660-port-removal-glass-ui.md): Mac/Android6.0.60, code660; fixture661. Source `9641b69d560d044e3833b3259818e9432f78d31a`, [база поиска/глазика — PR241](https://github.com/jeep-jim/OSMINOG/pull/241). Порт удалён с десктопа, показ экрана — с Android; TV и files-only Flash сохранены. Source21, подпись, сайт и сохранение профиля — PASS в CI/AVD. Исходные failures в задаче; физическая приёмка не заявлена.

## Предыдущая публичная база59

Mac/Android6.0.59, TV1.0.1. [Хеши, подписи, проверки и исходные failures](docs/desktop/evidence/mouse659-final-publication.json). Старые пакеты и чужие каналы сохранять; CI/AVD не подтверждают физические устройства.

## Сохранённые поручения

[Control, страны, поиск и экономика](docs/desktop/2026-12-04-mouse-control-countries-search.md).

- Сайт без $3 опубликован: [PR240](https://github.com/jeep-jim/OSMINOG/pull/240), mergeaf7cce7, run47327400290 SUCCESS. 72 перевода; сейчас 5 комнат/12 окон, 18 комнат/Сыр обозначены разработкой. Public HTML/5 загрузок проверены, визуально — RU desktop/light. [Доказательства](docs/desktop/evidence/mouse-free-site-publication.json).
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
