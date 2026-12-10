# Mouse 6.0.65 — Source50: локальное владение NSColorSampler

Дата: 2026-12-10. База: Source49 `a2ad1a85c0f88794b55380ee954dfb46ddbd0f29`.
Статус записи: подготовлен кандидат; полный macOS CI и проверка установленного пакета ещё не выполнены для этих изменений. Причина зависания системной пипетки не доказана, устранение дефекта не заявляется.

## Основание

В [Source49 run 48455324203](https://github.com/jeep-jim/OSMINOG/actions/runs/48455324203), native job `148846850257`, шаг notebook завершился отказом. Оригинал notebook artifact `16359082820`: 14 976 481 байт, SHA-256 `238adb1d85ac6e554b08082058b55bf2c1eda43e902f20fc3a697fdc38a75014`.

В `tools64-controls.json` светлая тема, запрос 3, реальный выбор цвета вернул `#397AC5`. Mouse был активен, его окно оставалось key window, настройки восстановились. Однако видимое окно системной пипетки `260` (PID `35101`) оставалось после исходного 15-секундного срока. `appearance-light-select-failed-display.png` показывает круг пипетки над синим образцом: 12 760 байт, SHA-256 `bdce7e1b67049ef109cb64976bfc829e3c7f4e88cd143aa1f20747617cfa29c0`. Получение цвета и callback не обеспечили прохождение проверки исчезновения видимого helper.

Source49 держал sampler через сильный active pointer, `__block` capture в completion и window cache. После успешного выбора cache сохранял экземпляр. Прежняя реализация «на один запрос» также захватывала sampler в completion; это отличалось от полностью локального владения.

В [публичной реализации WebKit, commit 03c2777325c25eba032e6adf5e4fc7b889848abf](https://chromium.googlesource.com/external/github.com/WebKit/webkit/+/03c2777325c25eba032e6adf5e4fc7b889848abf/Source/WebKit/UIProcess/Inspector/mac/WebInspectorUIProxyMac.mm), `platformPickColorFromScreen`, sampler создаётся локально и не захватывается обработчиком результата. Локальный владелец освобождается после вызова `showSamplerWithSelectionHandler:`. Это основание убрать дополнительное владение со стороны Mouse, а не доказательство причины наблюдавшегося зависания.

## Границы диагностических результатов

[Изолированный запуск 48454767412](https://github.com/jeep-jim/OSMINOG/actions/runs/48454767412) воспроизвёл оставшийся helper без Electron, но с прежним Mouse ownership/completion path: arm titled/50 ms, отмена второго запроса. Остальные три arm завершили по четыре запроса. Это не отделяло AppKit от жизненного цикла Mouse.

[Контроль 48455867234](https://github.com/jeep-jim/OSMINOG/actions/runs/48455867234), commit `5d1f28878f454bc6b81bb8cc7c28de28ddf65272`, сравнил текущий путь и plain WebKit ownership при одинаковых titled window/номинальных 50 ms. Оба arm прошли 12 из 12 запросов с реальным выбором/отменой и исчезновением helper. Артефакты: current `16359355479`, reference `16358639551`. Результат подтверждает работоспособность reference в этих наблюдениях; он не доказывает его преимущество или устранение intermittent failure. Ownership и completion path различались вместе. Диагностические результаты не заменяют проверку установленного Mouse.

## Изменение

- `mouseActiveColorSampler` становится weak identity. Самостоятельный pending boolean продолжает запрещать параллельный запрос даже при исчезновении weak объекта до callback.
- Sampler остаётся локальным сильным владельцем только на время вызова `showSamplerWithSelectionHandler:`. Ни selection handler, ни `finish`, ни queued completion не захватывают его.
- `@finally` очищает только совпадающий временный cache и локальный sampler после возврата или исключения. Отличный экземпляр, привязанный к другому окну, не затрагивается.
- Существующий request/TSFN owner, единственный результат и доставка на следующем main-queue turn сохраняются. Completion сбрасывает pending только для своего request serial. Close/rebind не подменяют настоящий результат и не открывают второй запрос раньше завершения первого.

Стиль окна, события ввода, focus/restoration, права доступа, native observers, renderer и appearance producer/reader не изменены. Все функциональные проверки цвета, отмены, видимого helper и прежние deadlines сохраняются. Никаких private API или принудительного закрытия системных процессов не добавлено.

## Проверка кандидата

`node --test desktop/mouse-color-picker.test.cjs`: **14 PASS, 0 FAIL, 0 SKIP** на Linux. Проверка компилирует и исполняет адаптированные фактические C++ тела allocation/start/cleanup/finish/window lifecycle; она моделирует владение, но не AppKit teardown. Покрыты weak expiry при pending, повторный callback, close/rebind, исключение show и отказ TSFN delivery. Остальные существующие проверки разрешений, exact fixture context, passive observers и функционального JS результата проходят без ослабления.

Изменения ожиданий теста относятся к прежнему cache ownership. Тела appearance producer/reader и native observer файлов сверены по исходным Git blob ID с Source49. Локальный прогон не компилирует Objective-C++ AppKit и не является native acceptance. Следующий обязательный шаг — один полный Source50 pipeline с установленным пакетом и исходными gates; публикация остаётся заблокированной до их фактического успеха.
