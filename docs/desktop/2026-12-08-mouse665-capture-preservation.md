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

## Дополнение: отдельный маршрут для native menu tracking

После checkpoint `b49529a7` добавлен отдельный product bridge для открытого меню AppKit. Это ещё не результат установленного Mac: компиляция Objective-C++ и два новых native сценария должны пройти на итоговом CI source.

`mouse-native/capture-priority-napi.h` оборачивает публичный `NSApplication.nextEventMatchingMask:untilDate:inMode:dequeue:` только в процессе Mouse, вызывает прежний Electron IMP с исходными параметрами и сохраняет его для восстановления при закрытии окна/окружения. Открытие/закрытие меню наблюдается через `NSMenuDidBeginTrackingNotification` / `NSMenuDidEndTrackingNotification`. Обычный локальный NSEvent monitor для этой границы непригоден: [Apple прямо исключает вложенный menu tracking](https://developer.apple.com/documentation/appkit/nsevent/addlocalmonitorforevents(matching:handler:)). [Публичный dequeue API](https://developer.apple.com/documentation/appkit/nsapplication/nextevent(matching:until:inmode:dequeue:)) управляет событиями собственного приложения. Event tap, Input Monitoring, выдача TCC-доступа и события чужих приложений здесь не используются.

Перехватывается только точное нажатие доступной нижней кнопки или Control+A при существующем зарегистрированном shortcut, открытом собственном меню и активном главном окне без чужого modal/sheet. Геометрия нижней кнопки поступает из trusted shell, проверяется с учётом zoom и размера content view; перекрытая другим native window кнопка не активируется. Во время занятого capture оригинальный новый ввод проходит дальше; отсутствие Screen Capture обрабатывается отдельно без закрытия исходного меню. Пары отпускания подавляются только для уже принятого initiating press.

N-API callback вызывает прежний `globalCapture.acquire`, а не изготовленный кадр. Меню остаётся открытым до завершения чтения; изменение владельца/начала tracking во время чтения отклоняет результат. Только после полученного кадра выполняется публичный [cancelTrackingWithoutAnimation](https://developer.apple.com/documentation/appkit/nsmenu/canceltrackingwithoutanimation()), чтобы редактор мог принять ввод. **После закрытия редактора сохраняются комнаты и живые страницы; нативное меню заново автоматически не раскрывается.** При ошибке получения кадра pending-состояние освобождается один раз, исходное меню не закрывается нашим кодом, сообщение идёт в обычную строку статуса вместо нового модального диалога.

Новый обязательный `mouse-665-native-menu-capture-smoke.cjs` открывает настоящее поставляемое меню раскладки кнопкой Mouse и проверяет два входа — нижнюю кнопку снимка и настоящий Control+A. Требуются вызов Node внутри ещё открытого tracking, отсутствие `menu-will-close` до первого OS frame, ровно один request/acquire, полный bitmap редактора, совпадающий с исходным OS PNG, и прежние room/WebContents/URL/geometry после настоящего Escape. Читаются 10 полных PNG: закрытый фон, два стабильных изображения открытого меню, первый снимок и bitmap редактора для обоих входов. Independent reader заново вычисляет stable-menu difference mask, требует минимум500 изменённых пикселей меню и отсутствие потерянных пикселей с допуском2, сверяет всю хронологию и source/execution/package/installed binding. Новый JSON и все PNG входят в inventory; лимит вырос ровно на11 файлов,150→161.

Локально:6/6 новых Node проверок, включая компиляцию используемой C++ decision policy с `-Wall -Wextra -Werror`;8/8 independent reader/refusal tests;12/12 native entrypoints. Полная обновлённая editing-tools команда —81/81 PASS; Mac65 build contract —1/1 PASS. Это исходники и fixtures. Фактическое исполнение обёртки внутри AppKit tracking и изображения установленного приложения пока PENDING; title-tooltip и системная emoji panel не объявляются проверенными этим menu gate.

### Отказ в Screen Capture сохраняет исходное меню

Уточнение после `184cf019`: разрешение записи экрана ограничивает получение пикселей, а не сохранение меню при явном нажатии снимка. Native dequeue принимает только прежний точный footer press либо зарегистрированное Control+A, даже если Screen Capture ещё не разрешён. Main повторно читает настоящий preflight; при отказе освобождает pending один раз и показывает сообщение в существующей строке статуса. Ни pixel backend, ни редактор, ни picker, ни новый модальный диалог не вызываются. Незарегистрированное Control+A проходит без изменения обычного поведения.

Для открытого native меню `acquire` теперь получает `preserveNativeMenu:true`: автоматический переход к consent picker запрещён и после ошибки ранее разрешённого backend, потому что сам picker меняет фотографируемый экран. Права ОС не изменяются; отдельная явная команда выбора экрана вне удерживаемого меню сохраняет прежний путь. Оба наблюдающих smoke wrappers передают этот флаг исходной реализации, а не теряют третий аргумент.

Добавлены portable regressions для footer/native shortcut/зарегистрированного OS shortcut без разрешения и для отзыва разрешения после начала backend. Они требуют0 кадров,0 modal/picker, сохранённое menu state, одно освобождение и сообщение статуса. Это проверка отказного контракта исходников, не заявление о физическом TCC-отказе на Mac.

## Source14: подсказки адреса и результат установленной проверки

[Run48002259008/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48002259008), source `0852c806a29cb039fbd018058efd0ae15647c0e5`, native job147263147818: сборка Objective-C++ после квалификации `Rect` прошла. Notebook остановился на `hints/button` до получения первого кадра; до этого записаны10 завершённых строк Settings/RoomTabs/Nora/Temperature/address-menu × button/shortcut. Native-menu helper расположен после14 DOM-строк и в этом процессе ещё не выполнялся.

Исходный artifact16141988027 `mouse65-macos-notebook-failure-diagnostics-1` проверен целиком:21016122 bytes, SHA-256 `1e6eccc4411bd09ae0e7fcb9af0bbcf564e688ad2b715b25f650657a0e8d2c9c`, CRC всех118 ZIP entries. `capture-preservation65.json` сохраняет открытый popup перед вводом кнопки и закрытый popup при первом наблюдении `capturePage`; `notebook-write.log` содержит исходный assertion. Это не native-menu PASS.

В installed fixture произвольная фраза `Mouse screenshot fixture` не обязана существовать в реальной Library. Driver мог принять popup прежнего focus-запроса до завершения input debounce с90ms; реальный Library возвращает пустой массив для несовпавшей фразы. Raw failure не содержал ledger ответов Library, поэтому точный внутренний вызов закрытия в этом процессе не заявляется наблюдённым. Теперь driver читает реальные записи из своего изолированного профиля, вводит существующий запрос настоящим paste и до нажатия проверяет точные title/value, role/id, фокус, `aria-expanded` и видимость. Independent reader требует тот же полный witness; ожидание открытого popup от предыдущего запроса больше не достаточно. Реальные source equality и PNG-проверки сохранены.

Отдельно воспроизведены две ошибки самого runtime: pending suggest completion менял/убирал видимые строки при действующем capture lease; window blur в arrangement закрывал подсказки и завершал редактирование адреса. Ограниченные guards сохраняют строки, anchor и режим редактирования на время снимка. После освобождения lease обычный пустой ответ и window blur снова закрывают подсказки. Обе проверки с прежним production-кодом FAIL, с исправлением PASS; исполняется извлечённый настоящий обработчик/функция, а не их тестовая копия.

Локально24/24 Node cases и11/11 independent-reader cases PASS; syntax и diff checks PASS. Новый sandboxed renderer запуск здесь остановился до UI: системный launcher не нашёл `/usr/lib/chromium/chromium`, exit127. Защита не менялась. Повтор установленного Mac gate и настоящий native-menu runtime остаются обязательными на объединённом следующем source. Эти данные не подтверждают физический пользовательский Mac или Windows.
