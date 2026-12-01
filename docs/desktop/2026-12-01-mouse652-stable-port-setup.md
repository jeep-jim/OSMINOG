# Mouse 6.0.52 — неподвижное окно настройки Port

## Поручение и подтверждённый дефект

01.12.2026 (KRAT), продолжение [опубликованного51](2026-12-01-mouse651-port-control-route.md). Пользователь сообщает: окно настройки примерно каждую секунду подпрыгивает вверх-вниз, почти невозможно настроить телефон. На снимке пустой список обнаруженных Android, «Подключить без кабеля», параметры следующего соединения и сфокусированный заголовок «Другие способы подключения». Версия установленного приложения на снимке не показана. Продолжаем управление Android в существующем Mouse, только Mac arm64; удаления функции не было.

В source51 f5654127b6e4da2e790de7f358cd66aafa052cd5 подтверждена цепочка: open() запускает секундный timer, каждый третий tick вызывает refreshDevices(). Перед и после ADB он меняет devicesBusy и делает render(). При пустом списке renderDevices() временно добавляет «Ищем телефон…» с min-height84px. Auto-height диалог с margin:auto меняет вертикальное положение. Статический снимок не устанавливает точную частоту колебаний на компьютере пользователя.

Дополнительно renderConnection() при каждом обновлении принудительно меняет раскрытие USB-подсказки; renderDevices() пересоздаёт неизменные списки через replaceChildren(), теряя фокус на кнопках. Явные scrollIntoView относятся к действиям пользователя; причина периодических скачков им не приписывается.

## Исправление и проверка

Задача: сохранять геометрию пустого результата во время фонового поиска, раскрытые настройки, фокус и прокрутку при неизменных данных. Реальные изменения устройств и явные команды подключения должны продолжать работать. Без обхода разрешений, sandbox или отключения обнаружения.

Ветка mouse/port52-stable-setup. Новый UI regression должен измерять реальные dialog.top/height и положения действий до, во время и после отложенного ответа ADB через настоящие периодические тики; отдельно проверить details.open, focus и scroll при пустом/непустом результате. Прежние34 UI-проверки сохраняются. До исполнения этот сценарий не считается пройденным.

Далее обязательны exact source native Android, Mac UI/RTC, обновление51→52 с сохранением профиля, проверка пакета/канала/служб и полных публичных байтов. Пакеты51/50/49 и Windows46/Linux42 сохраняются. physicalPhoneVerified=false/fullAcceptance=false: реальный TECNO не доступен для проверки. Результаты и публикация52 пока отсутствуют; добавляются по фактическим доказательствам.

## Подготовленное исправление

Рабочая база после сохранения итогов51 — main `000dd6406b90a66901a6ac8df5c28f5da1dba4ce`. В коде убран меняющий высоту busy-placeholder; поиск обозначается aria-busy и абсолютной точкой внутри существующей кнопки без изменения её текста/размеров. Строки обнаруженных и сохранённых телефонов обновляются по ID, а не пересоздаются при каждом ответе. Фоновый поиск сам по себе больше не отключает кнопки. Пользовательское раскрытие USB-подсказки сохраняется; автоматическое раскрытие происходит только при новом unauthorized-наблюдении.

Разрешённые действия во время поиска защищены revision: поздний ответ не возвращает сохранённый телефон после «Забыть», не заменяет состояние после выбора/переподключения. Подключение проверяет текущий ID/разрешение; реальные изменения устройств остаются видимыми. Общая высота диалога не зафиксирована искусственно.

Новый stability-сценарий использует настоящий секундный timer и периодические ADB-вызовы, отложенные ответы собственного fixture и реальные измерения Chromium. Четыре обязательных результата: пустой диалог RU/EN/compact по два цикла с допуском0.5CSSpx; раскрытые настройки с wheel/scroll, фокусом и значениями; обнаруженные/сохранённые строки с непустой прокруткой; late-response после trusted Forget и unauthorized→authorized→trusted Open с первым кадром. Старые34 сценария от route и далее побайтно сохранены. Fixture не доказывает физический USB/телефон или macOS TCC.

Локально24/24652 Python contracts PASS (native16, UI evidence4, update4), JS syntax и diffcheck PASS. Отдельно package7/7, install/LAN/update-driver18/18 PASS. Локальный Chromium отсутствует; actual browser/native результат ещё не заявляется. Новый workflow сохраняет четыре jobs и обязательные gates, stability первым в обоих UI-проходах.

Baseline для обновления51→52 проверен по фактическим байтам: companion artifact15449647455,104337B, SHA256 `91ec87fdb3d5401759e5b2d8e0756fc0ac8bf31bbc5363bf0c17993d79a2f84f`; APK129674B, SHA256 `c1c6029e1e95b0fdc7929b348e9b897f6fb00167bfd6e01b88a83282d6f541d9`. Descriptor совпал с установленным651 в native51 receipt. [Сверка baseline](evidence/mouse652-baseline-inspection.json). Mac baseline51 — опубликованный146944770B DMG, hash6aecac29…e5229c52, sourcef5654127; новый keychain label точно51→52, старые отчёты51 не меняются.


## Первый текущий CI52 — UI и Android прошли, весь выпуск ещё заблокирован

Source `872bddd833a937eff84a6fb6622c931cd15e49c6`, run `46576321834`, attempt1. Early Mac15 job `142399579674` SUCCESS: все38 UI-проверок, включая четыре stability. За11 настоящих циклов опроса максимальное изменение геометрии и прокрутки — **0 CSSpx**, фокус/раскрытие/значения сохранены. Измеренные интервалы2.9895–3.0069с. Artifact `15451853695`,4449966B, SHA256 `45abe52fc3d36a38c0ae1845583d93feb84329a96839cf1d6519c50bd416bfa0`. [Независимая сверка UI](evidence/mouse652-first-run-ui-inspection.json), включая визуальный просмотр RU/EN/compact/раскрытых настроек/списков.

Android build `142399579318` и native `142400254107` SUCCESS. Native artifact `15451644359`,1061143B, SHA256 `5ea029936587b601221ae5fb80f1cfcb982b79f773505816e9ac185f7d963ccf`. Независимо сверены111 ZIP members,58+50 raw hashes и12+9 исходных fingerprints. Scrcpy16/16:274 H.264 кадра720×1280, ввод при Off, On после stop; companion10/10:651→652 с сохранением UID/firstInstallTime/CE/DE и одинаковой CI-подписью; после lock511→resume516 появились5 новых кадров до восстановленного tap. [Сверка Android](evidence/mouse652-first-run-native-inspection.json). Это собственный эмулятор, physicalPhoneVerified=false/fullAcceptance=false.

Mac26 job `142400275718` прошёл все38 UI-проверок и26 RTC unit checks, затем завершился FAILURE на ожидании двустороннего RTT в настоящем browser DataChannel. Deadline5000ms; первая сторона (Mac) получила RTT12.3 и3ms, телефонная сторона записала только data-open. Канал и ICE connected/open, pageErrors/report.errors пусты, STUN2/2, но телефонного rtt нет. [Исходный failure snapshot](evidence/mouse652-first-run-rtc-failure.json). Artifact `15452439964`,4453098B, SHA256 `d26d7055f1120d271ba49d36e0bcde7ffe69b81885cf91b8bbaddd7b92be7a7f`. Причина пропавшего телефонного matching-pong не установлена. Увеличение timeout, автоматический retry и ослабление gate не выполнены. Native Mac update/package candidate ещё не получены; run целиком FAILURE и не принимается для публикации.

Следующий exact-source запуск добавляет только пассивную диагностику в RTC harness: native open/send/message с временем, состоянием и непрозрачным correlation номером; максимум128 строк/32 корреляции. Текст, файлы, raw payload и raw ping IDs в отчёт не входят. Native send return/throw и обработчики сохранены, дополнительных пакетов/таймеров/retry нет. Product peer.js/port-data.js неизменны, deadlines25000/5000ms и двусторонний matching-RTT/direct-route gates прежние. Локально29/29 targeted diagnostic/route tests PASS. Успех следующего запуска сам по себе не докажет причину первого сбоя; оба результата сохраняются.


## Финальная проверенная сборка52

Source `ca1a125da020ae92b96c81f790bcb3e7ab68fca2`, run `46578026737`, attempt1 — **SUCCESS всех четырёх jobs**. Android build `142405318525`; early Mac15 UI `142405318853`; native Android `142405773760` (04:46:39–04:51:29UTC); Mac26 arm64 `142405929425` (04:47:03–04:52:54UTC). [Полная CI provenance](evidence/mouse652-ci-provenance.json). Этот commit добавляет только RTC-диагностику и доказательства первого запуска; product bytes относительно872bddd8 неизменны.

[Текущий early UI](evidence/mouse652-ui-inspection.json): новый artifact `15453632012`,4448986B, SHA256 `47693f1f33600d18b35930d2093dacb2398f490ea2c88b5e61baf39909974c31`;38/38,11 циклов, геометрия/прокрутка0CSSpx, реальные интервалы2986.5–2999.5ms. Source hashes/имена результатов/происхождение проверены заново. Четыре контрольных снимка совпали с осмотренными, изменившийся RU desktop осмотрен отдельно.

[Текущий Android](evidence/mouse652-native-inspection.json): artifact `15453557125`,1233267B, SHA256 `8f97e24d09fc9db40658398521a33d9817b493853620dfaaa8d329de80ff0d0b`;111 членов ZIP и58+50 raw files,12+9 source fingerprints. Scrcpy16/16:274 H.264 кадра720×1280; native ввод при Off, дисплей On после stop, чужие forwards сохранены. Companion10/10:651→652, одинаковая CI-подпись, UID10211/firstInstall04:49:29/CE360640/DE57710 сохранены. Lock540→resume544 —4 новых кадра перед tap, итогTAPS=2,602 encrypted frames,45 согласованных записей истории. Проверен тот же unsigned APK129674B/SHA256 `93d7d2a82e2e21d2617bcb2b4de0fbb2cbc23e431c62a3aeffed06c506ae0013`.

[Текущий Mac](evidence/mouse652-mac-inspection.json): artifact `15454127389`,5919310B, SHA256 `8385ca964fd2659c90f2d29a10fb7c8c5be985d5e7735585ebabbc5a5d4e4b74`;189 raw files,142 package-bound reports,UI38, direct WebRTC4/4 и companionRTC5/5. Реальный native updater51→52 и отдельный profile upgrade сохранили cookies/localStorage/bookmarks/tabs/preferences; native update использовал четыре PID30416/30671/31360/31585. Keychain boundary точно oldWrite→native51→native52→newRead, восстановление после выхода выполнено; данные собственного тестового профиля убраны. Public-channel download и свежая publisher-install этим native fixture не доказываются.

[Пассивный RTC trace](evidence/mouse652-rtc-diagnostic-inspection.json):12 строк,2 корреляции,0 drops; обе полные native ping→matching-pong цепочки. Реальные production RTT7ms на телефонной стороне и1.5ms на Mac. Первый отказ не повторился; **causeResolved:false**, его причина не установлена. Диагностика не меняет product bytes, deadlines или gates; первый failure не скрыт.

Candidate artifact `15452989953`:293368190B, SHA256 `8214b48eb9991f5c2d9aa200932860223294b2cef10c5d9b46377745b005980d`.

| Файл | Байт | SHA256 |
|---|---:|---|
| Mouse-Browser-6.0.52-mac-arm64.dmg |146938734|56892cc67a6469a74a2146286fea9768fc22da4fc58820e2d2fa00ddaa48bca4|
| Mouse-Browser-6.0.52-mac-arm64.zip |146999435|b09d29356404a4820e1530640b1cffacb9c09027ccdbf4a6a8d6762ae86a0f8b|
| source SHA256SUMS.txt |202|bd16896d59a1c57d67167797b61139400556459b832ccaab0bebdb3ddbe47806|
| mouse-build.json |32298|b8660442b17de9145de6429935ca7fb6eada2628fed531c64bf83257053c9991|

[Build manifest](evidence/mouse652-build.json), [независимая полная сверка candidate+Android+Mac](evidence/mouse652-source-verification.json): все4 файла,142 bound reports, exact Git source blobs, сырой power/touch/Unicode/новые resumed frames/profile checks. [Закреплённый publisher pin](evidence/mouse652-publisher-pin.json) независимо сверен перед feature preflight. `physicalPhoneVerified=false`, `freshPublisherInstallVerified=false`, `fullAcceptance=false` сохраняются.


## Публикация52 и полная загрузка с сайта — завершены

Publisher `0b5b79a2ed3b13f65436ff9e4cf237cc9c8f86a9` прошёл feature preflight run `46579457875` (job `142410047281` SUCCESS, запись release в feature не выполнялась). После свежей сверки main0167930d выполнен fast-forward. Основной [run46579603227](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46579603227), attempt1, **SUCCESS**: preflight `142410531917`; owner-update `142410623526`04:58:57–05:02:25UTC. [Полная provenance](evidence/mouse652-publication-provenance.json). Обе проверки release registry также SUCCESS.

Готовность Mouse ID/Flash/публичного STUN подтверждена [readiness receipt](evidence/mouse652-public-services.json) и [привязкой к проверенному source probe](evidence/mouse652-public-services-source.json), без создания аккаунтов/комнат или загрузки пользовательских файлов. Publisher повторно скачал точно закреплённые artifacts и независимо сверил все142 raw reports/исходники; [online evidence](evidence/mouse652-online-evidence-verification.json) побайтно по данным совпадает с локальной cross-bundle проверкой.

Release `464303008`, тег `quadro-macos-v6.0.52-arm64`, target0b5b79a2, draft=false/prerelease=true опубликован **05:00:14UTC (12:00:14KRAT)**. Четыре source-файла сохранены; совместимый Quadro alias совпал с DMG. Published SHA256SUMS.txt304B/SHA256 `223f97c7c712b1c5ff389533a3a6728293e9a369079bd0b6744f6c22038552a1` дополнен только alias, source ledger202B сохранён. Канал обновления активирован commit `8ea2da128da815ec9a4a9a0479e2d9256122f293`, parent0b5b79a2, feed blob `532b83c13f1c6b9c9847d6198d157ce3c891d7a9`. Root отдельно прочитал live release/feed/main и сверил с [исходным owner receipt](evidence/mouse652-online-publication.json).

[Полный публичный receipt52](evidence/mouse652-public-downloads.json) завершён **05:02:21.044549UTC (12:02:21KRAT)**: ok/siteVerified/websiteVerified=true. Прямые анонимные HEAD200/Range206/**полный GET200** https://mouse.black/downloads/Mouse-Browser-6.0.52-mac-arm64.dmg —146938734B, SHA256 `56892cc67a6469a74a2146286fea9768fc22da4fc58820e2d2fa00ddaa48bca4`, чтение11.804с. Redirects запрещены; переданный installer не сохранялся в evidence. /, /ru/, /en/, downloads-current.js, каталог и feeds согласованы. Каталог стабилен до/после чтения, Last-Modified05:01:33UTC. Данные/hash/blob/version метаданных стабильны; Date/cache/request-ID HTTP headers закономерно различаются и сохранены в raw reports.

Token используется только для двух точно ограниченных GitHub metadata GET; сайт, raw source/feeds и полный DMG читаются анонимно. GitHub DMG уже целиком прочитан успешным publisher; публичный verifier не повторяет эту загрузку. Mac51/50/49 releases/tags/assets/bodies и Windows46/Linux42/другие registry feeds сохранены; установщики других платформ повторно не скачивались. Сервер, DNS, таймеры, доступы и АвтоЦена не менялись.

Receipt artifact `15452939790`:7090080B, SHA256 `9ef5b8efa3a38ef009d193fac831994b08c24650df7e5f194f965a9cb0f6d3a5`; все8 членов ZIP сверены с сохранёнными файлами. Raw owner receipt143222B/SHA256 `f6a9b26fc05f817ed4558f015791bb7fc9b03d0eec1d78ef64b4249623e2286e`; raw public receipt49223B/SHA256 `1c5fc2c47a599003bd3d8080c1f55902c25e169f039da5431dfc95436e9cb9ea`. [Независимая root-сверка](evidence/mouse652-independent-publication.json), [live metadata](evidence/mouse652-publication-live-metadata.json). Исходный owner websiteVerified=false сохранён: этот отчёт записан до отдельного успешного public step.

Итог: исправление окна опубликовано и доступно через обычный Mac update channel/прямой DMG. Проверена actual native51→52/profile приёмка exact source candidate; новый публичный full GET подтверждает те же байты. **physicalPhoneVerified=false, freshPublisherInstallVerified=false, fullAcceptance=false**. Реальный TECNO владельца остаётся отдельной фактической проверкой; устранение причины первого RTC timeout не заявляется. Для воспроизведения пользовательского исправления: открыть Port, раскрыть настройки и оставить окно открытым на несколько циклов поиска — геометрия/раскрытие/фокус/прокрутка должны сохраняться.

Дополнительная [независимая сверка публикации](evidence/mouse652-publication-inspection.json) PASS:8 ZIP members,142 raw reports,32 immutable source files,38 UI assertions; Mac51/50/49 release/tag/body/assets и27 registry/feed blobs сохранены. Полный DMG повторно не скачивался. Inspection 9498B/SHA256 `5e8af131fd455bb785bf611d6f839debb57802a32a0b3f443892a96912a2c258`.
