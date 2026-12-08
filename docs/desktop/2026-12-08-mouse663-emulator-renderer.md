# Android63 — проверка совместимости renderer эмулятора

08.12.2026 KRAT. Продолжение [замеров Android63](2026-12-08-mouse663-preview-readback.md). Изменение относится только к Android. Подпись, проверка production662→663 и публикация остаются после полного успешного source-run.

## Исходные наблюдения

Source33 `596b652b10a6587f80c3fd23031da1efe801c6ae`, [run47986359825/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47986359825): build SUCCESS, native FAILURE на motion. Light:24 samples/10 signatures за4.211076396s; p90 interval242.904874ms/age232.113041ms. ASG preflight прошёл, но приёмка40 samples/12 signatures/p90≤120ms не пройдена. Это наблюдение не устанавливает причину задержки и не подтверждает фактический Gecko backend.

Отдельная instrumentation-only проба `9d367cba9c75cc1152ba2b35624fa55fe529d951`, [run47990763755/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47990763755), сохранила тот же production APK SHA256 `66bc32496e8c73e3b55e30f0ce374165b51cb3ceccf1fbb57a8ed09b2f924256`. Её build прошёл:27 suites/138 JVM tests без ошибок и пропусков. Native снова завершился исходным FAIL:21 samples/10 signatures за4.242505102s, p90 interval282.916365ms/age265.380189ms. Native artifact16136923572 проверен целиком:11168919B, SHA256 `2431d85e2bb60e183f44b51621d79a409c5d577d5c6925047ba6a71cbb303adf`,302 files.

В этой отдельной пробе owned TYPE_APPLICATION_PANEL реально дал пространственное размытие в AUTO_MIRROR видео до IME. Однако видео содержит только36 samples за7.304233s; это частота записанного output, не измерение физического display/glass cadence. Encoder software-only и virtual-display composition добавляют нагрузку. Начальный PNG ещё имеет tint-only границы, поздние PNG и видео — размытие; точный момент первого отображения и влияние mirror не установлены. Ввод/geometry exercise были пропущены из-за раннего2s IME readiness timeout; поздний snapshot уже видел901px IME inset у Activity и0px у маленького child. Проба не является приёмкой и не переносится в production данным изменением.

## Source34 — первоначальная гипотеза

На эмуляторном hardware `ranchu`/`goldfish` предлагается выбрать программную растеризацию WebRender с обычным Android OpenGL compositor через публичный startup input Gecko161. Это отдельная гипотеза совместимости эмулятора; улучшение пока не измерено. Префиксы, регистр и похожие hardware names не принимаются. На остальных hardware используется прежняя конфигурация без обращения к файлу настройки.

Политика находится в `src/main` и одинакова для debug/release. `HomeApplication` готовит ограниченный фиксированный YAML в своём `noBackupFilesDir` до единственного `GeckoRuntime.create`; файл содержит только:

```yaml
prefs:
  gfx.webrender.software: true
```

Helper ограничивает чтение точным размером плюс1byte, отказывает symlink/non-regular destination, создаёт временный файл в том же каталоге, синхронизирует байты и атомарно заменяет только собственный файл. Итоговый файл доступен только на чтение владельцу. Ошибка подготовки возвращает прежний startup input; повторного создания движка и редактирования Gecko profile нет. Существующие пользовательские файлы не удаляются.

Добавлены6 JVM tests для точного hardware allowlist, фиксированных байтов/прав, повторного использования, ограниченного чтения, symlink/non-regular refusal и ошибок хранения. Результат их выполнения должен быть взят из нового CI, а не из статического обзора.

## Первичные источники и границы доказательства

Проект использует `org.mozilla.geckoview:geckoview:161.0.20261118180411`; проверенные Java-файлы совпадают с его sources JAR. Соответствующий Mozilla revision — `9c70d5d48c866afc2e581d6b7ff6de98a1371d99`:

- [GeckoRuntimeSettings.java](https://github.com/mozilla-firefox/firefox/blob/9c70d5d48c866afc2e581d6b7ff6de98a1371d99/mobile/android/geckoview/src/main/java/org/mozilla/geckoview/GeckoRuntimeSettings.java): публичный `configFilePath`.
- [GeckoRuntime.java](https://github.com/mozilla-firefox/firefox/blob/9c70d5d48c866afc2e581d6b7ff6de98a1371d99/mobile/android/geckoview/src/main/java/org/mozilla/geckoview/GeckoRuntime.java): ограничение debuggable/current-debug-app применяется к выбору default path; явно переданный непустой путь читается независимо от этой ветки.
- [Automation documentation](https://github.com/mozilla-firefox/firefox/blob/9c70d5d48c866afc2e581d6b7ff6de98a1371d99/mobile/android/docs/geckoview/consumer/automation.md): явно переданный configuration path описан и для release builds.
- [StaticPrefList.yaml](https://github.com/mozilla-firefox/firefox/blob/9c70d5d48c866afc2e581d6b7ff6de98a1371d99/modules/libpref/init/StaticPrefList.yaml) и [RenderCompositorOGLSWGL.cpp](https://github.com/mozilla-firefox/firefox/blob/9c70d5d48c866afc2e581d6b7ff6de98a1371d99/gfx/webrender_bindings/RenderCompositorOGLSWGL.cpp): Android OpenGL software-renderer path и реальные условия отказа его создания.

Подготовленный YAML не доказывает успешное применение или активный backend. `configuredMode` описывает вход, а `activeBackend` остаётся `unknown`. Новый motion report добавляет только снимок этой metadata после фактической загрузки fixture и до цикла тем; getter не инициализирует Gecko. Значения не используются как PASS и не заменяют пиксели/таймеры/owner guards. Навигационные ограничения приложения не меняются ради диагностического `about:support`.

Оригинальный fixture, измерительный интервал, все motion assertions,24 native stages, release/debug signer policy, ASG/4core окружение и acceptance readers остаются прежними. Фактический новый source/run и результаты native будут проверены отдельно. До полного SUCCESS выпуск не разрешён состоянием pin.

## Source34 — фактический результат

Source `8911ab7fede00d405808e6601bc37d2e7cd4d196`, [run47995907593/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47995907593): весь workflow FAILURE. Build147239067834 SUCCESS; проверены28 XML suites/144 testcases без failures/errors/skips, включая6 проверок startup helper. Native147242242665 FAILURE на `glass-motion63`; welcome/avatars/chrome завершены, последующие20 групп не исполнялись. Dark и overview/private/secure guards не достигнуты.

Оригинальное light-окно:4.258485874s,22 samples/13 signatures; p90 draw interval236.187514ms, sample age218.854139ms, page frame delta19, scroll447.166656 CSSpx. Требования40 samples,12 signatures,p90≤120ms,page delta>20 сохраняются. PixelCopy callback p90=203.295389ms включает dispatch; blur wall p90=1.182042ms. Это разделение фаз не устанавливает отдельную длительность GPU copy.

Native artifact16138828361 проверен целиком:9189295B, SHA256 `c131b562be7f15d443f5d9ff6badd53c4861c14b1f9b5980489d3ee95061a291`,276 files. Точный decoded build stdout258870B/SHA256 `5c693527af4772c1320d9a2c213648847cb4b40f2cd4af0716c9deb962b07f29`; native stdout136553B/SHA256 `0d951600f373e2b27a8f83448ffd55cd693bd06baab87b6a987cdf6a79b563c8`. Неизменённый offline reader подтвердил source/run/attempt/debug-baseline bindings и исходный FAIL; exit0 reader не является приёмкой.

`rendererStartup` подтверждает38B подготовленного YAML на `ranchu`, SHA256 `699c2e5e2598a61646c6b7a651e400889fcc2d48a2863d535c3fa295f9b33ca0`, без ошибки подготовки. `activeBackend=unknown`, `activeBackendVerified=false`; успешное переключение backend не заявляется. Подписание и публикация663 не выполнялись.

## Source35 — отдельный CPU NativeWindow path

Следующий кандидат сохраняет тот же точный hardware allowlist, одинаковую src/main политику release/debug, закрытый фиксированный файл и всю проверку его записи. Меняется только запрошенный renderer input и соответствующие ожидаемые байты/имя режима в уже существующих6 JVM tests:

```yaml
prefs:
  gfx.webrender.software: true
  gfx.webrender.software.opengl: false
```

Это проверяемая гипотеза о другом пути представления кадра. По точному Gecko161 revision `9c70d5d48c866afc2e581d6b7ff6de98a1371d99`:

- [gfxPlatform.cpp](https://github.com/mozilla-firefox/firefox/blob/9c70d5d48c866afc2e581d6b7ff6de98a1371d99/gfx/thebes/gfxPlatform.cpp) устанавливает `AllowSoftwareWebRenderOGL` при истинном startup pref; исходное значение этой gfxVar — false. [nsIWidget.cpp](https://github.com/mozilla-firefox/firefox/blob/9c70d5d48c866afc2e581d6b7ff6de98a1371d99/widget/nsIWidget.cpp) переносит это разрешение в Android CompositorOptions.
- [RenderCompositorOGLSWGL.cpp](https://github.com/mozilla-firefox/firefox/blob/9c70d5d48c866afc2e581d6b7ff6de98a1371d99/gfx/webrender_bindings/RenderCompositorOGLSWGL.cpp) возвращает null до создания OpenGL compositor, если разрешение false. [RenderCompositor.cpp](https://github.com/mozilla-firefox/firefox/blob/9c70d5d48c866afc2e581d6b7ff6de98a1371d99/gfx/webrender_bindings/RenderCompositor.cpp) в software-ветке тогда допускает `RenderCompositorSWGL::Create`. Android-запрет автоматического fallback после неудачи OGL относится к случаю, когда разрешение OGL было true.
- [RenderCompositorSWGL.cpp](https://github.com/mozilla-firefox/firefox/blob/9c70d5d48c866afc2e581d6b7ff6de98a1371d99/gfx/webrender_bindings/RenderCompositorSWGL.cpp) создаёт SWGL context и получает draw target через widget; на Android запрашивает полный render. [AndroidCompositorWidget.cpp](https://github.com/mozilla-firefox/firefox/blob/9c70d5d48c866afc2e581d6b7ff6de98a1371d99/widget/android/AndroidCompositorWidget.cpp) содержит `ANativeWindow_lock` → SKIA draw target на buffer → `ANativeWindow_unlockAndPost`.

Наличие этого кода не доказывает запуск или ускорение в APK. Нужны действительный Surface/native window, допустимый RGBA8888/RGBX8888 format и успешный lock; full-frame rendering может оставаться дорогим. Фактический backend по-прежнему не объявляется установленным по конфигурации. Native fixture/timers/assertions, все24 группы, workflow/AVD/ASG/4cores, readers, viewport/preview/glass production logic и navigation restrictions не меняются. Новый CI должен проверить именно новый APK. Подпись662→663 и публикация допустимы лишь после полного SUCCESS и последующей проверки оригинальных артефактов.
