# Mouse — рабочая сводка

06.12.2026 KRAT. **Поручение62 — Android UI по обратной связи владельца.** [Текущая задача](docs/desktop/2026-12-06-mouse662-interface.md). Mac/Windows/Linux/iOS/TV не менять и не выпускать.

## Android62 — в работе

Ветка `mouse/android62-interface`,662/fixture663. FIG3/полный сайт/alpha-края/подвал/свайпы/стекло/outer40 сохранены. Фоновый звук: mediaPlayback/CPU lock,6мин locked gate и настройки батареи. Новое поручение: лёгкий стеклянный плеер с источником; шторка/lock-screen controls; открывать играющее окно без Дома.

Source17 `f79d890a`/run47627282140: build и18/20 native-групп PASS; media447.579с, lock360658мс. Whole FAIL: Home —устаревший URL fixture (CI live-list SHA неизвестен); update —expected662 вместо663. Fixture исправлен,8 filter/19 updater tests PASS. [Факты](docs/desktop/evidence/mouse662-source17-native.json). Process-restart ещё не пройден; нужны полный native и signed661→662. Pins выключены; публичная61.

## Android61 — опубликованная база

6.0.61/code661 — public prerelease. Source `d63693a888a6fbbf08028ba05af4a2cd4cda4cfb`, run47533931518/1; prep47545701373/1; publish47548895310/1 — CI SUCCESS. [APK/подпись/upgrade/feed/site](docs/desktop/evidence/mouse661-final-publication.json), [история61](docs/desktop/2026-12-05-mouse661-android-figma-home.md). Mouse3 r40/r30;660→661 данные сохранены в AVD. YahooJP без подсказок. Подтверждение61 не доказывает новый контракт62.

## Сохранённая база60

Ветка `mouse/ui60-port-retirement`, source `9641b69d560d044e3833b3259818e9432f78d31a`, база поиска/глазика `2c30456617a6473ce8f395cae0b1ec8a3f35d867` ([PR241](https://github.com/jeep-jim/OSMINOG/pull/241)). Mac/Android6.0.60, Android code660; fixture661 отдельно.

Source21: Mac47467106644/1 + audit47468637487/1 PASS; Android47469164140/1 + audit47471118945/1 PASS. Оба релиза6.0.60, сайт, подпись и сохранение профиля приняты в CI/AVD. История failures сохранена; physical acceptance не заявлена.

Удаление включает UI/menu/IPC/runtime/capture. Flash остаётся files-only с identity/consent/grants/integrity/resume/Downloads. Обычные скриншоты сохраняются. Не возвращать отменённое ради исторических тестов. Порядок релиза соблюдён: подписанный Android → Mac и сайт → те же Android bytes. Windows/Linux/iOS/TV APK не выпускать.

Desktop: Mac60/Win56/Linux42; [site audit](docs/website/2026-11-22-mouse-black-launch.md).

## Предыдущая публичная база59

Предыдущие Mac/Android6.0.59 и TV1.0.1: [пакеты, подписи и история](docs/desktop/evidence/mouse659-final-publication.json). Старые bytes и остальные каналы сохранять.

Коллекция: 30 персонажей, 28 общих; Лев/Тая за второй ключ Mouse ID. Выбор/своё фото сохранять; официальный маскот исключён.

## Сохранённые поручения

[Control, страны, поиск и экономика](docs/desktop/2026-12-04-mouse-control-countries-search.md).

- Сайт без $3 опубликован: [PR240](https://github.com/jeep-jim/OSMINOG/pull/240), mergeaf7cce7, run47327400290 SUCCESS. 72 перевода; сейчас 5 комнат/12 окон, 18 комнат/Сыр обозначены разработкой. Public HTML/5 загрузок проверены, визуально — RU desktop/light. [Доказательства](docs/desktop/evidence/mouse-free-site-publication.json).
- Подготовлены 12 вариантов поиска: прежние4 + Baidu/Naver/Seznam/Cốc Cốc/Ecosia/Brave/Yahoo US/Yahoo JP. Новые8 ID локальные, syncv1 сохранён. Android61: 11 адаптеров подсказок; YahooJP — ручной поиск. Глазик входа/регистрации: пароль скрыт по умолчанию, сохранение курсора, remask в фоне, FLAG_SECURE.
- Control: вход из Дома desktop/mobile; серверная роль владельца управляет ID1. Права/отзыв устройств/recovery/audit ещё не реализованы; ID1 автоматически не активировать.
- Новая вкладка: страна → категории → сайты/иконки/партнёрки; draft/preview/publish/rollback, GLOBAL fallback/cache. Сохранять личные закладки/скрытия и явный выбор поиска.
- Экономика: 5 бесплатных/18 максимум, до одной дополнительной комнаты в день; earned/purchased/admin Сыр отдельно, idempotency/day cap; рейтинг earned. Покупка в обход дневного ограничения не решена. Billing/18 комнат пока не работают.
- Метрики: скачивания, установки и люди — разные величины. Online/active time/traffic/конверсии отдельно, со свежестью; отсутствие данных показывать «—».

## Постоянные правила

Код/CI: `jeep-jim/OSMINOG`; каналы: `jeep-jim/OSMINOG-Releases`; сайт: `mouse.black`. АвтоЦену, её доступы/runtime/файлы не трогать. Свой `osminog` и `/opt/osminog`, без root/sudo/старых административных исключений. [Правила](desktop/AGENTS.md); последнее прямое поручение важнее истории.

Бренд Mouse; Дом → комнаты → окна. Сохранять custom names/IDs, профили, partitions/cookies, signers/packages/AppIDs/update paths. Технические Mac `Trader OS`/Windows `Mouse Browser` не переименовывать. Agent/Local MCP/терминал/модели/TileSearch/Wallet/Web3 удалены; сайты ИИ остаются. Маскот/очки/Dock без поручения не менять.

Flash: encrypted signaling/STUN/direct RTC без TURN/file relay; 100000000000B на передачу, не облачная квота. Не все NAT/firewall соединяются; неизмеренную скорость не обещать. Mouse ID необязателен; пароль аккаунта не сохранять; vault локальный. Sync≤2MiB: layout/комнаты/обычные URL/закладки/вид, без файлов/captures/history/downloads/cookies/паролей/auth callbacks. Account profiles раздельные; logout — чистый гость; формы сохранять. Capture opt-in/default off, private/lock guards.

Mac ad-hoc: нет Developer ID/notarization/Touch ID entitlement. Защиту ОС/sandbox не отключать. VIDAA-сайт/Store/CSP не возвращать. TV APK для Android/Google TV; DLNA для поддерживаемых прямых media URL. Совместимость с физическим Hisense не подтверждена. История и исходные FAILURE остаются в Git и адресных задачах.
