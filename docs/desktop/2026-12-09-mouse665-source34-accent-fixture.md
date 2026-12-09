# Mouse65: исправления native fixtures после Source33

## Наблюдение Source33

Source `ffb6f3ae62ec61c664f7be0e4a7ab803365878c7`, [run48294702537/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48294702537), native job148280118566, step12 завершился FAILURE. Публичная проверка и renderer/contracts jobs завершились SUCCESS; это не делает весь source run успешным и не разрешает заморозить publication pin.

Оригинальный `mouse65-macos-ui-failure-diagnostics-1` имеет artifact ID16282365016, размер7724069B и SHA-256 `590fe274b4435d48244bb6cf933a69098495a8e489dcc83830e318be46dab1f0`. Архив сохранён без изменения. В `installed-write.log` записан timeout `account native hit target .tab-item[data-tab="4fb59a5e-ffa7-4e54-812b-5e04e7ffee4d"] .tab-title`.

Префикс `account` принадлежит общему helper. Raw `checks.siteAccent.created` связывает этот ID с первой новой вкладкой проверки цвета; `cases` пуст. Предыдущая проверка `themeTemperatures` завершена. При `classic=''` header содержит только вкладки, размещённые в комнате. Две fixture-вкладки были открыты через `MouseNative.browser('open')` без размещения и отсутствовали в header. Поэтому native click не мог найти цель; наблюдение не подтверждает проблему входа в аккаунт.

## Исправление

Перед матрицей цвета fixture нажимает настоящим native input уже видимую исходную вкладку и наблюдает переход в режим, в котором доступны заголовки обеих созданных вкладок. Исходные tree/slots и режим сохраняются для cleanup. Reader проверяет дополнительное действие и его фактическую цель; критерии пикселей, контраста, происхождения кадров и native input остаются обязательными. Продуктовая логика вкладок и account helper в этой правке не меняются.

## Объём полных raw receipts

Оригинальный частичный `installed-write.json` из этого failure занимает 31 574 350 байт. При прежнем общем JSON-пределе 32 MiB (33 554 432 байта) оставалось 1 980 082 байта. В нём записаны только первые три site-accent inputs; законченная матрица с setup должна сохранить все 19 inputs и сведения о native кадрах. Размер будущего полного отчёта ещё не измерен.

Для `installed-write.json` и `installed-read.json` в `core.verify()` явно выбрана ёмкость 64 MiB (67 108 864 байта), соответствующая уже существующему пределу одного proof-файла в inventory. Полные receipts сохраняются без сокращения и без удаления native diagnostics. `read()` по умолчанию по-прежнему ограничен 32 MiB; пределы остальных JSON, PNG и ZIP не меняются. Обе ёмкости отклоняют symlinks, malformed JSON, повторные ключи и non-finite числа. Нативные функциональные проверки, временные бюджеты, пиксельные и контрастные критерии сохранены. Узкая регрессия проверяет точные границы через sparse-размер файла и малое тело чтения, без создания 64 MiB payload в памяти.

## Нейтральная заливка в owner fixture

Source33 step18 завершился FAILURE после четырёх успешных fullscreen-сценариев: website, video-escape, design-in-window-fullscreen и design-in-pane-fullscreen. Его отдельный HTTP server отдавал favicon с цветным фоном `#236ca8`. Новый продуктовый fallback выбрал этот цвет, поэтому старое требование нейтрального градиента получило `backgroundImage: none`. В данном fixture фон иконки заменён на ахроматический `#686868`, геометрия и белый glyph сохранены. Все прежние проверки градиента, header geometry и native pixels остаются; цветной приоритет проверяет отдельная siteAccent matrix.

Оригинальный owner diagnostic: artifact16281313084, 243580B, SHA-256 `3824cf601a3bf40ab82a284f9b3a47c09cf093516ddac35a42079f33f090ea29`. Исходный receipt по-прежнему отклоняется прежним reader. До проверки жеста Норы этот owner run не дошёл.

## Инициализация аватара опубликованного64

Step20 — обычное обновление опубликованного64 — завершился SUCCESS. Step21 остановился в отдельном signed-in сценарии ещё на неизменённом64 с `visible predecessor Settings (not ready)`. Raw наблюдение уточняет причину: Settings уже открыт, но проверяемый `accountPage` control отсутствует в fallback `settings-common-avatar`. Путь ищет `.settings-nav-item[data-settings-page="account"]`; опубликованный64 открывает профиль через `#settings-profile-open`.

Driver и независимый reader теперь требуют этот фактический `#settings-profile-open`. Все следующие controls сверены с кодом опубликованного64; обычные guest и signed маршруты проходят узкие регрессии (Node42/42, Python36/36). Проверки trusted input, сохранения профиля, 20-секундный deadline и fail-closed cleanup не менялись.

Это условный путь: в Source32 оба `initialAvatars` успешно прошли через `first-run-skip` и не использовали данный control; в Source33 первый skip прошёл, второй старт попал в Settings fallback. В обоих случаях DMG64 имеет размер134499671B и SHA-256 `a6e4d55b554d78198421c3a6d5d17cd2c9574cdae2ee45bc927e10a6378dba3c`. Сообщение cleanup `owned-process-exit-unverified` сохраняется как исходный отказ; лог `MOUSE_APP_QUIT` сам по себе не заменяет проверку завершения процесса.

Полные исходные архивы: Source33 artifact16282661861, 34590748B, SHA-256 `a1b65003f70fbaf696a66fb50523b1589d2345246a65864a4cd936aec4347ef9`; Source32 artifact16261001628, 44120229B, SHA-256 `9b9189877bfbe3a643084f42d73a7340ad9894010b4ed31b3225a2d434912339`.

Source33 завершился целиком FAILURE (steps12,18,21). Это описание исправлений и исходных наблюдений. Успешная установленная проверка новой версии здесь не заявляется; необходим целиком успешный новый source run и прежние publication gates.
