# Mouse — рабочая сводка

07.12.2026 KRAT. **Mac6.0.62 опубликован:** [задача](https://github.com/jeep-jim/OSMINOG/blob/9b43f4b09a1dd965427c5c3f0fb3f1c39eb77d9f/docs/desktop/2026-12-06-macos-notebook-files-ui.md), [audit](https://github.com/jeep-jim/OSMINOG/blob/9b43f4b09a1dd965427c5c3f0fb3f1c39eb77d9f/docs/desktop/evidence/mouse662-macos-publication.json), [история61](https://github.com/jeep-jim/OSMINOG/blob/9b43f4b09a1dd965427c5c3f0fb3f1c39eb77d9f/docs/desktop/2026-12-06-macos-room-tabs-ui.md).

Source `2035505a`/[47687344913/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47687344913):685/685+native PASS. Publisher `dafae798`/[47689921789/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/47689921789):5/5 SUCCESS; fresh install/61→62/сайт PASS. Release471469340/feed95bc2e3. 12 полных GET/447317487B + DMG сайта совпали;5122 прочих leaves сохранены.

Дом/комнаты/уведомления, Блокнот/файлы/UI. Ad-hoc; физический Mac не проверен. Fresh HEIC кадр NOT_CONFIRMED, decoded верен; Source14 виден. Далее: Mac владельца.

## Android63 — в работе

Меню `c10ddfe9`:4 viewport PASS. Gecko3ABI `3c857a6d`/[48035963867/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48035963867):preflight FAIL; регистрация задачи исправлена. [Статус/FAIL](desktop/home-android/verification/2026-12-08-android63-production-menu-engine.md). 24/signed662→663/publish pending.

## Android62 — опубликован

06.12.2026,23:41 KRAT: Android6.0.62/code662 опубликован; source21/21/signed661→662/publisher/сайт PASS. [APK/хеши/история](https://github.com/jeep-jim/OSMINOG/blob/9b43f4b09a1dd965427c5c3f0fb3f1c39eb77d9f/docs/desktop/2026-12-06-mouse662-android-publication.md), [audit](https://github.com/jeep-jim/OSMINOG/blob/9b43f4b09a1dd965427c5c3f0fb3f1c39eb77d9f/docs/desktop/evidence/mouse662-final-publication.json). Данные661 сохранены в AVD; полный public GET = signed APK. Release471349835, run47673021334/1. Mac61/Win56/Linux42/TV1.0.1 сохранены. Физические устройства не проверены; prerelease.

## Выпуск60

[Задача60 и приёмка](docs/desktop/2026-12-04-mouse660-port-removal-glass-ui.md): Mac/Android6.0.60, code660; fixture661. Source `9641b69d560d044e3833b3259818e9432f78d31a`, [база поиска/глазика — PR241](https://github.com/jeep-jim/OSMINOG/pull/241). Порт удалён с десктопа, показ экрана — с Android; TV и files-only Flash сохранены. Source21/подпись/сайт/профиль PASS в CI/AVD; failures сохранены, физической приёмки нет.

База сайта: Mac62/Win56/Linux42; [site audit](docs/website/2026-11-22-mouse-black-launch.md) 07.12, независимый полный DMG GET PASS, все три feed blobs совпали; прямой DNS blocked.

## Выпуск59

Mac/Android6.0.59, TV1.0.1. [Хеши, подписи, проверки и исходные failures](docs/desktop/evidence/mouse659-final-publication.json). Старые bytes/чужие каналы сохранять; CI/AVD — не физическая приёмка.

Коллекция: 30 персонажей, 28 общих; Лев/Тая за второй ключ Mouse ID. Выбор/своё фото сохранять; официальный маскот исключён.

## Сохранённые поручения

[Control, страны, поиск и экономика](docs/desktop/2026-12-04-mouse-control-countries-search.md).

- Сайт без $3 опубликован: [PR240](https://github.com/jeep-jim/OSMINOG/pull/240), mergeaf7cce7, run47327400290 SUCCESS. 72 перевода; сейчас 5 комнат/12 окон, 18 комнат/Сыр обозначены разработкой. Public HTML/5 загрузок проверены, визуально — RU desktop/light. [Доказательства](docs/desktop/evidence/mouse-free-site-publication.json).
- Подготовлены 12 вариантов поиска: прежние4 + Baidu/Naver/Seznam/Cốc Cốc/Ecosia/Brave/Yahoo US/Yahoo JP. Новые8 ID локальные, syncv1 сохранён. Android: 11 адаптеров подсказок проверены на fixture; YahooJP — ручной поиск; native preview ещё открыт. Глазик входа/регистрации: пароль скрыт по умолчанию, сохранение курсора, remask в фоне, FLAG_SECURE.
- Control: вход из Дома desktop/mobile; серверная роль владельца управляет ID1. Права/отзыв устройств/recovery/audit ещё не реализованы; ID1 автоматически не активировать.
- Новая вкладка: страна → категории → сайты/иконки/партнёрки; draft/preview/publish/rollback, GLOBAL fallback/cache. Сохранять личные закладки/скрытия и явный выбор поиска.
- Экономика: 5 бесплатных/18 максимум, до одной дополнительной комнаты в день; earned/purchased/admin Сыр отдельно, idempotency/day cap; рейтинг earned. Покупка в обход дневного ограничения не решена. Billing/18 комнат пока не работают.
- Метрики: скачивания, установки и люди — разные величины. Online/active time/traffic/конверсии отдельно, со свежестью; отсутствие данных показывать «—».

## Постоянные правила

Код/CI: `jeep-jim/OSMINOG`; каналы: `jeep-jim/OSMINOG-Releases`; сайт: `mouse.black`. АвтоЦену, её доступы/runtime/файлы не трогать. Свой `osminog` и `/opt/osminog`, без root/sudo/старых административных исключений. [Правила](desktop/AGENTS.md); последнее прямое поручение важнее истории.

Бренд Mouse; Дом → комнаты → окна. Сохранять custom names/IDs, профили, partitions/cookies, signers/packages/AppIDs/update paths. Технические Mac `Trader OS`/Windows `Mouse Browser` не переименовывать. Agent/Local MCP/терминал/модели/TileSearch/Wallet/Web3 удалены; сайты ИИ остаются. Маскот/очки/Dock без поручения не менять.

Flash: encrypted signaling/STUN/direct RTC без TURN/file relay; 100000000000B на передачу, не облачная квота. Не все NAT/firewall соединяются; неизмеренную скорость не обещать. Mouse ID необязателен; пароль аккаунта не сохранять; vault локальный. Sync≤2MiB: layout/комнаты/обычные URL/закладки/вид, без файлов/captures/history/downloads/cookies/паролей/auth callbacks. Account profiles раздельные; logout — чистый гость; формы сохранять. Capture opt-in/default off, private/lock guards.

Mac ad-hoc: нет Developer ID/notarization/Touch ID entitlement. Защиту ОС/sandbox не отключать. VIDAA-сайт/Store/CSP не возвращать. TV APK для Android/Google TV; DLNA для поддерживаемых прямых media URL. Совместимость с физическим Hisense не подтверждена. История и исходные FAILURE остаются в Git и адресных задачах.
