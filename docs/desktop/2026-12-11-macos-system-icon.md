# Mouse66 — системная мышка macOS

Прямое поручение владельца 11.12.2026 KRAT: продолжить выпуск и исправить старый зелёно-розовый знак в меню аккумулятора на существующую фирменную мышку. Маскот, Dock, идентификаторы, профили и настройки не менять. Проверка расхода батареи в это поручение не входит.

## Основание

Проверены точные candidate bytes [source a85d3ead](https://github.com/jeep-jim/OSMINOG/commit/a85d3ead74ba27abfdf2064fa2f388b0b785db11), [run48688685774/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48688685774). Основной `icon.icns` уже содержит нынешнюю мышку; у четырёх Helper.app нет CFBundleIconFile и собственного ресурса. Старый установщик после замены приложения сразу выполняет open, без явной перерегистрации. Состояние системного кэша физического Mac не установлено.

## Изменение

- afterPack66 копирует исходные ICNS bytes в `MouseSystem-v66.icns` основного приложения и четырёх Helper.app и задаёт им CFBundleIconFile до подписания. Существующий `icon.icns` и все bundle IDs сохраняются.
- Новый66 при packaged запуске один раз асинхронно вызывает публичный `LSRegisterURL(mainBundleURL,true)`. Ошибка регистрации не блокирует запуск и сохраняется как неуспех. Нет произвольного пути, очистки общих кэшей или остановки системных процессов.
- Регистрация находится в новом приложении: старый установщик65 сам создаёт install.sh, поэтому правка только установщика66 не исправила бы переход65→66.

Apple: [LSRegisterURL](https://developer.apple.com/documentation/coreservices/1446350-lsregisterurl?language=objc), [Application Registration](https://developer.apple.com/library/archive/documentation/Carbon/Conceptual/LaunchServicesConcepts/LSCConcepts/LSCConcepts.html).

## Проверка и следующий шаг

Local Node77/77 и Python88/88 PASS. Независимое ревью не обнаружило блокеров. В оба existing actual installed read-пути — replacement65→66 и Update65→66 — добавлен внешний read-only Swift observer. Он наблюдает NSWorkspace.iconForFile для всех пяти bundles и NSRunningApplication.icon точного PID в16/32/128px, сохраняет реальные RGBA/PNG, сверяет неизменность artwork и идентификаторов. Отдельный Python reader повторно сравнивает геометрию мышки и отклоняет старый цветной/пустой/другой значок; прежние upgrade/account/vault gates сохранены. Установка также требует codesign --deep --strict и фактический успешный LSRegisterURL из журнала текущего процесса.

## Первая установленная проверка и исправление observer

[Source46291035 / run48721607747](https://github.com/jeep-jim/OSMINOG/actions/runs/48721607747) завершился FAILURE в новом Swift observer. Нативный модуль собран, приложение упаковано и codesign --deep --strict прошёл. Фактический процесс26069 записал успешный LSRegisterURL(status0). Затем AppKit не создал контекст для bitmapFormat.alphaNonpremultiplied: Cannot render native icon. Это отказ проверки, готовность установленного обновления не подтверждена. Исходный failure ZIP16489824505:6554байта, SHA-256 3b27560059693374232911e1951d529c6821ae755d9b9828d4a90ae6dbd85111.

Следующий source [09cb2b62d5af8031cd58bf6100fc24b8c21bce87](https://github.com/jeep-jim/OSMINOG/commit/09cb2b62d5af8031cd58bf6100fc24b8c21bce87) — прямой потомок46291035, [run48722674641/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48722674641). Observer использует поддерживаемый premultiplied контекст, затем преобразует отдельную копию пикселей в straight RGBA для прежнего независимого сравнения. PNG остаётся из исходного bitmap; системные источники, геометрические пороги, продуктовые изменения и установочные условия не менялись. LocalPython88/88 и независимое ревью PASS; native CI выполняется.

Публикация пока PENDING. После успешной native приёмки закрепить новые точные архивы и выполнить отдельный Mac publisher с повтором65→66; сохранить действующие Windows56, Android68, TV и Linux. Battery UI физического Mac не проверен; successful CI не считать такой проверкой. Исторические source failures сохранены в Git и задаче65.
