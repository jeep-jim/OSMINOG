# Windows65 Source25 — сохранённый Windows24 и Mac50

Дата: 2026-12-10. Ветка `mouse/windows65-session-continuity`, commit `7369cfe74670bd440cfa28e7c620463e542028a8`, tree `80676117fcd00cf613237a4e7d1e56600a4a6e7b`.

Упорядоченные родители: Windows24 `64290b074020ab5f651d14eebf658c6ecd983546`, затем Mac50 `a17c01d189f224f6962c79e08911eda2572162b6`. Mac50 является настоящим предком. [Исходный запуск 48460272303/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48460272303) запущен; полный успех, native acceptance и публикация на момент этой записи ещё не получены.

Перенесены точные Mac50 native-menu.mm, color-sampler-napi.h и [документ об изменении владения](2026-12-10-mouse665-source50-sampler-lifetime.md). Тест mouse-color-picker.test.cjs объединён с Windows24 трёхсторонним сравнением, поскольку версии теста отличались: девять прежних Windows test bodies сохранены побайтово, два общих lifetime/completion test bodies взяты из проверенного Mac50. Сохранены порядок и все одиннадцать Windows cases. Итоговый test blob `e52007db95fb531f25c1e0841f44f4198f84cc10`.

Существующий targeted test выполнен на Linux: 11 PASS, 0 FAIL, 0 SKIP. Независимый reviewer подтвердил те же результаты, точные родительские commits и четыре изменённых файла. Эти проверки не являются проверкой установленного Windows-приложения.

Остальное дерево Windows24 сохранено. В частности, исправленный строгий v5 account reader остаётся blob `9f21f978ce68e3ed1870b704bf396e27365e18fe`; его acceptance test — `1ad8e7ba1033cdc3fdfa30350fcf324f49411ba9`. Windows picker/main/preload, source workflow и функциональные gates не менялись. Windows24 run48456307617 оставлен для диагностики, не отменён; Windows25 имеет отдельную concurrency group по SHA, cancel-in-progress=false.

Выпуск остаётся после фактического Mac65 и полного Windows25 source/native успеха, с исходными архивами и реальным Mac prerequisite. Для публикации использовать [новые неизменяемые P/R/Q/T](2026-12-10-windows65-site-accent-release-notes.md). Результаты локальных тестов не заменяют эти условия.
