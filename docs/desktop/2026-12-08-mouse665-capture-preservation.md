# Mouse65 — сохранение интерфейса при снимке

08.12.2026 KRAT. Дополнение к [задаче65](2026-12-08-mouse665-session-vault-fullscreen.md). Прямое поручение: нижняя кнопка снимка и сочетание клавиш сохраняют видимые панели, меню и подсказки до получения кадра; отмена редактора возвращает исходный экран. База этой изолированной правки — `c607b27fd3e75580e9e943e555550ed376ce0155`, родитель `45eeabecee8d53d99688a0e5d354c6c6285691e4`. Windows checkpoint `69bca9bd` пока не менялся; запусков и публикации эта работа не делает.

## Изменения

- `mouse/capture-priority.js` получает настоящее нажатие нижней кнопки в capture-фазе окна до document outside-dismiss и смены фокуса. Последующие pointerup/click не создают второй снимок. При модальной Норе принимается только открытая область нижней кнопки вне прямоугольника диалога. Перекрытые диалогом элементы не активируются.
- `browser.js` передаёт screenshot в редактор до закрытия RoomTabs. Убраны принудительное скрытие адресных подсказок и закрытие Settings собственной командой «Сделать снимок».
- Редактор сначала получает и составляет кадр, затем открывается. На время редактора приостановлены только пути внешнего dismiss/focus. Escape обрабатывает редактор; закрытие возвращает исходный DOM-фокус и выделение. Изменение текста, private/reset и выгрузка продолжают инвалидировать разрешения подсказок.
- `mouse-shell.cjs` читает фактический порядок видимых native Views, включая отдельный Flash, родительские отсечения и положение оболочки над страницами. `capture.js` составляет слои в том же порядке. Навигация, замена WebContents, изменение геометрии/стека или уничтожение окна во время чтения отклоняют смешанный снимок. Получение слоёв не меняет их видимость или фокус.
- Глобальный снимок использует прежнее разрешение ОС и получает экран до открытия редактора. Read-only событие начала/завершения удерживает исходные DOM-панели при переходе фокуса в отдельный редактор. Старое завершение не может освободить новое удержание.

## Обязательные доказательства в pipeline

Семь сцен: Settings, RoomTabs, Нора, температура, адресное меню, адресные подсказки, библиотека. Светлая/тёмная темы распределены между сценами; это не матрица каждой сцены во всех темах.

`tools/mouse665-capture-preservation-ui-check.cjs`: 26 Chromium cases, по кнопке и клавиатурной команде для каждой сцены на Mac и Windows (RoomTabs есть только на Mac). Загружается вся поставляемая оболочка, используются trusted mouse/key events и sandbox. Границы fixture указаны в результате: native host transport, global shortcut delivery, frame acquisition. Сравниваются реальные PNG до открытия редактора и его полный bitmap, открытая исходная панель, состояние комнаты, восстановленный фокус/выделение и обычное закрытие. Отдельная проверка production canvas различает расположение оболочки под/над native слоем.

`desktop/mouse-665-capture-preservation-smoke.cjs`: 14 cases установленного Mac65 в notebook WRITE. Нижняя кнопка вызывается Quartz; настоящий Control+A — новым CI-only `testKey('CAPTURE')` при прежних защитных условиях. Счётчики требуют ровно один global request и один OS capture. Наблюдающие wrappers вызывают исходные методы без подмены кадров. Для кнопки проверяются непрозрачные пиксели исходной панели; для shortcut — первый фактический OS PNG, точное совпадение bitmap редактора и видимые глифы панели по координатам окна/экрана. После настоящего Escape требуются исходные IDs/WebContents/геометрия/фокус. Сохраняются отдельный JSON и 35 PNG.

`tools/mouse665-capture-preservation-evidence.py` независимо читает полные PNG, SHA/размеры/пиксели, exact source/run/execution/package/installed bindings, все сцены, настоящий ввод, порядок чтения и восстановление. Он обязателен в renderer acceptance и notebook native reader; notebook inventory включает все новые bytes. Отсутствующий или неверный результат не считается пройденным.

## Локальная проверка

Все результаты ниже относятся к исходникам и детерминированным fixtures, не к установленному приложению:

| Проверка | Результат |
| --- | --- |
| Capture priority, global lifecycle, настоящий извлечённый C++ `testKey`, retained capture, input correction | 92/92 PASS |
| Точная команда editing-tools из изменённого Mac65 workflow | 75/75 PASS |
| Новый independent reader: полный native matrix и PNG/refusal mutations | 6/6 PASS |
| Mac65 native entrypoints/readers/source fingerprint | 12/12 PASS |
| Mac65 build contract | 1/1 PASS |
| Синтаксис изменённых JS/CJS/Python и `git diff --check` | PASS |

Команды воспроизведения:

```bash
cd desktop
node --test mouse-665-capture-preservation.test.cjs mouse-global-capture.test.cjs mouse-647-vault-native-key.test.cjs mouse-634-capture.test.cjs mouse-input-correction.test.cjs
cd ..
python3 -B -m unittest discover -s tools -p test_mouse665_capture_preservation.py -v
python3 -B -m unittest discover -s tools -p test_mouse665_native_entrypoints.py -v
node --test desktop/mouse665-build.test.cjs
```

Локальная попытка настоящего Chromium завершилась до загрузки UI: launcher `/usr/bin/chromium` не находит `/usr/lib/chromium/chromium` (exit127). Sandbox не отключался. Новый renderer matrix и установленный Mac native matrix ещё требуют полного CI на итоговом объединённом source. Работа не доказывает физический пользовательский Mac или Windows.

## Открытая граница

DOM-меню/popover и адресные подсказки включены в проверку. Нативные AppKit menu tracking, системный title-tooltip и системный emoji panel этими семью сценами не доказаны. В частности, когда AppKit удерживает открытое native menu, footer press может не дойти до renderer; новый DOM обработчик сам по себе не решает такой маршрут. Глобальный shortcut сохраняет существующий OS-first путь, но открытое AppKit menu также требует отдельного установленного наблюдения. Утверждение «все системные меню проверены» недопустимо; эта граница остаётся открытой при интеграции полного требования владельца.

Следующий шаг: объединить с актуальными Mac65 правками без потери room-placement в `browser.js`, выполнить обязательные source/renderer/installed gates и разобраться с указанной нативной границей до утверждения полного покрытия. Windows получает shared runtime и эквивалентный установленный gate после Mac-first checkpoint; текущие Windows56 bytes и отдельная ветка Windows64 сохраняются.
