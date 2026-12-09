# Коллекция Маусов в Доме

## Поручение и база

Владелец04.12.2026 попросил после первого запуска предложить выбрать персонажа
с текстом «Выбери своего Мауса. Он будет жить в твоем Доме», а часть коллекции
открывать за достижения или «Сыр». Предыдущая подготовка дала30 отдельных
прозрачных500×500 PNG:15 мальчиков и15 девочек. Главный маскот не входит в набор;
Mouse ID1 остаётся зарезервированным номером аккаунта, не идентификатором аватара.

Ветка `mouse/home-avatar-collection` основана на продуктовой
`mouse/tv59-remote-desktop-off` source
`877fac9752fbcc842292caf0b27680f0657114c8`, которая включает main `dbb93a93`.
Во время интеграции приняты два новых коммита после исходной базы `a23daf7f`.
Порт/Флэш/ТВ/Glass из упавшего чата сохранены. Mac/Android остаются6.0.59,
TV1.0.1; эти версии ещё не опубликованы. Windows/Linux/iOS не выпускаются.

## Поведение

- При первом открытии своего профиля без фотографии — сетка коллекции после
  обычного welcome и проверки доступа к аккаунту. Можно выбрать или пропустить.
- Решение сохраняется отдельно в каждом профиле. Вход, выход и новая гостевая
  сессия не переносят выбор чужого аккаунта. Уже имеющаяся фотография сохраняется.
- В настройках профиля доступна кнопка «Выбрать Мауса». На десктопе сохранены
  существующие загрузка и удаление своей фотографии. Android показывает уже
  сохранённую фотографию аккаунта; новый импорт фотографий на Android не добавлен.
- 28 персонажей доступны сразу, в том числе гостю без сети. Лев
  `mouse-m10-lev` и Тая `mouse-f08-taya` редкие. Условие видно до выбора:
  войти в один Mouse ID на двух устройствах.
- Сервер засчитывает два различных действующих ключа устройств одного аккаунта.
  Это не физическая аттестация двух аппаратов. После выдачи достижение остаётся,
  даже если второе устройство позднее отключено.
- Баланс и начисление «Сыра» в текущем продукте не реализованы. В этом изменении
  не вводятся цена, валюта, ежедневные серии, случайные награды или платный доступ.

## Данные и совместимость

`shared/mouse-avatars/manifest.json` —30 стабильных строковых `presetId`, имена
RU/EN, policy, пути и SHA256. Клиенты отправляют только ID известного пресета;
никаких клиентских `balance`, `unlocked` или произвольных путей. Для действующего
подписанного протокола аватара используются256×256 RGBA PNG, полученные из
500×500 оригиналов. Мастер-архив500×500 остаётся прежним.

Desktop содержит идентичные bytes в `desktop/mouse/avatars`; Android копирует
общий каталог при сборке. Серверный bundle включает только этот manifest и30 PNG,
проверяет изображения и их хеши. В identity `/info` добавлен `avatarPresets:1`
для проверенного каталога и0 для отсутствующего или повреждённого.

Authenticated `GET /v1/accounts/avatars` сообщает доступные ID и прогресс
`two-devices`. `PUT /v1/accounts/profile/avatar-preset` принимает только
`{presetId}` и возвращает обычный account response с новым сертификатом прежнего формата v2.
Подписанный `avatarHash` связывает выбранные bytes с аккаунтом и устройством.
Клиент проверяет также совпадение хеша с выбранным ID до локальной фиксации.
Серверная таблица достижений аддитивна; существующие профили и фотографии не
переписываются миграцией. Sync schema настроек не расширяется.

Прямая загрузка canonical bytes редкого PNG через старые register/profile
маршруты также требует достижения. Возможность загрузить визуально похожую
фотографию не запрещается; официальное право выбора проверяется сервером.

## Проверка и пределы

Локально подтверждены реальные HTTP/SQLite регистрация, второй ключ устройства,
выдача, повторный вход, revoke/restart, изоляция аккаунтов, подпись и отказ без
смены профиля. Существующие desktop profile/account/onboarding/startup/preload
проверки прошли64/64. Полный сервисный набор с прежним native account client
прошёл70/70 до финальной интеграции. Новые native-module/HTTP/SQLite проверки
аватаров прошли8/8. Они обнаружили первоначальный FAIL при privacy во время
ожидающего `protect()`: новый сертификат сохранялся в session.json после отмены.
Guard после защищённого преобразования и перед атомарным rename исправил этот
конкретный отказ; повторный cold-start regression PASS. Эти результаты не равны установленному
Mac/Android или публичному выпуску; окончательные source runs ещё требуются.
Финальный локальный совместный набор profile/context/settings/avatar HTTP и
fixture guards прошёл83/83 без пропусков; пересекающиеся наборы не суммируются.

Последняя восстановленная проверка базыa23: Mac47269439513 FAILURE на требовании
unreduced Glass fixture; Android47269439776 FAILURE (39/41, popup accessibility
и Back из Port fullscreen); TV47269440450 и cross47269440047 SUCCESS. История
этих отказов сохранена. Следующая входящая база6db1df8b: Mac47274105941
подтвердил подготовку/восстановление материала и fullscreen, затем выявил старую
геометрию native click; Android47274105968 прошёл40/41, включая popup, но системная
immersive-подсказка перехватила Back. В877fac97 приняты ожидание стабильной геометрии
и один штатный tap по наблюдаемому OK перед прежним Back. Неподтверждённый локальный
перевод FlashActivity на другой Back-dispatcher исключён. Новый полный run обязателен. Новый аватарный UI не отменяет обязательные прежние
native/upgrade/package/signature/public bytes gates.

Перед выпуском: полная проверка нового source, установленный picker/сохранение,
сервисный readiness, Mac→TV→те же sealed Android bytes. Физическая приёмка
телефона/ТВ и публикация59 пока не заявляются.

## Первый source-прогон и исправления

Source `8ec5f6ed766616b27ce36bb7173b272be4456ca1`:
- [Android47277809848](https://github.com/jeep-jim/OSMINOG/actions/runs/47277809848)
  остановился до компиляции: Android SourceSet API не принимает Provider.
  Для assets передан его File; Sync task и зависимость preBuild сохранены.
- [Mac47277809832](https://github.com/jeep-jim/OSMINOG/actions/runs/47277809832)
  прошёл source/Chromium gate, но визуальная проверка настоящих screenshots
  выявила сжатые до полос портреты. Этот green не является визуальной приёмкой.
  Добавлены минимальная высота строк, запрет flex-сжатия портрета/подписи и
  измерение всех30 круглых портретов/подписей в1180×880 и800×600. Проверяется
  реальный выбор последней карточки после прокрутки. Отказ сохранения снят в
  отдельном screenshot; обычные light/dark кадры требуют скрытого баннера ошибки.
- Созданная service-ветка на8ec не породила matching push run. Публичная
  проверка05:59:06Z подтвердила прежний ID/requests/broker/UDP, но
  `avatarPresetsReady=false`. Развёртывание аватарного сервиса не заявляется.

Исправления потребовали общего нового source-run и отдельного service push на том
же SHA. История8ec и исходные screenshots сохранены; результат следующего прогона ниже.

## Второй source-прогон и действующий сервер

Source `6f20ec9193b34fa8eb4bdbf77155dd1f4036c31e` не принят для выпуска:

- [Сервис47278585518/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47278585518)
  SUCCESS:142/142, bundle развёрнут пользователем `osminog`. Полностью проверены
  archive SHA256 и51 members. Публичный probe06:06:30Z и повторный anonymous
  GET06:09:13Z подтвердили прежний pinned issuer и `avatarPresets:1`; аккаунты,
  комнаты и файлы публичной проверкой не создавались. Серверная коллекция работает.
- [Mac47278581728/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47278581728)
  source/Chromium10/10 PASS: все30 портретов84×84 и карточек120px в двух размерах,
  прокрутка до последнего персонажа; clean light/dark PNG визуально проверены.
  Dedicated installed avatar write/read PASS. Полный retained native остановился
  на Skip: default1440×960 окно выходило за work area1024×677, а общий fixture
  ещё не уменьшал окно. Это не отказ сохранения. Новый fixture заранее ограничивает
  принадлежащее ему окно work area и отказывает input вне его границ. Capture также
  ожидает decode точного selected PNG, а не только подпись: старые native PNG могли
  содержать предыдущего персонажа или loading frame и визуальной приёмкой не считаются.
- [Android47278581670/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47278581670)
  build/JVM/lint PASS, JVM25/25. Native38/43: welcome1, avatars1, layout2 и Flash1 FAIL.
  Catalog test подтвердил30 PNG/alpha/hashes; выбор/skip/persistence не доказаны:
  footer ниже viewport, что видно в PNG/XML. Picker получает стабильную высоту
  до загрузки каталога, scrollable grid и закреплённые действия. Back из fullscreen
  уже прошёл; Flash упал позже на peer RGB после local→peer. Причина этого отказа
  неизвестна: вместо одномоментного чтения остаётся тот же реальный RGB±12 в прежнем
  bounded wait, с privacy asserts и диагностикой фактического canvas до/после switch.
- [TV47278581766/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47278581766)
  SUCCESS8/8; candidate и native ZIP полностью проверены по SHA256/CRC.
- [Cross47278581668/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47278581668)
  FAIL после настоящего PIN-unlock: `tv_playback_state` отсутствует. Перед этим TV
  продолжал воспроизведение при locked phone, время2.538983→3.938243. Прямой TvActivity
  сценарий не открывает avatar onboarding. Старый артефакт не сохранил состояние
  после wake, поэтому причина не установлена. Добавлена пассивная bounded диагностика
  lifecycle/UI без текста, PIN, URL или содержимого Pair. Независимо найден и исправлен
  конкретный путь потери approved target при повторном STOP во время discovery/handshake;
  реальная encrypted regression прерывает pending reconnect и требует восстановления
  той же Activity без нового approval, повторной отправки URL или media-команд.

Входящий `8f15366dbb44d8c5e280673c68f3c91985f66332` принят целиком поверх877:
canonical Glass restart, first-native-image drawer proof и соответствующие gates.
Его журнал сохраняет успешный upstream877 Android47277079077/41 tests и
cross47277079080. Это не отменяет собственные отказы6f20. Последующая общая
Mac/Android/TV/cross когорта обязательна; физическая приёмка остаётся открытой.

Publisher review сохранён отдельно в `OSMINOG-Releases`,
`mouse/review59-avatar-collection`, commit `a59e6f11b75456964c36b33629c52e2e4c1ce77b`.
Новые проверки требуют exact assets, installed avatar proofs и публичную capability.
После sealing APK можно добавить лишь прежние `macosPublished`/`signedPreflight`;
завершённая TV-публикация закрепляется отдельным anchor вне source pin. Android107,
Mac24, TV15 локальных publisher tests PASS. Все pins пока inactive templates,
подпись/свежая установленная проверка/public release этой подготовкой не заявляются.

## Третий source-прогон: аватары приняты отдельно, общий выпуск ещё закрыт

Source `3bbb06531bafcb886251ac84624607d02e879233`, parents6f20ec91 и8f15366d:

- [Mac47284126137/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47284126137)
  FAILURE. Public avatar capability и source/Chromium проверки прошли. Installed
  avatar write/read прошли в разных процессах25270/25529; first-light PNG показывает
  Эрика, changed-dark и restored — Киру. Оба reviewer проверили реальные изображения
  и canonical PNG; preview source/decode и30 изображений подтверждены receipts.
  Обычный Skip прошёл native input без изменения имени, фото или Mouse ID. Основные
  installed write/read процессы завершились0. Третий, connections-write, дошёл до
  настоящих двусторонних кадров, затем отказал на `Port restore icon`: native окно
  уже fullscreen1024×768, renderer оставался с прежним aria-pressed. Upgrade и
  окончательная целостная приёмка не выполнены. Verification ZIP15816948801:
  SHA256 `1e9634e8a282ddb252cd058e02e61c9f20b4f8cbb8012d6af3638eb3e53b3b8e`;
  actual DMG SHA256 `bcbb2acfff4a3b52c2a5cefb0a796d26d8042b71b574a77d8dbcd89895572eca`.
- [Android47284126305/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47284126305)
  FAILURE при успешных build/JVM25/25/lint. Native41/43: avatar2/2, welcome3/3,
  Home6/6, Flash6/6 и TV3/3 прошли. Native PNG/XML подтверждают видимые footer
  actions, редкого Льва с условием, сохранение Эрика после перезапуска Activity и
  Cancel. Полный force-stop выбранного аватара проверяется отдельным signed publisher flow.
  Новый TV regression реально прервал pending discovery за991мс, вернул ту же
  Activity, сохранил один approval/один URL и не отправлял лишние media-команды.
  Два layout FAIL возникли после дополнительного `newGuest()` в @Before: для этого
  нового профиля законно открылся avatar offer, но fixture сразу проверял Дом.
  Перед прежними проверками добавлен существующий реальный native Skip; flags
  выбора, product-код, layout assertions и deadlines не подменяются.
  Native ZIP15817648226 SHA256
  `29eddf13476e748404ac947e67341a47c25aca4586414c33321fe06ab2fed5b4`.
- [TV47284126241/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47284126241)
  SUCCESS8/8, exact installed APK/test hashes совпали с candidate. ZIP15817565494:
  `0fd97ce93ca3a06b7daece9702eeb6d7e5db8c41dd7e161d0b14696b621f7716`;
  native15816983731:
  `8ffcf018d896baa41e3e91c7191bbdbd8fdb92235af0a14f4e0035ad6335a4b6`.
- [Cross47284126068/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47284126068)
  FAILURE до instrumentation/PIN/wake: `adb pull` установленного phone base.apk
  оборвался на36%, exact installed-byte gate не завершился. Boot logs сняты раньше
  и причину не устанавливают. ZIP15817466969:
  `39abf0c65eb0ef4c96a5b712466f244f0d0966c82499917bc7e873eeb71caec2`.
  Следующий runner отдельно сохраняет bounded redacted stdout/stderr, returncode
  и timeout; прежние adb pull/180с/full SHA equality остаются. Nonzero/timeout
  отказывают даже при полной совпадающей копии. Повторных попыток нет.18/18 host
  checks прошли, включая5 новых отрицательных/точных byte-readback случаев;
  первопричина обрыва не объявляется исправленной.

Свежий incoming `2e03776a840c552a028b4110a34de580f56c60c5` независимо исправил
тот же Mac bridge. Его product-код принят побайтно: native subscription,
state/request revision против старого IPC reply, Android DOM route и cleanup.
Объединены14 прежних,3 incoming и2 собственных production-preload regressions:
19/19 PASS. Android JS и provenance обновлены штатно, SHA256
`25b55d122d1fc210c7be8d42dafe08ac70880e30c1af643a07696c8148f9d053`.
Входящая история и дополнительная host error-диагностика сохранены. Новая общая
когорта обязательна; ни один failed source не используется для подписи/публикации.

## Четвёртый source-прогон: secure TV playback принят, общий выпуск закрыт

Source `d626f7b56f688874964da99b51ddf72cf9154ce5`, parents3bbb0653 и2e03776a:

- [Mac47287310913/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47287310913)
  FAILURE. Public readiness с avatarPresets=1, source contracts61/61 и реальный
  Chromium10/10 прошли. Dedicated installed avatar write/read26352/26942 PASS:
  canonical Эрик/light, Кира/dark и Кира после рестарта;46 source fingerprints
  совпали. Основные installed write/read27574/28257 также PASS, включая Glass.
  Native Port теперь вошёл в fullscreen и показал правильный restore icon.
  После второго trusted CGEvent native frame уже вернулся, но немедленная проверка
  renderer ещё видела старый значок при document.visibilityState=hidden.
  В этом receipt нет времени native leave, поэтому последующий repaint не доказан.
  Следующая fixture ожидает совместное восстановление native/DOM в прежнем сроке;
  product-код fullscreen не изменяется. Verification15819840060,3536923B:
  `46dc072dd59b9abdd2643d1c887228a7c7eb16f2b406a345a387d9343e46f00a`.
  Actual DMG134337106B:
  `a276361aec1fc6d0dbb0cfce6b6ea5ffd99d1d52ac8fee33d8275b9732f88bd0`.
  Downloads/restart и upgrade не достигнуты, accepted candidate отсутствует.
- [Android47287310967/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47287310967)
  FAILURE: build/JVM25/25/lint прошли, native42/43. Avatar2/2, welcome3/3,
  Home6/6, Flash6/6 и TV3/3 PASS. Layout первый и третий методы прошли; второй
  остановился на запрете normal tile в private grid. Причина требует отдельной
  сверки fresh accessibility tree, PNG и последующего UiDevice наблюдения;
  ни весь native gate, ни private boundary пока не принимаются.
  Native15818487950,12123426B:
  `c9d746e9c613bab415b84de69cf049f746c955b455d5729b29af862d5f195049`.
  Installed debug SHA256
  `d53b0f1fb0e2a6687db7141fec59dc60f94472fabbb7692af750346908eaa62c`
  совпал с независимым cross. Unsigned package из failed cohort не принимается.
- [TV47287310907/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47287310907)
  SUCCESS8/8, точные методы без пропусков; все4 APK внутри candidate сверены
  с build receipt, installed debug/test hashes совпали. Candidate15817928799,
  6253355B:`2ffc37b5ac2e93c7b663749ce729db80d15f93ddcf4ab4b0bf46127d4fbf8342`.
  Native15817579547,1961116B:
  `4c2482582ace00a10500c3b2328fbb0c00b630cdf2217ab325b992616d60ecad`.
- [Cross47287310982/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47287310982)
  SUCCESS, exact phone/TV methods1/1+1/1. Secure PIN, device/keyguard locked и
  независимый dumpsys Asleep/noninteractive подтверждены. При выключенном
  заблокированном телефоне TV decoder продвинулся1.576256→2.977268секунды
  (1.401012секунды), TV самостоятельно сделал2 video requests. Настоящий PIN-unlock,
  reconnect, pause/play прошли; passive wake snapshot подтверждает снятый lock.
  Полный ZIP15819915193,275874B:
  `1c8615c91561cb74fb0ef0f6345d202c9e46d5d998a1a959279cbd6148bc3f2d`.
  Exact installed bytes и runner/workflow/fetcher fingerprints проверены.
  Причина прежнего adb pull обрыва Source3 остаётся неизвестной.

Все перечисленные ZIP полностью проверены по archive/member SHA256. TV/cross
offline drafts неактивны; failed whole-source нельзя заменить частичными PASS.
AVD не доказывают физические телефон/ТВ. Public app channels по-прежнему58/TV1.0.0.

Publisher review `30868592bdb7b9761c7b5a47ba52215aacc2d76c` уточняет только reader
фактической Compose-семантики: выбранная карточка checkable=true/checked=true,
а selected=false. Старый отказ воспроизведён на настоящем Source3 XML; новая
проверка принимает эти bytes и отвергает checked=false или checkable=false.
Android107 publisher tests PASS; immutable source_pin и inactive templates
сохранены. Эта reader-правка не принимает failed Source3/4 целиком.

### Подготовка следующего общего source

Incoming `7eb69e1f82e2ebc7ed1d254379d098d4cebaae74` сохранён вместе с историей.
Возврат из TV открывает тот же MainActivity/Home с прежними комнатами и окнами;
обычный Back возвращает в Port chooser. Native TV scenario проверяет обе ветви.
Оставшиеся пользовательские Browser labels заменены Дом/Home; technical keys
сохранены. Повторяющийся статус TV выводится один раз. Native execution впереди.

Mac fixture объединяет более строгий incoming helper с bounded диагностикой:
listener ставится до клика, обязательны leave-full-screen, exact native frame
до и после чтения DOM и полный исходный false/icon path. Прежние post-assertions
сохранены. Один срок15секунд ограничен global deadline и включает click; listener
снимается в finally.29/29 локальных проверок PASS, включая6 incoming byte-exact
regressions. Аварийный PNG допустим только при видимом подключённом viewer и
скрытых ID/invite/SAS/details, что проверяется до и после capture; UI не меняется.

Incoming HomeShare regression удерживает реальный off-main decoder до отзыва
его generation ticket, проверяя фактический pending decode вместо предположения
об async suspension. Flash сохраняет прежние RGB±12, bounded wait и privacy
assertions; входящие passive renderer/RTC enum observations добавлены к тем же
bounded записям. Production decoder/capture/grants не подменяются.

Разбор Source4 private boundary: полный refreshed tree содержит73 nodes и0
ordinary tile; XML до cleanup также содержит0. Private model/caption/grid
подтверждены, PNG скрыт штатным FLAG_SECURE. Позднейший UiDevice.hasObject вернул
true, но его найденный узел не был записан. Это расхождение не доказывает ни
утечку product UI, ни конкретную cache-причину. Следующая fixture сохраняет
strict fresh-tree gate и одно отсутствие по тому же UiAutomator selector, добавляя
наблюдение найденного узла; retry/cache-clear/продуктового обхода нет. Успешный
будущий run сам по себе не будет доказательством причинного исправления этого отказа.

## Source5 отклонён независимым review до приёмки

Commit `088cbb134ff358003a9efcb3a9c4bf7ce13024c3` запустил Mac47290804817,
Android47290804713, TV47290804789 и cross47290804790. Сразу после push независимый
review выявил ошибку в новой private-lookup диагностике: в pinned UiAutomator2.3.0
`UiObject2.create()` может поймать RuntimeException и вернуть null после найденного
ByMatcher узла. Поэтому findObject/assertNull не эквивалентны исходному hasObject:
ошибка wrapper могла скрыть найденный normal tile. Ни возможный CI PASS Source5,
ни его артефакты не принимаются для release; publisher pins остаются inactive.

Следующая узкая правка возвращает первоначальный `device.hasObject` и сохраняет
его неизменяемый boolean как единственный вход старого assertFalse. Только если
он true, отдельно снимается поздняя diagnostic findObject/cached-node копия;
null/ошибка wrapper, refresh и ошибка записи не могут превратить true в PASS.
JSON различает assertion query и второе diagnostic observation. Strict refreshed
private-tree assertion, selector, отсутствие retries/cache-clear и product-код
сохранены. Обязательны независимый review этой ветви и новый полный source run.

## Source6: Port fullscreen принят; главное окно вышло за рабочую область

Source `bb25b9667ea75a4cfbedf98aac2f84e15ac9bc3c`. Независимый review подтвердил:
исходный hasObject boolean восстановлен, diagnostic wrapper не влияет на отказ.

- [Mac47291618585/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47291618585)
  FAILURE после успешных readiness, contracts, real Chromium, сборки/подписи,
  direct Flash и dedicated avatar write/read25357/25834. Три actual native PNG
  просмотрены: Эрик/light, Кира/dark и Кира после restart; canonical source,
  decode, hashes и46 source fingerprints проверены. Основные write/read26159/26716
  PASS. Настоящий выход Порта теперь прошёл: native frame уже восстановлен
  07:50:42.875UTC, leave event43.412, исходный icon43.433.960мс/13observations,
  listener удалён и оба capture grants отозваны. Следующий этап Flash отказал
  до самого click: `account trusted native pointer #flash-button`. Main frame
  (-416,-192,1440,960), target(786,754), workArea bottom708. Bounds/DOM target
  стабильны, но trusted pointer delivery отсутствовала; click posted=false.
  Владелец окна под указателем неизвестен. Поздний вызов, вернувший1440×960,
  старый receipt не фиксировал. Downloads restart и upgrade не достигнуты.
  Verification15819139841,3546886B:
  `0bd37518e3415ae311969635bccd4f09730569eb70c1ef84232cadb110eb2da2`.
  Failed build15819064739,268180879B:
  `7f2003f77411d0a9c9c015cb5554a9c999e204914f2b5168afbcfc8cf2a36e92`.
  Actual DMG134331809B:
  `a20ffe46baebf474d67603996c0a8128d1de8c393de777aabe0a61c45f2548e1`.
- [Android47291618622/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47291618622):
  compilation/JVM25/25/catalog5/5/lint0errors PASS; native42/43, без пропусков.
  Avatar2/2, Home/popup6/6, layout3/3, HomeShare3/3, TV3/3 PASS. Original private
  hasObject=false, assertionQueryCount=1, diagnosticQueryCount=0, cacheCleared=false;
  это наблюдение данного run, не причинное исправление старого расхождения.
  Real decoderHeldUntilClear/lateDecodeRevoked и TV same-Home/rooms/windows PASS.
  Единственный отказ desktopToAndroidVerifiesRealSAFBytesAndEmptyDirectory:
  после подтверждённых SAF bytes/empty directories и Open folder сценарий закрыл
  Flash, явно запустил MainActivity, завершил welcome/optional-choice helper и
  дождался resumed/accountReady/unlocked Home. Следующий original home_menu
  lookup отказал. Снимка/tree на этой границе нет; runtime errors пустой.
  Причина (включая возможный overlay) не установлена, product-код не меняется.
  Следующий fixture сохраняет действия/таймбюджеты/Downloads assertions и добавляет
  только bounded before-menu/failure observations без retry/cache clear.
  Native15821246497,12260400B:
  `d43970e863f17934a9218fa4278f1ed6c50b032bb7ad013acb127ca5bd85cc03`.
  Installed debug SHA совпал с cross ниже; unsigned/draft не принимаются.
- [TV47291618698/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47291618698)
  whole SUCCESS, exact native8/8, installed debug/test совпали с candidate.
  Candidate15819133794,6253356B:
  `19da6c31022e41108c6110119f99ab8c94e0dc47c3267b5aa9e5d69ac64249c1`.
  Native15819414935,2125306B:
  `6acee6bcd32ebf60d85d1726248b3daaa0bb8f2d2fd8ba585af22ec1ab7e613e`.
- [Cross47291618640/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47291618640)
  whole SUCCESS, raw exact tests1/1+1/1. Secure PIN/keyguard/device lock и
  независимый asleep/noninteractive phone подтверждены. TV decoder2.250889→3.707634
  (+1.456745секунды),2 video requests. Системный unlock, reconnect/pause/play PASS;
  actual after-unlock snapshot показывает screenOn/interactive=true, locks=false.
  ZIP15820641040,270382B:
  `9057431a613a453b77a063c14c9b3c03212b4138e3e06c6857fddce3ac826e1e`.
  Installed phone SHA256
  `829997cd9649f9986ae4e4ef65b55c975135debbbd6b7bc85c9240c443580fc8`;
  совпал с отдельным Android native receipt. Полные archive/member hashes и точные
  workflow/runner/fetcher fingerprints проверены. Physical=false.

Source6 не принимается целиком из-за Mac/Android FAIL; TV/cross drafts неактивны.
Incoming `105efc5e70fed14ed9cb927fca70dcc14e9e8c0f` исправляет отдельно доказанный
дефект constructor size: initial Mac frame до первого show ограничен настоящей
workArea,1440×960 сохраняется там, где помещается. Non-Mac options не меняются.
Новый passive observer сохраняет не больше256 первых native/call observations
плюс последнее, исходные setBounds arguments/result/errors и прежние deadlines.
Дополнительного resize между этапами нет; listeners/descriptor восстанавливаются.
Сохранены наши avatar proofs, strict fullscreen wait и PNG privacy guard.
43/43 focused Node checks PASS; новый installed run ещё необходим. Поздний
resize trigger Source6 не объявляется установленным или причинно исправленным.

Входящий Android HomeNativeTest добавляет отдельный AccessibilityManager listener
с максимум16 boolean/time callbacks в прежнем popup observation и finally cleanup.
UiAutomation listener, Gecko/accessibility state и исходный popup gate/deadline
не меняются. Это диагностика прежнего неизвестного intermittent отказа.

Publisher review `cdd0bd2eab574406a0bb0dd314d7f188d49b9f16` сохраняет родителей
30868592 и incoming9c070ba. Объединены только release notes: TV играет при lock,
Home capture приостанавливает новые кадры; concrete optimizations без заявления
неизмеренного ускорения. Avatar note сохранён. Все pins остаются inactive.

## Source7: native Mac прошёл; неверные метки fixture остановили host verifier

Source `536fe12684fbb1265e14d236abe026c169f7a18c`, все runs attempt1.
[Mac47295053676](https://github.com/jeep-jim/OSMINOG/actions/runs/47295053676)
завершился FAILURE. Readiness, contracts/Chromium, package architecture/signature,
direct Flash и оба avatar процесса24953/25231 PASS. Actual native PNG показывают
Эрика/light, Киру/dark и Киру после restart; canonical bytes/decode/46 fingerprints
проверены. Все четыре основные installed-процесса25527/25968/26570/27140 тоже PASS.
Но прежний строгий host Counter обнаружил четыре неверных surface labels:
после dispose peer=null, отсутствующий service=null совпадал с ним. Закрытие
Flash, открытие Downloads, «Открыть папку» и закрытие Library отмечены peer,
хотя у всех actual main webContentsId=1, posted CGEvent и matching trusted click.
Raw receipts не исправлялись и этот запуск не принимается. Upgrade не достигнут.

В mainGeometry105 write+15 read observations, dropped0, hooks сняты; все frames
в workArea. Initial/normal bounds(0,30,1024,678). Port exit: реальный leave event
1796372138499, исходная иконка1796372138588, полный переход1091мс; exact frame,
listener cleanup и отзыв обоих grants PASS. Реальный файл229376B с SHA256
`8a1680b77333d0f09734df170692faf84f6303dea8626b67f9ce059dd1abf08e`
сохранил ID, inode, mtime, Downloads и Open folder после PID26570→27140.
Поздний resize trigger прежнего Source6 этим успешным наблюдением не установлен.

Все4 ZIP/106members,75host/68installed/46avatar fingerprints сверены с точным SHA.
Verification15821243835,4120281B:
`f8a7988d622d21f9250420869d3f31c305f7e7019f432dc6b2185ba9078875bb`.
Failed build15822670074,268181723B:
`511e970fa9267bcaec0997ea03480ecc3516d3e85ddbcab9e916dedd8b10962b`.
DMG134332164B:
`35c6cabad56da788158d850619fd885782c1cd66f51221f822de18a32db38d75`.
Mac source pin не создан.

[Android47295053827](https://github.com/jeep-jim/OSMINOG/actions/runs/47295053827)
whole SUCCESS: JVM25/25, catalog5/5, lint0errors и raw native43/43 без пропусков,
включая avatar2, Flash6, Home/popup6, layout3, TV3, HomeShare3. Final receipt
passed=true, failedStages=[]; normal workspace/theme/process restart и отдельный
Flash process restart/Downloads подтверждены. Последний PID7034→7070 возобновил
2097243bytes после offset1048576 с новыми source/receive grants и согласием;
automaticReconnect=false. Новый passive before-menu snapshot показывает один
resumed MainActivity, ready/unlocked/welcome complete, focused attached decor,
без fullscreen/overview/IME. Старый intermittent home_menu отказ не повторился;
его причина и причинное исправление не объявляются установленными.
Native15823560188,12305958B:
`6691ade9fb1a9747908f34f46611d6473aec71b00d5e3908623d9d633408a230`.
Exact debug APK SHA совпал с cross ниже. Source7 unsigned metadata сохранены,
крупный unsigned ZIP и phone pin не создавались: вся когорта отклонена по Mac.
Signed production58→59 всё ещё обязателен; source fixture659→660 его не заменяет.

[TV47295053776](https://github.com/jeep-jim/OSMINOG/actions/runs/47295053776)
whole SUCCESS8/8. Все3 ZIP/67members и exact candidate/native APK bindings проверены.
Native15821193797,1957966B:
`d6b36b996b98bd4b1508608ed3c31d3730b4e19010755675df429f9888dc5da0`.
[Cross47295053861](https://github.com/jeep-jim/OSMINOG/actions/runs/47295053861)
whole SUCCESS: actual tests1/1+1/1, secure PIN/deviceLocked и независимый asleep
phone; TV4.173830→5.626044секунды(+1.452214),2 video requests. Actual unlock,
reconnect/pause/play PASS. Все16members и workflow/runner/fetcher hashes проверены.
ZIP15822255816,271128B:
`a9355359ab6c659d6e28b81e77ace905a39d965f2f095901467913ea1c0c8462`.
Installed phone SHA256:
`b920842b915530cace7fee6b2f9e51ddb1f27e931b12cc8fb766fdaf8d6cc957`.
Совпадает с отдельным Android native receipt. TV/cross drafts остаются inactive;
physicalPhone/TV=false.

Следующая source revision сохраняет incoming
`1a44d8267dd422b2f2573a35b90183962a6a92ca`. Exact labelConnectionInput проверяет
отсутствующий service первым, затем реальные owned identities; unknown service
отклоняется. Меняется только label исходного input row, а не его native actions,
events, координаты, deadlines или ожидаемый Counter. Две regression-проверки
покрывают null/undefined, disposal, известные/неизвестные services и row identity.
Smoke+UI35/35 PASS; stronger fullscreen/geometry/privacy guards сохранены.

Также перенесено incoming исправление новых defaults неполного Mac room bank:
номер нового имени берётся из desk ID, поэтому существующий безопасный locale
alias работает. Уже сохранённые/custom имена, комнаты, layout/history/members и
Windows/Linux padding не меняются. Real DesktopBank+locale8/8 PASS, включая
snapshot/reload. В exact-source inventory добавлен mouse-desktops.cjs; прежние
host assertions сохранены. Нужен новый полный запуск, прежняя когорта отклонена.

## Source8: Mac/TV/cross прошли; Android завершил Files при disconnected

Source `5a51ae32a8ef512b73e74603c8f9c00252d28a4d`, все runs attempt1.
[Mac47298916998](https://github.com/jeep-jim/OSMINOG/actions/runs/47298916998)
whole SUCCESS: contracts12/12, UI146/146, avatars61/61, Chromium10/10;
30 круглых портретов84×84, picker помещается со scrolling при800×600.
Все6 native/avatar процессов PASS, исходный Counter32 write+3 read совпал.
MainGeometry108+15 observations, dropped0, все frames в workArea. Port exit976мс,
реальные leave/frame/icon/cleanup и grants PASS. Downloads229376B сохранили
SHA256/inode/mtime после фактического перезапуска. Production58→59 и native
Update-button PASS:19 raw файлов,6 разных lifecycle PID.76 host/69 installed/
46 avatar fingerprints совпали с точным source. Независимые исходные readers
native/avatar/upgrade прошли без изменения predicates.

PNG update-ready показывает96%, хотя main state уже ready100/canInstall с SHA;
отдельного painted-ready receipt для момента PNG нет. Поэтому screenshot не
объявляется доказательством готового renderer. Последующее native hit-testing
нашло видимую enabled Install, trusted click и настоящее обновление подтверждены.
Verification15824062967,4339621B:
`9823ca1eb37aebe6f08ea239a67a470c0d3bfa9f2385a42c91a6e86da21ca55a`.
Candidate15824028091,268182922B:
`6cac3a683f20e3d7ef4483536951da1d387e65daf171807974b478bc8ac650f4`.
DMG134332191B:
`d32514041098db58e2950d02f8fc9affe80532e952fcc64f2956f169fa6e897f`.
Все4 полных ZIP/member hashes проверены; Mac draft остаётся inactive.

[Android47298917132](https://github.com/jeep-jim/OSMINOG/actions/runs/47298917132)
whole FAILURE: build/JVM25/25/catalog5/5 PASS; lint0 errors. Native42/43:
`FlashNativeInteropTest.desktopToAndroidVerifiesRealSAFBytesAndEmptyDirectory`
строка641, Both endpoints acknowledge all persisted files timed out. Ошибка
произошла до Home return/Downloads; соответствующего snapshot ещё нет. Avatar2,
private3, popup/Home6, TV3, HomeShare3 и остальные Flash5 прошли. Отдельный Flash
process restart6933→6971 сохранил байты/Downloads и потребовал новое согласие.
Native15824234230,11820484B,253 members:
`31a4f88ef43c2bc19487ecfccf21983494406d4cdc57a6bc44e593f370efc022`.

Ранний Android PC0/channel0 закрыт в2528мс с0 payload после предусмотренного
тестом owner stop: сначала existing-file refusal, затем pause, обе running=false,
проверка неизменных owner data и0 native read, удаление только fixture-файла,
new-transfer и новое приглашение/подтверждение. Это не автоматический reconnect.
Ошибка относится ко второму PC1: connected4289мс, disconnected10580мс,
channel/PC closed10590мс. На desktop disconnected7818→closed7825мс. Это разности
внутри часов каждого endpoint; причинный порядок между устройствами не доказан.
Android получил606208B; desktop передал в канал4181040B, при закрытии buffered
3525649B. Счётчик send не доказывает доставку или durable сохранение.

Исходный shared flash.js немедленно вызывал fail→stop→engine.pause при первом
connectionState=disconnected. W3C допускает временное ICE disconnected с
самостоятельным восстановлением: https://w3c.github.io/webrtc-pc/#dom-rtcicetransportstate.
Причина потери связности и возможность восстановления конкретного Source8
не установлены. Нельзя считать новую отсрочку доказанным исправлением этой сети.

[TV47298917013](https://github.com/jeep-jim/OSMINOG/actions/runs/47298917013)
whole SUCCESS8/8;3 ZIP/67 members и exact APK/test bindings проверены.
Native15823920522,2085156B:
`ecb5fb9800eba2ae78daa68912bf5398e4a62e3674b2322aab0a66d084a86d4c`.
[Cross47298917009](https://github.com/jeep-jim/OSMINOG/actions/runs/47298917009)
whole SUCCESS: actual phone/TV tests, secure PIN/deviceLocked, независимые
asleep/transition=false/HAL=false; TV1.824459→3.227041с(+1.402582),2 video requests;
реальные unlock/reconnect/pause/play PASS. ZIP15824405740,269714B,16 members:
`8c90b8236a3e23049882490f3695c40b1a3f9894eaf092f981129585f9cfa7c7`.
Installed phone APK совпал с отдельным Android native:
`9a51fcc5e18f5f75703f99f822f25cabdacc28287fb9d2370b1dab2ed09c4465`.
Это не отменяет native failure. PhysicalPhone/TV=false. Вся когорта отклонена;
unsigned phone ZIP/pin не создавались, Mac/TV/cross drafts inactive, публикации нет.

В следующем source реализовано узкое исправление:10с на один непрерывный disconnected только у Files
после authentication и обоих согласий, в sending/receiving/finishing, с тем же
открытым channel/PC/engine. Дубликаты disconnected/connecting не продлевают срок;
только timely connected того же context завершает эпизод. Новый реальный outage
получает отдельный срок, не накопительный бюджет всей большой передачи. Failed,
closed, channel error/close, Stop/native pause/pagehide остаются немедленными;
Port и стадии согласия исключены. Нет новых PC/invite/ICE restart/grants/resend.
Таймер очищается до await stop и при completion; устаревшие callbacks не могут
закрыть другой context.10с — продуктовое решение, не требование W3C. Существующие
120с относятся к ACK/backpressure, не общему idle: fileWaits/finishWait местами
deferred(null). Они и native deadlines/assertions сохранены, включая completion
wait120000мс этого native-теста. Шесть новых regression cases исполняют настоящий
FlashSession: recovery/повторный outage, immutable deadline/late connected,
terminal/Port/consent отказ, Stop/privacy/stale context, receiver completion и
настоящий Transfer+FlashFiles с удержанной durable записью. Последний сохранил
точные1MiB+37B, пустой файл/каталог, один completion, прежние capabilities, один
PC на сторону и исходные offsets без повторного payload. UI25+protocol18=43/43
PASS, generated Android bundle/check и diff-check PASS. Это детерминированная
проверка жизненного цикла, не доказательство восстановления сети Source8.
Нужен новый полный exact-source CI.

## Source9: прежний кадр Mac и окончательный отказ транспорта Android

Source `e178c20c93b5e32cb578ae7ede90cf7d58c9cd42`, все runs attempt1.
[Mac47303369915](https://github.com/jeep-jim/OSMINOG/actions/runs/47303369915)
whole SUCCESS,3 jobs: contracts12/12, UI146/146, avatars61/61, Chromium10/10;
native architecture/signature, direct file RTC, avatar write/read, main/Port/
Downloads/restart и production58→59/Update-button прошли. Все4 полных ZIP и
member hashes проверены;76 host/69 installed/46 avatar fingerprints exact.
Независимые неизменённые readers native/avatar/upgrade тоже PASS; upgrade содержит
19 raw файлов и6 разных lifecycle PID. Однако ручная проверка PNG выявила
неподтверждённую отрисовку changed-dark; Mac visual acceptance оставлена HOLD.

`avatar-write-changed-dark.png`,257772B/SHA256
`15172453a4af4deb787755a1c030d5f41a189d86456dce61d78ae323f9455a41`
показывает Финна и его имя. Карточка Киры имеет цвет hover #35425a, а не selected
#334e78 и не галочку. Это согласуется с целым предкликовым кадром. В том же
неизменённом raw receipt DOM уже содержит canonical Киру, previewLoaded/
previewMatchesSelected/previewDecoded=true и2 RAF; trusted Kira click подтверждён.
Последующее сохранение и отдельный restart сохраняют canonical Киру; первый
light PNG показывает Эрика, read-restored PNG — Киру. Production select()
синхронно меняет grid и preview, CSS transition у preview нет. Причина расхождения
снимка и DOM не доказана: presentation timestamps и pixel predicate отсутствуют.
DOM/decode/2 RAF не принимаются как доказательство painted Кира для этого PNG;
исходные PNG/receipts не изменялись, Mac draft не создавался.

Verification15824998369,4340930B:
`068a1298933481777636f8048407183dc7fb5479f36106c3114e0b512c998a78`.
Candidate15824853329,268180076B:
`3991f0fb9d4deb7dde7d62ae3d8fae615601faaefb929e43b79d9947883d3228`.
DMG134330311B:
`7c33a24c99d2261bd077f15b51d13ab51a8ea363f99081cb1392dceb45d6d599`.

[Android47303370015](https://github.com/jeep-jim/OSMINOG/actions/runs/47303370015)
whole FAILURE: build/JVM25/25/catalog5/5 PASS, lint0 errors; native42/43, снова
`desktopToAndroidVerifiesRealSAFBytesAndEmptyDirectory` строка641, completion
wait120000мс. Android получил589824B, desktop sent4181040B; отправка не равна
доставке/сохранению. На этот раз соединение не закрыто немедленно: Android PC1
disconnected12750→failed22750→closed22763мс; desktop PC0
disconnected7844→failed17842→closed17848мс. Connected между ними нет. Наблюдатель
записывает реальное terminal failed до закрытия, grace сам состояние PC failed
не выставляет. Удержание около10с подтверждено; восстановление не произошло.
Причина UDP/ICE/DTLS отказа пока неизвестна; нового product-fix не заявляется.
Native15826372091,11912576B:
`25f4b8d96eb2d41ab061301ab8cac56de126f45d45af476b7557cbda23fd4443`.
Unsigned сохранён только как metadata; APK/phone draft не создавались.

[TV47303369908](https://github.com/jeep-jim/OSMINOG/actions/runs/47303369908)
whole SUCCESS8/8;3 полных ZIP/67 members и exact app/test bindings проверены.
Native15824872465,2147742B:
`f826553cc3f0f850234ff93b5f456e5931d4eb67cbd1d89002f05a7d6389ffa4`.
[Cross47303369907](https://github.com/jeep-jim/OSMINOG/actions/runs/47303369907)
whole SUCCESS: secure PIN/deviceLocked/independent asleep, фактическое video
2.536278→3.922295с(+1.386017),2 requests; unlock/reconnect/pause/play PASS.
ZIP15825798283,269201B,16 members:
`33c625bfb078c840451f85a9eae381d5be2511d9df1705cb36f427ad154528e8`.
Phone APK
`2b1c5b7bb85fa5a017386221676cac206d1d916b3c05817a84bb20b20af77872`
совпал с отдельным failed native receipt; его failure не скрыт cross PASS.
TV/cross drafts inactive, physicalPhone/TV=false. Вся когорта отклонена;
publishercdd0bd2e и публичные Mac/Android58,TV1.0.0 не менялись.

Для следующего source согласована проверка реальных пикселей портрета в пределах
прежнего15с бюджета: canonical source/DOM/decode/2RAF сохраняются; проверяется
неизменённый capturePage PNG, до выбора подходящего кадра не повторяются клики,
не принуждается repaint и не меняется production UI. Билинейная выборка64×64,
четыре соседних canonical alpha>=250, не менее512 точек, MAE RGB<=8 и95-й
перцентиль максимальной ошибки канала<=20. Alpha250 означает малую прозрачность,
не полную opacity. Предварительная сверка6 настоящих кадров×30 assets дала
correct MAE0.974–1.610/P95<=4, wrong references>=36.308; Source9 Финн вместо
Киры — MAE47.617/P95148. Это калибровка критерия, не новая native приёмка.
Host должен независимо декодировать PNG и canonical asset, проверить hashes,
geometry/scale и пересчитать результат; одного recorded boolean недостаточно.
Проверяется портрет, не OCR текста; прежние DOM names остаются обязательными.

Для Android согласована только пассивная диагностика прежнего100мс getStats poll:
cached sample time/age, разрешённые transport/DTLS/SCTP states и числовые счётчики
selected pair; без адресов, ports, IDs, SDP, сертификатов, payload или новых
сетевых вызовов. Новый поиск transport ограничен64 stats rows; прежний обход
directCandidatePair сохранён. Cap128 RTC events прежний. Неполные/
небезопасные значения становятся null; ошибки наблюдения не влияют на исходный
тест. Native predicates/deadlines и production transport сохраняются.

Пассивный observer реализован в двух test-only файлах,6/6 VM regressions PASS
(включая отдельный root rerun): нет дополнительных getStats/intervals, old-cache
age сохраняется после ошибок, whitelist/throwing getters/caps и независимость
прежних snapshots подтверждены. Existing Android workflow уже запускает эти
проверки. Восьмифайловое immutable сравнение Source7/8/9 workflow/fixture/STUN/
observer/native-test/package/lock не выявило различий. По raw job logs образ
runner ubuntu22/20261129.378 и emulator37.3.10.0 build16970787 одинаковы, system
image android-35/default/x86_64. Версия реально загруженного WebView не записана,
поэтому её равенство не заявляется.75 DBus errors и один User-Initiated SCTP Abort
есть и в успешном Source7; сами эти строки не объясняют отказ Source8/9.

### Source10: подготовленные проверки изображения и транспортная диагностика

Desktop capture реализован с прежним единым15000мс бюджетом, включая canonical
DOM/decode/2RAF, capture и повторный DOM. Принимаются исходные PNG bytes без
перекомпозиции; до подходящего кадра нет повторных кликов/repaint. Max4096
точек, bounded PNG/CRC/deflate/geometry/scale;32 последних observations с общим
числом attempts. Late result при now>=deadline отвергается. Полученный до
отмены Buffer сохраняется для failure даже при deadline/decode error; уже
отменённый поздний capture отчёт не меняет. Портрет проверяется отдельно от
текстовых DOM утверждений, OCR/физическая приёмка не заявляются.

Независимый stdlib Python reader заново декодирует фактический PNG и canonical
asset, проверяет SHA, geometry и все метрики, а также строгий completed<deadline.
Desktop helper включён в installed/source fingerprints и существующий build
glob; wholePNG testfixtures не входят в runtime. Три сохранённых целых PNG
побайтно сверены с оригинальными Source8/9 ZIP. Negative Source9 Финн сохранён,
29 неправильных шаблонов для каждого кадра отвергаются; покрытие всех30 assets
на125/142/166 составляет1374–1805 подходящих точек.

Локально focused Node12/12, Python7/7 с93 точными JS/Python integer comparisons,
observer6/6, syntax/diffcheck PASS. Отдельные Android/rewards reviewers проверили
Mac capture/host и исходные PNG без конкретных blockers; root проверил финальные
diagnostic/deadline границы. В существующий Mac contracts job добавлен запуск
Python pixel tests; прежние native predicates/deadlines не удалялись и не
ослаблялись. Это локальные/code-review доказательства. Новая установленная
когорта ещё не запускалась и не принята; active pins/publication не менялись.
