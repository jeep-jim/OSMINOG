# Mouse — рабочая сводка

05.12.2026 KRAT. **Срочное поручение60: удалить Порт с десктопа и показ экрана с Android; оставить отдельный ТВ в Доме Android. Исправить панели Mac и стеклянный интерфейс Android.** [Задача и приёмка](docs/desktop/2026-12-04-mouse660-port-removal-glass-ui.md). Это последнее прямое решение владельца после неудачного подключения и задержек. Новые пакеты ещё не опубликованы.

## Текущий кандидат60

Ветка `mouse/ui60-port-retirement`, source `497f250b508af2f308f309ba848df36c20dcf28e`, база поиска/глазика `2c30456617a6473ce8f395cae0b1ec8a3f35d867` ([PR241](https://github.com/jeep-jim/OSMINOG/pull/241)). Mac/Android6.0.60, Android code660; fixture661 отдельно.

Source16: Android 47422651835/1 и Mac 47422651794/1 выполняются. Два Kotlin-теста: согласование HTTPS-кадра и диагностика аватара; product прежний, peer 8/8 PASS. Source15: Mac SUCCESS, Android FAILURE avatars/glass до keyboard/layout/credentials; IME 0→1 — metadata. Publisher: 40 файлов, 204/204 PASS, tree 599a0f без ref, NOT_READY. Выпуск 60 не начат.

Mac: зазор фона под шапкой; неактивные вкладки сетки alpha50%, активная прежняя; отступ/радиусы скруглённого режима; нижние иконки без постоянных фонов, норка без hover-квадрата; T+, приглушённые цветные кнопки окна и восстановленная подложка новой вкладки.

Android: сайт под нижним стеклом с blur; AD/favicon/адрес/крестик и круглый счётчик окон комнаты; верхнее управление только в обзоре. Общий фон под системными краями, «комнаты», blur своих диалогов. Макет — изображения владельца; доступа к слоям Figma нет.

Удаление включает UI/menu/IPC/runtime/capture. Flash остаётся files-only с identity/consent/grants/integrity/resume/Downloads. Обычные скриншоты сохраняются. Не возвращать отменённое ради исторических тестов. Порядок: проверить подписанный Android → Mac и сайт → те же Android bytes. Windows/Linux/iOS/TV APK не выпускать.

## Публичная база

Mac/Android6.0.59, source `ee6a2de3dac61a6409a2b97aea9a6e386331fb60`. Mac47321634450/1 SUCCESS; TV47322271019/1 SUCCESS, TV1.0.1; Android prep47317010357/1, final47325751303/1 whole SUCCESS. [Хеши, подписи, полные проверки и история отказов](docs/desktop/evidence/mouse659-final-publication.json). Старые пакеты и каналы сохранять. CI/AVD не подтверждают работу на физических устройствах владельца.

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
