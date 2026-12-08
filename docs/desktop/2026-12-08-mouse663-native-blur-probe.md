# Android63 — ограниченная проверка системного размытия

08.12.2026 KRAT. Продолжение [текущей задачи](2026-12-08-mouse663-preview-readback.md). Владелец разрешил закончить и выпустить Android; текущая проверка не является приёмкой выпуска. Mac, Windows и другие проекты вне этого изменения.

## Исходный результат

Source33 `596b652b10a6587f80c3fd23031da1efe801c6ae`, [run47986359825/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47986359825): build147207667709 SUCCESS,27 suites/138 JVM tests без failures/errors/skips. Native147209573010 FAILURE на glass-motion63 после welcome34.610s/avatar32.832s/chrome9.685s PASS. Следующие20 групп, dark и отрицательные guards не выполнены.

Полный native artifact16134573653 проверен по API размеру/SHA256 и всем276 файлам:9151179B, `d297d8c1fded24000625b03059adba2ee7c6919abfea84c741696ab3fb057825`. Фактические ASG property/device/Mesa preflight прошли; оба kernel файла недоступны с Permission denied, и не представлены как успешно прочитанные. Guest online0-3. Light4.211076396s:24 samples/10 signatures, page frame+19/scroll+416.8333435058594CSSpx; p90 interval242.904874ms/age232.113041ms. Request→callback median134.014039ms/p90205.423475ms; worker wall1.158575/1.393803ms. Исходная приёмка40/12/120ms/page>20 провалена.

Debug baseline SHA256 `d235d501c03b7e8e2c0a210ea471ac460ec15032c70e1cac7f7e56dd067a6f30` связан с original build stdout и native receipt. Неподписанный APK272968574B/SHA256 `66bc32496e8c73e3b55e30f0ce374165b51cb3ceccf1fbb57a8ed09b2f924256` совпадает с Source32. Подпись, production662→663 и публикация не выполнены. Новый транспорт не дал принятого результата; следующий шаг меняет исследуемый механизм, а не пороги.

## Что проверяется

Публичный [Window.setBackgroundBlurRadius](https://developer.android.com/reference/android/view/Window#setBackgroundBlurRadius(int)) доступен с API31 и размывает фон ограниченного окна. [Документация Android](https://source.android.com/docs/core/display/window-blurs) требует translucent window и обработки фактического включения/отключения blur. Это отдельный эффект от FLAG_BLUR_BEHIND, который для данных капсул не используется. Поддержка и скорость на выбранном AVD пока не подтверждены.

Изолированная ветка `mouse/android63-native-blur` предназначена для ограниченного диагностического запуска. Продуктовый экран пока использует прежний PixelCopy. Прототип создаёт принадлежащие Activity публичные TYPE_APPLICATION_PANEL с настоящими View controls, проверяет parent token, source owner и фактическую геометрию. Gecko SurfaceView не заменяется и не переносится. Для сохранения раздельных форм будущей адресной строки нужны отдельные ограниченные окна, а фокус/IME и координаты требуют установленной проверки.

Проверка должна запускаться только после исходного отказа motion, пока действует тот же публичный synthetic fixture. Она приостанавливает прежний sampler, размещает пробные капсулы над свободной областью страницы, сохраняет исходные PNG/XML и фактические window/blur/focus/insets observations, затем обязательно уничтожает свои окна и восстанавливает sampler. Исходный AssertionError остаётся результатом теста. Probe не заменяет и не смягчает ни одну из24 групп.

Запись добавлена только в androidTest и только для открытого публичного fixture. Только instrumentation временно запрашивает shell identity с CAPTURE_VIDEO_OUTPUT, без production manifest grant; фактическая доступность ещё проверяется, identity снимается сразу после создания VirtualDisplay в finally. Запрошены 720×1600, AVC Baseline,30fps/6Mbps, до8s; эти настройки не доказывают достигнутую частоту. Worker/waits ограничены, retained MP4 ограничен16MiB, а исходные encoder PTS сохраняются без замены нуля или исправления немонотонности. Синхронный native/Binder вызов нельзя гарантированно прервать Java timeout: если завершение записи/ресурсов не подтверждено, тест сохраняет исходный отказ и завершает только собственный instrumentation process до смены профиля. Ограничение размера проверяется до/после записи; MediaMuxer не предоставляет жёсткую файловую квоту. Такая запись остаётся диагностикой: periodic fixture не доказывает абсолютный возраст стекла, encoder frames и callback counts не становятся принятыми обновлениями.

## Границы результата

Сборка и установленный результат прототипа ещё нужны. Статические проверки не подтверждают native blur, сохранение IME composition, качество адаптивного ink или плавность. Если механизм окажется пригодным, дальнейшая интеграция должна сохранить реальные геометрию/фокус/owner/privacy/secure/lifecycle guards, превью и остальные функции. Для нового способа отрисовки нужен отдельный честный протокол реальных пикселей; старые sampled/ready/drawn поля нельзя заполнить суррогатными counters. До полноценной приёмки release pins остаются disabled.

## Изоляция исходников

Менеджер окон и оба диагностических helper находятся в `src/androidTest`; тема окна — в `src/debug/res`. `src/main`, production manifest и зависимости не меняются. Hook срабатывает после сохранения исходного motion AssertionError; исходные40 samples/12 signatures/p90120ms и все24 native stages сохранены. PNG/XML фиксируют фактические положения трёх child windows и IME, parent/child insets, session/document identity и текст/выделение. Поле `completed` означает только завершение диагностической последовательности, не успешную приёмку. В workflow добавлена только изолированная Android push-ветка; подписывание и публикация из неё не запускаются.
