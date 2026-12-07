# macOS 6.0.63: стабильная плашка исправления раскладки — PUBLISHED

## Состояние выпуска

**PUBLISHED: Mac 6.0.63 опубликован, Mac-feed активирован, сайт и независимые публичные загрузки проверены.** Source `3ef8811ba06ec02fcce5d761addba7ac2169e76f`, [run 47729990625/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47729990625), полностью SUCCESS. Publisher `0fecb8bee2aaa06a6715673b5f5d9e71efa898c1`, [run 47732284441/2](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/47732284441), полностью SUCCESS: все пять jobs, включая отдельный fresh Mac и website. Последний job завершён 7 декабря 2026 в 09:28:36 (UTC+7; `2026-12-07T02:28:36Z`). Attempt1 остаётся FAILURE; его материалы не использованы вместо attempt2.

[Скачать Mouse 6.0.63 для Mac arm64](https://mouse.black/downloads/Mouse-Browser-6.0.63-mac-arm64.dmg) · [GitHub-релиз](https://github.com/jeep-jim/OSMINOG-Releases/releases/tag/quadro-macos-v6.0.63-arm64) · [итоговый аудит публикации](evidence/mouse663-macos-publication.json). Ниже разделены исходные, свежие и публичные доказательства и сохранена история отказов.

## Поручение и опора

7 декабря 2026 (UTC+7) владелец сообщил: при наборе текста предложение исправления появляется и исчезает, плашка мелькает. Исправление относится только к macOS. Прежнее разрешение публиковать сохраняется. Принятые оформление, привязка к полю, отступ около 10 px и явные действия «Применить» / «Отменить» сохраняются.

Опора — опубликованный Mac 6.0.62: source `2035505aa597c624e530231c6e7a1cb4e6346505`, source run `47687344913/1`; publisher `dafae798d9ad8b4021e37cc05deda6b909a0dcad`, run `47689921789/1`. Релиз `quadro-macos-v6.0.62-arm64`: DMG 134415815 B / SHA-256 `7ccbc5a39790ca15dd7bab9cece9b1926b36912e4a1233242ec280a2b1f12fc7`. Эти опубликованные bytes и история не изменяются. Ветки новой работы: `mouse/macos-input-stable63` и `mouse/publish63-macos-input`; целевая версия 6.0.63.

Прежняя работа и ограничения: [Mac62](2026-12-06-macos-notebook-files-ui.md), [аудит публикации](evidence/mouse662-macos-publication.json). Этот патч исправляет жизненный цикл предложения; возможности комнат, заметок и файлов из Mac62 не объявляются новыми.

## Подтверждённые причины и внесённое исправление

В опубликованном controller существующий DOM-fixture с `anchored: true` воспроизвёл последовательность `ghbdtn` → предложение `привет`; `ghbdtn ` → предложение; `ghbdtn v` → `null`; `ghbdtn vb` → предложение `привет ми`; `ghbdtn vbh` → предложение `привет мир`. Trusted input инвалидировал snapshot, ближайший RAF повторял распознавание, а временный отказ `detect()` на неполном слове скрывал плашку. Отдельно воспроизведена поздняя замена одного Text node тем же текстом и кареткой: несовпадение node identity после MutationObserver также приводило к скрытию. Фактический event trace пользовательского ChatGPT не получен; эти причины подтверждены на контролируемом редакторе.

Изменение обычного пользовательского поведения сосредоточено в `desktop/mouse/input-correction.js`:

- В Mac anchored-режиме уже распознанная фраза продолжается в том же допустимом, сфокусированном и видимом поле без hide/show на неполном слове. Длина остаётся ограничена `MAX_PHRASE = 240`.
- Словарная оценка исходного языка учитывает завершённые слова. Временное `he` внутри `heccrbq` («русский») не отменяет предложение; граница незавершённого слова определяется по преобразованным буквам, включая `;` → `ж`. Начальное распознавание новой фразы не меняется. Завершённое английское слово, URL, код и смешение письменностей сохраняют запреты.
- Допускается повторная авторизация единственного Text slot после эквивалентной замены узла: тот же host, текст и каретка, остальные узлы, родители и атрибуты совпадают. Новый token не восстанавливает полномочия старого.
- После фактического Chromium-отказа Source2 разрешена только локальная смена U+00A0 → U+0020 непосредственно перед прежней кареткой при trusted append в contenteditable. Весь другой префикс и суффикс должны совпасть точно; textarea, произвольные позиции пробелов и изменения структуры не получают такого исключения. Предложение и применение используют фактический raw snapshot без общей нормализации.

Сохраняются точные selection/tree/snapshot проверки перед применением и после beforeinput, запрет паролей/кода/IME, границы owner/document/navigation/профиля. Уход из поля или его видимой области закрывает предложение. Старый token отклоняется, закрытие отменяет ожидающий RAF; автоматического применения нет. Native addon расширен только ограниченным CI `testCharacter`; `mouse-main.cjs` — только тестовой маршрутизацией точных версий 62/63. Отдельная упаковка Mac63 наследует профильные границы Mac62; другие платформы не переводятся на эту версию.

## Принятый Source3 и реальные доказательства

Source `3ef8811ba06ec02fcce5d761addba7ac2169e76f`, полный [run 47729990625/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47729990625):

| Job key | Имя из API | ID | Результат |
| --- | --- | --- | --- |
| `public-readiness` | Mouse63 public identity and file rendezvous readiness | `146336907955` | SUCCESS |
| `tv-contracts` | Mouse63 glass chrome and retained profile contracts | `146336908220` | SUCCESS |
| `mouse-arm64` | Mouse63 installed macOS arm64 input correction | `146337912689` | SUCCESS |

Проверены четыре полных архива и их member maps: readiness `16020258940` (1 файл), UI `16021446340` (135), Mac proof `16021639493` (215), candidate `16021634359` (4), всего 355 файлов. Для Mac proof: 14170525 B / SHA-256 `5d0ee5b547b5e6bb97d5cc9feaa60b049a12cf9a45f5bcc8299e4a3e589378e1`. Повторное чтение frozen readers для native/avatars/notebook/documents/actual62Upgrade и auxiliary принято; source readiness не подменяет fresh или публичный этап.

Сохранённые UI contract logs подтверждают **639 Node + 75 Python = 714 проверок**; сумма и source/job/artifact-привязки включены в [итоговый аудит публикации](evidence/mouse663-macos-publication.json). Это чтение результатов Source3, без дополнительного прогона.

Кандидат: `Mouse-Browser-6.0.63-mac-arm64.dmg`, **134447052 B**, SHA-256 **`bdb6874186b7dbcc91dc204e40b9dc21c76085610ffbe3a8d8d7add3c8792e3d`**. Подтверждён переход опубликованных bytes 6.0.62 → этих bytes 6.0.63 в изолированном установленном Mac-сценарии; эта изолированная upgrade-проверка сама не подтверждает публичную загрузку; отдельное публичное доказательство приведено ниже.

**Реальный Chromium:** `mouse63-tv-contracts-1/input-anchor/summary.json`, `chromiumSandbox: true`, `actualInstalledMac: false`. В обеих темах `keyboard.type` посылает отдельные trusted insertText, проходит частичное `ghbdtn v`, завершает фразу и эквивалентную замену Text node. Сохранены по 31 RAF, без скрытого кадра и hidden-attribute mutation, без переполнения ledger. Старые tokens отклонены; фактический клик «Применить» даёт `привет мир`, Undo возвращает `ghbdtn vbh`. Raw содержит браузерный переход NBSP → ASCII, а не нормализованный ожидаемый trace. Два owned HTTP frame заменяют native WebContentsViews; системная раскладка этим Chromium-тестом не менялась.

**Установленный Mac:** `mouse63-macos-arm64-verification-1/mouse63-notebook/notebook-write.json`, `checks.inputCorrection.typing`. В textarea/dark и contenteditable/light введено по 10 символов `ghbdtn vbh` отдельными Quartz key pairs; способ записан как `CGEventKeyboardSetUnicodeString one character per key pair`. После первого предложения записано 35/30 RAF соответственно, ноль скрытых samples, без переполнения ledger. На `ghbdtn v` фактические паузы 328/327 ms; предложение остаётся видимым. Contenteditable фиксирует один переход U+00A0 → U+0020 перед `v`. Оба native Apply дают `привет мир`. Это синтетические OS события с наблюдаемым trusted DOM-вводом, не физическая печать владельца. Сохранён прежний отдельный correction-набор: 2 темы, 14 inputs/14 keys, 2 композитных снимка собственного NSWindow, проверки привязки к полю и текущему контексту. Notebook WRITE/READ и восстановление после запуска приняты.

**Точный образец с последнего скриншота владельца — DOM-fixture-only:** `xnj bp 'njuj z ljk` → `что из этого я дол`. Запись `exact-user-sample.json`, отражённая в [итоговый аудит публикации](evidence/mouse663-macos-publication.json), использует frozen Source3 controller и существующий Node DOM-fixture. Проверены ASCII-пробелы и отдельная модель наблюдённой смены trailing NBSP → ASCII. В обоих вариантах первое предложение возникает на `xnj bp 'njuj` → `что из этого`; при последующем ` z ljk` скрытий после первого предложения нет. Старый token получает `stale`, текст остаётся прежним; новый Apply даёт `что из этого я дол`, Undo возвращает точный исходный образец, предыдущий абзац сохранён. Флаги trusted, DOM, RAF и команда Undo здесь моделируются. Эту точную строку не вводили в реальном Chromium, native Mac или живом ChatGPT; реальные посимвольные доказательства выше относятся к `ghbdtn vbh`.

Привязки Source3 и независимое чтение frozen readers сохранены в [итоговый аудит публикации](evidence/mouse663-macos-publication.json). Raw опубликованы в source evidence ZIP ниже: Chromium — `input-anchor/summary.json`, установленный Mac — `mouse63-notebook/notebook-write.json`. Отдельная визуальная проверка подтвердила видимый HEIC/TIFF и сохранение пропорций; это проверка сохранённой функции, не новая возможность данного патча.

## История подготовки до первого source CI

Два исходных механизма и пробел прежних тестов были воспроизведены до выпуска. Прежний unit «persists through typing» использовал `anchored: false`; старый Chromium helper вставлял готовую строку; native `paste()` сначала ждал скрытую плашку, выделял всё и вставлял строку. Их PASS не доказывал непрерывный посимвольный ввод.

Первая правка прошла core/service 78/78 на том срезе. Для незавершённого `he` добавлен отдельный RED. Core 56/56 прошёл до последнего уточнения границы слова, после него 2/2 затронутых regression прошли. Native typing/refusal и fixed-version entrypoints были проверены локально, но установленный Mac тогда ещё ожидал CI. Штатная загрузка Playwright локально получила CDN403; sandbox не ослаблялся. Эти предварительные факты сохранены как история; текущие реальные доказательства приведены в Source3.

## Неуспешный Source1

Source `4ea1970768e6085d3c9badd09451e0a2147a0e8a`, [run 47728478636/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47728478636): readiness SUCCESS (`146332124813`), UI FAILURE (`146332125159`), Mac native SKIPPED (`146332637263`). Закрытый version allowlist тестового макета настроек допускал только 6.0.61/6.0.62. Для следующего запуска добавлено точное 6.0.63, остальные проверки сохранены. Source1 не является доказательством установленного Mac или публикации.

## Неуспешный Source2: фактическая нормализация пробела Chromium

Source `ac4ec0bbad884eea4d6f14b0aeb515ebfa209721`, [run 47728887979/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47728887979): readiness SUCCESS (`146333418827`), UI FAILURE (`146333418560`), Mac native SKIPPED (`146334270624`). Version guard пройден; новый Chromium-сценарий остановился на `partial append` в тёмной теме.

Полный UI artifact `16020816750`: 7136997 B, SHA-256 `250e909154459cf7f255c3474cefc185ef7b42818e3afab006471147bb7ae14e`, CRC и 116 members проверены. В `input-anchor/summary.json` trusted Space с `data = U+0020` оставил `ghbdtn` + U+00A0; следующее `v` создало `ghbdtn v` со сменой предыдущего пробела на U+0020. После Space плашка имела новый token и точный raw original; после `v` появились hidden mutation и скрытый RAF. Это фактический отказ, сохранённый отдельно от Source3.

Новая NBSP-регрессия на exact `ac4ec0…` дала 1 FAIL/1 PASS; после узкой production-правки core 58/58 PASS. Runtime SHA-256 `7649831761c53c98c2047d4b3cbae89d2e183da56b98c063f62f0bd2aac30b3d`. Локально также прошли renderer reader 12/12, native driver 5/5, native reader 7/7. Reader стал проверять фактический промежуточный U+00A0 без общей нормализации; native typing fixture переведён с pre-wrap на обычное contenteditable. На этом этапе native-результат ещё не был получен; последующий Source3 проверил его фактически.

## Publisher attempt1: отказ сохранённой Home-проверки

Publisher `0fecb8bee2aaa06a6715673b5f5d9e71efa898c1`, [run 47732284441/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/47732284441), FAILURE. Notebook/input/documents успели пройти; поздний Home drag остановился на `row.events.some(event => event.type === 'pointerup' && event.trusted && event.source)`. Проверка не отменена, результат не принят, publish/website SKIPPED.

Полностью проверен fresh artifact `16023031361`: 13812149 B, SHA-256 `d4a977fb73a81109780316bb80be14f88d4b56d60e2c6cadb457de078198865f`, 172 members. Сохранённый trusted pointerup находится в нужной конечной точке, но fixture-флаг `source` равен false. Он означает принадлежность DOM-target исходному chip, а не PID источника OS-события. Failure DOM уже содержит ожидаемый порядок трёх окон после переноса; production drop failure не установлен. Точный механизм переназначения DOM-target не установлен: ledger не сохранил его identity, pointerId и capture lifecycle. Отдельный bank/persisted snapshot после отказавшей проверки тоже отсутствует. Наблюдение OS-событий диагностическое и не заменяет доставку в приложение.

Диагностика `home-drag-attempt1-review.json` и статус FAILURE сохранены в [итоговый аудит публикации](evidence/mouse663-macos-publication.json). Код и acceptance-gates не ослаблялись. Разрешён один полный повтор тех же source/package/publisher bytes с preflight. Attempt2 затем прошёл на собственных полных архивах, повторном чтении readers и новых визуальных материалах; его успех не устанавливает причину прежнего source-membership/capture mismatch.

Отдельный `retained-documents-visual-audit.json` attempt1 подтверждает видимый свежий HEIC/TIFF и пропорции девяти выбранных PNG. Он не превращает весь fresh в SUCCESS и не переписывает ограничение старого fresh62, где видимого HEIC-доказательства недоставало.

## Publisher attempt2: отдельная свежая установка — SUCCESS

Повтор использовал тот же publisher `0fecb8bee2aaa06a6715673b5f5d9e71efa898c1` и тот же DMG `bdb6874186b7dbcc91dc204e40b9dc21c76085610ffbe3a8d8d7add3c8792e3d`. Source остаётся `3ef8811… / 47729990625/1`, execution — `0fecb8… / 47732284441/2`; это разные привязки. [Полный publisher run](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/47732284441):

| Job | ID | Результат |
| --- | --- | --- |
| preflight | `146349477516` | SUCCESS |
| prepare | `146349578868` | SUCCESS |
| fresh-macos | `146350064592` | SUCCESS |
| publish | `146353854613` | SUCCESS |
| website | `146355054277` | SUCCESS |

Новый fresh artifact `16023955082`: **20794794 B**, SHA-256 **`a566161cb64dbde155cdcc43baa2dd4dc5653cd88552505049628423b66ddb2f`**, 253 members. Архив, CRC и полный member map проверены; все members перепроверены до и после независимого frozen-reader replay. Native, avatars, notebook, documents и actual62Upgrade приняты отдельно для execution attempt2. Доказательства attempt1 не заменяли ни один gate.

Независимое чтение fresh notebook/correction записало отличающиеся от Source3 реальные значения:

| Поле / тема | Символы / trusted DOM events | RAF / samples | Пауза на `ghbdtn v` | Скрытые samples |
| --- | --- | --- | --- | --- |
| textarea / dark | 10 / 40 | 29 / 31 | 325 ms | 0 |
| contenteditable / light | 10 / 40 | 29 / 31 | 323 ms | 0 |

Итого 20 символов, 80 trusted DOM events, 58 RAF, 62 samples; переполнения ledger нет. В contenteditable наблюдён U+00A0 → U+0020 перед `v`, оба native Apply дали `привет мир`. На пяти checkpoints каждого поля зазор составил 10 px. Два принятых снимка собственного NSWindow показывают плашку, фактическое поле, зелёное «Применить», оранжевое «Отменить» и соседнюю панель. Эти снимки относятся к завершённой фразе; непрерывность посимвольного набора подтверждает DOM/overlay ledger с native geometry checkpoints, а не видео.

Notebook профиль после повторного запуска совпал, исходные native grid и системная раскладка восстановлены. В fresh WRITE сохранены 14 paste, 8 Apply clicks и 4 Cancel clicks. Home WRITE и READ прошли фактические reorder и transfer с проверенными bank order/membership, сохранением tree/slots/pins и точным восстановлением исходного состояния. Это успешная отдельная попытка; причина source-membership mismatch attempt1 по-прежнему не установлена.

Заново просмотрены 9 документных PNG attempt2: HEIC/TIFF видны целиком (`1080×1920 → 226×402`, `fit=true`); PNG виден в обеих темах, миниатюры portrait 180×320 / landscape 480×270 и EXIF6 JPEG 180×320 сохраняют пропорции. Raw, hashes и соответствующие members совпали, все 9 оригиналов сохранены. Новый fresh63 даёт собственное видимое HEIC-доказательство; это не исправление исторической записи fresh62. Горизонтальный файл здесь представлен реальной миниатюрой, отдельного полноразмерного viewer screenshot для него нет.

## Публичный релиз, Mac-feed и сайт

Релиз **`471733670`**, tag [`quadro-macos-v6.0.63-arm64`](https://github.com/jeep-jim/OSMINOG-Releases/releases/tag/quadro-macos-v6.0.63-arm64), указывает на publisher `0fecb8bee2aaa06a6715673b5f5d9e71efa898c1`. Опубликован 7 декабря 2026 в 09:26:14 (UTC+7; `2026-12-07T02:26:14Z`), `draft=false`, `prerelease=true`. Публичный Mac-feed активирован на 6.0.63; prerelease-флаг сохранён явно.

Feed commit [`0c12a2f7e93418ef6f678f1c4b12518c7174448f`](https://github.com/jeep-jim/OSMINOG-Releases/commit/0c12a2f7e93418ef6f678f1c4b12518c7174448f), parent `95bc2e3e26e3a8d5312527d69e438e80f8aa5637`: среди 5123 leaf paths изменён только `channels/mouse/macos-arm64.json`, новый blob `3499e8228ece69ba788af963f455a38d5c63da6d`. Остальные 5122 paths/modes, каналы Android/Windows/Linux/TV и 19 исторических release/tag pairs с 132 прежними assets сохранены.

Независимо выполнен полный анонимный GET всех **12 публичных assets, 447575441 B**. Размеры и SHA-256 совпали; оба checksum manifests и `verification-evidence.json` проверены точно. Четыре опубликованных proof ZIP содержат 604 members (215 source Mac + 135 UI + 1 readiness + 253 fresh); CRC и полные maps совпали с принятыми source/fresh архивами. Переупаковка публичных ZIP имеет свои архивные hashes; проверка связывает все внутренние bytes.

[Прямой DMG сайта](https://mouse.black/downloads/Mouse-Browser-6.0.63-mac-arm64.dmg) и [DMG GitHub](https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.63-arm64/Mouse-Browser-6.0.63-mac-arm64.dmg): 134447052 B / SHA-256 `bdb6874186b7dbcc91dc204e40b9dc21c76085610ffbe3a8d8d7add3c8792e3d`. Основная и независимая website-проверки приняли same-origin URL без redirect, HEAD, полный GET и Range. Проверены catalog, download script и видимые ссылки на [главной](https://mouse.black/), [русской](https://mouse.black/ru/) и [английской](https://mouse.black/en/) страницах; metadata повторно прочитаны после загрузки, остальные платформы сохранены.

## Проверяемые материалы

[Итоговый аудит публикации](evidence/mouse663-macos-publication.json) связывает полный Source3, 714 UI-проверок, raw source/fresh, независимые readers, отдельную DOM-проверку последнего пользовательского образца, историю двух failed source и publisher attempt1, public GET и сайт. Он не заменяет границы отдельных сценариев.

| Публичный evidence asset | Members / адресные файлы |
| --- | --- |
| [Mac source evidence](https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.63-arm64/mouse63-macos-source-evidence.zip) | 215; `mouse63-notebook/notebook-write.json`, `mouse63-notebook/notebook-read.json`, `mouse63-documents/documents-native.json` |
| [UI source evidence](https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.63-arm64/mouse63-ui-contracts-source-evidence.zip) | 135; `input-anchor/summary.json`, `renderer-acceptance.json`, contract logs |
| [Readiness source evidence](https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.63-arm64/mouse63-public-readiness-source-evidence.zip) | 1; readiness result |
| [Fresh publisher evidence](https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.63-arm64/mouse63-macos-publisher-evidence.zip) | 253; `mouse63-notebook/notebook-write.json`, `mouse63-notebook/notebook-write-input-dark-window-01.png`, `mouse63-notebook/notebook-write-input-light-window-01.png`, `mouse63-native/installed-{write,read}.json`, `mouse63-documents/documents-portrait.heic.png` |

Дополнительно опубликованы [verification-evidence.json](https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.63-arm64/verification-evidence.json), [SHA256SUMS.txt](https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.63-arm64/SHA256SUMS.txt) и [source-SHA256SUMS.txt](https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.63-arm64/source-SHA256SUMS.txt).

## Границы и доступное обновление

Публикация и проверки публичных bytes завершены. Обычное обновление до Mac 6.0.63 доступно через Mac-канал; тот же DMG доступен по прямой ссылке выше. Следующий пользовательский шаг — обычное обновление на Mac владельца и проверка его реального поля ввода.

Физическая проверка на Mac владельца и event trace живого ChatGPT не выполнены. Точный последний образец `xnj bp 'njuj z ljk` проверен только в Node DOM-fixture; реальные Chromium/Quartz сценарии использовали `ghbdtn vbh`. Непрерывность оценивалась по bounded DOM/overlay observation с native checkpoints, а принятые NSWindow PNG показывают завершённую фразу. Это не проверка всех редакторов, всех пользовательских текстов или любых HEIC/TIFF-файлов. Пассивные OS-наблюдения остаются диагностикой, не подтверждением доставки в целевое приложение и не заменой acceptance. Неуспешные попытки остаются неуспешными; точная причина прежнего Home capture/source-membership mismatch не установлена.
