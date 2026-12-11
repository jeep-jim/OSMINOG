# Mouse66 — системная мышка macOS

Прямое поручение владельца 11.12.2026 KRAT: продолжить выпуск и исправить старый зелёно-розовый знак в меню аккумулятора на существующую фирменную мышку. Маскот, Dock, идентификаторы, профили и настройки не менять. Проверка расхода батареи в это поручение не входит.

## Основание

Проверены точные candidate bytes [source a85d3ead](https://github.com/jeep-jim/OSMINOG/commit/a85d3ead74ba27abfdf2064fa2f388b0b785db11), [run48688685774/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48688685774). Основной `icon.icns` уже содержит нынешнюю мышку; у четырёх Helper.app нет CFBundleIconFile и собственного ресурса. Старый установщик после замены приложения сразу выполняет open, без явной перерегистрации. Состояние системного кэша физического Mac не установлено.

## Первое изменение (source7–8)

- afterPack66 копирует исходные ICNS bytes в `MouseSystem-v66.icns` основного приложения и четырёх Helper.app и задаёт им CFBundleIconFile до подписания. Существующий `icon.icns` и все bundle IDs сохраняются.
- Новый66 при packaged запуске один раз асинхронно вызывает публичный `LSRegisterURL(mainBundleURL,true)`. Ошибка регистрации не блокирует запуск и сохраняется как неуспех. Нет произвольного пути, очистки общих кэшей или остановки системных процессов.
- Регистрация находится в новом приложении: старый установщик65 сам создаёт install.sh, поэтому правка только установщика66 не исправила бы переход65→66.

Apple: [LSRegisterURL](https://developer.apple.com/documentation/coreservices/1446350-lsregisterurl?language=objc), [Application Registration](https://developer.apple.com/library/archive/documentation/Carbon/Conceptual/LaunchServicesConcepts/LSCConcepts/LSCConcepts.html).

## Проверка source7–8

Local Node77/77 и Python88/88 PASS. Независимое ревью не обнаружило блокеров. В оба existing actual installed read-пути — replacement65→66 и Update65→66 — добавлен внешний read-only Swift observer. Он наблюдает NSWorkspace.iconForFile для всех пяти bundles и NSRunningApplication.icon точного PID в16/32/128px, сохраняет реальные RGBA/PNG, сверяет неизменность artwork и идентификаторов. Отдельный Python reader повторно сравнивает геометрию мышки и отклоняет старый цветной/пустой/другой значок; прежние upgrade/account/vault gates сохранены. Установка также требует codesign --deep --strict и фактический успешный LSRegisterURL из журнала текущего процесса.

## Первая установленная проверка и исправление observer

[Source46291035 / run48721607747](https://github.com/jeep-jim/OSMINOG/actions/runs/48721607747) завершился FAILURE в новом Swift observer. Нативный модуль собран, приложение упаковано и codesign --deep --strict прошёл. Фактический процесс26069 записал успешный LSRegisterURL(status0). Затем AppKit не создал контекст для bitmapFormat.alphaNonpremultiplied: Cannot render native icon. Это отказ проверки, готовность установленного обновления не подтверждена. Исходный failure ZIP16489824505:6554байта, SHA-256 3b27560059693374232911e1951d529c6821ae755d9b9828d4a90ae6dbd85111.

Следующий source [09cb2b62d5af8031cd58bf6100fc24b8c21bce87](https://github.com/jeep-jim/OSMINOG/commit/09cb2b62d5af8031cd58bf6100fc24b8c21bce87) — прямой потомок46291035, [run48722674641/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48722674641). Observer использует поддерживаемый premultiplied контекст, затем преобразует отдельную копию пикселей в straight RGBA для прежнего независимого сравнения. PNG остаётся из исходного bitmap; системные источники, геометрические пороги, продуктовые изменения и установочные условия не менялись. LocalPython88/88 и независимое ревью PASS; native CI выполняется.

Публикация пока PENDING. После успешной native приёмки закрепить новые точные архивы и выполнить отдельный Mac publisher с повтором65→66; сохранить действующие Windows56, Android68, TV и Linux. Battery UI физического Mac не проверен; successful CI не считать такой проверкой. Исторические source failures сохранены в Git и задаче65.

## Source8: повреждённые малые ICNS representations

[Run48722674641](https://github.com/jeep-jim/OSMINOG/actions/runs/48722674641) завершился FAILURE в проверке реальных системных пикселей. Original artifact16491487001:162678байт, SHA-256 8f8baa52d37408e86892d4170b6938bb23fb99bfbf3fb6073fdbcc0e1ffba292; CRC всех51members PASS. Main, четыреhelpers и runningPID32351 возвращают одинаковые системные PNG/RGBA:128px содержит правильную мышь,16/32px — цветные полосы. Независимое чтение PNG вPIL побайтно совпало с rawRGBA. У reference из NSImage.contents все три размера правильные. Следовательно, объяснение перепутанными RGBAканалами не подтверждено.

Исходный ICNS112124байта, SHA-256 f927dce4ce3cecaa25e46c9d727fdb2c656c54a4c0f7aae8d8dad3af0498437a, содержит PNG вicp4/icp5/icp6. Это точно соответствует [подтверждённой ошибке upstream#220](https://github.com/electron-userland/electron-builder-binaries/pull/220): IconServices неверно читает эти малые slots. Внутренние PNG сами содержат правильный рисунок. [Upstream changelog](https://github.com/electron-userland/electron-builder-binaries/blob/master/packages/icons/CHANGELOG.md) также фиксирует неверные размерыic13/ic14 старого конвертера.

Готовится focused исправление упаковки: извлечь семь исходных PNG напрямую, без resize или перерисовки, разложить по10 стандартным именам iconset и выполнить native iconutil в afterPack до подписи. Новый правильный ICNS записывается в основной icon.icns и пять MouseSystem-v66.icns. Сохраняются именно исходные PNG artwork bytes; требование равенства прежнего дефектного контейнера отменено необходимым исправлением его кодировки. Общие builder/dependencies, bundleIDs и profiles не меняются.

Для128px система дополнительно уменьшает изображение: blackbbox reference(21,26)–(107,102), actual(24,29)–(104,99), центр почти тот же. Подготавливается ограниченная равномерная нормализация масштаба при сравнении формы. Исходные цветовые predicates и overlap thresholds сохраняются, никакого поворота, отражения или отдельного растяжения осей. Это ещё не принятый новый source; после локального контроля и peerreview требуется новый native run и все исходные архивы.

Mac публикуется самостоятельно после этих проверок. Старый a85d3ead/run48688685774 не включает исправления системной иконки и больше не выбран для выпуска. Физическое меню аккумулятора владельца не наблюдалось.

## Source9 активирован

Реализован reviewed focused patch: [62709226116e86798d393fd0ec4c78f1d373a453](https://github.com/jeep-jim/OSMINOG/commit/62709226116e86798d393fd0ec4c78f1d373a453), parent09cb2b62; [native run48724645407/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48724645407). Peer отдельно пропустил фактический ICNSf927dce4 через packagingparser, проверил семь PNG и десять точных имён без изменения bytes. LocalNode78/78 и Python89/89 PASS. Старые raw16/32 по-прежнему отклоняются, правильный128 даёт нормализованный overlap.9151. Подтверждены отказы для цветного, пустого, другого рисунка, смещения, сильного уменьшения и неравномерного растяжения. Native CI выполняет настоящий iconutil и обе установки65→66; публикация ещё PENDING.

## Фактические изображения source9

Run48724645407 завершился failure на масштабе головы в независимом reader. Сборка, codesign и запуск нового приложения прошли. Подписанный ICNS имеет111369байт и SHA25629b4205699326698cb9947c2658ba1d8e61d913ac843f98ed5db8db5c21a53b5. Все пять bundles совпадают. PID26637 успешно выполнил LSRegisterURL.

Оригинальный архив16492485573 имеет152504байта и SHA256ccf4d276cbbdc119d7e049b91e28b66de0304754efad6a0307d7cde3bee19407. Изображения системных16/32 теперь содержат правильную монохромную мышь. Проверены сами PNG. Прежних цветных полос нет.

| Размер | Black bounds reference | Black bounds system | Число тёмных пикселей reference/system |
|---|---|---|---|
|16|[3,3,13,13]|[5,5,11,11]|26/7|
|32|[5,7,27,25]|[9,10,23,22]|144/57|
|128|[21,26,107,102]|[24,29,104,99]|2587/2092|

Правая и нижняя границы исключающие. Альфа-плитка16 имеет одинаковые границы[1,1,15,15], поэтому нормализация только её размера не исправляет малые изображения. В диагностике уменьшение нижнего ограничения масштаба до.5 сохранило отказ Jaccard для16/32. У128 исходный reader проходит с.9151. Сравнение бинарных масок после увеличения семи пикселей до сетки128 не учитывает сглаживание при системном уменьшении. Требуется корректное сравнение фактических малых представлений. Product artwork менять не требуется.

Подготовка Mac publisher обновлена до95f3cf81d24238891b28c9901e6f1711e3e27987 и сохраняет Android68. Шаблон остаётся NOT_READY со старыми source pins. После успешного полного source необходимо закрепить фактические новые файлы и архивы. [Независимая цепочка публикации](2026-12-11-independent-desktop-publication.md) сохраняет текущие Windows56 и остальные каналы.

## Source10: проверка сглаживания малых изображений

Активирован [2540c8ce049dd92de0f59e3849a3f77136e17967](https://github.com/jeep-jim/OSMINOG/commit/2540c8ce049dd92de0f59e3849a3f77136e17967), прямой потомок62709226; tree f1ef6bd0468ff415fa1fe456238fb5b1b43cc80d. [Native run48726479158/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48726479158) выполняется. Изменены только reader, его regression fixture/test и точный parent acceptance/test. Product, Swift observer и workflow неизменны.

Reader равномерно уменьшает исходную RGBA reference до бинаризации, с интерполяцией premultiplied цветов; фактические системные пиксели не меняются. Центр и пиксельная фаза фиксированы, нет поиска смещения, поворота или растяжения осей. Кандидаты размера ограничены фактическим bbox и погрешностью одного пикселя на край; нижняя граница для16/32 равна9/16, для128 прежняя.80, верхняя1.20. Цветовой предел1% и IoU.60/.78 сохранены. Кэш reference masks укладывает полный read в прежние15секунд.

Local Python90/90 и независимый peer review PASS. Root отдельно сверил все4 записанных regression frames с original ZIP9 побайтно и поSHA; полное повторное чтение18 native images прошло за0.174секунды: IoU16=.666667,32=.862069,128=.935215. Original source8 по-прежнему отклоняется как unexpected colour. Пустые, чужие монохромные, цветные, смещённые, сильно уменьшенные и растянутые изображения отклоняются. Эти локальные проверки не превращают source9 в успешный run; требуется новый source10 2/2 и4original archives, затем отдельный Mac publisher с повтором обновления.

## Успешный source10 и запуск публикации

[Source2540c8ce / run48726479158, attempt1](https://github.com/jeep-jim/OSMINOG/actions/runs/48726479158) завершился success2/2. Повторная независимая проверка оригинального архива16492813252 подтвердила36/36 системных изображений в двух настоящих обновлениях65→66. PID26748 относится к прямой замене, PID28707 к кнопке обновления. Обе регистрации успешны. В source также прошёл отдельный перенос авторизованного профиля, живых страниц и зашифрованных паролей.

Все четыре архива скачаны и проверены целиком. Candidate16493077361 имеет272500970байт и SHA256735b2886d8adb12ec6c8a490bff58ed48ac65a508ac68a9fd63b5023637a7ec3. В нём ровно четыре проверенных файла.

| Файл | Байты | SHA256 |
|---|---:|---|
|Mouse-Browser-6.0.66-mac-arm64.dmg|136215193|87d2b94c28ca4392711fbf8283a5e03b8d633a78c8fa56ce32cb358887c6ad5b|
|Mouse-Browser-6.0.66-mac-arm64.zip|136283480|7a79ff40674419527cb6908482281ce14e12846fae0ace9ee6b26b02edab210b|
|SHA256SUMS|202|f85d5e3cd39aa9524cc05b3e5f3661b4339f679917a88ea92a04e0c5739d19fe|
|mouse-build.json|1517|daae230ddff556e4bacc6a09c9a072728ee70ec0c962a229432389e2765680c5|

Активирован [publisherf5edde8b36b68a4cb113546eb11abb393c62ea19](https://github.com/jeep-jim/OSMINOG-Releases/commit/f5edde8b36b68a4cb113546eb11abb393c62ea19), parent95f3cf81d24238891b28c9901e6f1711e3e27987. Каноническая ветка mouse/publish66-macos-room-scroll. [Run48727852990, attempt1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/48727852990) запущен. Он повторяет установленное обновление на отдельном Mac, затем публикует эти же файлы и проверяет публичный сайт. На момент запуска публичный канал ещё65. Второй publisher для этого же кандидата не запускать.

Pin содержит проверенные четыре архива, два jobID, source2540c8ce/run48726479158/1 и workflow SHA25625229b7e30340158d485f62d47815aa9f0cd438c2cb6bed5f7c40ad2876b0b3c. Local publisher tests28/28 и локальная проверка73страниц/19файлов прошли. Защищены действующие Windows56, Android68, TV и Linux. Используется [независимая цепочка дальнейшей публикации Windows](2026-12-11-independent-desktop-publication.md).

Подпись кандидата остаётся ad-hoc, notarized=false. Меню аккумулятора физического Mac владельца после обновления не наблюдалось.

## Mac66 опубликован и проверен

11.12.2026 в13:31 KRAT опубликован [релиз6.0.66](https://github.com/jeep-jim/OSMINOG-Releases/releases/tag/quadro-macos-v6.0.66-arm64). [Publisher48727852990/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/48727852990) завершился success5/5 на точном f5edde8b36b68a4cb113546eb11abb393c62ea19. Source и повторная установка на отдельном Mac успешны. Повторный выпуск Mac не требуется.

Feed commit01d410edbb91418868b2722397646f8dbf8e76f7 меняет только channels/mouse/macos-arm64.json. Его Git blob984bb92e9b219ee6510d1a6e5b87c4b1eb0565c4. Release ID477760481, draft=false. Все другие каналы сохранены.

Свежие фактические36 наблюдений иконок в publisher также проверены независимо. Прямая замена имеет PID3843, Settings update PID5373. Обе регистрации status0. Source2540/run48726479158/1 и executionf5/run48727852990/1 различаются и закреплены в исходных receipts. Проверен тот же DMG136215193байта с SHA25687d2b94c28ca4392711fbf8283a5e03b8d633a78c8fa56ce32cb358887c6ad5b.

Original publication artifact16494306580 имеет635974байта и SHA25668a4881bb3c551629ba49a38d85366dc3e1f7acfbe5864a026e2ad7958071cd9. Original website artifact16494116614 имеет55045байт и SHA256a19dfcfdfc401a9a44487f0df8a11fc8f1be0dd39b9ab21df02bbff707f11a4e. Оба ZIP скачаны полностью, размер, SHA и CRC прошли. Publication receipt SHA256e4cf52df02eebe05de46991c054a020abbf4d6b639440613d2a69adb9ae7d038 совпал с привязкой website report.

Проверены страницы /, /ru/, /en/, каталог6.0.66 и ссылка скачивания. Файл https://mouse.black/downloads/Mouse-Browser-6.0.66-mac-arm64.dmg прошёл анонимную полную загрузку, HEAD и Range без перенаправления на другой origin. Размер и SHA совпали с проверенным источником. Первые три чтения сайта видели старый каталог при развёртывании, финальная повторная проверка успешна.

Модуль обновления исходной6.0.65 проверен со свежими публичными feed и списком GitHub releases. Основной и резервный API дают available6.0.66 для6.0.65 и current6.0.66 для6.0.66. Эти четыре проверки логики используют реально полученные публичные метаданные. Физическое меню аккумулятора пользователя не наблюдалось. Подпись остаётся ad-hoc, нотарификации Apple нет.

Оставшаяся работа относится к Windows. Source56a9815a34/run48725215842 остановился на retained637 при ожидании настоящего перетаскивания файла в заданную живую страницу. Исходные данные исследуются. Windows feed остаётся56. Новые R/P/Q/T должны сохранять уже опубликованный Mac66 blob984bb92e и Android68.
