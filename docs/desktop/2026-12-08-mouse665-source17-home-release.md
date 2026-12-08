# Source17 Home: доверенное отпускание и отдельное доказательство цели

## Исходный отказ сохранён

Источник `3be3fd9179bef4f51c083b4a8d33d51bbf9208d8`, run `48039342857/1`, установленный WRITE PID `26884`. Ранний UI artifact `16159911299`: 4 851 502 байта, SHA-256 `767b594a73e9ad07ea03ed457fc210c3c1a31ffbfd7c7873a284cc665f5faf00`. Все 49 исходных файлов повторно сверены с полным ZIP, CRC, manifest SHA-256 и извлечёнными байтами. Точные данные и локаторы: [receipt](evidence/mouse665-source18-home-pointer/receipt.json).

Первое перетаскивание меняет порядок окон и проходит. Во втором все 18 нативных CGEvent posts возвращают `true`; доверенный `pointerup` зарегистрирован ровно в CSS-точке назначения `(335, 485)`, соответствующей нативной `(335, 515)`. У него `trusted: true`, но `source: false`. Отказ вызывает только прежнее дополнительное требование `pointerup && trusted && source`.

До очистки диагностика показывает тот же tab `97f95429-fa2f-4aea-8e6c-876de776fab6` в `desk-1`, `live: true`, `navigationEpoch: 1`. В Домe остаются два других исходных chip; это также видно на оригинальном `write-home-failure.png`. Поле `lifecycle.transfer` ещё не записано: assertion прерывает `drag()` перед следующим ожиданием и snapshot. Исходная приёмка остаётся **FAIL**. Последующие Glass exercise, WRITE temperatures и READ этим UI-прогоном не достигнуты.

Старые события не содержат pointerId, кнопок, точной DOM-цели, capture state и текущего hit-test. Причина смены `source` поэтому не установлена. Сведения об успешном переносе не заменяют отсутствующее доказательство указателя. Продуктовые `desktops.js`, `desktop-previews.js`, `overlays.js` и прежний Home observer совпадают между Source16 и Source17 побайтно.

## Узкая правка следующего источника

Меняются только Home observer, независимый reader и два их существующих файла тестов. Продуктовый `desktops.js`, нативный adapter и workflow остаются прежними. Сохраняются 18 CGEvent posts, их координаты и интерполяция, интервалы 25 ms, прежние ожидания и ограничения времени, действия fixture, строгий результат переноса, живые webContents/navigationEpoch и очистка.

Пассивный observer теперь сохраняет единственный pointerId, мышь/primary/buttons, исходный logical tab, текущую DOM-цель, состояние capture, реальные координаты, актуальные bounds и `elementFromPoint` назначения. Он не вызывает capture, не меняет цель события или DOM и не читает продуктовый итог для изготовления input proof.

Оба валидных маршрута проверяются отдельно: отпускание остаётся на исходном chip при capture либо приходит на реально наблюдённое назначение. Второй маршрут требует совпадения destination target, актуального hit-test, logical identity и геометрии. Оба требуют тех же нативных endpoints и одного доверенного указателя. Прежняя полная проверка transfer/live guests остаётся обязательной. Старые raw-записи без нового witness отвергаются, включая оба оригинальных Source17 drag.

## Проверено локально

- Четыре Node-группы выполняют точный сериализуемый observer и существующий hit-target helper на явно синтетическом DOM: оба маршрута для reorder и transfer, covered/foreign target, другой pointerId, недоверенные события, координаты и кнопки, отсутствие нового witness — PASS.
- Пять Python-тестов проверяют независимый reader и прежний live presentation. Точный существующий lifecycle block отдельно отвергает отсутствие transfer, неверную комнату, замену webContentsId или navigationEpoch — PASS.
- Все четыре изменённых файла уже входят в source closure; Home smoke уже входит в package closure. Новые fixture hooks, workflows и runtime capabilities не добавлены.

Реальное исполнение нового witness на macOS ещё не проведено. Этот checkpoint не закрывает установленную UI-приёмку и не меняет статус исходного Source17.
