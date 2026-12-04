# Mouse — рабочая сводка

04.12.2026 KRAT. **Срочное поручение60: удалить Порт с десктопа и показ экрана с Android; Android ТВ оставить отдельным разделом Дома. Исправить Mac chrome и сделать минимальный стеклянный Android-интерфейс.** [Текущая задача/критерии](docs/desktop/2026-12-04-mouse660-port-removal-glass-ui.md). Решение заменяет добавление Home Share в59 после жалобы владельца на подключение и лаги. Новые пакеты пока не опубликованы.

## Реализация60

База `2c30456617a6473ce8f395cae0b1ec8a3f35d867` из [PR241](https://github.com/jeep-jim/OSMINOG/pull/241); поиск/глазик сохранить. Ветка `mouse/ui60-port-retirement`, Mac/Android6.0.60, code660; updater fixture661 отдельно. Source/native/upgrade/public verification пока в работе. Старые59bytes неизменны.

Mac: зазор фона вместо линии, неактивные вкладки квадратной сетки alpha50%, активная прежняя; вернуть отступ/радиусы скруглённого режима; нижние иконки без постоянных подложек, норка без hover-квадрата; T+ и приглушённые цветные кнопки окна. Android: страница на весь экран под нижним стеклом с blur, AD/favicon/адрес/крестик, круглый счётчик окон текущей комнаты; меню Дома только при обзоре окон. Общий фон под системными краями, «комнаты», blur собственных диалогов. Макет — приложенные изображения; Figma отказала в доступе к слоям.

Удаление касается активных UI/menu/IPC/runtime/capture. Общий Flash остаётся files-only с signed identity, согласиями/кодом, grants/integrity/resume и Downloads. Обычные скриншоты сохраняются. Не возвращать Port/Home Share ради старых положительных тестов. Порядок: подготовить/проверить подписанный Android → Mac и его сайт → те же Androidbytes. Windows/Linux/iOS/TV APK не выпускать.

## Публичная база59

Source `ee6a2de3dac61a6409a2b97aea9a6e386331fb60`, `mouse/home-avatar-collection`; main отдельно содержит сайт/документы. Mac continuation47321634450/1 SUCCESS (47313060735/2 FAILURE сохранён); TV47322271019/1 SUCCESS/release469053800. Android prep47317010357/1; final47325751303/1 wholeSUCCESS/release469073549. [Полные доказательства](docs/desktop/evidence/mouse659-final-publication.json).

Android APK272303425B/SHA256 `e150fc6ea3d6b983444237f0c328f8224dd70db6f6aa8eb878f033ce19b4ad2c`; MacDMG SHA256 `3e723c573a8811f3b4736da5b2c81e7c7e2cd35e110f2b15a0c9fa818ff1ff56`. Сохранить Mac59/Android59/TV1.0.1/Windows56/Linux42. Полные ZIP/member/publicGET, подпись, обновления/HEAD/Range проверялись; AVD/CI не являются физической приёмкой. Владелец затем сообщил о проблемах Порта/показа.

Коллекция:30 персонажей,28 общих; Лев/Тая за второй ключ одного Mouse ID. Выбор/пропуск/смена/своё фото сохранены, официальный маскот исключён.

## Другие поручения

[Задача Control/страны/поиск](docs/desktop/2026-12-04-mouse-control-countries-search.md).

- WEB-FREE опубликован: [PR240](https://github.com/jeep-jim/OSMINOG/pull/240), mergeaf7cce7/run47327400290 wholeSUCCESS.72перевода без$3/oldtiers;5комнат/12окон сейчас,18/Сыр в разработке. PublicHTML/5downloads PASS, RU desktop/light визуально проверен. [Receipt](docs/desktop/evidence/mouse-free-site-publication.json).
- Подготовлены12поисковыхвариантов: прежние4+Baidu/Naver/Seznam/Cốc Cốc/Ecosia/Brave/Yahoo US/Yahoo JP. Новые8ID локальные, syncv1 сохранён. Android autocomplete и настоящий native preview ещё открыты. Общий глазик входа/регистрации defaultmasked, cursor/background/FLAG_SECURE guards.
- Control: вход из Дома desktop/mobile; серверная роль владельца управляет ID1. Делегирование/права/отзыв устройств/recovery/audit ещё не реализованы; ID1 автоматически не активировать.
- Новая вкладка: страна→категории→сайты/иконки/партнёрки, draft/preview/publish/rollback, GLOBAL fallback/lastgood cache; личные закладки/скрытия и явный поиск сохранять.
- Экономика:5free/18max, до1допкомнатывдень; earned/purchased/adminСыр раздельно, idempotency/account-daycap; рейтингearned. Покупкаобходcap ещё не решена. Billing/18комнат не работают.
- Метрики: downloads≠установки≠люди; online/active-time/traffic/конверсии раздельно со свежестью, нетданных«—».

## Постоянные правила

Код/CI только `jeep-jim/OSMINOG`, каналы `jeep-jim/OSMINOG-Releases`, сайт `mouse.black`. АвтоЦену и её доступы/runtime/файлы не трогать. Свой `osminog`/`/opt/osminog`, безroot/sudo/старыхadminисключений. [Правила](desktop/AGENTS.md); последнее прямое поручение важнее истории.

БрендMouse, Дом→комнаты→окна. Сохранять customnames/IDs, профили/partitions/cookies/signers/packages/AppIDs/updatepaths и предыдущие пакеты; техническиеMac `Trader OS`/Windows `Mouse Browser` не переименовывать. Agent/LocalMCP/терминал/модели/TileSearch/Wallet/Web3 удалены; сайтыИИ остаются. Маскот/очки/Dock безпоручения не менять.

Flash: encrypted signaling/STUN/directRTC безTURN/file relay;100000000000B на передачу, не cloudquota. Не всеNAT/firewall соединяются; неизмереннуюWANскорость не обещать. MouseID необязателен, пароль аккаунта не сохранять, vault локален. Sync≤2MiB только layout/комнаты/обычныеURL/закладки/вид, безфайлов/captures/history/downloads/cookies/паролей/auth callbacks. Раздельныеaccountprofiles, logoutчистыйгость, формы сохранять. Captureopt-in/defaultoff, private/lockguards.

Mac ad-hoc безDeveloperID/notarization/TouchID entitlement; защитуОС/sandbox не отключать. VIDAAудалена; сайт/Store/CSP не возвращать. TVAPK толькоAndroid/GoogleTV; DLNAтолькоподдерживаемыйпрямойmediaURL. ФизическаяHisenseсовместимость не доказана. История выпусков и исходныеFAIL остаются в Git/адресныхзадачах.
