# Mouse — рабочая сводка

04.12.2026 KRAT. **Mac/Android6.0.59 и Mouse TV1.0.1 опубликованы. Следующие поручения: бесплатный сайт без $3, Mouse Control, новая вкладка по странам/партнёркам, региональный поиск/выдача и глазик пароля Mouse ID.** [Активная задача и критерии](docs/desktop/2026-12-04-mouse-control-countries-search.md). Новые функции не включены в уже опубликованные59 bytes.

## Опубликованный59

Продуктовый source **`ee6a2de3dac61a6409a2b97aea9a6e386331fb60`**, ветка `mouse/home-avatar-collection`; main содержит отдельную историю сайта. [Исходные решения59](https://github.com/jeep-jim/OSMINOG/blob/ee6a2de3dac61a6409a2b97aea9a6e386331fb60/docs/desktop/2026-12-04-mouse59-tv-controls.md).

Mac continuation **47321634450/1 SUCCESS**, прежний47313060735/2 FAILURE сохранён. TV **47322271019/1 SUCCESS**, release469053800. Android sealed prep47317010357/1 SUCCESS; final **47325751303/1 SUCCESS**, включая website, release469073549. Порядок Mac → TV → те же Android bytes соблюдён. Publisher **`7c61d2a68a54ab7c30ea4f6c7db1bee206085533`** меняет только два reviewed pins.

APK272303425B/SHA256 `e150fc6ea3d6b983444237f0c328f8224dd70db6f6aa8eb878f033ce19b4ad2c`. Полные final ZIP/вложенный evidence/public APK, подпись,58→59/TV1→1.0.1 и карточки/HEAD/Range проверены; [итоговые доказательства](docs/desktop/evidence/mouse659-final-publication.json). Registry mainb958e22 изменил только Android feed; Mac59/Windows56/Linux42/TV1.0.1 сохранены. AVD/CI не физические телефоны/ТВ: physicalPhoneVerified=false, physicalTvVerified=false, fullAcceptance=false.

Коллекция:30 персонажей,28 общих; Лев/Тая за второй ключ одного Mouse ID. Выбор/пропуск/смена/своё фото сохранены, официальный маскот исключён.

## Новые работы

Source `2c30456617a6473ce8f395cae0b1ec8a3f35d867`, [PR241](https://github.com/jeep-jim/OSMINOG/pull/241) draft; native PENDING.

- **WEB-FREE опубликован:** [PR240](https://github.com/jeep-jim/OSMINOG/pull/240), mergeaf7cce7/run47327400290 wholeSUCCESS. 72 перевода, без$3/oldtiers;5комнат/12окон сейчас,18/Сыр в разработке. PublicHTML и5downloads PASS; RU desktop/light визуально проверен. [Receipt](docs/desktop/evidence/mouse-free-site-publication.json).
- **Control:** вход из Дома desktop/mobile, серверная роль владельца управляет ID1. Делегирование ещё не реализовано; ID1 автоматически не активировать. Права/отзыв устройств/recovery/audit обязательны.
- **Новая вкладка:** страна → категории → сайты/иконки/партнёрки; draft/preview/publish/rollback, GLOBAL fallback и last-good cache. Личные закладки/скрытия и явный выбор поиска сохранять.
- **Поиск:**12 вариантов: прежние4 и Baidu/Naver/Seznam/Cốc Cốc/Ecosia/Brave/Yahoo US/Yahoo JP. Desktop/Android/TV source готов, native/новый выпуск отдельно. Новые8 IDs локальные, прежний sync v1 сохранён. Android autocomplete и настоящий native preview ещё открыты.
- **Mouse ID:** добавить глазик справа в общем поле входа/регистрации desktop/Android, default hidden; сохранить текст/курсор, скрывать при закрытии/блокировке, прежние auth/FLAG_SECURE guards.
- **Экономика:**5 бесплатных комнат, максимум18; до1 дополнительной комнаты в день за задания. Earned/purchased/admin Cheese раздельны; идемпотентные награды и account/game_day cap. Рейтинг earned, без покупок и служебных начислений. Обход daily cap покупкой ещё не решён. Billing/18 комнат пока не работают.
- **Метрики Control:** downloads/установки/аккаунты/online/время/traffic/конверсии раздельно, со свежестью и погрешностью; нет данных «—».

## Сохранить поведение59

Дом → комнаты → окна; Флэш только файлы, отдельный Порт показывает Дом, Android также ТВ/пульт. Последнее решение заменило удаление Порта. Старые USB/ADB/companion/desktop-TV discovery не возвращать. Сохранять custom names/IDs, явное согласие/сверку кода, серверный code-only24ч после двух отказов, недавние соединения, PIN-lock TV playback, durable Downloads/history и bounded память/IO. Подробные принятые требования — в source59/desktop/AGENTS.md и задаче по ссылке выше.

## Постоянные правила

Код `jeep-jim/OSMINOG`, выпуск `jeep-jim/OSMINOG-Releases`, сайт `mouse.black`. Бренд Mouse; AppID/packages/signers/partitions/cookies/окна/комнаты/профили/update paths и прежние пакеты сохранять. Технические Mac `Trader OS`/Windows `Mouse Browser` не переименовывать. [Правила](desktop/AGENTS.md); последнее прямое решение важнее старой истории.

АвтоЦену и её доступы/runtime/файлы не трогать; только `osminog`/`/opt/osminog`, admin-исключения закрыты. Agent/Local MCP/терминал/модели, Tile Search/Wallet/Web3 удалены; сайты ИИ остаются. Маскот/очки/Dock отдельно не менять. Android launcher58 glass-look, не true blur.

Flash: encrypted signaling/STUN/directRTC без TURN/file relay;100000000000B **на передачу**, grants/integrity/resume; desktop receive требует hard links. Не все NAT/firewall соединяются, неизмеренную WAN-скорость не обещать. Mouse ID необязателен, пароль аккаунта не хранить, vault локален. Mac ad-hoc без DeveloperID/notarization/TouchID entitlement; защиту ОС/sandbox не отключать.

Sync≤2MiB: layout/комнаты/обычные URL/закладки/вид; без файлов/captures/history/downloads/cookies/паролей/auth callbacks. Account profiles раздельны, logout чистый гость, живые формы сохранять. Capture opt-in/defaultoff, private/lock guards.

VIDAA удалена по решению владельца; старые URL404, сайт/Store/CSP не возвращать. APK TV только Android/Google TV; DLNA — поддерживаемый прямой media URL, не произвольная страница. Физическая совместимость Hisense не доказана. [Прежние58](docs/desktop/2026-12-03-mouse-port-android-mac-recovery.md), [iOS отдельно](docs/desktop/2026-12-01-mouse-port-ios-architecture.md), [сайт](docs/website/2026-11-22-mouse-black-launch.md); остальная история в Git.
