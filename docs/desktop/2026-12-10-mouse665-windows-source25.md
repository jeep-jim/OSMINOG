# Windows65 Source25 — сохранённый Windows24 и Mac50

Дата: 2026-12-10. Ветка `mouse/windows65-session-continuity`, commit `7369cfe74670bd440cfa28e7c620463e542028a8`, tree `80676117fcd00cf613237a4e7d1e56600a4a6e7b`.

Упорядоченные родители: Windows24 `64290b074020ab5f651d14eebf658c6ecd983546`, затем Mac50 `a17c01d189f224f6962c79e08911eda2572162b6`. Mac50 является настоящим предком. [Исходный запуск 48460272303/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48460272303) запущен; полный успех, native acceptance и публикация на момент этой записи ещё не получены.

Перенесены точные Mac50 native-menu.mm, color-sampler-napi.h и [документ об изменении владения](2026-12-10-mouse665-source50-sampler-lifetime.md). Тест mouse-color-picker.test.cjs объединён с Windows24 трёхсторонним сравнением, поскольку версии теста отличались: девять прежних Windows test bodies сохранены побайтово, два общих lifetime/completion test bodies взяты из проверенного Mac50. Сохранены порядок и все одиннадцать Windows cases. Итоговый test blob `e52007db95fb531f25c1e0841f44f4198f84cc10`.

Существующий targeted test выполнен на Linux: 11 PASS, 0 FAIL, 0 SKIP. Независимый reviewer подтвердил те же результаты, точные родительские commits и четыре изменённых файла. Эти проверки не являются проверкой установленного Windows-приложения.

Остальное дерево Windows24 сохранено. В частности, исправленный строгий v5 account reader остаётся blob `9f21f978ce68e3ed1870b704bf396e27365e18fe`; его acceptance test — `1ad8e7ba1033cdc3fdfa30350fcf324f49411ba9`. Windows picker/main/preload, source workflow и функциональные gates не менялись. Windows24 run48456307617 оставлен для диагностики, не отменён; Windows25 имеет отдельную concurrency group по SHA, cancel-in-progress=false.

Выпуск остаётся после фактического Mac65 и полного Windows25 source/native успеха, с исходными архивами и реальным Mac prerequisite. Для публикации использовать [новые неизменяемые P/R/Q/T](2026-12-10-windows65-site-accent-release-notes.md). Результаты локальных тестов не заменяют эти условия.

## Проверенная остановка исходного Windows24 и следующий узкий шаг

10.12.2026 03:08 UTC: исходный [Windows24 run48456307617/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48456307617) завершён FAILURE в native job148850550719, step11; modern job148861263668 SKIPPED. Core, independent643/644, оба обновления опубликованного56 и v5 account acceptance прошли. Исходный verdict не изменён.

Причина последнего отказа `original native guest pixels differ` подтверждена полным оригинальным ZIP16360178886 (146129018 байт, SHA256 `7efcb056a811359840ec11f06eff37e277efd420cb5f6059dc16c0de06e42b9f`; один download, все1167 CRC проверены). В обоих appearance square кадрах record0 после доверенного `#media-replace` имеет предусмотренный fixture цвет [153,69,193], record1 — исходный [43,164,99]. Report RGBA, crop PNG и full-display PNG совпадают побайтно в соответствующих точках; координаты, mapping, native tab/WC и timeOrigin согласованы. Текущий reader ошибочно требует зелёный цвет от обоих владельцев. Эти producer/reader файлы одинаковы в Source24 и25.

Готовится только исправление независимого reader: фиксированные purple/green значения должны выводиться из проверенного media replacement и точного owner/index/timeOrigin, а не приниматься из произвольного expectedRGB. Все исходные PNG/hash/crop/alpha/tolerance3/native identity проверки сохраняются; runtime/producer/capture и publisher authorities не меняются. Отдельно проверяются исходный parent RED и отрицательные случаи подмены владельца/цвета/input. До интеграции и нового полного source/native запуска исправление не считается установленной приёмкой. Активный Source25 оставлен для исходной диагностики.
