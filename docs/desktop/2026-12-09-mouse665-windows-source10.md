# Mouse65 Windows Source10 — hidden native inventory and Mac37 ancestry

Продолжение поручения владельца: завершить публикацию macOS arm64 и Windows x64 за ночь09–10.12.2026. Очередность публикации сохраняется: полный Mac65 publisher/site SUCCESS, затем Windows65.

## Исходный Windows9 FAILURE

Source `ad7c57e778ce97c1179fd100aed7380a2308a247`, [run48321277968/attempt1](https://github.com/jeep-jim/OSMINOG/actions/runs/48321277968). Public/renderer jobs завершились SUCCESS, primary148375762967 отказал вstep11, modern148386274016 SKIPPED. Оба настоящих56→65 upgrade reports имеют ok:true: замена установщиком и native Update button.

Retained631 завершил первый сценарий20 страниц с пятью переключениями, Nora и четырьмя actual captures. Неизменённые Node/Python causal readers приняли исходную фазу20; новые readers также принимают эти исходные bytes. Это не является whole631/637 или source SUCCESS.

Сценарий50 прошёл десять переключений, затем отказал до Nora: shared nativeState сравнил actual `{x:0,y:0,width:1000,height:800}` с отсутствующим `page.bounds`. Browser.make создаёт native View скрытым и прикреплённым, но model bounds появляются только после настоящего layout. Дополнительные30 страниц не предлагаются исходному setLayout(first4). Raw failure не сообщает ID конкретной страницы; он не выдумывается.

Original native artifact16297359631 сохранён:53,573,319B, SHA256 `b371822a57bbd9cd4680ee5ba14c3e5e8b72a2bbc40062d34fc7f8c656576d2f`. Исходный stress JSON1,533,704B/SHA256 `ebda442aa7cb435898c377dbcc246374763b9e2186b41a101633faadcb527e42` остаётся failed.

## Узкая правка recorder/reader

Только известные дополнительные страницы stage50 с отсутствующими model bounds/layoutSignature/captureGeometry/clipView могут получить `neverPlaced:true,bounds:null`. Реальные viewBounds/actualBounds, WebContents identity, native/logical visibility и attachment записываются без изменения модели или native Views. Обе visibility должны быть false. Прикрепление сохраняется как наблюдаемый факт, требование detached не вводится.

Все50 записей остаются в proof и по-прежнему точно сравниваются before/opened/remained/restored. Каждая размещённая страница и каждый actual capture используют прежний строгий shared nativeState. Независимые Node/Python readers проверяют геометрию, identity и разрешённую форму неразмещённой страницы. Capture такой скрытой страницы отклоняется. Прежние timing, streams, preview causality, ownership и baseline56 сохраняются.

10/10 Node и14/14 Python focused tests PASS, включая существующие performance tests. Тесты воспроизводят прежний throw через фактический старый helper, проверяют50 Views и отрицательные случаи изменения visibility, geometry, attachment, cohort и capture. Независимый windows_state review подтвердил точные5 файлов/patch29,970B/SHA256 `09a8fad5b2583fb92e62606d8ffe7939f58d2a4a82c1e90e8dc394714a98576b`; staged дерево до интеграции `1dbf01a7f0af7c033c88f41a8be32e3497296f24`.

## Настоящее объединение с Mac37

Подготовлен реальный three-way merge, а не только ancestry metadata. Родители окончательного source: Windows9 `ad7c57e778ce97c1179fd100aed7380a2308a247` и Mac37 `78793546984da4329a3744745725694108f0ebf2`. Mac37 [run48327541083](https://github.com/jeep-jim/OSMINOG/actions/runs/48327541083) содержит проверку terminal process observation; его native успех при подготовке этого документа ещё не утверждается.

Все5 Windows fix blobs и все9 Mac observer blobs сохранены побайтно. [Mac37 scope и исходный отказ](2026-12-09-mouse665-source37-process-termination.md) включены в дерево. Продуктовые runtime files и CI workflows относительно Windows9 не меняются. Текущие authority commits и publication pins сохраняются; Mac prerequisite остаётся NOT_READY до фактической публикации.

Для Source10 нужны все четыре полных успешных source jobs, затем прежний read-only source review и publisher/site/publication review. Локальные focused tests и отдельная успешная фаза20 не заменяют новый installed Windows run.
