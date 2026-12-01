# Mouse 6.0.51 — переход к управлению Android

## Поручение и наблюдение

01.12.2026 (KRAT), продолжение [выпуска50](2026-12-01-mouse650-port-connection.md). Владелец сообщает: телефон подключился по Wi-Fi, ввод недоступен, чекбокс «Разрешить управление» выключен, разрешение записи экрана macOS не помогло. Требование — довести управление с погашенным физическим дисплеем; иначе функцию удалить. Работа продолжается в существующем Mouse, только macOS arm64. Windows46, Linux42, профили, подписи/пакеты предыдущих выпусков сохраняются. АвтоЦена не входит в задачу.

На присланном снимке: «Android · Wi-Fi», «Разблокируйте телефон, чтобы продолжить», «Включите управление в приложении Port на телефоне». Эти строки исходников50 относятся к `android-lan`, то есть приложению-компаньону. Снимок не доказывает отказ USB, отсутствие Accessibility-разрешения или блокировку PIN. В `PortService.locked()` погашенный дисплей (`!isInteractive`) также вызывает паузу. macOS Screen Recording используется отдельным захватом окна Mac и не выдаёт разрешение ввода Android.

## Подтверждённые дефекты

1. В companion UI любое `phoneControl.enabled=false` объяснялось отсутствием разрешения на телефоне, хотя поля состояния отдельно различают паузу, Accessibility, consent и готовность захвата.
2. Из такого сеанса нет очевидного перехода к прямому Android-подключению; два разных Wi-Fi-режима не объясняют различие в работе с дисплеем.
3. Возобновление старого LAN-показа во время настройки прямого подключения может закрыть диалог, когда пользователь разблокировал телефон для разрешения отладки.
4. Сохранённое, но отсутствующее устройство скрывает подсказку подключения без кабеля.
5. Прямой scrcpy отбрасывает серверный вывод. Его известный отказ `INJECT_EVENTS` может оставлять видео работающим без понятного сообщения об отказе ввода. Это отдельный подтверждённый пробел диагностики, не установленная причина данного TECNO.

## Изменения51

- В companion-панели и её паузе — явное действие «Подключить управление», открывающее основной Android-маршрут; разные подсказки для выключенного/заблокированного телефона, отсутствующих разрешений и остановленного показа.
- Переход удерживает диалог открытым, пока старый LAN-сеанс возобновляется. Старый сеанс заменяется только после явного выбора реального Android-устройства. Закрытие настройки не выдаёт новых разрешений.
- Параметры следующего прямого подключения включают ввод и гашение дисплея; пользователь видит их в настройке. Companion сохраняет свои отдельные согласия и ограничения.
- Прямой сеанс получает transport только из результата обнаружения ADB: USB, Wi-Fi, emulator или неизвестно. Renderer не назначает его самостоятельно.
- Ограниченная диагностика точной upstream-сигнатуры отказа ввода: фиксированная ошибка, остановка сеанса и восстановление дисплея; произвольный stdout/stderr, введённый текст и соседние диагностические строки не выходят в UI/отчёты.
- Отдельный `route` UI-gate проверяет переход от paused companion к прямому первому кадру, ввод и display-power, включая позднее возобновление старого сеанса. Это управляемый браузерный fixture; физический USB/TECNO он не проверяет.

## Архитектура и пределы

Прямой Android использует pinned scrcpy5.0.1, H.264, control socket и штатный `displayPower` (type10), `keep_active=true`, восстановление дисплея при остановке. Это гашение физического дисплея, а не обход защитной блокировки. Android11+ допускает первичное сопряжение через системный Wireless debugging QR, USB — отдельный вариант. Успешное сопряжение не объявляется живым экраном: нужны фактически обнаруженное устройство, явный выбор и нарисованный кадр.

Companion остаётся отдельным способом с включённым дисплеем. Не убираем MediaProjection/Accessibility/consent guards ради имитации полного управления. [iOS](2026-12-01-mouse-port-ios-architecture.md) сохраняет отдельную архитектуру; ReplayKit не даёт произвольного межприложенческого ввода.

Первичные источники: [scrcpy5.0.1 display/keep-active](https://github.com/Genymobile/scrcpy/blob/v5.0.1/doc/device.md), [точный отказ InputManager](https://github.com/Genymobile/scrcpy/blob/v5.0.1/server/src/main/java/com/genymobile/scrcpy/wrappers/InputManager.java), [ADB Wi-Fi pairing/auto-connect](https://android.googlesource.com/platform/packages/modules/adb/+/refs/heads/main/docs/dev/adb_wifi.md), [MediaProjection lifecycle](https://developer.android.com/media/grow/media-projection).

## Проверка и выпуск

Ветка `mouse/port51-control-route`, база свежего main `4540322a433161a0a5fc0417c0f44bb3a3dd3565`. Проверки адаптера, контроллера прямого подключения и ввода: 53/53 PASS, включая точный отказ Android, восстановление дисплея, transport из backend и очистку при disconnect. Version-bound651 Python:22/22 PASS; package:7/7 PASS; install/LAN/updater-driver:18/18 PASS. Новый extractor фактически проверил скачанный опубликованный companion50, его APK/hash/package/version. Ниже сохранены последовательные неуспешные проходы и итоговая успешная проверка точного source.

Для выпуска обязательны текущие native scrcpy/companion, Mac UI/RTC, реальное обновление50→51 и сохранность профиля, готовность Mouse ID/Flash, binder и полный публичный DMG. Итоговые результаты приведены ниже. `physicalPhoneVerified=false`, `fullAcceptance=false`: доступ к физическому TECNO владельца отсутствует, CI не заменяет проверку его телефона.

### Первый CI-проход

Source `771838ff6af4b780c7607e68df952ce881e552bd`, run `46568228065`, early UI job `142372514322`: сценарий остановился на повторном `hover(.port-media)` при уже открытом меню. Playwright сообщил, что `port-route-help` перехватывает pointer; это ошибка последовательности автоматического прохода, а не подтверждённый отказ Android. Artifact `15449063224` (170861B, SHA256 `3b4a919ed9169549801faff606f33627cdbdd3ccf81f196d3a820c2353507cab`) сохраняет первые screenshots и failure. Helper теперь проверяет, открыто ли меню, до hover; перед жестом меню явно закрывается. Assertions, sandbox и обязательные gates не ослаблены. Этот run не используется для выпуска; нужен полный проход следующего source.

### Второй CI-проход

Source `53db1e80f7d97da835e282e470ac1b7d99ba54cf`, run `46568584920`, early UI job `142373795583`: первые четыре route-проверки прошли, пятая остановилась при ожидании QR. Её fixture оставлял `pairing.available=false`; продукт корректно не создавал QR недоступного адаптера. Настройка fixture приведена к существующему ease-сценарию с доступным Wireless debugging. В старом control-сценарии перед отрицательной проверкой ввода меню теперь также явно закрывается.

Artifact `15448039616`:671954B, SHA256 `a2922f4055e3d4acc79abbbde4149f99ff628e2f5ea07826184cd0f09d5151d8`. На фактическом screenshot прямого мастера выявлен product-дефект: справа оставались шаги companion и «Телефон подключён» от старого LAN-сеанса. При directSetup эти подсказки скрыты; обе ветки resume проверяют фактическую невидимость. Условия разрешений и видеозахвата не меняются. Android build этого run успешен, Mac skipped; результаты не переносятся в следующую сборку.

### Третий CI-проход и независимая сверка baseline

Source `5651cbadf6b457db0d5aa267ccb4e3d09df9dff1`, run `46569116377`, UI job `142375600978`: route5/5 PASS, `pageErrors=[]`, sandbox сохранён, три source hashes совпали. Следующий ease-gate выявил излишнюю высоту готового подключения: guide показывался даже при найденном USB. Восстановлено скрытие guide при `devices.length>0`; при нуле реальных устройств и stale saved phone он остаётся доступным. Порог компактности сохранён. Artifact `15449710739`:778810B, SHA256 `3ede7459985fe8a9a570852bc41559476584c8c72306fff24bf83129fd71b313`. Полный UI не пройден, старые artifacts не используются для выпуска.

Read-only сверка native-adapter обнаружила оставшийся SHA baseline49 в `mouse651-android-native.py`, несовместимый с уже проверенным extractor50. Нужный опубликованный APK50:129674B, SHA256 `18b98b2b15b59527bdd37ee03b029d772a93a8ea7344e01a136d3675b17d0dc2`, version650/6.0.50, source `bf38a7553646c8643d8cd20c18dfea48fffb9772`. Исправлена точная константа и добавлена межкомпонентная проверка baseline; это исправление инфраструктуры проверки обновления, не диагноз TECNO. Первые targeted tests не обнаружили это расхождение, поэтому не означали native acceptance.

После исправления baseline targeted native evidence suite:16/16 PASS, включая новый contract test фактического50 APK/ZIP/source/version и перехода650→651. Остальные651 baseline pins сверены без новых расхождений.

### Четвёртый CI-проход

Source `edd40a1440c2bbaf0273080dd1edc7440c86ea35`, run `46569722086` attempt1: early Mac15 UI job `142377547695` SUCCESS, все34 проверки (route5/ease7/direct7/repair8/control7), hashes/raw reports/визуальные RU/EN/compact проверены. Artifact `15448883998`:3095939B, SHA256 `f4686580287d2bd09aa99fd00ca90a6813212b7b166635700d3a312a8fc17bfd`.

Mac26 job `142378012823` остановился в core tests до сборки/установки: новый stale-server test ждал лишь один event-loop turn после двух TCP-записей; в момент assert fixture получил одно из двух сообщений. Оба новых теста теперь ждут фактического декодирования двух key messages по событию с timeout2000мс; строгий count2 сохранён, sleep не добавлен, runtime не изменён. Targeted suite20/20 PASS.

Native job `142378012857` не запустил эмулятор: sdkmanager сообщил `Error on ZipFile unknown archive` при подготовке Google APIs Intel x86_64 Atom System Image. Это отказ prerequisite, не native assertion; причина содержимого архива не установлена. Пакет companion и18 Java protocol tests этого run прошли. Назначен один следующий полный exact-source проход после test-fix; повторный такой SDK-отказ потребует отдельной диагностики, а не бесконечных перезапусков. Ни candidate, ни успешного native/Mac proof у этого run нет.

## Проверенная сборка51

Итоговый product source `f5654127b6e4da2e790de7f358cd66aafa052cd5`, [run46570426243 attempt1](https://github.com/jeep-jim/OSMINOG/actions/runs/46570426243/attempts/1) — **SUCCESS**, все четыре jobs текущего source. Android build142379915017:18 Java checks; early Mac15 UI142379915334:34/34; native Android142380371742:16 scrcpy+10 companion; Mac26 ARM64142384210494:core/UI/RTC/build/actual updater/profile/binder PASS. Подготовка API35 в этом запуске успешна; постоянное устранение неизвестной причины прежнего ZIP-отказа не заявляется.

Независимо сверены141 bound raw reports,32 source files, происхождение/размер/SHA трёх архивов и все четыре candidate files. [Сверка исходников и пакетов](evidence/mouse651-source-verification.json), [Android](evidence/mouse651-native-inspection.json), [Mac](evidence/mouse651-mac-inspection.json), [early UI](evidence/mouse651-ui-inspection.json), [CI provenance](evidence/mouse651-ci-provenance.json), [неизменённый manifest сборки](evidence/mouse651-build.json).

- Candidate15450617640:293369044B, SHA256 `4d0b29bf775c49d15ecec080f4fa0a54b64c1892bac80105745da7638173524a`.
- Native15450930965:828586B, SHA256 `5d8790b0919823ad341246c814d6af84dec2aa67f8687e568741a29bbce34a25`.
- Mac15449504763:4173064B, SHA256 `1ee2dc109bd4fc997c701f5297ccb84db852ed527a3459409edb39021b22b8d3`.
- DMG146944770B, SHA256 `6aecac29c823c25f5f1dea93f24e27c6c0334b96ee85b8e5fe39ae85e5229c52`.
- ZIP146999653B, SHA256 `38e975ad870b5371d61cc4344de5012e45e34d3f4d2b9c322e643c9183a531c8`.

Scrcpy raw SurfaceFlinger показывает Off во время tap, held-drag, Unicode/Backspace и On после stop;181 H.264 кадров720×1280. Companion50→51 сохранил signer, UID10211, firstInstallTime, CE/DE inodes; после locked наблюдения были508 кадров, после восстановления513, затем native tap. Проверка относится к эмулятору API35.

Mac50→51 прошёл через настоящие Settings/download/install кнопки, четыре native процесса, корректный выход и восстановление изолированного keychain, два сценария сохранения профиля по пяти полям. В raw keychainScope сохранён старый текстовый label «native49 -> native50»; он не используется как свидетельство версии. Реальные package/process/profile records подтверждают50→51. Исходные отчёты не переписаны.

Publisher `e0ae38d147b55bbfd0e30201b2cbb82497e4d037`: offline verification PASS, feature preflight46573068528 SUCCESS без публикации; main publication46573148370 после свежего CAS. Сохраняются50/49 assets/tags и Windows46/Linux42. Для чтения двух точных GitHub metadata GET разрешён токен текущего publisher job; сайт, raw feeds и installer HEAD/Range/full GET остаются анонимными, redirects запрещены. Это не устанавливает причину прежнего403 в50.

## Публикация51 — 1 декабря 2026

[Publisher run46573148370 attempt1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46573148370/attempts/1) завершён **SUCCESS** в04:10:37UTC (11:10:37KRAT). Preflight142388955568 и owner-update142389044832 успешны; отдельно прошли готовность Mouse ID/Flash, публикация exact candidate, проверка публичного сайта и полных байтов DMG. Повторной публикации не выполнялось.

[Release464266736](https://github.com/jeep-jim/OSMINOG-Releases/releases/tag/quadro-macos-v6.0.51-arm64) опубликован04:06:07UTC (11:06:07KRAT), draft=false, prerelease=true, target e0ae38d147b55bbfd0e30201b2cbb82497e4d037. Пять assets: Mouse DMG146944770B, Mouse ZIP146999653B, legacy Quadro DMG с теми же байтами, mouse-build.json32091B и SHA256SUMS.txt304B. Manifest unchanged SHA256 `8ce918fb766a7c8e42d7c3994c72a38f889f8b8ff709f9d301fd4332532d54c7`; опубликованные SUMS SHA256 `f14ee45fe477e50024fad5509e61aac5f7cf65e22040122d2e8df2e48956d5c3` включают legacy alias. ZIP/DMG hashes совпадают с проверенной сборкой выше.

Канал Mac обновлён коммитом `0167930d91500d7477703f2c2839c6dd2ecc320a`, parent e0ae38d1. Свежий readback канала подтвердил6.0.51, darwin/arm64, исходный source f5654127 и run46570426243, размер/хеш DMG и fullAcceptance=false. Исходный product source не подменён последующим документационным checkpoint.

[Исходный publisher receipt](evidence/mouse651-online-publication.json):131004B, SHA256 `be7477f47017cbddeb90d90e46f32cd5f0080c2cdbac7a1eb374abf42ddb735f`. [Отдельный финальный public receipt](evidence/mouse651-public-downloads.json):50029B, SHA256 `c3c24b283e3a4e743f155bb973f4ab9d13e650ffed928655cb952ad42bcc6a36`, завершён04:10:34.298823UTC (11:10:34KRAT), ok=true/siteVerified=true/websiteVerified=true. В первом receipt websiteVerified=false сохранён: он записан до отдельного успешного публичного шага.

Фактический анонимный HEAD200/Range206/full GET200 https://mouse.black/downloads/Mouse-Browser-6.0.51-mac-arm64.dmg:146944770B, SHA256 `6aecac29c823c25f5f1dea93f24e27c6c0334b96ee85b8e5fe39ae85e5229c52`, полное чтение7.601с. Сайт, /ru/, /en/, downloads-current.js и каталоги до/после согласованы; Last-Modified каталога04:10:09UTC. Mac feed blob321d0f45cb78ec94eced7f5a24703bfe3bffc906. Сохранены exact Mac50/49 releases/tags и остальные registry blobs; Windows46/Linux42 не скачивались повторно.

Receipt artifact15451801573:4978248B, SHA256 `a4b9e8e107b417ab15a80c25a65d6dd100c190618d017450b5c55fa2a8003787`; происхождение/current run-attempt-job, время, восемь ZIP members и raw report hashes проверены отдельно. [Metadata provenance](evidence/mouse651-publication-provenance.json), [независимая сверка](evidence/mouse651-independent-publication.json), [34 проверки второго прочтения](evidence/mouse651-publication-inspection.json), [готовность служб](evidence/mouse651-public-services.json). Повторный full GET при локальном чтении отчётов не выполнялся; это проверка исходных доказательств успешного CI, а не новый запуск установщика.

## Путь подключения в51

1. В Mouse открыть «Настройки», рядом с версией нажать «Проверить» и установить6.0.51. Альтернатива — [Mac arm64 DMG](https://mouse.black/downloads/Mouse-Browser-6.0.51-mac-arm64.dmg).
2. В существующей панели телефона нажать «Подключить управление». При обнаруженном устройстве — «Открыть телефон» в его карточке.
3. Если устройства нет, «Подключить без кабеля» открывает инструкцию Android11+: одна сеть Wi-Fi, системные «Для разработчиков» → «Беспроводная отладка» → «Подключить устройство с помощью QR-кода». Код сканируется из этого системного экрана. QR приложения Port относится к другому способу. При уже найденном устройстве альтернативный вход — «Другие способы подключения» → «QR для беспроводной отладки».
4. После обнаружения выбрать реальный телефон и нажать «Открыть телефон». CTA заранее включает «Разрешить управление» и «Гасить дисплей телефона» в «Настройки изображения и управления» для следующего прямого сеанса.
5. В меню телефона ожидается «Прямое управление Android · Wi-Fi» либо «… · USB». Проверить обычное нажатие, прокрутку и ввод текста. Физический дисплей гасится средствами Mouse; защитная блокировка/PIN не обходится.

Фактическое беспроводное сопряжение и дальнейшая работа конкретного TECNO владельца этим выпуском пока не подтверждены. Сохраняются physicalPhoneVerified=false, fullAcceptance=false и freshPublisherInstallVerified=false. Выпуск закрывает подтверждённые ошибки маршрута/состояния и прошёл перечисленные native/package/public проверки; приёмка телефона владельца остаётся отдельным наблюдением.

## Продолжение по новому отзыву

После публикации51 владелец сообщил, что окно настройки постоянно прыгает вверх-вниз. Номер установленной версии на новом снимке не показан. В актуальном51 подтверждена конкретная цепочка фонового ADB-поиска, меняющая высоту диалога; прежние UI-проверки не проверяли геометрию между тиками. Работа продолжается в [задании52](2026-12-01-mouse652-stable-port-setup.md), опубликованные51/50/49 не переписываются.
