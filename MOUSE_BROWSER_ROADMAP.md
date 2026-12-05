# Mouse — рабочая сводка

05.12.2026 KRAT. **Поручение61 — только Android: Флэш, Дом из Mouse.fig, безопасные края, иконки/подсказки12 поисковиков и читаемый тёмный Пульт.** [Задача и проверка](docs/desktop/2026-12-05-mouse661-android-figma-home.md). Mac/Windows/Linux/iOS/TV не менять и не выпускать.

## Android61 в работе

6.0.61/code661, fixture662; `mouse/android61-figma-home`. Не опубликован. Source13 `64e453703410be700747e4cdc277a8c460a7d0a3`, run47520202631/1: build PASS, layout4/4 PASS; единственный native FAIL — update-button: tap y2262 ниже ScrollView bottom2242. Для Source14 готово исправление видимости цели; затем полный CI. Mouse3 перенесён; YahooJP без подсказок.

Оригинальные иконки извлечены из доступного Figma: Дом с подписью сверху; Пульт/Свет снизу; «Комната N» только у выбранной комнаты; стрелки влево/вправо; 12 окон, остальные через нижнюю стрелку компактными строками. Flash: устранить перекрытие формы и текст по букве. Страница: статус/cutout, последний элемент над blur/поиском; прозрачные края с настоящим progressive blur. Профили, комнаты, окна, consent/Flash и клавиатурное восстановление сохранять. Приёмка — реальные Android bounds/taps/scroll/IME, обе темы, поворот, узкая ширина и увеличенный текст; CI не равно физическому телефону.

## Опубликованный релиз60

Ветка `mouse/ui60-port-retirement`, source `9641b69d560d044e3833b3259818e9432f78d31a`, база поиска/глазика `2c30456617a6473ce8f395cae0b1ec8a3f35d867` ([PR241](https://github.com/jeep-jim/OSMINOG/pull/241)). Mac/Android6.0.60, Android code660; fixture661 отдельно.

Source21: Mac47467106644/1 + audit47468637487/1 PASS; Android47469164140/1 + audit47471118945/1 PASS. Оба релиза6.0.60, сайт, подпись и сохранение профиля приняты в CI/AVD. История failures сохранена; physical acceptance не заявлена.

Удаление включает UI/menu/IPC/runtime/capture. Flash остаётся files-only с identity/consent/grants/integrity/resume/Downloads. Обычные скриншоты сохраняются. Не возвращать отменённое ради исторических тестов. Порядок релиза соблюдён: подписанный Android → Mac и сайт → те же Android bytes. Windows/Linux/iOS/TV APK не выпускать.

Desktop: Mac60/Win56/Linux42; [site audit](docs/website/2026-11-22-mouse-black-launch.md), DNS blocked.

## Предыдущая публичная база59

Предыдущие Mac/Android6.0.59 и TV1.0.1: [пакеты, подписи и история](docs/desktop/evidence/mouse659-final-publication.json). Старые bytes и остальные каналы сохранять.

Коллекция: 30 персонажей, 28 общих; Лев/Тая за второй ключ Mouse ID. Выбор/своё фото сохранять; официальный маскот исключён.

## Сохранённые поручения

[Control, страны, поиск и экономика](docs/desktop/2026-12-04-mouse-control-countries-search.md).

- Сайт без $3 опубликован: [PR240](https://github.com/jeep-jim/OSMINOG/pull/240), mergeaf7cce7, run47327400290 SUCCESS. 72 перевода; сейчас 5 комнат/12 окон, 18 комнат/Сыр обозначены разработкой. Public HTML/5 загрузок проверены, визуально — RU desktop/light. [Доказательства](docs/desktop/evidence/mouse-free-site-publication.json).
- Подготовлены 12 вариантов поиска: прежние4 + Baidu/Naver/Seznam/Cốc Cốc/Ecosia/Brave/Yahoo US/Yahoo JP. Новые8 ID локальные, syncv1 сохранён. Android autocomplete включён в61; native preview пока открыт. Глазик входа/регистрации: пароль скрыт по умолчанию, сохранение курсора, remask в фоне, FLAG_SECURE.
- Control: вход из Дома desktop/mobile; серверная роль владельца управляет ID1. Права/отзыв устройств/recovery/audit ещё не реализованы; ID1 автоматически не активировать.
- Новая вкладка: страна → категории → сайты/иконки/партнёрки; draft/preview/publish/rollback, GLOBAL fallback/cache. Сохранять личные закладки/скрытия и явный выбор поиска.
- Экономика: 5 бесплатных/18 максимум, до одной дополнительной комнаты в день; earned/purchased/admin Сыр отдельно, idempotency/day cap; рейтинг earned. Покупка в обход дневного ограничения не решена. Billing/18 комнат пока не работают.
- Метрики: скачивания, установки и люди — разные величины. Online/active time/traffic/конверсии отдельно, со свежестью; отсутствие данных показывать «—».

## Постоянные правила

Код/CI: `jeep-jim/OSMINOG`; каналы: `jeep-jim/OSMINOG-Releases`; сайт: `mouse.black`. АвтоЦену, её доступы/runtime/файлы не трогать. Свой `osminog` и `/opt/osminog`, без root/sudo/старых административных исключений. [Правила](desktop/AGENTS.md); последнее прямое поручение важнее истории.

Бренд Mouse; Дом → комнаты → окна. Сохранять custom names/IDs, профили, partitions/cookies, signers/packages/AppIDs/update paths. Технические Mac `Trader OS`/Windows `Mouse Browser` не переименовывать. Agent/Local MCP/терминал/модели/TileSearch/Wallet/Web3 удалены; сайты ИИ остаются. Маскот/очки/Dock без поручения не менять.

Flash: encrypted signaling/STUN/direct RTC без TURN/file relay; 100000000000B на передачу, не облачная квота. Не все NAT/firewall соединяются; неизмеренную скорость не обещать. Mouse ID необязателен; пароль аккаунта не сохранять; vault локальный. Sync≤2MiB: layout/комнаты/обычные URL/закладки/вид, без файлов/captures/history/downloads/cookies/паролей/auth callbacks. Account profiles раздельные; logout — чистый гость; формы сохранять. Capture opt-in/default off, private/lock guards.

Mac ad-hoc: нет Developer ID/notarization/Touch ID entitlement. Защиту ОС/sandbox не отключать. VIDAA-сайт/Store/CSP не возвращать. TV APK для Android/Google TV; DLNA для поддерживаемых прямых media URL. Совместимость с физическим Hisense не подтверждена. История и исходные FAILURE остаются в Git и адресных задачах.
