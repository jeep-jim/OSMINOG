# Windows65 Source3 — локальная подготовка

Этот каталог фиксирует проверенный локальный кандидат. **Windows Source3 ещё не активирован; установленная Windows-сборка, настоящий Chromium renderer, native PNG и публикация здесь не подтверждены.** Последний удалённый Windows Source2 остаётся whole-run FAILURE; его исходный архив и независимая проверка сохранены отдельно в `../mouse665-windows-source2-failure/`.

Полный список изменённых source bytes, SHA256 workflow, команды, исходные журналы и границы проверки находятся в `final-manifest.json`. `preliminary-manifest.json` описывает более ранний этап и сохранён без переписывания. Все перечисленные в manifests исходные журналы скопированы побайтно.

## Что соединено в кандидате

- Windows-адаптеры сохранения исходного экрана при снимке: четырнадцать сценариев обычных панелей, настоящий User32 ввод, наблюдения HWND и независимая проверка исходных OS PNG. Общий renderer проверяет двадцать восемь сочетаний сцены, темы и входа; стартовая страница сохраняет отдельные пять PNG.
- Обычное layout-меню проверяется четырьмя успешными сценариями и тремя отрицательными контролями. Его набор в `notebook` содержит 28 файлов: двадцать PNG, семь оригинальных input JSON и один общий proof JSON. Reader проверяет исходный NDJSON клавиатурного ввода, фактические состояния модификаторов, завершающее подтверждение и момент получения первого кадра.
- Настоящее Windows SystemMenu имеет отдельный installed gate в owner WRITE. Его 21 оригинальный файл — один `windows-system-menu-capture65.json` и двадцать PNG для четырёх входов. Три отрицательных сценария и отказ получения кадра находятся внутри JSON; исходный подтверждённый NDJSON также вложен в этот файл. Эта проверка не заявляет наличие рамочного меню приложения.
- Внешняя workspace-проверка A/B/A сохраняет отдельные 28 файлов: двадцать JSON, семь PNG и process log. Установленный native addon проверяет закрытый ACL приватного каталога до создания credentials; процессы привязаны к наблюдаемым Windows kernel handles и времени создания.
- Source14-исправления сохраняют видимую адресную подсказку на время снимка, выбирают существующий запрос из настоящей локальной истории и проверяют, что показанные строки принадлежат этому запросу. Добавление `mouse-613-ui.js` одновременно включено в producer и независимый source hash set.
- Очистка capacity-fixture обращается к полному логическому состоянию браузера. Внутренние `mouse://start` принадлежат private Map сервиса стартовой страницы и отсутствуют в native WebContents map. Исправление удаляет только собственные созданные вкладки, проверяя исходную комнату, epoch и сохранность прежних вкладок. Reader отдельно требует закрытия именно двенадцатой вкладки до повторного использования её ячейки.
- Общий capture lifecycle сохраняет новое собственное меню, появившееся во время незавершённого OS-захвата: при успешном чтении, при исключении и перед возможным показом consent picker. Windows install selector, native input ownership и прежние пиксельные пределы сохранены.
- Public-readiness использует точные Source14 bytes и `--attempts 3`: повторяются только полностью новые наблюдения после подтверждённых transport timeouts, с десятисекундным интервалом. Отказы issuer, TLS, protocol и обязательных capabilities прекращают попытки; все исходные наблюдения сохраняются. Успешные ответы разных попыток не объединяются.

## Локальные проверки

| Проверка | Результат | Исходный журнал |
| --- | --- | --- |
| Полная обязательная Node-команда после capacity/hints/c0/public переноса | 907 тестов: 904 PASS, 0 FAIL, 3 platform SKIP | `mouse65-windows-source3-final3-node.log` |
| Полный Windows Python discover | 296/296 PASS | `mouse65-windows-source3-final3-readers.log` |
| Прежний renderer reader | 12/12 PASS | `mouse65-windows-source3-final3-retained-renderer.log` |
| Прежний capture reader | 10/10 PASS | `mouse65-windows-source3-final3-capture-reader.log` |
| Прежние native entrypoints | 9/9 PASS | `mouse65-windows-source3-final3-entrypoints.log` |
| Public probe, без сети | 11/11 PASS | `mouse65-windows-source3-final3-public-probe.log` |
| Последующий exact `fde0f9a4` consent-boundary delta | 40/40 PASS | `mouse65-windows-source3-capture-consent-node.log` |
| Последующий exact `b9fa438b` twelfth-close predicate | 14/14 PASS | `mouse65-windows-source3-twelfth-reader.log` |

Последние две правки внесены после полного прогона и проверены указанными адресными наборами. Они не представлены как ещё один полный прогон всей матрицы. Команды, рабочие каталоги, timestamps и SHA256 находятся в соответствующих `*-command.json`, `*-commands.json` и итоговом manifest.

Полный SystemMenu fixture использует 21 сгенерированный оригинальный файл и настоящий независимый reader, с явно синтетической OS-границей. Контрпример в `mouse65-windows-source3-system-menu-bgra-negative.json` показывает, что прежний reader `fa342c52` отвергает те же допустимые bytes: JavaScript decoder хеширует BGRA, а прежняя Python-проверка хешировала RGBA. Исправленная проверка использует существующий BGRA hash; минимальная область и допуски 8/2 не менялись. Это проверка алгоритма, а не Windows native PASS.

Дополнительные исходные контрпримеры сохранены для строгих JSON types, исходного acknowledged input, преждевременного final acknowledgement и нового меню во время OS-захвата. Журналы `menu-lifetime-*` принадлежат исходной проверке общего исправления; повторного native запуска для их получения не было.

## Отказы и ограничения

Первый финальный Node-прогон дал 888 PASS, 3 FAIL и 3 SKIP из 894 тестов. Все три отказа происходили в старом controlled DOM теста `mouse-638-start-paint.test.cjs`: после добавления icon retry он не предоставлял `querySelectorAll` и `refresh`. Перенесён точный canonical5b fixture, включая проверку сохранения тех же icon owners; production code ради теста не менялся. Его provenance сохранён в `mouse65-windows-source3-start-fixture-port.json`.

Первый Python discover выполнил 295 тестов и получил семь subtest errors в ASAR-регрессии. Она строго проверяет локальный `desktop/node_modules` realpath, тогда как был задан только `NODE_PATH`. Создана временная локальная ссылка на уже установленные shared dependencies; ничего не скачивалось и dependency bytes не менялись. После проверки ссылка удалена. CI по-прежнему выполняет `npm ci` из lockfile. Оба первоначальных FAIL-журнала и последующие результаты сохранены.

Проверка патча capacity сначала отказала из-за контекста Mac-only shortcut test, намеренно отсутствующего в Windows-наборе. Она остановилась до записи capacity-файлов. Второй preimage assertion перед пакетной записью остановился из-за отличающегося синтаксиса существующего Windows reader. Обе причины и точные последующие переносы указаны в `mac14-adaptations.json`; Windows native routes не заменялись Mac-файлами.

Исходные failure logs содержат свой whitespace. Их нельзя редактировать ради `git diff --check`; чистота проверяется отдельно для source, tests, workflow и новых объясняющих документов.

Перед активацией source остаются свежая проверка remote refs, фактическое Git-родство с последним принятым Mac source и installed Windows gates на обоих runners. Этот локальный checkpoint не является разрешением публикации: порядок Mac → Windows и независимые source/fresh/public-byte проверки сохраняются.
