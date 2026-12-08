# Mouse65: Source14 owner отказ и проверка маски окна

Исходный [Source14 run48002259008/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48002259008), source `0852c806a29cb039fbd018058efd0ae15647c0e5`, **не принят**. Owner WRITE завершился отказом проверки пикселей `thirteen-light`; полная owner/fullscreen приёмка и продолжение восстановления A/B/A не выполнены.

## Сохранённые оригиналы

[Owner failure artifact16142876248](https://github.com/jeep-jim/OSMINOG/actions/runs/48002259008/artifacts/16142876248): 366931B, SHA256 `b3ab57e4e7f345f12f5cf2cf73aa1864aa9faef584bf7c1e792cefc09265f486`. Все32 обычных ZIP members распакованы с проверкой размера, CRC и SHA256; `testzip()` не выявил ошибки. Полный исходный ZIP сохранён в рабочем evidence archive; `original-archive-manifest.json` содержит перечень всех членов. В этой папке сохранены неизменённые raw fullscreen receipt, owner failure и три исходных PNG для воспроизводимого регрессионного теста.

| Оригинал | SHA256 |
| --- | --- |
| `mouse665-fullscreen.json` | `a1b8eb89181bdd1b26f81d2adc3d3e3c940341c11e284fd3bf8f188d312f01ff` |
| `owner-write-failure.json` | `cb1f8b423444fd11ef794c819cd51fa314d7868d35593880e481c25383081073` |
| `mouse665-fullscreen-thirteen-light.png` | `654a3db0fa91daaefe869f4695347e49f9a08e774eaab19a1ae23aab070bbe3d` |
| `mouse665-fullscreen-thirteen-light-display.png` | `d0c460cb03f6ca02f86d06cb5916d4a92e63d749cd083620701446e46a772adb` |
| `mouse665-fullscreen-thirteen-light-shell.png` | `9f618aa229fbbf1eb7cf3a89c347c2e56b1f6af5ec64652c2caf499cd674c20a` |

Установленный WRITE process PID36695, NSWindow210; DMG134683662B SHA256 `3b38afb0ada985cd9a15df13dc6c89ab0c7b3ac5339b806b0bae9f60286639a7`. Все 10 попыток `thirteen-light` сравнили 38532 пикселя toolbar и обнаружили одни и те же 46 несовпадений. Непрозрачный theme patch из 364 пикселей совпал. Общий допуск RGB2 не менялся.

## Что независимо подтверждено

`independent-original-review.json` фиксирует частичный повторный разбор исходным reader из exact Source14: четыре предыдущих fullscreen OS captures, сохранение четырёх документов и две настоящие AppKit Escape пары с последующим выходом и сохранением native geometry. Цвета fixture закреплены в проверке: video `(44,102,70)`, остальные `(38,78,126)`. Эти частичные результаты не заменяют полный owner gate.

Независимый повторный расчёт исходных toolbar PNG даёт46 отличий: по23 в каждом верхнем углу. В левом углу строки y1…7 содержат соответственно7,5,4,3,2,1,1 пикселей; правый угол зеркален по `x →1015−x`. Остальные38486 пикселей совпадают при прежнем допуске2.

Production `windowCorners()` устанавливает `cornerRadius=fullscreen()?0:12` и `masksToBounds=YES` у существующего `contentView.superview ?: contentView`. Прямоугольный WebContents readback не включает эту внешнюю native маску. Геометрическая модель circular radius12 точно объясняет набор46 отличий. **Source14 не записывал native root CALayer geometry**, поэтому такая модель в `tools/fixtures/mouse665-native-clip-synthetic.json` явно обозначена синтетической и не может принять исходный Source14. Новая установленная проверка должна записать фактическую маску.

## Узкое исправление проверки

Новый пассивный `testWindowClip()` доступен только на main thread собственного owner CI fixture с отдельным абсолютным профилем. Он читает существующие NSView/CALayer свойства до и после исходного OS display acquisition: PID/window, display/content/root/layer bounds, реальные unit-point conversions, scale, radius, maskedCorners, cornerCurve, transforms, opacity, animation state и дополнительные masks. Он не изменяет окно, focus, layer, input или PNG.

JS producer и независимый Python reader принимают только неподвижную видимую own-window геометрию: circular corners, все четыре угла, identity transforms, прежние radius12/0, отсутствие дополнительной mask, полный исходный pixel scale, согласованные bounds/anchor/position и unchanged snapshots, окружающие acquisition. Неподдержанный вариант отклоняется; raw observation и исходный display PNG сохраняются для диагностики.

Сравнение исключает только пиксели, чья полная reference или actual native footprint не помещается внутри наблюдённой круглой маски. Все полностью видимые pixels продолжают проверяться с **zero mismatches**. Toolbar не удалён из сравнения; theme patch обязан целиком находиться внутри видимой области. Радиус0 проверяет весь прежний прямоугольник. Все существующие Escape, documents, owner/restore, original OS full-display crop и package/source bindings сохранены.

## Проверки и предел

Локальные targeted результаты: 66 Node PASS (новые clip regressions, retained shared frame tests, Escape и native input), 11 Python clip tests PASS, 4 retained Escape reader tests PASS и 16 retained fullscreen/entrypoint reader tests PASS. Проверяются original46 pixels, radius0, обе pixel footprints,2× scale, изменения полностью видимого toolbar/theme pixel, подмена crop/display/shell PNG, PID/window/geometry/curve/transform/scale/opacity/animation, изменённые/переставленные observations и boolean numeric aliases. Синтетические unit fixtures не являются native acceptance.

Независимый read-only обзор native helper не выявил API/ownership дефекта; **компиляция и фактический запуск нового helper на macOS ещё не проверены**. Следующий source run должен сначала подтвердить полный owner gate и затем выполнить уже обязательную A/B/A workspace restore continuation. Общий source/publisher gate по-прежнему требует все обязательные job SUCCESS.

### Исправление допуска после `24fee2e5`

Перед активацией следующего source обнаружен дефект начального guard: он проверял неиспользуемый `--mouse-665-owner-smoke`, тогда как настоящий `drive()` создаёт `--mouse-665-owner-write` и `--mouse-665-owner-read`. Main dispatch принимает эти два аргумента; owner helper вызывает fullscreen только в WRITE. Начальный guard отклонил бы реальный WRITE до наблюдения маски. Предыдущий статический API review не проверял эту цепочку допуска.

Follow-up использует существующий `nativeInputProbeAllowed()` и дополнительно требует версию6.0.65, main thread и фактический `--mouse-665-owner-write`. В runner не добавлялся новый alias. READ, сторонние CI сценарии, старая версия, не-CI, относительный/отсутствующий профиль и другой thread отклоняются. NAPI arity и own-window проверки сохранены.

Регрессия исполняет настоящий Python `drive()` до перехваченной границы `subprocess.Popen`, получает созданные им WRITE/READ argv и сверяет их с actual main dispatch и actual native guard expressions. Приложение не запускается, native acceptance не симулируется. Original incorrect guard сохранён в `tools/fixtures/mouse665-window-clip-original-admission.json`; тест воспроизводит его отказ с реальными argv. Follow-up targeted `node --test desktop/mouse-665-window-clip.test.cjs`: **9 PASS**.
