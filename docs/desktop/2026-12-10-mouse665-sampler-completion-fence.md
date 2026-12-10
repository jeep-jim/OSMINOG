# Mouse 6.0.65: sampler lifetime до конца completion

База: actual Source54 `f3e3ce2791349e01e842e81f71e2db5161dbe60c`. Подготовлена узкая коррекция гарантии владения; единственная причина исходного зависания и исправление установленного Mouse ещё не доказаны.

## Исходный отказ

[Source54 run 48486456021/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48486456021), native job `148951419366`, завершил notebook отказом на исчезновении видимого helper после одного настоящего Escape. Original artifact `16372304603`: 12 024 668 байт, SHA256 `081fb8363f528f6808686af38c003b9875e71e42e56bf1c0565b10c56394dba7`. Original job log сообщает macOS `26.7.2`, build `25G332`, image `macos-26-arm64/20261130.0538.1`.

Запрос2 завершён как cancelled в `1796884663329.133`. Settings восстановились, callback/release-turn отмечены, active/cache references отсутствовали, weak object уже не был жив. Окно `128`, PID `32483`, оставалось видимым в `(27,132,122,122)` до наблюдения `1796884678288.969`. Исходный PNG показывает синий круг пипетки: 13 820 байт, SHA256 `815f6665dd7a8056b203f26ba4cee43c093830fbb7aaec833b046be4509b0704`.

Первый helper действительно отсутствовал до второго открытия. В54 окно127 отсутствует в selection callback/after и cancellation baseline; последний baseline получен в `1796884662708.612`, новый pending request2/window128 наблюдался в `1796884662873.668`, через `165.056` мс. В50 аналогично окна261→262, baseline `1796872514779.698`, новый pending `1796872514954.967`, разница `175.269` мс. PID повторно использован, окна и sampler instances новые. Внутреннее завершение AppKit этими снимками не измерено; наблюдаемого перекрытия видимых helper нет.

Успешные обе отмены50 имели такой же Escape down→helper/up→Mouse, как отказ54. Это не основание менять маршрут или добавлять ввод. Source48 после cleanup47 также оставлял helper видимым при освобождённых active/cache/request references.

## Доступность weak instance

В полном original `tools64-controls.json` (6 564 131 байт, SHA256 `d367e4a17f7308fa0e3f205249b8e10d055a4e43c1fb0a2ccf2e6725c2c25fba`) все шесть pending snapshots запроса2 показывают `weakAlive=true`, `activeReferencePresent=true`, `callbackEntered=false`, instance2/window85 и `cache.referencePresent=false`, release reason `show-returned`.

Последний `cancellation.before.presentation.at=1796884663278.532` предшествует Escape post `1796884663314.7012`. Callback-entered phase `1796884663329.104` не содержит weakAlive; первое postcallback presentation `1796884663363.665` уже показывает false. Таким образом, жизнь экземпляра после show и во время pending доказана. Наличие экземпляра точно в момент callback entry не измерено: новая promotion условна, nil не фабрикует экземпляр и не меняет настоящий результат.

## Первичное основание

[Chromium commit 2c592105bbcd9490a9894df48d0fe59b2c512651](https://github.com/chromium/chromium/blob/2c592105bbcd9490a9894df48d0fe59b2c512651/chrome/browser/ui/views/eye_dropper/eye_dropper_view_mac.mm), blob `05c4cd9d89ff294b38c88a6f9bdf0640d45e1cde`, сохраняет strong copy NSColorSampler в callback и переносит её в main-queue block с `NS_VALID_UNTIL_END_OF_SCOPE`. Комментарий связывает освобождение внутри selection handler с зависанием системного sampler на macOS Tahoe (`crbug.com/509627745`). Прочитано само публичное исправление; содержимое закрытой issue не заявляется прочитанным.

[Clang ARC specification](https://clang.llvm.org/docs/AutomaticReferenceCounting.html#precise-lifetime-semantics) различает обычную сильную локальную переменную и precise lifetime: аннотация гарантирует удержание до конца её формальной области.

| Реализация | Граница владения |
|---|---|
| Cleanup47, фактические headers48/49 `4c17146f…` | `__block sampler` очищается в начале следующего queued body, до metadata и обоих TSFN вызовов |
| Source50–54, header `ccad64ab…` | Local/cache очищаются при возврате show; callback и queued completion не удерживают sampler |
| Эта коррекция | Сильная копия на время настоящего callback и до конца существующего queued block, включая TSFN release |

Схема50 соответствует [публичному WebKit usage](https://chromium.googlesource.com/external/github.com/WebKit/webkit/+/03c2777325c25eba032e6adf5e4fc7b889848abf/Source/WebKit/UIProcess/Inspector/mac/WebInspectorUIProxyMac.mm#723). Прежние 12/12 контрольные действия обоих ownership paths и Source50 native success не доказывают устранение intermittent failure. [Apple API](https://developer.apple.com/documentation/appkit/nscolorsampler/show(selectionhandler:)) описывает asynchronous show и main-thread callback; callback, destruction и исчезновение XPC window остаются разными наблюдениями.

## Изменение и границы

У каждого запроса остаётся собственная weak identity. Selection handler усиливает именно её в precise strong local и передаёт экземпляр в существующий finish. Его единственный queued block захватывает strong параметр, а precise local живёт до конца блока. Finish не захватывает sampler при ожидании; временное владение принадлежит queue block, поэтому постоянная цепочка sampler→handler→finish→sampler не создаётся.

При исключении show его ещё живой local sampler передаётся в тот же finish перед прежним finally. При ранее исчезнувшем weak object nil сохраняет настоящий результат и single-flight admission. Duplicate completion, generation guard, matching-cache cleanup, Node-API result/finalizer, env-null teardown, renderer restoration и порядок TSFN сохранены.

Меняются только native header, существующий focused test и эта запись. Input, reader, observer, visibility gate, разрешения, deadline, workflow и постоянный cache не меняются. Следующий установленный native gate по-прежнему требует фактического исчезновения helper.

## Локальная проверка

`node --test desktop/mouse-color-picker.test.cjs`: **14 PASS, 0 FAIL, 0 SKIP**. Существующая C++ адаптация выполняет фактические тела start/cleanup/finish/callback promotion. Проверены жизнь sampler во время TSFN send и release, освобождение после блока при всё ещё сохранённой callback closure, selection/cancellation/error, refused TSFN, duplicate completion, weak expiry и close/rebind.

Тот же обновлённый existing actual-body test с точным immutable54 header: **0/1**, runtime lifetime assertion о show-error sampler до конца queued completion. Parser и C++ компиляция проходят; отказ не связан с новой сигнатурой.

Это Linux C++ ownership model, не Objective-C ARC/AppKit execution. Native rebuild и новая isolated diagnostic здесь не запускались. Исходный54 остаётся отказом; новая гарантия имеет первичное основание, а её эффект проверяется следующим полным установленным запуском.
