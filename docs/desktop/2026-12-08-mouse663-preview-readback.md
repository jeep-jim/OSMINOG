# Android63 — асинхронный захват превью видимого окна

08.12.2026 KRAT. Продолжение [исходной задачи63 и истории попыток](2026-12-07-mouse663-viewport-previews-glass.md). Поручение владельца: закончить Android и опубликовать; остальные платформы сохранять.

## Проверенная исходная ошибка

Source23 `24e6a309803afa61224ca94f213574e5b81e03dd`, [run47808342307](https://github.com/jeep-jim/OSMINOG/actions/runs/47808342307): build SUCCESS, native FAILURE на `glass-motion63`; welcome/avatar/chrome прошли. Плавность, оставшиеся native группы, подпись и публикация этим запуском не приняты.

Оригинальный artifact16055393411 скачан полностью: 9526555 байт, SHA256 `fcdab61f925cf9d82c03b75860ec5229c2c0df069c795cd18a50db163f99e54d`. Исходный pipeline содержит 12 принятых кадров за 8.925982313 секунды: `12 / 8.925982313 = 1.34439` кадра/с. По тем же принятым строкам медиана request→PixelCopy callback 572.6292385ms, CPU blur 6.6101025ms. Это интервалы исходных timestamp, не измерение чистого GPU time.

Контроль с приостановленным стеклом действительно имеет нулевые request/publication deltas; latest HTTP reports страницы продвинулись frame17→25. Возраст reports на границах различается, поэтому из них не выводится точная частота страницы. В начале обоих измерений отдельно выполнялся захват превью через Gecko. Следовательно, PixelCopy стекла не установлен единственной причиной торможения.

## Узкая правка

Видимые page-ready/scroll/explicit превью переводятся с `GeckoDisplay.screenshot()` на PixelCopy настоящей SurfaceView в конечный размер до360×720. Обработчик копии работает отдельно от Main; проверка принадлежности и публикация возвращаются на Main. Незавершённый запрос остаётся единственным для превью; отказ сохраняет предыдущую картинку. Прямой Gecko readback, блокировка которого на Java UI thread разобрана в истории Source19, исключается из этого видимого пути.

Сохраняются ключ profile/window/URL/desktop-mode, image generation, session, приватность/secure/focus/lifecycle. Дополнительно проверяются поколение документа конкретной сессии и поколение привязки view: чужая SurfaceView или новая загрузка, включая тот же URL, не могут подменить кадр. Глобальная эпоха выбранного окна здесь не используется: переключение на другое окно само по себе не отменяет снимок уходящего документа. Дом/detach допускают завершение исходного запроса, если view не перепривязана к новой сессии. Захват ещё не открытых карточек через отдельную HomePreviewSurface не меняется.

Тестовая страница, реальный свайп, светлая/тёмная темы, пределы частоты/возраста кадров и все24 native группы остаются прежними. Ожидаемое ускорение требует нового измерения; до полного успешного source, signed662→663 и публичного readback выпуск не объявляется состоявшимся.

## Source24: установленный результат и следующий замер

Source24 `7b87e4ee028a2e8d92fbe318182bad233bcef7ff`, [run47948272222](https://github.com/jeep-jim/OSMINOG/actions/runs/47948272222): build SUCCESS; welcome/avatar/chrome PASS; glass-motion63 FAILURE. Native artifact16118191575: 9476478 байт, SHA256 `eadb036924cefd17a284bea7d5344aa06bc146d3a40ea6a5abd615f6e919e764`. Подпись и публикация не запускались.

В исходных light samples15 кадров за5.431530985s, то есть2.761652/s;8 разных signatures; p90 межкадрового интервала456.301302ms, возраста529.728911ms. Preview requests/completions2/2 до и после измерения, inFlight=false. Медиана request→PixelCopy callback278.692311ms. Следовательно, видимый Gecko preview уже не объясняет оставшуюся задержку.

Контроль с остановленным стеклом: нулевые дельты requests/publications, preview4/4 без работы; page reports20→76 за4466.66ms page time. Это частота reports, не дисплея; в контрольном интервале нет свайпа. Маленький crop не исключает ожидание fence полного исходного Surface в Android RenderThread.

Отдельная ветка `mouse/android63-renderer-probe` сравнивает swangle/lavapipe на неизменённых source24 debug/test APK из artifact16117083369: ZIP596360190 байт, SHA256 `e2a637a58c60a4f4b126b78a27092863e3f10d4d0b9d603fd1d15ed219a6aca2`. Сохраняются API36/Pixel6, подготовка, welcome/avatar/chrome и исходный glass gate. Диагностика имеет отдельную schema, всегда `passed:false`, bounded CPU observations и не может заменить полный24-stage source. Подтверждённое изменение среды потребует нового полного source run.

Первое сравнение [run47951235782](https://github.com/jeep-jim/OSMINOG/actions/runs/47951235782), harness `c0f8e763b80f9244d3ac793c3c10855236108560`: обе группы glass FAILURE. Запрошенный lavapipe дал17 samples/5.373586s, p90 interval409.546409ms; swangle13/6.597607255s, p90 interval575.232943ms. В обоих boot logs фактический GLES — ANGLE/SwiftShader, HWUI — skiagl. Lavapipe изменил Vulkan device, но не этот GLES path; host CPU также различается (EPYC9V45 против7763), поэтому разность скоростей не приписывается смене renderer.

В lavapipe case четыре полных CPU-интервала внутри основного измерения: host active98.4953%, QEMU98.1818% общей мощности четырёх logical CPUs, то есть3.92727 core equivalents. Во swangle также около98% host load. AVD в обоих случаях прежний:2cores/1536MB/1080×2400/420dpi, API36 revision2, emulator37.3.10. Эти данные выделяют насыщение CPU программного renderer, но не разделяют отдельно очередь, source fence и readPixels.

Следующий отдельный probe проверяет реальное изменение HWUI consumer: lavapipe + `debug.hwui.renderer=skiavk` до запуска приложения, с проверкой `Pipeline=Skia (Vulkan)` в gfxinfo. Второй вариант использует host GLES с программным Mesa/llvmpipe под Xvfb и проверяемым Skia OpenGL. Выбор renderer по property и его фиксация на процесс подтверждены [AOSP Android16 Properties.cpp](https://github.com/aosp-mirror/platform_frameworks_base/blob/android16-release/libs/hwui/Properties.cpp); реальный pipeline выводит [RenderThread.cpp](https://github.com/aosp-mirror/platform_frameworks_base/blob/android16-release/libs/hwui/renderthread/RenderThread.cpp). APK, fixture и пределы принятия не меняются. Драйвер производителя страницы Gecko остаётся отдельным фактором, который нужно читать из фактических журналов.

Третья изолированная группа на прежнем swangle запускает viewport63/previews63 после штатных welcome/avatar/chrome. Обе fixture самостоятельно создают и убирают свои guest/server, не используют результат motion. Этот диагностический режим пропускает только motion и всегда оставляет полную native acceptance выключенной; обычный source по-прежнему обязан пройти все24 группы. Цель — проверить функциональные последствия нового preview helper параллельно с исследованием renderer, до следующего полного source.

Вторая матрица [run47952983985](https://github.com/jeep-jim/OSMINOG/actions/runs/47952983985), harness `5c8e7911420b1e02f7be17de9101d204424e6933`: host-Mesa остановился до старта AVD на отсутствующих X11 tools; это не результат приложения. Vulkan и functional продолжаются независимо. Узкое исправление отдельным host-only запуском устанавливает Xvfb/x11-utils/Mesa в эфемерный runner с ограничением времени, сохраняет `glxinfo -B` и требует llvmpipe. Другие текущие группы не перезапускаются, APK и native gates прежние.


## Source25 — рабочая обработка и спокойное сохранение превью

Host Mesa [run47953385487](https://github.com/jeep-jim/OSMINOG/actions/runs/47953385487) действительно использовал GLES Mesa/llvmpipe без ANGLE. Исходный motion всё ещё FAIL:28 samples за4.249328317s =6.589276684/s,8 signatures, p90 interval217.059ms/age218.483ms. Copy callback median57.158ms/p9092.458ms; callback→processing start p90119.199ms; processing p9070.560ms. Эти отдельные процентили не суммируются. В том же интервале preview requests/completions увеличились2/2→4/4. Host active95.21% в трёх полных CPU-интервалах; это насыщенная программная графическая среда, не физический телефон.

Функциональная диагностика в [run47952983985](https://github.com/jeep-jim/OSMINOG/actions/runs/47952983985), job147095639511: исходные welcome/avatar/chrome/viewport63/previews63 PASS; independent readers повторно подтвердили4 viewport cases и все16+14 исходных captures/mirrors. Artifact16120157896:9247650 байт, SHA256 `927b52fb7584badb9cb6e1d2de0ba6d4cdfc2c3f8cc0f79eaa53b91261683287`. Ошибка всего диагностического job относится к позднему gfxinfo после завершения instrumentation: процесс уже отсутствует. Полного native допуска эта частичная проверка не даёт.

Следующие правки относятся к приложению. CPU-обработка небольшого bitmap выполняется на существующем MouseGlassCopy сразу в worker callback; затем одно возвращение на Main для всех исходных проверок владельца/документа/геометрии/privacy/lifecycle и публикации. Размер, пиксельные операции, три прохода blur, контраст и timestamp semantics сохраняются; устраняются промежуточный Main hop и общая очередь Default. Автоматический SCROLL preview ждёт500ms тишины от последнего реального scroll callback, включая инерцию; непосредственный запрос Home/смены окна и PAGE_READY сохраняют свой смысл. Ожидается уменьшение конкуренции, но результат требует нового замера.

Полный source25 запускается с проверенным host Mesa/Xvfb в эфемерном ubuntu22 runner; API36 revision2/Pixel6/1080×2400/2cores/1536M, native script, fixture, все24 группы и пороги не меняются. Сохраняются host GL/CPU evidence. Vulkan-режим не используется: его15 readiness PNG полностью чёрные, поэтому принятых motion samples нет. Публикация всё ещё ожидает полного source SUCCESS, подписи ровно его APK, signed662→663 и публичного readback.

## Source25 — результат полного запуска

Source `5043cecfecceadd2b9a741596585ab270c0c605c`, [run47955899930](https://github.com/jeep-jim/OSMINOG/actions/runs/47955899930): build147105662523 SUCCESS; native147110474914 FAILURE. Welcome/avatar/chrome прошли; исходный `glass-motion63` остановил дальнейшие20 групп. Подпись и публикация не запускались. Native artifact16122380917 полностью сверён:8591265 байт, SHA256 `8b688b99ed5190080e7b2e0c7414809337f3f6af9cc299b69c8c9516421b1d00`; debug APK `96231464b79ed823f6af976ed106077ec450248e1ecd5d539e6e02fa624b2a3c` совпал с подлинным build receipt.

Light interval:28 принятых presentations за4.207241213s, то есть6.65519246/s;8 signatures, page frame+13. Исходные требования≥40 samples,≥12 signatures, page frame>20 и p90 interval/age≤120ms не выполнены: p90 interval240.676ms/age241.533ms. Viewport/previews/dark motion в этом запуске не достигнуты. Оригинальные PNG/XML/JSON и все mirrors совпали; readiness и цвет внутри капсулы подтверждены, но это не заменяет motion gate.

Перенос обработки подтверждён отдельно: callback→processing median0.0245ms/p900.0585ms. Оставшиеся wall-time фазы: copy median90.087ms/p90149.261ms; processing23.119/81.963ms; ready→draw9.552/56.904ms. Они включают планирование потоков, а не только CPU/GPU исполнение. Preview requests/completions2/2→4/4, оба дополнительных запроса SCROLL; их отдельных timestamp нет, поэтому эти счётчики не доказывают ошибку500ms debounce. В измерении нет новых copy errors или owner/geometry rejects.

Реальный GLES по host glxinfo и emulator logs — Mesa23.2.1/llvmpipe LLVM15.0.7; host EPYC7763,4 logical CPUs. Для Source25 нет непрерывных CPU-utilization samples: насыщение этого запуска численно не заявляется. Paused reference имеет нулевую работу glass/preview, но начальный page report устарел на1.683s: frame20→92 относятся к5.850s page time, не к4.2s reference interval.

Следующая узкая диагностика использует неизменённые source25 APK и сравнивает `LP_NUM_THREADS=1/2` в том же host-Mesa AVD. [Документация Mesa](https://docs.mesa3d.org/envvars.html#envvar-LP_NUM_THREADS) определяет число rendering threads; rasterization и проверки не отключаются. Частичный probe не разрешает выпуск: подходящая конфигурация потребует нового полного24-stage source, signed662→663 и публичного readback. Другие платформы сохраняются.

## Mesa workers probe4 и Source26

Harness `ec76b7859055a62af84b8579ce34b89f4b80596f`, [run47959532637](https://github.com/jeep-jim/OSMINOG/actions/runs/47959532637): оба исходных source25 APK неизменны; живой QEMU подтвердил заданный `LP_NUM_THREADS` и Mesa/llvmpipe. LP1 на EPYC7763 остановился на startup ANR `com.android.systemui` до запуска Mouse: измерения motion нет. Artifact16123635521:878755 байт, SHA256 `6a8704c0f8d1cfa47c0a318c7692052e548d04846022dda405c31ad0b849454d`. Последующий missing initial-context в wrapper сохранён отдельно от исходного boot failure.

LP2 на другом host EPYC9V74 прошёл welcome/avatar/chrome и initial-owned-launch Skia(OpenGL), но glass снова FAIL. Artifact16122103482:8641941 байт, SHA256 `0897978a7ceb739d80442aa77f93b6ea26fd78fd1467b9cca559871d492d3fd7`. Light23 samples/4.244593740s=5.41865757/s,6 signatures; p90 interval262.297ms/age266.377ms. Copy median105.370ms/p90210.518ms, processing40.693/57.266ms; два SCROLL preview остались. Разные host CPU исключают отдельный причинный вывод о влиянии LP count.

Четыре целых CPU-интервала внутри LP2 active window: host active96.658%, QEMU3.810845 core equivalents; guest kernel733/802ticks=91.397%. Это устанавливает загрузку в данном диагностическом запуске, но не место ожидания внутри PixelCopy/CPU-обработки. Ни LP1, ни LP2 не выбраны для выпуска; обычный source сохраняет прежний host-Mesa default.

Source26 добавляет только ограниченные диагностические наблюдения в DEBUG. Четыре чтения [Debug.threadCpuTimeNanos](https://developer.android.com/reference/android/os/Debug#threadCpuTimeNanos()) и worker tid передаются с тем же immutable frame, чтобы сопоставить CPU-показания processing/blur с elapsed wall time. Недоступное значение остаётся−1; разность часов не объявляется автоматически scheduler/GC/JIT причиной. Отдельный DEBUG ring хранит только скаляры scroll/touch/preview-start/preview-complete и отдаётся существующему snapshot после измерения: без новых captures, timers или file IO. В production эти наблюдения выключены.

Временные границы, основной proof sample, жест, пороги,24-stage порядок,500ms preview policy, bitmap/blur/owner guards и renderer остаются прежними. Source25 boot log сохранён до установки Mouse; его GC/JIT строки не относятся к motion. Следующий полный source нужен для прямых измерений CPU и порядка preview events; улучшение от диагностических полей не заявляется. Требования к подписи,662→663 и публикации сохраняются.
