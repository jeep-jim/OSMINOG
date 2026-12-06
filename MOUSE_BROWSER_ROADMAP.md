# Mouse — рабочая сводка

06.12.2026 KRAT. **Текущая задача: Mac6.0.62 — комнаты, Блокнот, файлы и UI.** [Объём, проверка и выпуск](docs/desktop/2026-12-06-macos-notebook-files-ui.md). Продолжение «публикуй», только macOS. Source `mouse/macos-room-views62` от опубликованного61. Установленный62/публичный выпуск PENDING.

Mac62: Дом/12мест/трей уведомлений; Блокнот/архив/Finder; тема/меню/исправление текста. Source9 `2486e72b` / [47675166723/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47675166723): UI235/235, Home/native actions, 61→62 PASS; полный native gate FAIL на размере JSON, async clipboard fixture и Finder drop через tabstrip. Далее: узкие исправления, весь source/native, publisher/public bytes.

## Опубликованный Mac61

Source `6b2ef131a0a2b21885f0d585c060c4d3e94de36e`, [47643135792/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47643135792) SUCCESS, UI160/160. Publisher `4fbdea9fdb61c9da09893c5d7f7400a73f34f728`, [47645209676/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/47645209676) SUCCESS, все5jobs. Release471142923; Mac-feed `b03a58ee9b5043a457cd1cd041e8fdda4fbcdf38`. [Полный audit](docs/desktop/evidence/mouse661-macos-publication.json): source/publisher архивы, GET12assets/сайт PASS; изменён только Mac-feed. Два отказа — [в задаче61](docs/desktop/2026-12-06-macos-room-tabs-ui.md). Физический Mac владельца не проверен.

## Предыдущий опубликованный релиз60

[Задача60 и приёмка](docs/desktop/2026-12-04-mouse660-port-removal-glass-ui.md): Порт удалён с десктопа, показ экрана — с Android; отдельный ТВ сохранён. Source `9641b69d560d044e3833b3259818e9432f78d31a`, ветка `mouse/ui60-port-retirement`, поиск/глазик из[PR241](https://github.com/jeep-jim/OSMINOG/pull/241). Mac/Android6.0.60, code660; fixture661 отдельно. Source21: Mac47467106644/1+аудит47468637487/1, Android47469164140/1+аудит47471118945/1 PASS. Физические устройства не проверены; failures сохранены. Flash files-only/consent/integrity/Downloads и обычные снимки сохранены; отменённый runtime не возвращать. Другие платформы не выпускать. [Сайт-аудит](docs/website/2026-11-22-mouse-black-launch.md)06.12 PASS, direct DNS blocked.

## Предыдущая публичная база59

Mac/Android6.0.59, source `ee6a2de3dac61a6409a2b97aea9a6e386331fb60`. Mac47321634450/1 SUCCESS; TV47322271019/1 SUCCESS, TV1.0.1; Android prep47317010357/1, final47325751303/1 whole SUCCESS. [Хеши, подписи, полные проверки и история отказов](docs/desktop/evidence/mouse659-final-publication.json). Прежние пакеты сохранять; посторонние каналы не менять. CI/AVD не подтверждают работу на физических устройствах владельца.

Коллекция: 30 персонажей, 28 общих; Лев/Тая за второй ключ Mouse ID. Выбор/своё фото сохранять; официальный маскот исключён.

## Сохранённые поручения

[Control, страны, поиск и экономика](docs/desktop/2026-12-04-mouse-control-countries-search.md).

- Сайт без $3 опубликован: [PR240](https://github.com/jeep-jim/OSMINOG/pull/240), mergeaf7cce7, run47327400290 SUCCESS. 72 перевода; сейчас 5 комнат/12 окон, 18 комнат/Сыр обозначены разработкой. Public HTML/5 загрузок проверены, визуально — RU desktop/light. [Доказательства](docs/desktop/evidence/mouse-free-site-publication.json).
- Подготовлены 12 вариантов поиска: прежние4 + Baidu/Naver/Seznam/Cốc Cốc/Ecosia/Brave/Yahoo US/Yahoo JP. Новые8 ID локальные, syncv1 сохранён. Android autocomplete и настоящий native preview ещё открыты. Глазик входа/регистрации: пароль скрыт по умолчанию, сохранение курсора, remask в фоне, FLAG_SECURE.
- Control: вход из Дома desktop/mobile; серверная роль владельца управляет ID1. Права/отзыв устройств/recovery/audit ещё не реализованы; ID1 автоматически не активировать.
- Новая вкладка: страна → категории → сайты/иконки/партнёрки; draft/preview/publish/rollback, GLOBAL fallback/cache. Сохранять личные закладки/скрытия и явный выбор поиска.
- Экономика: 5 бесплатных/18 максимум, до одной дополнительной комнаты в день; earned/purchased/admin Сыр отдельно, idempotency/day cap; рейтинг earned. Покупка в обход дневного ограничения не решена. Billing/18 комнат пока не работают.
- Метрики: скачивания, установки и люди — разные величины. Online/active time/traffic/конверсии отдельно, со свежестью; отсутствие данных показывать «—».

## Постоянные правила

Код/CI: `jeep-jim/OSMINOG`; каналы: `jeep-jim/OSMINOG-Releases`; сайт: `mouse.black`. АвтоЦену, её доступы/runtime/файлы не трогать. Свой `osminog` и `/opt/osminog`, без root/sudo/старых административных исключений. [Правила](desktop/AGENTS.md); последнее прямое поручение важнее истории.

Бренд Mouse; Дом → комнаты → окна. Сохранять custom names/IDs, профили, partitions/cookies, signers/packages/AppIDs/update paths. Технические Mac `Trader OS`/Windows `Mouse Browser` не переименовывать. Agent/Local MCP/терминал/модели/TileSearch/Wallet/Web3 удалены; сайты ИИ остаются. Маскот/очки/Dock без поручения не менять.

Flash: encrypted signaling/STUN/direct RTC без TURN/file relay; 100000000000B на передачу, не облачная квота. Не все NAT/firewall соединяются; неизмеренную скорость не обещать. Mouse ID необязателен; пароль аккаунта не сохранять; vault локальный. Sync≤2MiB: layout/комнаты/обычные URL/закладки/вид, без файлов/captures/history/downloads/cookies/паролей/auth callbacks. Account profiles раздельные; logout — чистый гость; формы сохранять. Capture opt-in/default off, private/lock guards.

Mac ad-hoc: нет Developer ID/notarization/Touch ID entitlement. Защиту ОС/sandbox не отключать. VIDAA-сайт/Store/CSP не возвращать. TV APK для Android/Google TV; DLNA для поддерживаемых прямых media URL. Совместимость с физическим Hisense не подтверждена. История и исходные FAILURE остаются в Git и адресных задачах.
