# Mouse 92 · шапка Дома, снимок комнаты и голосовая диагностика

## Итог выпуска · 14 декабря 2026

**Mac92 опубликован как prerelease: source b4baa/run49256997237/1 и publisher ae4ee86/run49262097815/1 полностью прошли CI и независимую проверку raw-доказательств. Release, feed и публичные файлы сайта проверены.** Source-проверка включает четыре полных архива и raw installed header/Control/capture, обычные обновления91/90 и signed-in91→92; свежий publisher повторил установленные сценарии независимо. Пять прежних отказов сохранены в истории. Sites v5 уже установлен отдельно. Физический микрофон, работа ChatGPT Voice и запрос снимка на компьютере пользователя не подтверждены; `fullAcceptance` остаётся false.

| Уровень | Точный источник и состояние |
|---|---|
| База документации | Актуальный `main` `059be71ea8dc0bbd86a237875afb62dc93df47ad`; отдельный worktree, без изменения продуктовой ветки. Чужая запись аудита сайта и остальные открытые задачи сохранены. |
| Предыдущий опубликованный Mac | `1a23ba367a62e8ce5e03a1b6e80b10335a3606ab`, версия 6.0.91; [выпуск91](2026-12-14-mouse91-control.md), [evidence91](evidence/mouse691-macos-publication.json). |
| Source92 — принят | `b4baa1637c06eee0fc47db5c9b9577e27e0de3cd`, tree `aeb397d200a307f1a4411220d6895037eb44ae56`, parent `b7475a775292fc0ec7d2ab026e7f9ebf0208f01f`; [CI49256997237/1](https://github.com/jeep-jim/OSMINOG/actions/runs/49256997237) — SUCCESS, 3/3 jobs. Mac runner `macos-15`; полные архивы, API bindings и независимые readers — PASS. |
| Личный relay | Sites v5, source `a5dd1592d24f100ad5adf9679c4a05fc15933e85`, deployment `appgdep_6b1f9ef640c48191a5ddc65237f91017` — SUCCEEDED. Доступ по-прежнему owner-only. |
| Publisher92 — SUCCESS, 5/5 jobs | Commit `ae4ee86f80585cfcaa4fbb35cec4c36c99325b09`, tree `ae316eb5cd1797fa3299119c16dbfe3fa4a7fd78`, parent `850aaeb0d1f3df9b4c75df92f2e9c7a453072b19`; [run49262097815/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/49262097815) — completed/success. Fresh Mac, публикация и website независимо приняты. [Release481457420](https://github.com/jeep-jim/OSMINOG-Releases/releases/tag/quadro-macos-v6.0.92-arm64): draft=false, prerelease=true. |
| Физический Voice | Пользователь подтвердил локальное пробуждение и приветствие; следующая фраза не распознана, её точный текст неизвестен. Сравнительный MCP-вызов из ChatGPT Voice ещё не получен. |

[Машинная сводка точных доказательств и границ проверки](evidence/mouse692-home-header.json). Документация подготовлена поверх main059; параллельная запись аудита сайта и хвост roadmap сохранены. Физический Voice выделен отдельно от завершённой публикации.

## Source CI b4baa: подтверждённый статус

| Job | Результат API |
|---|---|
| [public-readiness · 151541087764](https://github.com/jeep-jim/OSMINOG/actions/runs/49256997237/job/151541087764) | completed / SUCCESS |
| [identity-contracts · 151541088210](https://github.com/jeep-jim/OSMINOG/actions/runs/49256997237/job/151541088210) | completed / SUCCESS |
| [mac-candidate · 151541744894](https://github.com/jeep-jim/OSMINOG/actions/runs/49256997237/job/151541744894) | completed / SUCCESS |

API показывает SUCCESS для mounted-DMG/header12, installed Control14, capture/image15, обычных upgrade91/90 steps17/18, signed-in upgrade19, system-voice/grid20, header22, package/proof binding24 и загрузок артефактов26–28. Это проверенный статус исполнения конкретного run. Дополнительно завершены проверка полных bytes четырёх архивов, API-привязка каждого к этому source/run/attempt/job, независимые readers и повторный `verify_prepared` после закрытия pins. Шаг системного русского голоса не доказывает работу физического микрофона или инструментов реального ChatGPT Voice.

## Принятые source-артефакты и опубликованные пакеты

Четыре архива загружены полностью, их размеры и SHA256 сверены с GitHub API, source `b4baa1637c06eee0fc47db5c9b9577e27e0de3cd`, run49256997237/1 и jobs выше. `archive-review.json`, `publisher-local-verification.json`, `source-native-summary.json` и `final-api.json` фиксируют приёмку; их размеры и SHA256 сохранены в [evidence](evidence/mouse692-home-header.json). Reader установленного пакета выдал `MOUSE_692_MACOS_INSTALLED_EVIDENCE_PASS`; повторный `verify_prepared` с закрытыми pins также прошёл.

| Полный архив | Artifact ID | Байты | SHA256 |
|---|---:|---:|---|
| `mouse92-editor-1` | 16737566855 | 198333 | `f94230545505094bfc714ab4f2f081c15ecfd997dea4df79655bf105628a600b` |
| `mouse92-macos-arm64-verification-1` | 16736718549 | 2410681 | `4912830c8d052ca7e2f0c27fe7d5d9e7485389506cc5e2d31a8f82b5f54f19b4` |
| `mouse92-macos-arm64-candidate-1` | 16736688557 | 372776079 | `0484b26a8e26a56068a6e5cd7c23f28c298c1f65d57874b73d51eef291b1fc8d` |
| `mouse92-public-readiness-1` | 16736176632 | 686 | `91d4b2b826bd5ad08fa0a71ec9e0ed4d368bdce08dab591db36b39499b706bd8` |

В принятом capture b4baa выполнены 12 native reads за 178 мс при бюджете 2500 мс. Одно обновление layout во время capture не отменило снимок; все 12 guards положительны. Полный PNG 720×448 содержит 606608 байт, preview 425×265 — 226651 байт. Отдельно подтверждены одна вставка, одна отправка, отказ повторной отправки и нулевое выполнение scripts в исходной беседе. Хеши PNG совпадают с ранее сохранёнными b747, но b4baa имеет собственный успешный execution и receipts. Actual transport из установленного ASAR выполнил seal, точный frozen Worker.fetch обработал зашифрованный запрос, MCP вернул byte-identical image; ответ чужого owner отклонён. Это локальный CI-контракт с настоящим кодом Worker, без сетевого screenshot-вызова из пользовательского чата.

Raw Control подтверждает один вход владельца, сохранение control-session, draft и личного ID2 при входе в fullscreen и выходе из него, запрет записей гостю и ответ403 после отзыва. Signed-in91→92 независимо прошёл `verify_facts`, сверку 37 source hashes, 15 artifact hashes, consent ledger и четырёх lifecycle markers. Сохранены ID2, base, четыре cold chat documents, cookies/local state/draft/rooms; автоматического cold-login или unlock нет. Попытка save при locked vault не меняет зашифрованный primary и не оставляет pending plaintext; затем подтверждены один явный unlock и три разрешённых matching reveals. Test keychain восстановлен, login keychain не изменён. Один trusted hover и один первый click прошли и в91, и в92; в92 release уложился в550 мс от исходного20-секундного start. Эти результаты не устанавливают причину прежнего отказа b747.

Ниже pins исходного candidate. Опубликованные DMG, ZIP и `mouse-build.json` совпадают с ним по размеру и SHA256. Исходный `SHA256SUMS` опубликован как `source-SHA256SUMS.txt`; отдельный публичный `SHA256SUMS.txt` охватывает весь release.

| Файл | Байты | SHA256 |
|---|---:|---|
| `Mouse-Browser-6.0.92-mac-arm64.dmg` | 186358914 | `0456360cf6a599076bb7a9fc5c7e77b6ba49cc94deb9c72d5819a02527475a8a` |
| `Mouse-Browser-6.0.92-mac-arm64.zip` | 186414253 | `c86f2bc46c1881948e012a10b680f4068de43cfb6737a0c3037fcb04df278e47` |
| `SHA256SUMS` | 202 | `3fdb02056e1c036e4acc0c74fa120135664b7933554ef4e7008278022730ddb7` |
| `mouse-build.json` | 2132 | `7340f13c6eda5c10e68af63ccb285ffe2bc3b0210cda46a40053277395c4f308` |

## Свежая установка publisher, release и feed

Publisher `jeep-jim/OSMINOG-Releases`: parent `850aaeb0d1f3df9b4c75df92f2e9c7a453072b19`, tree `ae316eb5cd1797fa3299119c16dbfe3fa4a7fd78`, commit [`ae4ee86f80585cfcaa4fbb35cec4c36c99325b09`](https://github.com/jeep-jim/OSMINOG-Releases/commit/ae4ee86f80585cfcaa4fbb35cec4c36c99325b09), [run49262097815/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/49262097815). READY-export закрыл source b4baa/run49256997237/1 и четыре source-архива; 37 portable publisher tests прошли.

| Publisher job | Подтверждённый результат |
|---|---|
| preflight151558386629 | SUCCESS |
| prepare151558590202 | SUCCESS |
| [fresh-macos151559214100](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/49262097815/job/151559214100) | SUCCESS; независимая raw-приёмка PASS |
| [publish151566769828](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/49262097815/job/151566769828) | SUCCESS; release и feed опубликованы |
| [website151568753528](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/49262097815/job/151568753528) | SUCCESS; raw HTML/catalog/script/feeds и public download receipts независимо приняты |

Свежий native-прогон связан с execution ae4ee86/run49262097815/1 и использует новые PIDs и raw receipts. Независимый reader повторно принял account/Control/updater/capture/relay и отличие execution-bound групп от source. Cleanup-only keychain receipts могут совпадать: требование уникальности каждого такого файла было лишней локальной audit-проверкой и исправлено без изменения реального publisher-контракта. Эта история сохранена в `fresh-independent-verification.json`.

В свежем signed-in91→92 снова сверены 37 source hashes, 15 artifact hashes и `verify_facts`. В обеих версиях прошли один hover и один первый click в148/176; для92 trusted hover доставлен за355 мс, release — за454 мс от исходного20-секундного deadline. В свежем capture выполнены 12 reads за1027 мс при бюджете2500 мс; всего raw записей17, все12 guards положительны, layouts26, из них6 во время чтения. Подтверждены одна вставка, одна отдельная отправка, отказ повтора и `sourceScriptCalls: 0`. Preview226651 байт/425×265 совпадает с детерминированной fixture source; raw capture, execution и relay receipt новые. Это проверка собственного CI Mac, `physicalUserDeviceVerified: false`.

[Release481457420](https://github.com/jeep-jim/OSMINOG-Releases/releases/tag/quadro-macos-v6.0.92-arm64) опубликован14.12.2026 в17:26:46 по Красноярску (10:26:46 UTC): `draft: false`, `prerelease: true`, target и tag object точно ae4ee86. Receipt подтверждает public assets по размерам и SHA256, включая [DMG](https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.92-arm64/Mouse-Browser-6.0.92-mac-arm64.dmg) и [ZIP](https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.92-arm64/Mouse-Browser-6.0.92-mac-arm64.zip). В `OSMINOG-Releases` feed записан commit `f0112e0465c85d6f9dd08ae73502e18a81e5fd3f`, parent `47adb3a3db2b2212b623e0157b8770acfd7f5997`, blob `531b84c36b15a5949349b2f948daa9900984d553`; [точный feed](https://github.com/jeep-jim/OSMINOG-Releases/blob/f0112e0465c85d6f9dd08ae73502e18a81e5fd3f/channels/mouse/macos-arm64.json) совпадает с `receipt.feedIntent` и хешем source DMG. Защищённые feeds других платформ и предшествующие пакеты сохранены.

`freshPublisherInstallVerified`, `publisherVerified`, `publicReleaseVerified`, `publicFeedVerified`, `publicWebsiteBytesVerified` и агрегатный `publicBytesVerified` теперь true. Whole publisher run завершился SUCCESS: все пять jobs, итоговый API обновлён 14.12.2026 в17:36:48 по Красноярску (10:36:48 UTC). `physicalUserDeviceVerified`, `physicalVoiceVerified` и `fullAcceptance` остаются false.

## Проверенный сайт и полная загрузка пакетов

Итоговый website-артефакт `16740890843` содержит 54000 байт, SHA256 `a9e4ab994b3a0a9daaa15724f44c81fadd0e2aa7ef665f6432915f23558e31ff`. Независимый reader принял все19 raw-файлов и `website/public-downloads.json`, связанный через SHA256 `e0417a85b0658b12ca1f0248f0d4699e7c09e688ab6e04c5b5504838cb185e1a` с фактическим publication receipt. Подтверждены каталог, download script, видимые ссылки на [главной](https://mouse.black/), [русской](https://mouse.black/ru/) и [английской](https://mouse.black/en/) страницах. Полученные каталог и script до/после проверки совпадают побайтно; feeds и metadata остальных платформ сохранены.

Успешный website job выполнил анонимные полные GET, HEAD и Range для Mac92 и сохранённого Windows90; ответы пришли с того же origin без redirect. Для [Mac DMG](https://mouse.black/downloads/Mouse-Browser-6.0.92-mac-arm64.dmg) получены 186358914 байт, SHA256 `0456360cf6a599076bb7a9fc5c7e77b6ba49cc94deb9c72d5819a02527475a8a`, время12.484 с. Для Windows90 — 168417900 байт, SHA256 `3cd4d36e31e8eb30216460fca3d3603489251e8acf683ccdd9cbbccc29aca0ed`, время12.71 с. Независимая офлайн-проверка сверила полные raw-доказательства и receipts этих загрузок; повторного локального скачивания установщиков для неё не потребовалось.

Перед успехом зарегистрированы16 повторных чтений с `Public catalog schema/version differs`. Итоговые повторные проверки прошли; причина первоначального расхождения не установлена. Точный commit исходников или mirror сайта этим checker не фиксируется: доказательством являются bytes HTML, каталога, script, feeds и установщиков. `website-independent-verification.json` и `publisher-final-verification.json` имеют `passed: true`; их hashes и полные pins сохранены в evidence.

## Решение владельца и сохранённые функции

В 13-м окне возвращается простая шапка **«Показать мой Дом ИИ»**, знакомая по 88/89. Пользователь выбирает область, разрешение на управление и срок в этом разделе. Форма «Собеседник / Тема / Начать диалог» отсутствует в DOM текущего интерфейса; неиспользуемый CSS-селектор не является видимой формой. Это возврат понятного входа в функцию поверх 91, без отката приложения к старому пакету. [Исходник интерфейса](https://github.com/jeep-jim/OSMINOG/blob/b4baa1637c06eee0fc47db5c9b9577e27e0de3cd/desktop/mouse/home-access.js), [проверка интерфейса](https://github.com/jeep-jim/OSMINOG/blob/b4baa1637c06eee0fc47db5c9b9577e27e0de3cd/desktop/mouse-orchestration-ui.test.cjs).

Control ID1, гостевой просмотр по обычному Mouse ID, отзыв прав, сохранение личного профиля и прежние функции90/91 остаются частью продукта. Между опубликованным91 и source92 не изменены `services/mouse-identity/**`, `mouse-account-client.cjs`, `mouse-account-control.cjs`, `mouse-control-lifecycle.cjs`, `mouse/account-ui.js`, `mouse/control-ops.js` и `mouse/control-tiles.js`. Это проверка исходников. В run49244758887 установленные Control, fullscreen, графики и отзыв guest прошли step14; весь прогон затем отказал на fixture снимка. Этот ранний успех сохранён как история. Для окончательного b4baa независимо приняты весь source run, installed Control и оба обычных пути обновления, а также signed-in91→92; публикация также принята отдельным publisher. Прежние пароль и ключ владельца не перевыпускаются. [Контракт Control91](2026-12-14-mouse91-control.md).

Windows90, Android68, Linux42, TV1.0.1 и прежние пакеты не входят в выпуск Mac92. Сохраняются профили, cookies, partitions, vault и updater paths; техническое имя Mac-профиля не меняется. Адаптация Mouse, справки и голосовых сценариев для 72 языков и культур остаётся отдельным планом, а не результатом этой правки.

## Исправление отказа снимка при обновлении статуса

В опубликованном91 `visible()` в capture включал условие `browser.mouseLayoutCalls === calls`. Счётчик увеличивается при каждом `BrowserWorkspace.layout()`, в том числе при повторной раскладке с теми же native rectangles. Во время чтения grant сообщает новое состояние, а интерфейс запрашивает layout. Поэтому новое значение счётчика могло отменить ещё выполняющийся снимок без фактического изменения окон. Это следует из [исходника91](https://github.com/jeep-jim/OSMINOG/blob/1a23ba367a62e8ce5e03a1b6e80b10335a3606ab/desktop/mouse-home-capture.cjs) и проверяется отдельным сценарием одинакового layout во время readback.

В 92 вместо количества вызовов наблюдается фактическое native presentation: размер окна, ссылки и порядок дочерних views, их видимость, clip, bounds и маска. Общий `browser.cjs` вызывает необязательный наблюдатель перед layout и в `finally`; новый обязательный импорт capture для других ОС не добавлен. Изменение и последующее восстановление состояния между чтениями сохраняют изменённый epoch. Одинаковый layout сам по себе снимок не отменяет. [Capture92](https://github.com/jeep-jim/OSMINOG/blob/b4baa1637c06eee0fc47db5c9b9577e27e0de3cd/desktop/mouse-home-capture.cjs), [hook](https://github.com/jeep-jim/OSMINOG/blob/b4baa1637c06eee0fc47db5c9b9577e27e0de3cd/desktop/browser.cjs), [регрессии](https://github.com/jeep-jim/OSMINOG/blob/b4baa1637c06eee0fc47db5c9b9577e27e0de3cd/desktop/mouse-home-capture.test.cjs).

Разрешение на выдачу уже полученного изображения проверяется отдельно от фазы `reading`. Оно сохраняет исходный grant, room membership, раскладку, документ, frame, navigation epoch и private/lock guards. Перейти в комнату получателя разрешается; прочитать новые пиксели или заменить источник этим нельзя. Перед шифрованием и после него проверяется пригодность всех участников снимка. Наблюдатель работает на границах layout и в точках проверки capture; универсальная подписка на любые внешние изменения AppKit не заявляется.

## PNG в ответе ChatGPT и последующая вставка

По отдельному запросу скриншота свежий `window_controls` предлагает native-действие снимка комнаты. `act_on_window` с его текущим `cN` возвращает текст и уменьшенный PNG. Через существующий ECDH/AES-GCM bridge личный relay преобразует проверенное превью в отдельный MCP-блок `type: image`. Полный PNG остаётся в приватном буфере Mouse для следующей явной вставки в выбранное окно. Сам факт получения превью не означает отправку сообщения или вложения другому собеседнику. [MCP](https://github.com/jeep-jim/OSMINOG/blob/b4baa1637c06eee0fc47db5c9b9577e27e0de3cd/desktop/mouse-home-mcp.cjs), [transport](https://github.com/jeep-jim/OSMINOG/blob/b4baa1637c06eee0fc47db5c9b9577e27e0de3cd/desktop/mouse-home-transport.cjs), [exact worker snapshot](https://github.com/jeep-jim/OSMINOG/blob/b4baa1637c06eee0fc47db5c9b9577e27e0de3cd/tools/fixtures/mouse692-relay-worker.mjs).

В изображение входят только разрешённые видимые страницы комнаты. Области без разрешения остаются нейтральными; shell, системный экран и исходная беседа в 13-м окне не добавляются к источникам. Получение превью в ответе инструмента не требует самосообщения в исходный чат. Прямые web/API-провайдеры пока получают текстовый результат; наличие поля `preview` в native invoke не доказывает доставку изображения их моделям.

| Ограничение | Значение |
|---|---:|
| Превью PNG после декодирования | ≤262144 байта |
| Сторона / число пикселей превью | ≤1024 / ≤1048576 |
| Текст ответа | ≤26000 символов |
| Общий UTF-8 JSON до шифрования | ≤393216 байт |
| Base64 шифротекста | ≤524312 символов |
| HTTP-тело ответа Mac | ≤525336 байт |
| Полный локальный PNG | ≤8 MiB; композиция ≤1 950 000 пикселей |

Проверяются канонический base64, PNG signature/IHDR, допустимые размеры, границы и CRC блоков; анимация, текстовые метаданные и дополнительные поля не допускаются. Изображение принимается только в успешном ответе на `act_on_window/click`. Старые text-only ответы и `[Mouse wN consent=…]` сохранены. Размер HTTP-потока ограничивается до JSON-разбора. Эти пределы не увеличивают прежний лимит текста.

## Два разных голосовых пути

Официальный контекст OpenAI (обе страницы проверены 14.12.2026): [ChatGPT Voice](https://help.openai.com/en/articles/20001274-chatgpt-voice) указывает GPT-Live как режим по умолчанию; с 11 декабря 2026 выбор Advanced/Standard Voice в настройках больше не предлагается. Live поддерживает доступные аккаунту плагины и подключённые приложения с прежними разрешениями и ограничениями рабочего пространства; это также подтверждает раздел Understand app capabilities в [Connected apps in ChatGPT](https://help.openai.com/en/articles/11487775-connected-apps-in-chatgpt). Старую кэшированную формулировку FAQ об отсутствии поддержки приложений в Voice нельзя применять вместо этих текущих страниц. Это общая возможность платформы; работа личного Mouse-коннектора именно из Voice этой беседы ещё не подтверждена.

| Действие пользователя | Что выполняет Mouse | Что этим не подтверждено |
|---|---|---|
| «Маус, я дома!» | При включённом прослушивании локальный распознаватель пробуждает Mouse; доступный маршрут companion открывает сохранённый ChatGPT в 13-м окне. | Включение доступа к Дому, сопряжение коннектора и работа ChatGPT Voice. |
| «Маус, голос» | Локальная команда просит нажать кнопку голоса в выбранном поддерживаемом ИИ-чате; результат зависит от доступности кнопки и состояния страницы. | Успешный запрос внешнего инструмента из Voice и совпадение контекста с текстовой беседой. |
| Голосовой режим ChatGPT | Запрос к личному коннектору приходит с контекстом, переданным ChatGPT. Он проверяется так же строго, как текстовый запрос. | Совпадение компонентов контекста с ранее подтверждённым текстовым подключением. |

[Локальная служба](https://github.com/jeep-jim/OSMINOG/blob/b4baa1637c06eee0fc47db5c9b9577e27e0de3cd/desktop/mouse-voice-home.cjs), [маршрутизация](https://github.com/jeep-jim/OSMINOG/blob/b4baa1637c06eee0fc47db5c9b9577e27e0de3cd/desktop/mouse/voice-route.js), [инструкция91](2026-12-14-mouse91-guide.md). SourceCI проверяет поставляемый словарь, bootstrap и состояния. Синтетическое распознавание или нажатие кнопки не доказывают физический микрофон и работу инструментов реального ChatGPT Voice.

После пробуждения локальные команды также начинаются со слова **«Маус»**: «Маус, комната два», «Маус, голос». Это прямо требуют `grammar` и `parseCommand` в [словаре source92](https://github.com/jeep-jim/OSMINOG/blob/b4baa1637c06eee0fc47db5c9b9577e27e0de3cd/desktop/mouse-voice-commands.cjs). Фразы «Проверь подключение Mouse» в локальном словаре нет; её нужно говорить уже в фактически открытом голосовом режиме ChatGPT. Это уточнение порядка действий; без точного текста второй фразы пользователя оно не доказывает причину её отказа.

Для обычного подключения пользователь открывает нужную беседу в 13-м окне, выбирает доступ в **«Показать мой Дом ИИ»**, запрашивает код через личный Mouse-коннектор и подтверждает его на Mac. Приветствие само по себе не предоставляет ИИ доступ к страницам Дома. Поручения после подтверждения задаются в этой беседе; для снимка сначала должен быть доступ к нужной комнате и управление. Смена режима не должна автоматически выдавать новый grant.

## Что известно о несовпадении Voice и текста

Наблюдение пользователя: текстовый запрос получает разрешённые окна; в голосовом режиме команда переключения комнаты/снимка не выполнилась; возвращение в текст работает без повторного сопряжения. Отказ MCP-сервера именно при фактическом Voice-вызове не подтверждён. Совпадение или различие серверных контекстов двух режимов и причина в привязке беседы не установлены.

Проверены Mac88 `b329c0f3d4025e64e347e8ff0fd39f19a4acce32`, Mac89 `0f8bb8b3ac76c01704321526f91090804c31cd62`, опубликованный91 и все четыре прежних relay commits. Алгоритм exact binding и сопоставления grant не менялся. Во всех четырёх relay версиях используется одна формула:

```js
digest([owner, subject || '', organization || '', session])
```

`owner` выводится из аутентифицированного Sites-аккаунта. Никакой fallback на единственный открытый grant, догадка о conversation ID или объединение режимов не добавлены. **Регрессия привязки между 88/89 и 91 не установлена; обещания «вернули голос» по изменению шапки нет.**

Sites v5 добавляет `mouse_status`: наличие и тип каждого компонента плюс `same/different/unknown` относительно последнего успешного native-запроса этого owner. Только успешно расшифрованный положительный ответ Mac создаёт исходную точку; код сопряжения, очередь, отказ, таймаут и ошибка её не создают. До 32 записей для владельцев хранятся 10 минут в памяти процесса. При новом isolate или истечении срока результат честно `unknown`; status и неудачные запросы не продлевают срок. Исходные значения и отпечатки наружу не возвращаются, D1 и авторизация не изменены.

После развёртывания v5 в этой сессии реальный текстовый `list_windows` успешно вернул 23 разрешённых окна; следующий `mouse_status` показал `same` для всех трёх компонентов. Названия окон, URL, коды и идентификаторы в документ не сохраняются. Это историческое наблюдение сразу после публикации. Около08:13 UTC повторный `list_windows` вернул общее сообщение «Связь с Mouse не установлена», а `mouse_status` — `unknown` для всех трёх компонентов: у текущего процесса нет недавней успешной исходной точки. Текущий контрольный запрос доступ не подтвердил; из `unknown` нельзя определить отличие контекстов или конкретную причину отсутствия связи. Значения компонентов и содержимое окон в этом повторном запросе не читались. Пользователь сообщил, что после «Маус, я дома!» прозвучало приветствие, но следующая фраза не была понята; точная вторая фраза не указана. Это подтверждение локального пробуждения со слов пользователя, а не результат MCP-вызова из ChatGPT Voice. Для следующего сравнения дана последовательность: «Маус, голос», затем после открытия голосового режима этой беседы — «Проверь подключение Mouse». Результат `mouse_status` из Voice без нового сопряжения ещё не получен. Сравнение отложено до обычного подтверждённого подключения после обновления; перед ним нужна свежая успешная текстовая исходная точка. Причину невыполнения голосовой команды до такого наблюдения нельзя считать установленной.

## История Source92: предыдущие отказы сохраняются

[Run49239771583/1](https://github.com/jeep-jim/OSMINOG/actions/runs/49239771583) использует source `2bffdb60e78419757cc39d6197dc66d6b24d361a`. `identity-contracts` (job151483208816) и `public-readiness` (job151483209142) завершились SUCCESS. В [mac-candidate151483716318](https://github.com/jeep-jim/OSMINOG/actions/runs/49239771583/job/151483716318) прошли контрактные проверки, упаковка и проверка поставляемого русского словаря; step12 отклонил результат установленного smoke.

Проверяющий код ожидал ровно один `MOUSE_692_WINDOW13_OK`, но приложение напечатало старое `MOUSE_690_WINDOW13_OK`. В raw log08:06:22 UTC присутствуют `MOUSE_READY 6.0.92`, `MOUSE_692_VOICE_OFF_OK`, `MOUSE_692_LOCAL_PLAN_OK`, `MOUSE_692_PERMISSIONS_OK`, `MOUSE_692_SESSION_CONSENT_OK`, `MOUSE_692_MASCOT_OK` и `RuntimeError: Missing or ambiguous installed window 13 Home header receipt`. Это несоответствие fixture/receipt; весь прогон успешным не считается. Installed Control, native capture→encrypted MCP, обновления и дальнейшая привязка артефактов были SKIPPED; шаги загрузки артефактов26/27 также FAILURE.

Fix1 `2d2a1ff5c918547469992acb3ff056ed6fccc602` — прямой дочерний commit от `2bffdb60e78419757cc39d6197dc66d6b24d361a`; изменены только маркер fixture и прямой BASE в генераторе, без изменения продуктового UI и capture-кода. [CI49241449614/1](https://github.com/jeep-jim/OSMINOG/actions/runs/49241449614) завершился FAILURE: `public-readiness` (job151488712751) и `identity-contracts` (job151488713337) — SUCCESS, [mac-candidate151489279837](https://github.com/jeep-jim/OSMINOG/actions/runs/49241449614/job/151489279837) — CANCELLED после 15 мин 2 с без назначенного runner и без выполненных шагов. API возвращает для этого job пустой список `steps`. Публичные annotations, проверенные отдельно в GitHub UI, сообщают, что hosted runner не был назначен после нескольких попыток, содержат `Internal server error` (correlation `4b55e110-4375-43da-8318-7e66209f3698`) и notice о нехватке macOS arm64 capacity. Это не результат выполнения Mac-приложения.

Технический повтор `3ba603977a23ce9534175b4db102464f500af4f8` имеет parent Fix1 и tree `a5ed8f6516834894c705b2c3373ebd53d2e0b521`. [Единственное изменение](https://github.com/jeep-jim/OSMINOG/compare/2d2a1ff5c918547469992acb3ff056ed6fccc602...3ba603977a23ce9534175b4db102464f500af4f8) — BASE в `tools/mouse692-prepare.py` установлен на прямого родителя `2d2a…`; продуктовые файлы и тесты не изменены. Обычный повтор через GitHub UI требовал входа, а доступный API-инструмент не предоставляет rerun-all. Разрешённый технический push запустил все jobs [CI49244758887/1](https://github.com/jeep-jim/OSMINOG/actions/runs/49244758887) в одной попытке. `identity-contracts` (job151499788237) и `public-readiness` (job151499788546) завершились SUCCESS. В [mac-candidate151500369093](https://github.com/jeep-jim/OSMINOG/actions/runs/49244758887/job/151500369093) mounted-DMG/header step12 и installed Control step14 — SUCCESS; step15 «Installed room capture, native layout and encrypted MCP image» — FAILURE. Raw fixture receipt содержит `stage: init`, ошибку `Error`, ноль чтений и нулевой счётчик `phaseLayouts.applied`: до capture выполнение не дошло. Этот счётчик относится к обновлениям layout на фазе чтения, а не к первоначальному созданию окон. Обновления17–19 и дальнейшая привязка proof были SKIPPED; загрузка артефакта27 — FAILURE. Весь прогон завершился FAILURE.

Отдельная воспроизводимая проверка установила причину fixture: её `selected` содержал `owner`, одновременно заданный как `aiId: owner`. [Reader](https://github.com/jeep-jim/OSMINOG/blob/3ba603977a23ce9534175b4db102464f500af4f8/desktop/mouse-home-reader.cjs) сначала исключает инициирующий чат, затем проверяет полноту явно выбранного набора и отклоняет несоответствие `Window unavailable`. Проверка доступа сработала до чтения пикселей. Это дефект положительного тестового сценария, а не доказанный отказ production capture.

Дочерний источник `ab15720788c38f71d40424c84579e20ea9173ee1`, tree `e27170165aea9bb2d0342bdfcdea126773836375`, запущен как [CI49247551554/1](https://github.com/jeep-jim/OSMINOG/actions/runs/49247551554). [Diff от3ba](https://github.com/jeep-jim/OSMINOG/compare/3ba603977a23ce9534175b4db102464f500af4f8...ab15720788c38f71d40424c84579e20ea9173ee1) меняет только `desktop/native92.cjs`, `desktop/mouse-home-reader.test.cjs` и BASE в `tools/mouse692-prepare.py`. Fixture отдельно доказывает отказ при явном выборе owner, затем создаёт положительный grant без owner; сам source view и проверки нулевого количества скриптов в нём сохранены. Добавлен реальный reader regression test, а диагностические сведения fixture ограничены этапом, допустимым кодом и позицией в известных модулях. Runtime reader, права доступа, capture и image limits не менялись. Однако [CI49247551554/1](https://github.com/jeep-jim/OSMINOG/actions/runs/49247551554) завершился FAILURE: `identity-contracts` (job151509165238) и `public-readiness` (job151509166019) — SUCCESS, [mac-candidate151509698498](https://github.com/jeep-jim/OSMINOG/actions/runs/49247551554/job/151509698498) — CANCELLED. В сохранённых API-данных указаны `08:48:37Z → 09:03:39Z` 14 декабря 2026, то есть 902 секунды, `runner_id: 0`, пустое имя runner и `steps: []`. Mac-приложение в этой попытке не запускалось. Annotations этой отмены не прочитаны; причина и correlation из прежней попытки2d2a сюда не переносятся.

Новый source `b7475a775292fc0ec7d2ab026e7f9ebf0208f01f`, tree `62fdaa1987f29c67c3643ed41166a5408f5e955c`, имеет прямого parent ab157 и [CI49250671335/1](https://github.com/jeep-jim/OSMINOG/actions/runs/49250671335). [Diff](https://github.com/jeep-jim/OSMINOG/compare/ab15720788c38f71d40424c84579e20ea9173ee1...b7475a775292fc0ec7d2ab026e7f9ebf0208f01f) содержит только `runs-on: macos-26 → macos-15` в `.github/workflows/mouse-macos-ui92.yml` и BASE генератора. Runtime, fixture, tests и обязательные gates остаются побайтно прежними. SHA256 нового workflow: `f595365f4295687ed38e22312d82bde41f89881bc71372e9eb5a5e7573c00aa3`.

По [официальной таблице GitHub runners](https://docs.github.com/en/actions/how-tos/write-workflows/choose-where-workflows-run/choose-the-runner-for-a-job) `macos-15` — стандартный arm64 runner на M1; [описание образа](https://github.com/actions/runner-images/blob/main/images/macos/macos-15-arm64-Readme.md) относится к macOS15 arm64. Обе страницы проверены 14 декабря 2026. Это смена runner для исполнения прежних проверок, без изменения целевой архитектуры пакета. В b747 обе Linux jobs завершились SUCCESS. В [Mac job151520256484](https://github.com/jeep-jim/OSMINOG/actions/runs/49250671335/job/151520256484) успешны step12 mounted-DMG/header, step14 installed Control, step15 native room capture и encrypted MCP image, step17 опубликованный91→92 и step18 дополнительный90→92. Step19 signed-in91→92 завершился FAILURE; весь run49250671335 — FAILURE.

Сохранённый `account-upgrade92.json` показывает authenticated синтетический ID2, сохранённые cold tabs/rooms и настроенный закрытый vault. Отказ произошёл в `read:save-while-locked`, до `Input.insertText`: поле не стало active, PasswordManager не получил контекст формы, observer не записал события на трёх owned controls. Native attached/visible/selected/focus и bounds/slot совпадали. Пустой `delivery` не доказывает отсутствия события во всей странице: старый observer отбрасывал остальные targets. Runtime-причина не установлена. Независимая сверка не обнаружила изменений profile/avatar/overlay/pane-focus/password runtime между91 и b747; измеренные интервалы до ACK клика сами по себе не доказывают причину.

Новый source `b4baa1637c06eee0fc47db5c9b9577e27e0de3cd`, tree `aeb397d200a307f1a4411220d6895037eb44ae56`, parent b747, запущен как [CI49256997237/1](https://github.com/jeep-jim/OSMINOG/actions/runs/49256997237). [Единственный изменённый tracked-файл](https://github.com/jeep-jim/OSMINOG/compare/b7475a775292fc0ec7d2ab026e7f9ebf0208f01f...b4baa1637c06eee0fc47db5c9b9577e27e0de3cd) — `tools/mouse692-prepare.py`; runtime и исторические templates не меняются. Генератор добавляет prerequisite для обоих actual installed запусков91/92: не более восьми безопасных mouse moves с интервалом не менее 500 мс, подтверждённый trusted `pointermove` на owned username и одна свежая целая точка для hover/press. Исходный срок 20 секунд, единственный press/release, документ, account/PID/tab, native geometry, hit/clip и прежние PasswordManager/Save witnesses сохраняются. Credentials не вводятся до прежних проверок реального фокуса формы. Observer ограничен 64 записями метаданных событий, чужие target IDs заменяются на `other`.

Независимый reader дополнительно требует последовательность, ownership, тот же deadline и ровно один trusted down/up/click в точной проверенной точке. Он требует целочисленные координаты: согласованная подмена всех полей на дробные также отвергается. Прежние account/vault/keychain/upgrade gates сохранены. Это усиление проверяемого состояния fixture перед вводом, а не доказанное исправление production input regression. Run49256997237/1 завершился SUCCESS: public-readiness151541087764, identity-contracts151541088210 и Mac151541744894 — completed/success по API. Installed signed-in step19 также успешен. Четыре полных архива, raw receipts и независимые readers окончательного источника приняты. На этапе source-приёмки публичный выпуск ещё не заявлялся; последующая публикация пакетов отражена выше.

При подготовке publisher runner был согласован на `macos-15` в четырёх файлах: workflow `publish-mouse692-macos.yml`, проверки `mouse692-macos-publish.py`, template `mouse692-macos-pin.json` и fixture/assertions `test_mouse692_macos_publish.py`. Это четыре файла, а не четыре вхождения строки runner. Названия summary account692 также согласованы с generated suite. Portable-набор publisher прошёл 37 тестов; установленное приложение этим набором не запускалось. До полной source-приёмки template сохранял `NOT_READY` и placeholders source/run/attempt. После приёмки выпущен READY-export с закрытыми source/run/attempt и четырьмя архивами; commit `ae4ee86f80585cfcaa4fbb35cec4c36c99325b09` запустил publisher49262097815/1. Позднее все пять publisher jobs завершились SUCCESS; свежие raw receipts, release/feed и website приняты. Вся история FAIL сохраняется.

## Проверено локально

Локальные прогоны выполнены в рабочем дереве при подготовке source92; это не whole-run результат установленного Mac CI.

| Проверка | Результат и граница |
|---|---|
| Native access, MCP, transport, capture, transfer, voice pairing, room flow | 80/80 PASS, 0 skipped, с Chromium. Включены отмена/отзыв, одинаковый layout, ABA, scope и поток screenshot→Google AI preview→отдельный send. |
| Actual Worker и portable snapshot | 7/7 PASS: настоящие ECDH/AES-GCM и SQLite fixture, owner isolation, TTL/cap, отсутствие baseline по ошибке, старый текст, строгие image/body bounds, byte-identical MCP image. PNG этого локального прогона синтетический. |
| Прежний `smoke.mjs` | PASS: discovery, авторизация, ошибки, text-only и session-consent headers. |
| Sites artifact | `bash scripts/build.sh`, `node scripts/validate-artifact.mjs` и `git diff --check` PASS. |
| Генератор технического повтора3ba | `python3 -B tools/mouse692-prepare.py --verify` PASS: совпадают 39 generated filenames/bytes. Это проверка генератора, без запуска установленного приложения. |
| Portable acceptance contracts3ba | `python3 -B -m unittest discover -s tools -p 'test_mouse692_install_acceptance.py'` — 4/4 PASS. Проверены прямой source-parent, состав companion ZIP, допустимые различия execution proof и повторная проверка branding. Это Python-контракты привязки доказательств, не native Mac PASS. |
| Локальный publisher после смены runner | `python3 -B -m unittest discover -s tools -p 'test_mouse692_macos_*.py'` в publisher checkout — 37/37 PASS. Offline refusal/identity/provenance и publication/site contracts; без запуска native-приложения. До приёмки source template оставался `NOT_READY`; READY-export и завершённый publisher описаны отдельно. |
| Guarded hover/integer-point driver | `node --test tools/mouse692-account-upgrade.test.cjs` — 55/55 PASS; включает подключённые keychain-consent tests. Delayed route, off-target/untrusted/absent hover, смена owner/focus, исходный срок и fractional DOM rect проверены на fixture. |
| Python account/evidence/acceptance | `python3 -m unittest tools/test_mouse692_account_upgrade_evidence.py tools/test_mouse692_account_upgrade.py tools/test_mouse692_install_acceptance.py` — 44/44 PASS на основном integer-point patch. |
| Финальное strict-int уточнение reader | `python3 -m unittest tools/test_mouse692_account_upgrade_evidence.py` — 28/28 PASS, включая новую согласованную fractional подмену. Это повтор evidence subset с одним новым тестом; 44 и 28 не складываются как уникальные тесты. Финальный генератор подтвердил 39 outputs; `node --check` driver и `git diff --check` PASS. |

Native-набор:

```sh
PLAYWRIGHT_EXECUTABLE=/tmp/chromium node --test --test-concurrency=2 \
  desktop/mouse-home-access.test.cjs desktop/mouse-home-mcp.test.cjs \
  desktop/mouse-home-transport.test.cjs desktop/mouse-home-room-flow.test.cjs \
  desktop/mouse-home-voice-pair.test.cjs desktop/mouse-home-capture.test.cjs \
  desktop/mouse-home-transfer.test.cjs
node --test tools/mouse692-relay-contract.test.mjs
```

Worker snapshot — точная копия source v5: **25 328 байт**, SHA256 `c572b61fbd1d875f1d9415ad64b8897ee74cfb6f3dcd8cc98260cca7b486f5b9`. Это code-only fixture для проверки контракта, без hosting manifest, endpoint и данных владельца. В приложение он не включается.

## Отдельно подтверждённый снимок CI b747

`capture-independent-verification.json` для source b747/run49250671335/1 содержит `passed: true` при `wholeSourceRunAccepted: false`. Независимый reader подтвердил реальные native pixels fixture, status-layout race и цепочку PNG → actual installed transport seal → настоящий код Worker.fetch из frozen Sites v5 → byte-identical MCP image. Contract исполнялся на CI; это не сетевой screenshot-вызов из реального пользовательского чата.

| Артефакт | Проверенные bytes |
|---|---|
| Полный локальный PNG | 720×448, 606608 байт, SHA256 `e6706f3bd5c42d86d1e2a95d3b6a86fe07f3eb2f204e58fdd2f855487820756d`. |
| PNG preview | 425×265, 226651 байт, SHA256 `f0fd0e7cd589eb129cf3375c66a7185b7625206c42ed11254f9f0a55748ff192`. |
| Verification ZIP | 2386610 байт, SHA256 `9f83ae3103692b4e1e4846601b50bbd223af67b3f45adce12be853edb952ef0e`. |

Полный PNG дополнительно просмотрен при разборе результата: это изображение контролируемой fixture, а не экран владельца. Receipt явно содержит `fixtureOnly: true`, `physicalUserDeviceVerified: false`. Успех этого поднабора сохраняется как отдельное наблюдение b747; он не превращает failed whole-run в PASS и не подменяет повторное доказательство для окончательного source/publisher.

## Воспроизведение проверки и физический Voice

[Native92](https://github.com/jeep-jim/OSMINOG/blob/b4baa1637c06eee0fc47db5c9b9577e27e0de3cd/desktop/native92.cjs) запускается в установленном packaged Electron на отдельном синтетическом профиле. В b747 этот installed-сценарий прошёл; в b4baa step15 также SUCCESS, а его raw receipt и exact package/native identities независимо приняты. Свежий publisher выполнил собственный установленный прогон; его raw receipts независимо приняты. Состав сценария: отдельный отказ owner-selected и положительный grant только разрешённым peer-окнам, 12 настоящих WebContentsView, обновление статуса во время capturePage, excluded/hidden panes, плотный полный PNG >256 KiB, уменьшенный preview, вставка полного 720×448 PNG в fixture Google AI, контроль цветов/нейтральных промежутков, единственная отправка, ABA/private/lock/revocation отказы. Отчёт называется `room-capture-native.json`; это CI Mac, а не компьютер владельца.

Затем portable contract получает `room-capture-preview.png` и actual `mouse-home-transport.cjs`, извлечённый из проверяемого ASAR. Он выполняет настоящий seal→Worker.fetch→MCP image и сравнивает bytes. `MOUSE_RELAY_RECEIPT` задаёт `relay-image-contract.json`, содержащий размер/хеш PNG, transport, worker, execution provenance и результаты без payload или ключей.

```sh
MOUSE_NATIVE_ROOM_PREVIEW=<native-preview.png> \
MOUSE_NATIVE_TRANSPORT=<extracted-native-transport.cjs> \
MOUSE_RELAY_RECEIPT=<proof-dir>/relay-image-contract.json \
node --test --test-name-pattern='native preview' tools/mouse692-relay-contract.test.mjs
```

Пакеты Mac92, feed и сайт опубликованы и проверены; source и свежая установка publisher независимо приняты. Открытой функциональной проверкой остаются физический микрофон и MCP-вызов из ChatGPT Voice после обычного подтверждённого подключения. CI Mac не является физическим компьютером пользователя: `physicalUserDeviceVerified`, `physicalVoiceVerified` и `fullAcceptance` сохраняют false. Наблюдение пользователя о локальном приветствии и невыполненной следующей команде не подменяется результатами CI.
