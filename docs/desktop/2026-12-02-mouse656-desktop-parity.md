# Mouse56 — Mac/Windows: Флэш, показ стола и сопряжение телефона

## Прямое поручение и границы

02.12.2026 (KRAT) владелец попросил перенести доступные функции сопряжения телефона в Mac, догнать Windows до Mac и вывести во Флэше три режима: **Отправить · Принять · Показать**. Работа относится к desktop. Это поручение разрешает Windows и заменяет ограничение «только Mac» из задания47. Android55 и Linux42 остаются опубликованными без замены.

Показ означает текущий стол Mouse: видимые обычные веб-окна. Существующие явное согласие, проверка кода сеанса, остановка, границы инкогнито/профиля/блокировки сохраняются. Само сопряжение не включает трансляцию. После добровольного запуска своего показа панель Флэш должна закрыться обычным путём, освободив стол; сессия продолжает работать, кнопка остановки остаётся доступной.

Результат должен дойти через действующие кнопки обновления и официальный сайт: новый выпуск6.0.56 для macOS arm64 и Windows x64, без переписывания прежних пакетов. Не повторять модель отдельного preview55 с прежним52 в официальном Mac feed. АвтоЦену, её доступы, данные и инфраструктуру не использовать.

### Уточнение владельца о паролях в ходе работы

Пароли сайтов используют существующий пароль регистрации Mouse ID; отдельный мастер-пароль/ключ пользователь не создаёт. Если гость пытается сохранить пароль, предложение сразу объясняет необходимость создать Mouse ID и то, что пароли сайтов хранятся локально на устройстве. Управление паролями находится в настройках; значок ключа из нижней панели Дома/стола убрать. Проверить настоящий путь через настройки и вход Mouse ID, не оставлять старый setup за обновлённым текстом. Ранее сохранённые данные не удалять.

## Проверенная исходная точка

- Ветка исходников `mouse/desktop56`, base `21207b01a28fbbb3bf866adc2041c70926d75b71`; свежий source main `d009687a8455ae505c0fa3ef5200a5bc70d4b4ec` является предком базы.
- Release main `124dc211603f0ebda7461eb844e54bd189e45020`.
- Официальный Mac feed `channels/mouse/macos-arm64.json`:6.0.52, blob `532b83c13f1c6b9c9847d6198d157ce3c891d7a9`; source `ca1a125da020ae92b96c81f790bcb3e7ab68fca2`, run46578026737. DMG SHA256 `56892cc67a6469a74a2146286fea9768fc22da4fc58820e2d2fa00ddaa48bca4`.
- Mac55 был отдельным preview: source `b04f498c6a5d221e632ba3e9c3e7192364cc4e4e`, run46718085795; release465338565, publisher `7476ddc7c9acf39578350b5d309b11db2e7226bc`. Официальный feed им не изменён.
- Windows feed `platforms/windows/mouse-x64/latest.json`:6.0.46, blob `28dc1d531bae7932b003e39ba56dc2ac43b14361`; source `3b6971d74985c83369549c075ff7d1d8f0c7d432`, run46265460878. EXE114883735B, SHA256 `28cd623f6d848f906940da88081ec26ced1d67a25520fb83fcc50158a42e4808`.
- Анонимный `GET https://mouse.black/downloads.json` вернул200,1000B, SHA256 `6ae6dbe12eba81de99f8f1f80f5f8f240ef079df455c5a28c14b87d5b160ccfa`: Mac52/Windows46/Linux42 и Android55.
- `desktop/mouse-update.cjs` во всех трёх baseline Mac52/Mac55/Windows46 имеет один blob `91ab363f926774825caf8055b2d3d81bf0d51264`. Нативная проверка всё равно должна запускать реально установленный прежний пакет и сохраняемый профиль.

Скриншоты пользователя подтверждают отсутствие третьего режима в показанном desktop-интерфейсе, но не содержат достаточного доказательства номера установленной версии.

## Найденные разрывы в коде

В общей базе55 `mouse-home-share.cjs` уже собирает несколько видимых окон текущего стола; после запуска саму панель Флэш не закрывает. UI содержит «Показать Дом», но официальный Mac канал остался52.

Windows отстаёт не только номером: Port закрыт условиями darwin в main/preload/service/UI, Windows не получает adb/runtime resources; onboarding, локальный vault и settings overlay включены только на Mac. POSIX-синхронизация каталогов в vault/APK signer и native оболочка настроек требуют отдельной проверки Windows. Нативную биометрию нельзя подменять имитацией: Mac Touch ID остаётся условным по реальной поддержке, Windows использует действующий DPAPI/account-password путь.

## Обязательная приёмка

1. Реальный установленный Macarm64 и один точный Windowsx64 installer на windows-2022/windows-latest: кнопка Флэш → три режима → добровольный показ текущего стола. Второй RTC peer должен декодировать кадры двух видимых окон; остановка и private/profile boundary проверяются по реальному поведению.
2. Windows Port: доступный UI/IPC, подготовленные и проверенные native tools, USB/Wi-Fi/QR маршруты, совместимый Android Home и прежний companion, сохранённые input/scrcpy/RTC gates. Наличие кнопки не доказывает работу физического телефона.
3. Сохранённые desktop функции, обе темы, настройки поверх неподвижного стола, парольный vault без ложной биометрии и первый запуск. Никаких отключённых security gates ради зелёного CI.
4. Настоящие обновления Mac52→56, Mac55→56, Windows46→56 с сохранением профиля. Windows сохраняет `Mouse Browser`, AppID `black.mouse.browser.windows`, `Mouse Browser.exe`, прежний feed; Mac сохраняет `Trader OS`.
5. Перед публикацией — exact source/run/attempt/artifact bindings, хеши пакетов и сырые native receipts, публичная готовность Mouse ID/Flash. После — полные анонимные загрузки, CAS двух существующих feeds, сохранность Android/Linux, проверка сайта и его файлов.

## Статус

Реализация56 подготовлена: общие три режима Флэша и закрытие панели при показе; Windows Port, первый запуск, settings overlay и локальный account-bound vault с DPAPI/проверяемыми ACL. Локальная общая Mouse-серия:2718 проверок,2704 PASS,0 FAIL,14 SKIP; дополнительные5 parity-reader проверок с28 отрицательными мутациями PASS. Базовая npm-серия:177 PASS,5 FAIL только на недоступном в этой среде Unix socket (`listen EPERM`); неизменённые проверки повторяются на нативных CI runners. Это не доказывает установленную работу.

Нативные сборки, обновления и публикация56 ещё не подтверждены. Точные source/publisher SHA, runs, отказы и публичные receipts будут записаны после выполнения; наличие этого документа не является доказательством приёмки.

Первый source snapshot `6be127673b3613964ccaee2e506df6b1485b47a9`, [run46814394541](https://github.com/jeep-jim/OSMINOG/actions/runs/46814394541): public readiness, Port UI, companion build, Mac/Windows build и file RTC прошли. Android native/scrcpy сценарий записал PASS, но общий Android job отказал в независимом binder: `scrcpy_native_proof()` получил5 аргументов при4 в сигнатуре. Windows unit step через `continue-on-error` в API выглядит успешным, но raw outcome — FAILURE (2693 всего,2664 PASS,10 FAIL,19 SKIP); нативный этап также отказал, исходный вывод заслонён ошибкой cp1252 при печати в driver. Эти отказы разбираются по сохранённым raw logs. Этот run не считается принятым и не будет опубликован; исправляются binder, Windows отказы и новое уточнение vault UX, затем требуется новый полный source run. Mac завершился отказом нового Flash helper: `Click probe is CI smoke-only`. Оба реальных обновления52/55→56 и retained UI/sync/account/vault этапы до него прошли и независимо перечитаны. Общий source1 завершён FAILURE.

Source2 исправляет выявленные причины: точный CI-only allowlist Flash на Mac; правильный порядок реальных welcome-кликов на Windows; переносимый Mac file URL в reader; Java17 для Java integration test; проверки Windows ACL вместо POSIX mode; корректные platform paths/file URLs; ограниченное ожидание и диагностику OpenSSL. Native driver пишет UTF-8. Android binder разделяет standalone evidence и source tree, а desktop proof сохраняет и перепроверяет реальные jar/APK bytes.

В Source2 также включено уточнение паролей: кнопка ключа удалена; существующий пароль Mouse ID и вход через настройки; гостевой submit выдаёт только metadata prompt без удержания пароля и без создания vault; старое хранилище можно явно перепривязать по прежнему доступу или существующему recovery-коду к текущему подтверждённому Mouse ID. Новый отдельный пароль/код не создаётся. Отрицательные проверки сохраняют исходные байты. Нативные stage1/stage2 теперь используют Settings и настоящий guest submit→Create ID, сохраняя гостевой профиль; это ещё требует installed CI подтверждения.

Локальная Source2 проверка: общий Mouse-прогон2737,2722 PASS,14 SKIP и один устаревший exact allowlist assertion после добавления656. Он обновлён ровно новым CI-флагом и четырьмя отказными похожими аргументами; весь файл15/15 PASS. Отдельно10/10 Python helper и16/16 native/update/parity reader tests PASS; UI/Settings/MouseID44/44 PASS. Полный новый CI обязан подтвердить общий результат заново.

## Source2: установленная проверка и Source3 исправления

Source2 `a47ec8564f3ee2e723f2168c62f30b7c85e5d4ff`, [run46818453028](https://github.com/jeep-jim/OSMINOG/actions/runs/46818453028), attempt1 — FAILURE. Public readiness, Port UI, companion build и actual Android native/scrcpy с независимым reader прошли. Root повторно проверил Android artifact15574856389 (1983783B, SHA256 `6d41057656d388d60b148304d2cff67728d28f63ed569a7bab22b5993fd475f2`) точным source2 reader:ok=true. Это companion53/эмулятор, не новый Android выпуск.

Mac account stage1 выполнил3 настоящих клика Settings→imports→manager и отказал до ввода пароля. Причина воспроизведена реальным `PasswordManager.call(state)` в renderer regression: read-only state вызывает событие уже locked того же аккаунта; UI ошибочно повышал epoch и отменял собственный open. Source3 различает повторный readback и переход unlocked→locked. Явная блокировка/private/account/dispose всё ещё отменяют отложенные действия; таймауты не менялись.

Windows Node-серия2707:2688 PASS,0 FAIL,19 SKIP. Следующая Python-серия9 PASS/1 FAIL: новый UTF-8 regression ожидал LF вместо штатного Windows CRLF; Source3 проверяет точные UTF-8 байты через os.linesep, сохраняя cp1252 исходные streams. Native welcome прошёл;629→56 profile verifier остановился из-за списка targets, заканчивающегося47. Фактический diff совпал с уже объявленными миграциями/добавлением defaults. Source3 добавляет только точный56 в эти списки, с отказами при потере/изменении других полей и строгим сохранением45/46/52/55/56. Производственная миграция не менялась. Modern пропущен; новые installed Windows parity gates ещё не достигнуты.

Source3 focused:35/35 UI/manager/profile tests,10/10 Python helper tests PASS. Нужен следующий полный installed CI; ни Source1, ни Source2 не опубликованы.

## Source3: исправленные пароли и оставшиеся native отказы

Source3 `d7d882a1efb5c9e0139ca5a244b2396dca48239e`, [run46820680942](https://github.com/jeep-jim/OSMINOG/actions/runs/46820680942), attempt1 — FAILURE. Public readiness, Port UI, companion build и actual Android native/scrcpy с независимым reader прошли. Modern Windows пропущен после отказа первого Windows job.

Mac установил точный DMG147236273B (SHA256 `2a0d327ba14092d72d5086492d337b9475a8f6dffcb737b93f9ff8cbd8a880aa`), выполнил реальные обновления52/55→56, retained UI/polish/sync и все account этапы. Новый Settings→password manager и guest submit→Create ID дошли до `MOUSE_645_ACCOUNT_ACCEPTANCE_PASS`; root просмотрел реальные native PNG менеджера и гостевого предложения. Это частичная подтверждённая проверка исправления паролей, не приёмка всего выпуска.

Следующий Flash gate выполнил реальные три режима в обеих темах и согласие двух peers, затем остановился на проверке скрытого окна другого стола: helper для видимой геометрии сравнил default native1000×800 с несуществующим `page.bounds`. Такое окно ещё не получало layout. Source4 использует отдельный readback скрытого окна: точная page identity, другой неактивный стол, живой WebContents, native/cached/clip visibility=false и сохранённая root/child attachment. При уже заданных bounds сравнение геометрии остаётся обязательным. Проверки двух видимых окон, декодированных RTC пикселей, native screenshots, согласия и privacy не изменены. Отрицательные тесты проверяют отказы при видимости, подмене identity/стола/attachment и геометрии.

Windows main Node:2710 проверок,2691 PASS,0 FAIL,19 SKIP; Python-серия также прошла, raw `UNIT_OUTCOME=success`. Реальное сохранение профиля629→56 прошло. Следующий display preparation driver отверг receipt общей исторической PowerShell-программы с version46 при требовании точной56. Результат процесса нельзя считать принятым до согласованного source56 helper и нового нативного запуска. Дополнительный аудит достижимых retained UI helpers обнаружил точные таблицы версий, не включавшие56; Source4 добавляет56 в current private-theme/Flash/search/tab paint/settings/seam маршруты, сохраняя исторические и отрицательные проверки. Новый тест связывает выбор маршрута с actual Mac/Windows build metadata.

Root выполнил38/38 focused routing/hidden-pane/Flash-reader проверок PASS. Source1–3 не опубликованы; следующий snapshot требует полного нового CI и свежей повторной установки перед публикацией.

Source4 содержит отдельный `mouse656-windows-display.ps1` версии56, сохраняя исторический helper46. Driver и независимый reader связывают отчёт с точными байтами helper, двумя реальными завершившимися процессами, журналами, временем и фактическим advertised mode/DPI/bounds. PowerShell включён в обязательные source fingerprints. Root повторил11/11 Python refusal/invariant checks, включая14 отрицательных display mutations; это проверка контракта, не локальный Windows native PASS. Новые Flash fixture и password UI regressions добавлены в явные Mac/Windows CI lists.

## Source4: полученные кадры и точный receive-only grant

Source4 `2e8882d18a916bb060bbe124a00d1f869ed22eae`, [run46823540559](https://github.com/jeep-jim/OSMINOG/actions/runs/46823540559), attempt1: Mac job143263430309 — FAILURE; public/Port UI/companion/Android native — SUCCESS. При подготовке Source5 Windows143263430319 продолжает установленную проверку; его результат ещё неизвестен, он не отменён.

Root скачал Android artifact15576197873,2218400B (SHA256 `930e658504aea0b947ea4f097c847fb948058998cfe2d69e6b41aa409141e594`) и независимо получил `ok:true` точным source4 reader. Это прежний companion53 и scrcpy/API35 emulator, без утверждения о физическом телефоне и без Android55 публикации.

Mac вновь прошёл account/vault acceptance. Новый Flash helper прошёл прежнюю hidden-pane проверку, получил реальный peer PNG двух видимых окон и OS снимок текущего стола; `facts.sharing` подтверждает сохранение того же стола, скрытую панель Флэш и видимую остановку. Следующая строка ошибочно требовала `peer.context.homeSession.grantId === null`. В production `home-share-ready` создаёт receive-only сеанс без этого поля; явный start выдаёт grant, stop записывает null. Source5 проверяет точное отсутствие невыданного grant, отклоняя собственное поле undefined/null/false/0/empty/string и унаследованный grant. Строгое null после owner stop и все guards кадров/согласия/приватности сохраняются.

Source5 меняет только helper и два regression test файла. Производственный Flash runtime, таймауты и пиксельные проверки не менялись. Реальный signed-transcript service regression проверяет ready→запрет скрытого start→явный start→stop. Root повторил27/27 targeted tests PASS; независимый review подтвердил контракт. Source4 не допускается к публикации; требуется новый полный установленный результат.

## Source4 Windows и уточнение всех путей паролей

Source4 завершён FAILURE, modern Windows пропущен. Windows143263430319 broad Node:2714 всего,2695 PASS,0 FAIL,19 SKIP, но новый Python display-negative case не гарантировал timestamp вне lifetime второго fake процесса. Поэтому raw unit outcome — FAILURE. Source6 ставит отрицательный timestamp строго на1000ms раньше записанного начала проверяющего процесса; настоящий reader и native timestamps не меняются.

Установленный Windows4 прошёл629→56, exact display preparation, прежний performance workload, настоящую кнопку46→56, перенос профиля46→56, установку, controls642 и retained636. Затем633 отказал на сообщении импортного адаптера: `Сначала настройте главный пароль локального хранилища.` Это оставшийся производственный путь с неправильной инструкцией, а не только несовпадение regex.

Source6 передаёт в настоящий BrowserImportService account-required adapter: гость получает `MOUSE_PASSWORD_ACCOUNT_REQUIRED` с предложением создать/войти в Mouse ID и пояснением local-only ещё до chooser/read. Независимо от разблокировки legacy vault импорт/выдача/изменение требуют текущий accountId и подтверждённую account binding. Прежние байты остаются до явного verified-ID переноса; после него записи открываются существующим паролем Mouse ID. Ошибки INPUT/AUTH/SYSTEM и unconfigured больше не предлагают новый главный пароль. В английской кнопке исправлено описание действия: обновление связи с ID, а не смена пароля аккаунта.

Реальные importer/vault filesystem tests:45/45 PASS; дополнительные account checks13/13 PASS. Они охватывают отказ гостю без chooser/нового vault, CSV/copy после подтверждённого ID, явный перенос старого unlocked vault с сохранением IDs, старый encrypted import format46, отмену при private boundary и отсутствие plaintext в файле. Последний форматный тест использует отдельный authenticated-encryption adapter и не выдаётся за native DPAPI. Root просмотрел изменения и все production facade call sites, повторил UI9/9 PASS.

## Source5: дополнительные отказы наблюдения соединения и Android UI

Source5 `f238e7e877ea965d19d08058d44161752da99acc`, [run46825735654](https://github.com/jeep-jim/OSMINOG/actions/runs/46825735654), attempt1 — FAILURE. Public/companion/Port UI прошли; Mac/Windows/Android-native отказали, modern Windows пропущен.

Mac143270819109 остановился до installed gate на retained direct file RTC: первоначальное согласие/передача/прерванный durable journal прошли, но единственный снимок `getStats`, отфильтрованный по succeeded+nominated, вернул пустой массив после повторного handshake. Полного безопасного снимка transport/PC тогда не было; конкретная причина отсутствия nominated-пары не установлена. Source6 ограниченно наблюдает то же строгое условие до45s при сохранённом общем240s и запрете payload до согласия. Selected transport остаётся только диагностикой. Сохраняются bounded enums/ordinal states без IP/ports/SDP/секретов; root5/5 route regressions PASS.

Android143270819065 остановился на первом unique UI dump после запуска native fixture: обязательного success path receipt не было, прежний XML не читался. Точная stderr-причина в том запуске не сохранялась. Source6 сохраняет bounded stdout/stderr и повторяет только два точных AOSP Android15 no-root/idle результата, если они наблюдаются; каждая попытка использует новый путь. Общий12s observation deadline применяется к dump/read/parser, общий210s и cleanup сохраняются. Неизвестные ошибки, wrong path и parser failures отклоняются; tested input не повторяется. Root10/10 Android helper и11/11 Python invariant checks PASS. Обоим платформам добавлен явный RTC route regression gate. Ни один Source1–5 не опубликован.

Windows5 job143270819059 повторил именно старую ошибку633 об отдельном главном пароле. Main Node2715:2696 PASS,0 FAIL,19 SKIP; direct file RTC завершился PASS с durable resume/final hashes/offline rendezvous. Однако unit outcome снова FAILURE: display mock теперь отказал в положительном baseline до negative mutations, потому что его реальные datetime/time timestamps не попали в recorded fake process lifetime. Source6 делает эту synthetic UTC fixture полностью детерминированной: prepare[start1000,receipt1001,end1002], verify[start1003,receipt1004,end1005]. Все14 отрицательных случаев и строгие actual reader/native time bounds сохранены. Windows proof15578376664:45176274B, SHA256 `f1b3ea0b2a9a68b7d2f30c8547ff3748644cd7eb3626ec0bff5ae0e793967024`,427 raw members; поздние vault/HomeShare/ACL-parity этапы ещё не достигнуты.

## Source6: публичная готовность и отдельная диагностика

Source6 `36d84f0361e15ec21084f8045deb57f83d147134`, [run46828387254](https://github.com/jeep-jim/OSMINOG/actions/runs/46828387254), attempt1 — FAILURE. Public job143279064180 в06:55:52UTC получил `URLError` для сайта/identity/broker и `TimeoutError` для UDP STUN; `ready:false`. Прежний probe сохранял только тип верхнего исключения, поэтому причина DNS/TLS/соединения не установлена. `pinnedIssuerMatches:false` здесь не доказывает смену issuer: HTTP response не получен. Mac143279642854, Windows143279642238 и modern143279643470 пропущены по зависимости; desktop unit/native проверок Source6 нет.

Actual Android job143279640273 и отдельный independent reader прошли. Artifact15578951952:2197537B, SHA256 `6bb60e31727826941e67431310489bbdaeb5c77a82664595fb1424403c4bd618`;149 raw members независимо перечитаны точным source6 binder, `ok:true`. Все16 scrcpy/native checks true;40875ms,9 свежих unique UI dump diagnostics с success receipt и пустым stderr. Этот запуск не потребовал transient retry. Это retained companion53/API35 emulator, без публикации Android и без физического телефона.

Для установления доступности использован существующий строго read-only [infra run46125260211](https://github.com/jeep-jim/OSMINOG/actions/runs/46125260211), attempt4, source `b6a5e0c98555c47c1480fe4424f7d0756e5e05b6`, job143282434507: SUCCESS в07:02:27–07:02:45UTC. SSH выполнен только как osminog; Mouse inventory прочитан без изменений служб/файлов. Анонимный HTTPS HEAD главной вернул `HTTP/1.1 200 OK` в07:02:41UTC. Artifact15578748204:1332B, SHA256 `0d75dc907bf07a65bb5baf6c646300a3d4d94c07e08174e3e6ee04e6251019ff`. Занятые local ports и активный собственный website timer не являются проверкой здоровья identity/broker/STUN. Более поздний HTTPS200 не объясняет предыдущий отказ и не заменяет source public gate.

Source7 добавляет к прежнему имени исключения ограниченные underlying cause type/message/errno/TLS verify diagnostics только для фиксированных анонимных запросов. Сообщения ограничены320 символами; endpoints, issuer pin, ожидания, STUN attempts, readiness predicates и отсутствие accounts/rooms/uploads сохраняются. Локально проверены syntax и отображение DNS/refused/timeout с ограничением длины. Требуется новый полный push run с согласованными source/attempt; Source6 не допускается к публикации.

## Source7: подтверждённые пароли и неполное наблюдение кадра

Source7 `648b7bac92fdbf5446efb0b00c65ba3d50413841`, [run46830254587](https://github.com/jeep-jim/OSMINOG/actions/runs/46830254587), attempt1. Public143285257044 прошёл: сайт200, identity200 с совпавшим pinned issuer, broker404/NOT_FOUND, STUN40B с первой попытки; accounts/rooms/uploads0. Это отдельный успешный момент, не установленная причина Source6 отказа.

Android-native143285917074 и независимый reader SUCCESS. Artifact15580025951:2194690B, SHA256 `2e8b1e1fe0613fa2a260992d0b5de3f045305a755c8642db2c79dd950e1ae671`;149 raw members независимо перечитаны точным source7 binder. Все14 native и16 scrcpy checks PASS, physicalPhoneVerified=false. Публикации Android не было.

Mac143285917089 — FAILURE. Unit/Port UI/build и retained file RTC прошли; installed native выполнил account acceptance в07:20:39UTC, затем отказал на Flash pixel wait. Verification15578984682:11805056B, SHA256 `227fd55bc07554b088eb3da69d09ef963bb85b8952c748c86b346c2b30aa7a1b`;271 raw members. Успешного Mac candidate нет; unverified build не принимается к выпуску.

Raw Flash подтвердил три действия в обеих темах, подписанное соединение двух разных OS-protected identities, nominated srflx/srflx connected pair, оба явных согласия и отсутствие кадров до start. После настоящего start прошли hidden-panel/indicator/same-context/current-desk/hidden-other-desk проверки, затем `remotePixels(two-panes)` не принял ожидаемое изображение за20s. Receipt сохранял только успешные кадры, поэтому нет последнего canvas/transport/размеров: отсутствие кадров, несовпадение геометрии и пикселей не различимы. Причина этого конкретного timeout пока не установлена; DNS сообщения mDNS в логе сами по себе её не доказывают при уже connected pair.

Read-only разбор выявил отдельный дефект синхронизации helper: закрытие относительной flex-панели420px меняет DOM/model сразу, но `requestLayout` применяет новую геометрию через RAF/16ms и async native IPC; oracle фиксировал её сразу после model flags. Source4 однажды получил правильный кадр при том же production Flash/capture runtime. Следующее исправление должно согласовать реальную shell/native/page геометрию до фиксации независимого oracle и сохранять bounded диагностику success/failure. Это не разрешает менять кадры, grants, пиксельные допуски, действия пользователя или общий бюджет. Windows7 на момент этой записи ещё выполняется.

Source7 завершён FAILURE:4 jobs SUCCESS, Mac/Windows FAILURE, modern Windows143296402922 SKIPPED. Windows143285917057 имеет raw `UNIT_OUTCOME=success`, `NATIVE_OUTCOME=failure`. Verification15580657953:99743117B, SHA256 `85d7b7400310732a5dcc2836f177372e181fd6dd01695df7e6bb332532cda320`,677 raw members. Настоящие46→56 update/fresh profile прошли. Raw633 завершён `ok:true`, `stage:complete`: гостевой импорт получает `MOUSE_PASSWORD_ACCOUNT_REQUIRED` с точным текстом Mouse ID/local-only, chooserOpened=false, accountLoginRequired=true, ciphertextUnchanged=true; cleanup restored=true. Это подтверждает исправление прежнего запроса отдельного главного пароля именно на установленной Windows. Поздние authenticated account/vault/Flash/ACL-parity ещё не достигнуты.

Последний явный native marker перед отказом — `MOUSE_641_INDEPENDENT_WORKSPACE_ACCEPTANCE_PASS`. Следующий638 остановился в `live-chrome-web-store-install`: Electron loadURL rejected с errno−3 и URL предыдущей главной `https://chromewebstore.google.com/`. Сохранённый OS PNG уже показывает нужную страницу Dark Reader с точным detail ID. Helper отправлял navigate(detail) сразу после появления новой вкладки, пока первый root load ещё шёл. Exact Electron44.5.0 `_awaitNextLoad` сохраняет первое main-frame did-fail-load без сопоставления navigation URL, а finishListener затем возвращает его. В наблюдённом message error description пустой; это соответствует `code:''`, а не обязательному `ERR_ABORTED`. Source8 должен различать только такой подтверждённый старый root abort и фактическую готовность того же owned main-frame/document по разрешённому HTTPS detail URL. Другие ошибки, подмена страницы, повтор navigate и ослабление real installation/consent/restart checks не допускаются.

## Source8: синхронизация установленного наблюдения

Для Flash добавлена проверка совпадения shell slots, фактической native hierarchy/clip и viewport исходных страниц перед фиксацией независимого oracle. Native geometry перечитывается после async DOM read. Controlled VM regression исполняет shipped close/requestLayout/layoutNow с задержанным native ACK: старый readiness уже true при DOM505/505 и native295/295, новый отклоняет это состояние до совпадения. Это воспроизведение дефекта helper, а не доказательство причины исторического Electron timeout Source7.

Geometry settle и pixel wait делят один прежний monotonic20s, общий240s сохраняется. Все20 проб, RGB tolerance18, точные две части кадра, consent/stop/private gates неизменны. До cleanup сохраняются16 bounded diagnostic samples, frozen/current geometry, focus/hold/capture eligibility, transport/canvas/points и последний ограниченный peer PNG. Root просмотрел diff, повторил controlled reproduction и13/13 focused helper/independent reader tests PASS; независимый UI review PASS. Production Flash/capture runtime не менялся. Нужен полный новый native run.

Для638 добавлен smoke-only navigation observer. Единственный исходный navigate сохраняется; только errno−3 с code пустым или ERR_ABORTED, точным прежним root URL и совпавшим наблюдённым main-frame did-fail-load может перейти к проверке текущего документа. Требуются тот же owned WebContents/mainFrame, разрешённый HTTPS detail ID, совпадающие native/frame/document URL, complete, отсутствие loading и неизменённая ownership после async read. Navigation/show/readiness делят один прежний45s budget с отказом позднему результату; trace ограничен32 событиями. Иные ошибки отклоняются, повторов navigate нет. Настоящие Google CRX, permission dialog, runtime, persistence/relaunch и remove checks не менялись. Root11/11 focused tests PASS, независимый Mac review PASS; это ещё не новый installed638 результат.
