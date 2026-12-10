# Mouse65 Source54 — два различных наблюдённых rAF timestamps

## Исходный отказ

Source53 `7ab6580901353ed4fbe539fa5852a39919e3f56d`, [run48482104648/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48482104648/attempts/1), native job148936386487, установленный `write`: `Two actual renderer frame boundaries required`. Исходный `installed-write.json` — 34,554,410 байт, SHA256 `0ab26bce31b60386e1f12ecd461966b0052083c8248d5a52b1690db29d7c1fa8`.

В `checks.siteAccent.cases[8]` (`glass/theme/idle`) исходная пара равна `[82694.014,82694.014]`. Общий helper отказал до `nativeStartedAt` и первого снимка; предыдущие восемь случаев содержат пары native/shell. Этот отказ не является результатом сравнения пикселей. Причина одинаковых значений в установленном Chromium не установлена.

`framesStartedAt`/`framesCompletedAt` измерены Node `performance.now`, а аргументы rAF принадлежат renderer. Вычитать их друг из друга нельзя. В HTML [алгоритм callbacks](https://html.spec.whatwg.org/multipage/imagebitmap-and-animations.html#run-the-animation-frame-callbacks) передаёт callbacks полученный `now`; [обновление rendering](https://html.spec.whatwg.org/multipage/webappapis.html#update-the-rendering) использует относительный `frameTimestamp`. Эти определения не объясняют конкретный повтор в Source53.

## Ограниченная правка

Только поставщик `frames` в `mouse-665-site-accent-smoke.cjs` наблюдает реальные одиночные rAF callbacks до двух конечных строго возрастающих значений. Равное значение сохраняется в диагностике, но не считается второй границей. Обратное или нечисловое/неконечное значение приводит к отказу. Часы не подставляются вместо аргумента callback.

Поставщик использует `record.startedAt + record.budgetMs` и тот же Node `performance.now` до и после каждого `await`; срок остаётся общим 5000 мс, включая исходную проверку сцены и оба снимка. Поздний callback не разрешает следующий запрос или снимок. Диагностика `rendererFrameCallbacks` сохраняет первые 64 фактических значения, полное число callbacks и явное число пропущенных записей; это дополнительное свидетельство, а не новое правило приёмки.

`mouse-660-glass-capture.cjs`, независимый `mouse665-site-accent-evidence.py`, исходные native inputs, владение/PID, сцены до/после и проверки пикселей неизменны. Общий helper по-прежнему требует ровно два конечных возрастающих timestamps; сначала делается единственный native снимок, затем shell. Дополнительных снимков, повторов ввода, увеличения срока или изменений продукта нет.

## Проверка подготовленного кода

Фактически выполнен один полный существующий файл: `node --test desktop/mouse-665-site-accent-smoke.test.cjs` — 14/14 PASS. Новые проверки исполняют поставщик из исходного файла и неизменный общий helper с управляемой границей rAF. Последовательность `[82694.014,82694.014,82710.681]` даёт только фактическую пару `[82694.014,82710.681]`, после которой native и shell вызываются по одному в прежнем порядке.

Тот же конечный тест с побайтным исходным Source53 поставщиком отказал исходным assertion после первых двух равных callbacks: native0, shell0. Это поведенческий RED, без отсутствующего export/helper. Отдельные отрицательные случаи сохраняют отказ при равных значениях до 5000 мс, уже потраченном времени первой сцены, обратном/нечисловом времени, изменении сцены и позднем callback.

Доказательства находятся в `mac54-distinct-frames-proof`: исходные `focused-tests.log`, `parent-red.log`, receipts и manifest. Эти управляемые Node проверки не доказывают новый установленный native результат, физический Mac или публикацию. Source53 FAILURE сохраняется; новый source/run должен отдельно пройти прежние полные gates.
