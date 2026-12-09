# Mouse65 — отдельное восстановление прежней области

## Принятое поведение

После повторного входа Mouse ID получает текущую гостевую область без изменения её каталога, Chromium session или открытых WebContents. Существующее принятие текущей области не выбирает прежнюю область и не вызывает перезапуск. В панели Mouse ID отдельно появляется список прежних областей этого же локально подтверждённого владельца на этом устройстве. «Позже» скрывает предложение до следующего открытия панели.

«Восстановить…» открывает настоящий системный диалог. По умолчанию выбран «Отмена». Подтверждение сообщает, что текущие окна закроются, Mouse перезапустится, а незавершённый ввод на сайтах следует сначала сохранить. После явного выбора «Восстановить и перезапустить» применяется существующий порядок: остановка синхронизации → решения о сохранении документов → renderer/Main/Chromium flush → commit селектора → app.relaunch → обычный выход. Отмена документа, ошибка flush/commit или ошибка планирования перезапуска не завершают приложение; при ошибке relaunch селектор возвращается к предыдущему значению, если другой запрос его ещё не изменил.

## Селектор и границы владения

`mouse-profile-context.cjs` читает v1–v4 без переписывания при чтении. Новые изменения записывают v5 с прежними полями и `selectedStorage`. Значение должно совпадать с одной из `bindings` того же `accountId`; гостевой селектор имеет `selectedStorage:null`. Это позволяет выбрать старую область, сохранив более новую запись в истории. При старте v5 указывает на уже существующий обычный каталог: отсутствие или перенаправление не превращается в создание пустой области.

История включает только собственные bindings и существующий канонический `mouse-accounts/<тот же ID>` для старых версий. Чтение не создаёт каталоги, не меняет селектор, не копирует и не удаляет profile/cookie/vault данные. Имена каталогов не передаются renderer. Native service выдаёт случайные opaque IDs, действующие не более пяти минут и привязанные к текущему локальному владельцу, каталогу, epoch/logoutSerial и ревизии входа. Серверная доступность не требуется: право берётся из существующего `localIdentity()` с проверенной подписью сертификата, а не из сетевого bearer.

Выбор заново проверяет owner, точную запись селектора, membership, идентичность каталога и обычные компоненты пути. Символические ссылки отвергаются; Windows использует существующий native all-reparse-tag guard и удерживает leases каталога и control до commit. Время в списке — mtime существующего `workspace.json`, не заявленное время последнего выхода. Селектор остаётся локальным реестром владения в профиле ОС; это не дополнительная защита от владельца ОС, который вручную меняет собственные файлы.

## Локальные проверки продукта

Целевые suite-файлы: `mouse-665-workspace-restore.test.cjs`, `mouse-profile-context.test.cjs`, `mouse-account-ui.test.cjs`, `mouse-lifecycle.test.cjs`. Они исполняют реальный файловый селектор, настоящий exit controller и renderer controller в DOM fixture; отдельно проверяется настоящий PasswordVault с контролируемым криптопровайдером теста. Это portable regressions, не доказательство установленного приложения, OS Keychain, настоящих cookie Chromium или macOS UI.

Проверяются A → выход → B → выход → A, unchanged текущего каталога при входе, восстановление точного старого A, сохранение более нового binding, неизменность B bytes/inodes/mtime, legacy v1–v4, path/owner/stale/duplicate/expiry guards, default Cancel, Later, offline local owner, документная отмена, ошибки flush/commit/relaunch и rollback после смены auth во время записи.

## Обязательная installed acceptance — реализация проверки

Новая независимая проверка использует фактически установленный тот же DMG, source/run/attempt/package/ASAR/native-addon hashes, настоящий loopback HTTP+SQLite IdentityService, обычный IPC/UI и `app.relaunch`. Прежняя owner проверка и её четыре WRITE checks сохраняются. Новая проверка получает отдельные receipts, runner и independent reader.

1. A setup: настоящие страницы, WebContents, draft и cookies через Chromium; signup и сохранение site password через настоящие продуктовые APIs/UI. Явный logout закрывает процесс только через обычный save/exit.
2. B setup: новый гостевой каталог; настоящий signup B, собственные cookies и vault. Штатный logout создаёт следующий guest. После фактического завершения B внешний runner измеряет закрытые profile/cookie/vault файлы; следующий процесс получает разрешение продолжить только после этого измерения.
3. Return A: открыть текущие страницы и несохранённый ввод; настоящий login A оставляет PID, userData/sessionData, WebContents IDs/timeOrigin/navigation/drafts/rooms/cookies. История содержит старую A, не B. Native «Позже» и default «Отмена» сохраняют selector/current live snapshot. Отклонить неизвестный/чужой choice, затем устаревший choice после реального повторного входа. Offline list использует local owner.
4. Explicit restore A: реальный native click подтверждает отдельное переключение. Runner наблюдает завершение старого PID и появление нового. Новый процесс читает точный прежний A каталог, partition storagePath, реальные cookie/localStorage/комнаты; настоящий vault открывает старую A запись с отдельным авторизованным reveal. Более новая A и B сохраняются. B закрытые файлы сравниваются побайтно по реальным хешам.

`mouse-665-workspace-restore-smoke.cjs` вызывается обязательным продолжением owner fixture после прежних WRITE → READ → guest-read. `mouse665-workspace-restore-native.py` наблюдает ещё три отдельных PID: B → return-A → restored-A. Используются тот же установленный пакет, профиль и незавершённый HTTP/SQLite fixture. Первые четыре WRITE checks и прежние process/HTTP/geometry/pixel guards остаются обязательными. Дополнительная цепочка имеет отдельный предел360с; исходные сроки не изменены.

Для каждого native диалога архивируются Cocoa bounds/enabled/default button, реальные input receipts и screenshot без секретов. «Отмена» должна оставаться default с Return; восстановление требует фактически доставленных AppKit mouse down/up отдельной кнопки. Существующий CI observer только читает события и возвращает исходный `NSEvent`. Новый сценарий не подменяет ответ системного диалога.

Runner подтверждает pid/executable через `ps` перед работой каждого процесса и его фактическое завершение. Снимки файлов B и более новой A делаются внешним процессом после exit и до следующего acknowledgement; проверяются весь набор файлов, размеры, SHA-256, inode и mtimeNs. PasswordVault B создаётся реальными API и OS-protected device-save merge. Старый A vault сначала сравнивается с прежними encrypted bytes, затем открывается с явным ключом; чтение старой записи проходит отдельный production `authorize({id,purpose:'reveal'})` и одноразовый grant. Секрет не входит в receipts или screenshots. Последний процесс отзывает только disposable fixture session запросом сервиса и выходит обычным save/exit; это не дополнительный заявленный product logout.

`mouse665-workspace-restore-evidence.py` связывает raw receipts, хеши, chronology, native input и пять OS captures с exact source/package/execution. Его вызов обязателен в исходном owner reader: отсутствие продолжения блокирует PASS. Четыре прежние deny/restore записи HTTP остаются на своих местах; ещё две обязательны для offline history, включая фактический503 `/me`.

У macOS relaunch stdout/stderr дочерних процессов направляются в `/dev/null`: это явно делает [Electron44.5.0 `relauncher_mac.cc`](https://github.com/electron/electron/blob/v44.5.0/shell/browser/relauncher_mac.cc), blob `c03a299b2fdc3a990ead23575ec55b1350805e38`. Поэтому runner log проверяет непосредственно запущенный B, а оба настоящих relaunch проверяются по отдельным файлам entry/proof/exit и внешним `ps`, а не по отсутствующему stdout.

Независимое review исходного reader выявило Python boolean alias: `True == 1` и `False == 0` позволяли подменить числовые поля события. Исправление требует exact `int` для native event type/button/windowNumber, event source/target PID и связанных launch/input/button/capture/snapshot PID. Отрицательные проверки используют исходно корректные PID/windowNumber1, затем заменяют только число Boolean: отказ проверяет тип, а не случайное несовпадение значения. Доставка настоящих native clicks, ownership и сроки не изменены.

Локально пройдены 84 Node проверки затронутого восстановления/профиля/account UI/lifecycle/build и 41 Python проверка: 11 новых контрактов полного reader и отказов плюс 18 прежних owner reader и 12 native entrypoint. Эти проверки не являются установленным прогоном. Native compilation, фактическая доставка двух Cocoa clicks, все шесть процессов и screenshot evidence требуют следующего точного source run; на этом checkpoint нативная приёмка PENDING.
