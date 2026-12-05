# Mouse 6.0.61 — Android, Дом по Figma и безопасные края

## Поручение и исходники

05.12.2026 KRAT владелец попросил продолжить **только Android** после проверки опубликованного6.0.60. Входные материалы: `Mouse.fig`, скриншот сломанного Флэша `image(20261205-040850).webp`, большой макет/границы `image(20261205-044211).webp`. Сайт АвтоЦена на скриншоте — пример страницы; его код, доступы, runtime и публикация не относятся к задаче.

Продуктовая база: `jeep-jim/OSMINOG`, source `9641b69d560d044e3833b3259818e9432f78d31a`, tree `0abe0279e48b0051ea3b5454fcdd07ce617ed28f`. Новая ветка `mouse/android61-figma-home`; Android6.0.61/code661; isolated debug updater662/6.0.62. Свежий documentation main при начале работы: `31487f951b06783ae70ced36b88c31e5cb72b02c`, потомок завершённого60 документационного SHA4ecfc38. Текущие опубликованные Mac/Android6.0.60 bytes не заменяются.

Figma URL прочитан с приложенного изображения и подтверждён авторизованным read-only доступом: [Mouse, node1045:12](https://www.figma.com/design/DcVFeyqbf7HTDyMbS4PyPT/margeleT?node-id=1045-12). SHA256 загруженного `.fig`: `05787a859842ca75c73c9763c8f43e96bec7f5e5da71b9211b220d7616551914`; ZIP CRC проверены. Доступ к слоям теперь есть, прежнее ограничение задачи60 не переносится на61. Онлайн-документ не редактировался.

## Изменения

- **Флэш.** Android `mobile.css`: sticky переключатель режимов заменён обычным потоком; строка Mouse ID переносится целиком при нехватке места. У завершённой передачи текст/размер/папка занимают полную строку, действия следующую. Shared desktop CSS/JS, encrypted signaling, consent/grants, integrity/resume и Downloads не меняются.
- **Дом.** Оригинальный Figma vector833:1153 экспортирован в SVG и PNG3x, без перерисовки, перекрашивания или изменения пропорций90:65. «Дом» всегда над иконкой; «Пульт» и «Свет» под своими иконками. Все10 исходных статических иконок размещены локально, [точная provenance](../../desktop/home-android/design/figma-assets.json). Inter из официального Google Fonts упакован локально с OFL; чтение сети для шрифта не требуется.
- **Комнаты.** Только выбранная плашка показывает «Комната N», остальные — номера. Полные собственные имена остаются в управлении комнатами и accessibility; metadata не переписывается. Существующие IDs и custom names не переписываются. Стрелки переключают существующие комнаты, в том числе восстановленные сверх текущего лимита создания5; выбранная подпись прокручивается в видимость.
- **Окна.** Максимум12 страниц в сетке3×4. Пока страниц меньше12, первый свободный слот — «Окно»; при12 страницах все12 плиток заняты страницами. Создание также доступно из поиска/меню. Существующие страницы сверх12 не закрываются: нижняя стрелка открывает полупрозрачный список строк с favicon и названием. Источник — текущая комната/режим; приватные и обычные окна не смешиваются. Заголовок и favicon размещены над живым превью, настройки — справа от поиска.
- **Края страницы (текущий кандидат Source7).** Внешний Gecko host сохраняет полный/IME-resized размер для проверенного recovery21. Внутренняя Surface физически совпадает с clear document viewport: от реальных status/cutout/side insets до начала32dp fade над адресной строкой. Dynamic toolbar отключён: постоянная панель не должна увеличивать scroll range. Настоящая последняя строка страницы продолжается в защищённую область и размывается прежним progressive blur. Первый/последний DOM controls, поворот и IME требуют нового native прогона. В полноэкранном режиме browser insets отключены.
- **Blur.** Ограниченные PixelCopy полосы самой Gecko Surface, три степени настоящего blur, без перехвата ввода. Верхняя полоска заканчивается у начала документа; нижняя начинается перед адресной панелью. Лимиты384×192 +384×96, один запрос одновременно, ≤5 циклов/с; samples для contrast≤1/с. Profile/document/window/lifecycle/private/FLAG_SECURE guards сохранены. Никаких захвата полного экрана, записи на диск или отправки этих transient изображений.

## Приёмка

Новый workflow: [mouse-android-home61.yml](../../.github/workflows/mouse-android-home61.yml). Существующий public package `black.mouse.home`, updater route и signer сохраняются.

1. Chrome renderer gate сначала воспроизводит **обе ошибки** на точном CSS60 Git blob `d4731f3ab00c27263dcd57d0d3265cb3921f09f2`, затем проверяет8 комбинаций ширины/увеличения текста/темы на исправлении. Skip при отсутствии браузера запрещён; raw JSON/log сохраняются.
2. Обычная Android compilation/lint/JVM и retained Flash/vault/search/TV guards. Новая геометрия требует4 HomeLayoutNativeTest, включая оригинальную норку, подписи, arrow round-trip,12 плиток и3 overflow rows с настоящим выбором окна. Existing360dp/fontScale1.3 и IME проверки сохраняются.
3. HomeGlassNativeTest сохраняет password/mode-clear/security/HTTPS favicon/search assertions. Новая schema61 отдельно измеряет native Surface, live DOM viewport и actual screenshot pixels до/внутри progressive blur. Независимый Python reader отказывает при неверных bounds, чёрной нижней области, solid/tinted substitute и непроверяемых метриках.
4. HomePageBoundaryNativeTest:12 реальных native случаев portrait/landscape × light/dark × short/long/fixed. Первые/последние/закреплённые DOM controls нажимаются через native accessibility; свои HTTP fixtures докладывают реальные click counters, viewport и scroll. Два portrait-long случая повторяют IME/open/close, сохранение session и действующее последнее нажатие.
5. Перед релизом: подписанный candidate661, actual production660→661 сохранение профиля, строгий source/byte/signer seal. Затем те же bytes в новом release, только Android feed и собственный сайт; Mac60/Windows/Linux/TV leaves сохраняются.

## Проверено до первого CI

- Оригинальные10 PNG/SVG совпали с экспортом Figma по полным SHA256; исходная норка просмотрена. Значения light gradient перенесены из исходных stop floats.
- 25 focused JVM cases: recovery21(12), insets5, blur3, progressive5 — PASS; recovery21 state machine сохранена.
- Package6 + updater17 Python cases — PASS; обе новые61 реализации прошли независимый diff review; старые60 scripts неизменны.
- Flash bundle provenance и4 retained bridge cases — PASS. Локального настоящего Chromium и Android SDK/Compose runtime нет; эти проверки ожидают CI.
- Независимый review обнаружил ранний recycle временного MotionEvent до Gecko delayed replay. Исправлено владение копией; source-level review повторно прошёл. Изменение не объявлено проверенным на устройстве до CI.

**Статус:** исходники в работе; новый APK ещё не опубликован. Будущие фактические source/native/publisher run IDs, failures и окончательные hashes будут добавлены ниже. Физические телефоны владельца в этой среде недоступны; их приёмка остаётся отдельной.

## Дополнения владельца во время работы

Скриншоты `image(20261205-052630).webp` и `image(20261205-052636).webp`: требуются оригинальные иконки каждого из12 поисковиков, подсказки выбранного поисковика над строкой ввода и клавиатурой. Скриншот `image(20261205-053546).webp`: обычный текст телефонного Пульта остаётся чёрным в тёмной теме; нужен корректный контраст в обеих темах. Это входит в тот же Android61, исходники остальных платформ не меняются.

Первый промежуточный source: `3b035f6aba4cbf7841a67adf684e7857e3c30062`, tree `972b28e90395068abf374b6ca76c741512367433`; [run47484262011](https://github.com/jeep-jim/OSMINOG/actions/runs/47484262011). Real Chromium Flash gate прошёл: исходные60 дефекты воспроизведены, новая вёрстка прошла8 сценариев. Compilation/native ещё выполняются; дополнения поиска/Пульта появятся в следующем source checkpoint до принятия/публикации.

### Source1: фактический отказ native glass

Build/lint/unit и package binding прошли. Native run47484262011/1, job145565363814: welcome3 + avatars2 PASS, glass остановился на реальных edge pixels. Artifact15917848573, ZIP5,762,595B/SHA256 `6bd534ed51f050f0bd8da9ec9b5ca2323bdd2cd1638bcc2f73c27f6e966b565f`, CRC/full SHA проверены. Исходная Surface была смещена на128px, но сохранила высоту2400px; document bottom2150px вместо address top2106−fade84=2022px. В capture под документом видна белая полоса. Геометрия/семплирование исправляются; этот source не принят и не публикуется. Оба реальных Home screenshots просмотрены: исходная норка/подписи/плитки перенесены, поле `My Home` в strip заменяется только в представлении на «Комната1» согласно прямому макету; собственное имя и metadata сохраняются.

## Подготовлено для Source2

- Surface получает fitted padding перед измерением дочернего MATCH_PARENT, с одним ограниченным повторным измерением. Внешняя геометрия host и suffix состояния восстановления Source21 побайтно сохранены. Нижняя стеклянная область продолжает последнюю реальную строку документа; белый очищенный toolbar-tail не попадает в PixelCopy/определение контраста. 30 focused JVM cases PASS; независимый review по фактическому Source1 JSON/PNG PASS. Native результат всё ещё требуется.
- Поиск: все12 оригинальных логотипов локально, [источники](evidence/mouse661-search-provider-icons.json). При вводе список над строкой/IME; смена поисковика сохраняет запрос; отмена/смена запроса, профиля, окна и приватности отбрасывает прежний ответ и прежнее нажатие. Подсказки не запрашиваются из инкогнито, защищённых/фоновых полей, URL/email/подобных ключам строк. 14 JVM tests PASS с точными зависимостями; Android UI проверяется отдельным настоящим native test.
- Подключены11 документированных адаптеров. Прямые HTTPS GET с production headers без redirects дали200 с настоящими предложениями у10; Bing дал204. Yahoo! JAPAN: доступный API дал401 без appid, текущий Mozilla descriptor не содержит URL подсказок; самостоятельный поиск и логотип сохраняются, подмена другим провайдером исключена. [Полные наблюдения и raw responses](../../desktop/home-android/app/src/test/resources/search-suggestions/provenance.json). Эти ответы не являются гарантией постоянной доступности сервиса.
- Native Search:12 picker/logo cases,11 детерминированных ответов через настоящий service/editor,2 темы/IME bounds, запоздалые ответы, отсутствие запросов после blur/в инкогнито. Actual dispatch проверяется для Google suggestion и YahooJP manual. Source-bound reader и PNG dimensions/hash сохраняют это различие; live availability не заявляется.
- Телефонный Пульт: Scaffold явно использует цвет onBackground текущей темы, полупрозрачные Surface — onSurface/onSurfaceVariant. Новый regression в прежнем3-test TvPortNativeTest измеряет6 заголовков/описаний в2 темах, настоящий TextLayoutResult и12 PNG-областей с контрастом≥4.5. Независимый PNG reader:4 refusal/positive cases PASS; native execution ожидает Source2.

Source2 остаётся кандидатом до новых build/native/upgrade/sign/public checks; публикации61 на этом этапе нет.

### Source2: отказ компиляции, native не запускался

Source `325460991ba568f5c19c44ae51a4c86e7940eba8`, tree `d516735043e9341dff5b905dbb1f4fac6ac10ad7`; [run47487141672/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47487141672), build job145571289066 — FAILURE. Flash и все новые Python evidence gates прошли. Kotlin остановился в `HomeOverview.kt:405`: implicit receiver `maxHeight` скрыт внутренним Column scope. Native job пропущен, исправление Surface ещё не принято. Source3 сохраняет рассчитанный лимит высоты в BoxWithConstraints до входа в Column; геометрия и проверки не изменяются.

### Source3: build PASS, отказ проверки контраста полосатой fixture

Source `06150875e8942ecaaf5b88b08fe558abf0e4e0ee`, tree `68b3f2c51b7de89480b177514ca5287cb2842687`; [run47487465988/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47487465988), build145572326463 SUCCESS, native145574181558 FAILURE. Compilation/unit/lint, Flash8 и package/updater-fixture прошли. Native welcome3/avatars2 прошли; glass остановился в `awaitPageBarContrast`, phase `http-dark-blur`. [Полное исходное доказательство отказа](evidence/mouse661-source3-native-failure.json).

Artifact15920005112: 6,155,059B, SHA256 `38e0f6a58e599461b5cac705464889152a9ea15fe4e9ce14609b24f7e48aacdb`; полный ZIP/CRC проверены, оба фактических снимка просмотрены. В светлом проходе Surface уже имеет правильные2272px, документ128…2022px и измеренное размытие у обеих системных границ. Следующая проверка требует luminance<.16 для белых иконок, но у красно-синей полосатой страницы нижняя выборка дала.1842596634 при верхней.1488209683; requested flags обаfalse. Причина соответствия fixture этому ожиданию разбирается отдельно. Проверки границ/поиска/Пульта после glass не запускались; Source3 не принят и не опубликован.

### Исправление для Source4

Фактические PNG-строки y128 и y2021 одинаковы:542 красных и538 синих пикселей, средняя luminance.1474657265. Контраст считывал исходную полосу высотой1px в bitmap64×8; отображаемый blur уже считывал её без вертикального растяжения. [AOSP Android16/API36 Readback.cpp](https://github.com/aosp-mirror/platform_frameworks_base/blob/android16-release/libs/hwui/Readback.cpp) использует linear filtering при масштабировании и ограничивает draw полным buffer crop; соседняя белая строка Gecko может войти в вертикальную интерполяцию. [Измерения и явно обозначенная модель](evidence/mouse661-source3-sampler-diagnosis.json) дают.1487619003 для64×1 и.1849727278 для64×8 с белым соседом. Это объяснение по данным, не результат нового native run.

Source4 меняет только выборку на64×1 и её фактический счётчик128 для двух краёв. Палитра, все пороги/сроки/geometry/blur/contrast assertions и IME recovery неизменны. Независимый peer review PASS; требуется новый полный source/native run. В собранном Source3 APK отдельно проверены10 Figma PNG (точные RGBA), Inter (точные bytes), все видимые пиксели11 новых поисковых PNG; AAPT изменил только RGB полностью прозрачных пикселей Bing/Naver. Original Google vector source и его наличие в APK подтверждены; это не claim native поиска.

### Source4: выборка исправлена, отказ устаревшего UI-объекта в тесте пароля

Source `bc9554129cf973a1398fb180c6f2b83f9f1bec8c`, tree `938cce0c1d6ed4fd2beee0516b81f847c91ebb21`; [run47489147657/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47489147657). Build145577660598 SUCCESS, native145579339468 FAILURE. Artifact15919719813,7,243,477B/SHA256 `a7c535af165051e288696e566975ab238431405fbcc124909506f8bab91ae5d7`, полный SHA/CRC проверены. [Исходное доказательство](evidence/mouse661-source4-native-failure.json).

В обоих проходах выполнены geometry/edge blur assertions; в тёмном top и bottom luminance теперь точно совпали:.14882096832213584 при128 samples. Далее завершились реальный HTTPS favicon, контраст страницы/системных glyphs, возврат системных иконок Дома и выбор всех12 поисковиков. Отказ произошёл позже, phase `account-password`: `StaleObjectException` при `UiObject2.getClassName`, `HomeGlassNativeTest.kt:271`, сразу после открытия обновляемого диалога. Это ещё не успешный glass gate; password и последующие native группы не приняты. Новый узкий observer fix должен повторно получать действующий элемент в ограниченном сроке, сохраняя реальные действия и все проверки защиты пароля.

Source4 APK отдельно сверён с Source3: таблица `resources.arsc` и все23 относящихся к макету ресурса совпали побайтно; исходные blobs также прежние. Изменений оригинальных иконок/шрифта этим исправлением не внесено.

### Source5: только исправление наблюдателя теста

Вход в пароль и повторное фокусирование для mode-clear получают свежий package-scoped единственный editor внутри текущего защищённого диалога. Фокусирование и ввод разделены; начальные действия используют общий15s срок и максимум20 stale retries на операцию. Пинованная UiAutomator2.3.0 обновляет узел до click/ACTION_SET_TEXT, поэтому retry касается отказа до действия. Все96 прежних assert/fail строк, однократный eye tap и последующие mask/reveal/caret/background/mode-clear проверки сохранены. [Отчёт](evidence/mouse661-source4-password-observer-review.json). Root и независимый peer проверили точный diff; фактическая компиляция/native всё ещё требуются. Продуктовый код Source4 не меняется.


### Source5: полный результат и исправления подготовки Source6

Source `e0e5c321e7ded56305885ce139f6cba55a4e30ac`, tree `cfd4f61535148dc7597972a3bc60468ed477c012`; [run47490984729/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47490984729). Build145583411262 SUCCESS; native145584576140 FAILURE. [Фактические исходные отказы](evidence/mouse661-source5-native-failure.json). Artifact15921785646:16,206,393B/SHA256 `4c8488e7d2bbf652f53882fc3ec6483a8240ca31b62d55542a3958489245fc46`; полностью прочитаны274 members, SHA/CRC совпали.

Glass теперь завершился успешно, включая mask/reveal/caret/background/mode-clear, обе темы, настоящий HTTPS favicon и системный контраст. Независимый исходный release-reader повторно проверил raw JSON и10 фактических PNG; [отчёт](evidence/mouse661-source5-glass-review.json). Welcome3, avatars2, credentials3, web-files2, icons3, update-policy3, Flash-durability3, Flash-process2, direct-Flash6 и actual Settings update1 также прошли. Изолированный updater проверяет661→662; это не подписанное production660→661 обновление.

Не прошли layout, page-boundaries, search, home и tv-port. BoundaryPages завершил процесс из-за необработанного SocketTimeoutException при чтении пустого соединения. В новых Compose-rule классах часть UiAutomator/state waits не продвигала управляемый Compose frame clock. Поэтому подготовка Source6 исправляет тестовую синхронизацию, ожидание настоящего фокуса/IME и владение соединениями localhost fixture. Старое равенство границ whole host и доступной вебстраницы требуется заменить проверкой новых фактических safe areas по поручению61. Условия оригинального макета,12 boundary cases/2 IME,12 поисковых значков,11 адаптеров и12 наблюдений контраста Пульта сохраняются. Новый полный Android CI всё ещё обязателен; неуспешные группы не объявлены принятыми.

Unsigned APK Source5:272,846,410B/SHA256 `9c28dae947efe47ed4428a6713c5034578bd74b7c1a80a64bb7c4e2ff8408411`, побайтно совпал с Source4. Полные unsigned/Flash ZIP прочитаны; packaged CSS и8 renderer cases приняты исходным reader. Официальные Android Build Tools36.0.0 независимо подтвердили выравнивание16KiB и точное совпадение badging/manifest с архивом. Подпись и публикация61 ещё не выполнялись.


Точечные отчёты подготовки Source6: [boundary fixture](evidence/mouse661-source5-boundary-review.json), [search observer](evidence/mouse661-source5-search-review.json), [независимый search review](evidence/mouse661-source6-search-peer-review.json), [TV observer](evidence/mouse661-source5-tv-review.json). Точное тело BoundaryPages прошло компиляцию Kotlin2.4.21/JVM17 и7 проверок с настоящими localhost sockets, включая5s idle/partial timeout и закрытие. В поиске обе стадии ввода имеют общий15s срок; позднее выполнение условия не принимается. Сохранены12/11 provider cases,2 theme captures,2 dispatch, suppression/race/restoration. TV сохраняет3 сценария и побайтно прежний блок12 измерений контраста. Это проверки fixture/исходников; новая Android compilation/native приёмка ещё требуется.


[Layout/Home и shared navigation review](evidence/mouse661-source5-layout-home-review.json): readiness/navigation продвигает Compose на каждом ограниченном опросе, затем читает обновлённое accessibility tree. HomeNative ждёт реальный фокус и IME до ввода; прежний whole-host==WebView assert заменён точным совпадением accessibility document с настоящей Surface, status/cutout и адресной областью минус32dp fade. Все4 layout/6 Home tests и требование сохранения≥2 окон остаются. Root проверил эти изменения и точный публичный API UiAutomator2.3.0; runtime результата Source6 ещё нет. Продуктовый код, reader gates и release preparation остаются прежними/неактивными.


### Source6: build PASS, три native группы FAIL

Source `a4c03cb8177d174f1e9cc043621a63bacef9a3e4`, tree `e83166420f945e5e64b05b602dcce46bc6875a37`; [run47494224350/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47494224350). Build145593589481 SUCCESS; native145594743097 FAILURE. [Исходный результат](evidence/mouse661-source6-native-failure.json). Artifact15922907223:24,181,229B/SHA256 `7573277eb7d4e9c480afbfa965c7f89da84a51e6b4412f1039751712dc05cc59`; полный SHA/CRC и все341 member проверены. Source6 не принят, не подписан и не опубликован.

Layout4, Home6, TV3 и glass1 теперь прошли. Независимый reader повторно принял исходный макет, оба режима темы,12 плиток/3 overflow rows, выбор настоящего окна, progressive blur, password/mode-clear и12 реальных измерений контраста Пульта. [Подробный отчёт](evidence/mouse661-source6-passed-components-review.json) связывает103 использованных файла с полным архивом. Это не отменяет отдельный отказ прокрутки. Остальные успешные группы и ограничения записаны в исходном результате; direct Flash прошёл5 из6, production660→661 ещё не проверялось.

Остались три независимых отказа.

- **Page boundaries — реальный дефект.** В длинной светлой portrait fixture последнее нажатие оставалось на378px ниже clear document bottom. Live DOM дошёл до maxscroll644.549988 CSS px; расчёт по полной Surface даёт644.550065, расхождение0.0000773 CSS px. Пинованный Gecko161 учитывает скрытую dynamic toolbar область в scroll range, предполагая её скрытие; наша нижняя панель постоянная. [Разбор фактического DOM и исходников Gecko](evidence/mouse661-source6-gecko-scroll-range-review.json). У неуспешного long case нет отдельного PNG/XML, это ограничение сохранено.
- **Search — ожидание debounce в тесте.** В поле реально введён текущий запрос Google, фокус/IME и профиль принадлежат fixture, но список requests пуст. Composition debounce240ms использует TestCoroutineScheduler; прежнее ожидание UiAutomator/Android clock не продвигало отложенную Compose задачу. Actual clock в Source6 не записывался, поэтому причинная связь ещё требует native подтверждения. Исправлено продвижение виртуального времени при сохранении общего15s срока; quiet-negative assertions требуют800ms одновременно по обоим часам. [Независимый review exact Compose1.12.1 и сохранённых проверок](evidence/mouse661-source6-search-clock-review.json). Продуктовый service/transport и все12/11 provider cases не менялись.
- **Flash — устаревшее accessibility наблюдение.** Desktop→Android transfer реально завершён с проверкой5248356B,3 файлов и пустой папки. Затем тест получил StaleObjectException при прокрутке перехода Menu→Downloads до отправки жеста. Observer теперь ждёт настоящий Downloads и исчезновение прежнего menu node; ограниченно перечитывает только узел текущего owned sheet. [Точный diff/наблюдения](evidence/mouse661-source6-flash-observer-review.json), [независимый peer](evidence/mouse661-source6-flash-peer-review.json). Вся передача, consent, SHA/SAF, папки/файлы и остальные5 тестов сохранены. Успешный Downloads capture в отказавшем тесте отсутствует.

### Подготовка Source7

Физическая Surface теперь заканчивается ровно у clear viewport. Внешний host, recovery21/touch/IME suffix, password/mode-clear/privacy assertions,12 boundary cases/2 IME и реальные tap counters побайтно сохранены. Прежний blur получает настоящую edge row этой Surface и продолжает её под прозрачными панелями; это не заливка фоном. Native/reader geometry checks требуют Surface==document, host==root и реальную высоту compositor buffer. Marker переименован в `pageEdgeBackdropFromSurface`, чтобы точно описывать новую геометрию. Старые60 reader/scripts не меняются.

[Source7 viewport diff и проверки](evidence/mouse661-source6-boundary-review.json):44 focused Python cases и18 JVM cases с Kotlin2.4.21 прошли. Новые refusal cases отвергают прежнюю длинную Surface. Эти проверки не заменяют Android compilation/native; полный следующий run обязателен. Search/Flash observer fixes также требуют повторной native проверки. Подпись, обновление660→661 и публикация остаются следующими этапами только после принятого source run.

Независимый [viewport peer review](evidence/mouse661-source6-viewport-independent-peer.json) сверил все12 frozen files, точные исходники Gecko,8 неизменных критических блоков и ужесточённые Surface/document/holder checks. Статических блокеров не найдено; Android compile/native ещё ожидаются.


### Source7: предел прокрутки исправлен; отказы IME observer и TV cursor

Source `2db38540480fdefd47bf5975d68c647ab55d5c93`, tree `a27da3e206097d2234321f604809e6c44a6eef80`; [run47497627511/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47497627511). Build145604210045 SUCCESS; native145606472957 FAILURE. [Полный результат](evidence/mouse661-source7-native-failure.json). Native artifact15924655524:22,173,549B/SHA256 `08adcc5b88496e0daa519456806cce96495d1aa347a88c9a30ef283f4701406f`; полный SHA/CRC и331 member проверены. Source7 не принят, не подписан и не опубликован.

Новая физическая Surface устранила прежнее ограничение прокрутки: portrait-light-long после одного настоящего swipe достиг последней кнопки целиком внутри document[0,128,1080,2022], с rect[31,1886,1049,2022] и реальным счётчиком нажатия0→1. Проверка конца документа прошла. После закрытия клавиатуры responsive fixture со spacer160vh изменила положение кнопки; её полный DOM rect вышел ниже clear viewport примерно на75.6px. Accessibility `visibleBounds` возвращает обрезанную часть, поэтому прежний predicate ошибочно принимал частично видимую кнопку, а последующий строгий DOM assert справедливо отказал. Host/Surface/holder восстановились правильно. Это не подтверждение ошибки их геометрии; точный observer и повторное реальное достижение конца страницы проверяются в Source8.

Поиск1 и direct Flash6 теперь полностью прошли. [Независимый частичный review](evidence/mouse661-source7-passed-components-review.json) повторно принял raw search, glass/password, layout geometry и12 реальных контрастных областей Пульта. Search:12 логотипов,11 fixture adapters,17 запросов,2 native dispatch и3 late-response cases; live-provider availability не заявляется. Полный TV sender всё ещё FAIL, и отсутствующие TV host-receipt поля не заменены синтетическими.

Отдельное ограничение owner capture: файлы с именами light/dark побайтно совпали и показывают светлую тему. Их одинаковый SHA256 `ccc6cacfd00aac62cbdbf3fb2a7a557f27d95d44693e1595f3bca4bca4af1cc1` подтверждает пробел ожидания кадра, поэтому тёмный owner-grid по Source7 не принят. Настоящие Search light/dark и12 TV captures различаются и прошли соответствующие readers. Source8 должен дождаться фактически отрисованной темы перед owner capture.

Unsigned APK Source7:272,846,358B/SHA256 `fb4c1bbef5404356d3563576884b5519695173941dce3359dcaed48a49b37cd1`. [Полная привязка оригинального оформления](evidence/mouse661-source7-artwork-binding.json): внешний ZIP/5CRC проверены; фактический resources.arsc заново разобран,23 ресурса и два source manifests побайтно совпали с прежними проверенными оригиналами. Это проверка упаковки, не новый rendered UI PASS.

### Подготовка Source8

В Пульте реальное зашифрованное подключение и сохранение пары состоялись, но receiver не получил pointer/show за установленный срок. [Разбор точных первичных исходников](evidence/mouse661-source7-tv-ordering-review.json) подтвердил допустимое нарушение порядка: coroutine Main1.10.1 использует async Handler, тогда как Activity.runOnUiThread публикует обычное сообщение. Продолжение подключения может прочитать default false раньше обработки ready-capabilities в UI. Фактический порядок callbacks Source7 не записан, поэтому он не объявлен установленной причиной именно этого запуска.

Телефонная правка считывает authenticated ready-capability в отдельный AtomicBoolean текущего подключения до UI-post и использует его после прежней epoch/visible проверки перед выбором режима и единственным pointer/show. Shared tv-link, TV APK, протокол, pairing consent и cancellation не изменяются. [Независимый review](evidence/mouse661-source7-tv-fix-peer.json) подтвердил неизменность всех трёх native test bodies и сроков; добавлена только failure-only диагностика фиксированных тегов/счётчиков/action/operation без QR, ключей, URL и снимков экрана. Android compilation/native для этой правки ещё требуется.

Boundary Source8: [полные наблюдения и правка](evidence/mouse661-source7-boundary-review.json), [независимый peer](evidence/mouse661-source8-boundary-peer.json). Predicate теперь измеряет целый DOM control вместе с native bounds; после IME выполняется не более10 реальных свайпов в15s и прежнее одиночное нажатие. Обязательное `ime.swipes` явно учитывает эту дополнительную прокрутку; `restoredDom` остаётся снимком до неё. Все12 cases/2 IME, точные Surface/document/holder checks, click counters, session и end-distance predicates сохранены.22 focused Python cases PASS; фактическая новая Android проверка ещё требуется.


Owner captures Source8: [изменение ожидания кадра](evidence/mouse661-source8-owner-frame-review.json), [независимый review](evidence/mouse661-source8-owner-frame-peer.json). До сохранения light/dark PNG проверяются фактический Compose text color, system-bar appearance, committed frames и измеренные пиксели системных областей в пределах прежнего15s срока. Проверка сохраняет все обычные окна, но исключает служебный START из списка пользовательских страниц. Прежние test bodies/геометрия не ослаблены. Это статическая приёмка; новые Android screenshots ещё требуются.

### Новый макет шапки — ожидается доступ к оригиналу

Владелец прислал `image(20261205-085617).webp`: общая стеклянная плашка комнат, норка на её верхней границе, «Дом» над ней; отдельно указал градиентную полоску. Следующее вложение `Mouse2.fig` недоступно: его содержимое не прочитано и не перенесено. Запрошена повторная загрузка или точная ссылка на Figma frame. До получения оригинала текущие исправления Source8 не считаются приёмкой новой шапки. Остальные Android исправления и native проверки продолжаются.


### Source8: компиляция PASS, переходный кадр в glass FAIL

Source `54bf531a4602e2301743beac10d7d7f63e6fe75f`, tree `160970ffde961b3863a84a8c4e498d3e8e836ee2`; [run47502898053/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47502898053). Build145620678361 SUCCESS; native145622509350 FAILURE. [Полные наблюдения](evidence/mouse661-source8-native-failure.json), [независимый пересчёт пикселей](evidence/mouse661-source8-glass-pixels.json). Native15925957372:7,189,092B/SHA256 `432d739a71a1d2a36a84bb0fea0419b3f0bbc32fe8113e2b3ed747d54823eabe`; все91 member SHA/CRC проверены. Welcome3/avatar2 прошли. Остальные группы после первого glass, включая новые boundary/TV/owner-frame правки, не выполнялись. Source8 не принят, не подписан и не опубликован.

Controlled light/light screenshot сохранил белые страницу и верх, но тёмные нижние378px; Surface sample и запрошенные иконки уже соответствовали белому. Поздний diagnostic PNG отличается только нижними378 строками: они стали белыми. Геометрия правильная; относящийся к glass/viewport код побайтно прежний. Точная длительность и порядок callback не записаны. Source9 применяет уже существующее ограниченное ожидание двух свежих согласованных rendered кадров к четырём точным HTTP fixture cases. Прежние30s, intended tone, privacy/ownership, окончательные color/glyph/transparency asserts сохраняются; итоговые asserts не повторяются. [Независимый static peer](evidence/mouse661-source9-glass-capture-peer.json).

### Актуальный исходник шапки получен — Source9

Повторное вложение `Mouse2(1).fig` удалось получить отдельно после ошибки автоматической загрузки. Фактически прочитаны3,239,520B/SHA256 `da25a2c9c08038f88c4181e834e4704fe463edfe19dfa029bec49e2e066a4ea9`;23 ZIP entries прошли полное чтение/CRC. Встроенная Kiwi schema и154,012B payload декодированы полностью:428 узлов. Это новый доступный файл, а не утверждение о прочтении ранее недоступного `Mouse2.fig`. [Происхождение](evidence/mouse661-figma-header-v2-extraction.json), [точная спецификация](../../desktop/home-android/design/figma-header-v2.md), [числа и матрицы](../../desktop/home-android/design/figma-header-v2.json).

Новая общая капсула:976/1080 ширины Home, отступы53/51, белый10%, радиус половины высоты. Линия: прозрачный белый → `#AFA4AE` на0.44711488485336304 → тот же цвет на0.5480773448944092 → прозрачный белый; толщина1/1080 ширины Home, round caps. Она соединяет основание оригинальной норки с верхом капсулы. [Исходные10 PNG/SVG и все19 embedded images не изменились](evidence/mouse661-figma-header-v2-asset-reuse.json); старый asset manifest сохранён.

Android сохраняет прежний читаемый11sp текст, системные safe areas и minimum48dp targets. Полная локализованная подпись выбранной комнаты измеряется через TextLayout; капсула увеличивается при необходимости, остальные комнаты показывают только цифры. Native GLASS rim использует имеющийся стиль карточек; это адаптация эффекта Figma, а не якобы записанный в исходнике белый stroke. Сохранённый в редакторе дополнительный старый фон комнаты4 не становится вторым control. Отдельно сохранены все его исходные свойства в спецификации. Перенос не заявлен побайтовой эквивалентностью Figma GLASS renderer.

В существующей native приёмке дополнены фактические проверки стыка норка/линия/капсула, нормализованной ширины и отсутствия clipping/ellipsis полного room caption, в том числе при360dp/fontScale1.3. Прежние четыре layout scenarios, arrow round-trip,12 grid/3 overflow, все window IDs, privacy и обе темы сохранены. Исходники подготовлены; новый Android compile/native run ещё необходим.

[Независимый static peer новой шапки](evidence/mouse661-source9-header-peer.json) подтвердил исходные gradient stops, ширину/отступы, стык элементов, reusable original assets, сохранение private/actions/grid/overflow и совместимость существующих вызовов. Это не заменяет будущие Android compilation и native screenshots.


### Source9: сборка PASS, эмулятор потерян до native-приёмки

Source `310a8e093bdbe7ca34bce0df4a2be6bb85493dca`, tree `d718c0965eaeb46086d9ec06fd92248c5f024ee7`; [run47506113001/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47506113001). Build145630651340 SUCCESS, native145632469490 FAILURE. [Полный разбор доступности устройства](evidence/mouse661-source9-native-environment-failure.json). Native artifact15926758804:1,760,698B/SHA256 `f51a0121a0b3de3c7b6b65a5bf811618504a4c0aaf3403c45eb7c128e13af5d7`; все36 members прочитаны и проверены SHA/CRC. Ни одна native-группа не принята.

Компиляция, unit/lint, реальный Chromium Flash и упаковка прошли. Unsigned APK272,850,226B/SHA256 `e1c9db56b0679f769f4e471af468b6f04a8867c5833e4ffd2655c0667d77e211`; полный ZIP/5 members и23 оригинальных ресурсных привязки проверены. Новая спецификация шапки соответствует извлечённому FIG, но это не подтверждение её фактической отрисовки.

Начальный Activity launch успешен. Первый Welcome test выдал только START; последующего assertion/completion нет. Avatar/Glass получили `adb: device offline`, emulator console5554 недоступна при завершении. Причина потери устройства неизвестна; host OOM/exit/core данных нет, а boot logcat заканчивается до запуска приложения. Предупреждение QEMU само по себе причину не устанавливает. Итоговый logcat timeout также не позволил записать финальную receipt.

Следующий Source10 содержит только эту историю и индекс исходников Android design: продукт, native tests, runner, workflow и readers остаются побайтно прежними. Требуется новый полный build/native run с новым source identity и полным набором своих артефактов. Частичный повтор native со старыми build bytes не используется. Подпись,660→661 и публикация не начаты.


### Source10: повторная потеря устройства; Source11 собирает причину

Source `70623391ea93bafb680df652366fd87abf8ae652`, tree `b427e55a334ea5f0a8b0a70e114c67beb504aa44`; [run47507466330/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47507466330). Build145634919287 SUCCESS, native145635715766 FAILURE. [Точные наблюдения](evidence/mouse661-source10-native-environment-failure.json): native artifact15927398818,1,922,500B/SHA256 `e1c3364aeabe560a355bde9d65d889241f841230a74ba3ea71e90aaba7956a7c`, все36 members SHA/CRC проверены. Первый Welcome testcase завершился со status0; полного результата группы из3 тестов нет. Ни одна native-группа не принята.

До запуска native runner записан ANR Quickstep Launcher и ошибки ColorBuffer/texture. Позднее устройство offline и emulator console недоступна. Точная причина его исчезновения не установлена; аналогичный ColorBuffer встречался в Source7, который продолжил последующие группы. [Узкий review нового rendering-кода](evidence/mouse661-source10-header-render-review.json) не выявил конкретного дефекта, связывающего изменения шапки с этим обрывом. Это не исключает влияния приложения и не заменяет нативную приёмку.

Source10 unsigned APK побайтно совпал с Source9:272,850,226B/SHA256 `e1c9db56b0679f769f4e471af468b6f04a8867c5833e4ffd2655c0667d77e211`; оба полных архивных набора и23 исходных ресурса проверены отдельно. Прежние failed attempts сохранены.

Source11 добавляет ограниченный host-журнал до первого запуска приложения и независимый сбор завершающей диагностики. Ошибка чтения или записи диагностического файла не подменяет исходный native failure; итоговая receipt записывается отдельной попыткой. При ошибке диагностики после иначе успешного выполнения workflow остаётся неуспешным. [Static peer cleanup](evidence/mouse661-source11-native-cleanup-peer.json):34 прежних top-level helpers и18 nested gate functions AST-identical.9 focused cleanup tests прошли; это локальные проверки обработки ошибок, не Android execution.

В source workflow старый `-gpu swiftshader_indirect` заменён на документированный `-gpu software`; API36/default/x86_64, Pixel6/KVM, wipe/no-snapshot и все прикладные проверки сохранены. [Первичные материалы и границы вывода](evidence/mouse661-source10-emulator-research.json): [Android graphics configuration](https://developer.android.com/studio/run/emulator-acceleration), [Emulator release notes](https://developer.android.com/studio/releases/emulator). Старый режим deprecated с36.4.9; software выбирает актуальный программный backend. Это контролируемая смена конфигурации, а не доказанное исправление причины Source9/10. Новый полный build/native run обязателен до подписи и публикации.

### Восстановление после обрыва чата и Mouse3

Владелец поручил закончить Android и прислал Mouse3.fig с дополнительными правками отступов и стекла. Mouse3.fig и image(20261205-110633).webp помечены недоступными; выбранные вложения не удалось прочитать. Повторная загрузка запрошена. Размеры и эффекты нового макета не установлены, перенос Mouse3 не заявляется; продуктовые исходники пока соответствуют Mouse2(1).fig.

Незакоммиченные изменения Source11 восстановлены из сохранённой рабочей копии: её базовое дерево b427e55a334ea5f0a8b0a70e114c67beb504aa44 полностью совпадает с удалённым70623391ea93bafb680df652366fd87abf8ae652. Свежие локальные проверки:9 cleanup и21 environment tests прошли; прикладные native-проверки не изменены. YahooJP остаётся без удалённых подсказок, а капсула комнат использует полупрозрачную заливку/градиентную рамку без эквивалентного Figma GLASS shader; эти ограничения не скрываются до новой визуальной приёмки.

### Source11 и полученный Mouse3 — подготовка Source12

Source11 `08a79f342586e85f3673ee395cdb3315bead4255`, tree `5dee49bd5ec44a3ab623af14d90156f06bff9a6b`, [run47515577888/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47515577888) завершился FAILURE до компиляции: synthetic test `GlassFailStop.test_actual_orchestrator_stops_early_but_archives_a_failed_receipt` не подменял новый environment capture и пытался читать настоящий adb без эмулятора. Native job пропущен. В Source12 загрузка зависимости вынесена в отдельную функцию; fixture явно подменяет её и запрещает реальные дочерние процессы. Исходный строгий `failedStages == ['glass']` сохранён;25/25 существующих glass-evidence tests прошли локально.

Повторно загруженный Mouse3(1).fig реально прочитан:3,239,947B, SHA256 `a7af805b8359851624eed941281a9d68e4b1ec8dfbc45aea552d1768d7c0a5ad`; полный ZIP CRC и428 узлов проверены. [Параметры](../../desktop/home-android/design/figma-header-v3.md), [исходные числа](../../desktop/home-android/design/figma-header-v3.json), [происхождение](evidence/mouse661-figma-header-v3-extraction.json). Старые недоступные вложения не подменяются утверждением о чтении; это новый доступный экспорт.

Норка/капсула/линия/комнаты опущены на20/1080 ширины Home, подпись Дома на21/1080. Остальные четыре инструмента остаются на прежней высоте; перед сеткой компенсируется тот же сдвиг только при показанной шапке, без изменения прежних10dp при клавиатуре/fullscreen/private. В светлой теме все пять комнат, включая выбранную, теперь white10%; отдельный материал использует собственный фон Home с реальным blur, преломлением и направленным бликом. Общая капсула использует тот же материал, прежняя произвольная рамка удалена. Все19 embedded images прежние; иконки и приватные данные не менялись.

Существующие native layout-сценарии сохраняют48dp targets,12 окон/overflow, обе темы, узкий экран и увеличенный текст. Дополнены измеренные bounds Mouse3 и SHA экспорта; проверки границ/IME/TV/Flash остаются обязательными. Полный Android build/native и визуальная сверка Source12 ещё требуются; это не готовый релиз.


### Source12: Mouse3 отрисован; два локализованных отказа

Source `fd7dda0f63815558ff597be50f0c4fdfe2f995f7`, tree `08d2cb39bc874c20063189631dc5a5867847971b`; [run47516278450/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47516278450). Build145662428835 SUCCESS, native145664309977 FAILURE. [Точные файлы и результаты](evidence/mouse661-source12-native-failure.json): native artifact15932617273,23,601,531B, все331 member SHA/CRC проверены. Диагностика сохранена полностью; `failedStages=[layout,update-button]`, `diagnosticsComplete=true`, список diagnosticFailures пуст. Это не принятый source и не опубликованный APK.

Owner test04 прошёл: Mouse3 geometry, шесть фактически отрисованных glass materials, обе темы,12 окон и3 overflow. Светлый/тёмный Home PNG просмотрены и различаются. Native receipt также подтверждает progressive glass, безопасные области/IME, поиск на fixture, контраст/управление Пульта и Флэш. Эти частичные результаты не заменяют целиком успешный run.

Layout test01/test03 отказали по `hasVisualOverflow`. Narrow PNG показывает полную Room1; числовые runtime размеры TextLayoutResult не записаны. В первичных исходниках Compose1.12.1 обнаружено различие: `Text(String)` рисует Paragraph с шириной текста, а для accessibility создаёт новый MultiParagraph с максимумом ограничений pill, сохраняя прежний меньший layoutSize. Это способно дать ложный `didOverflowWidth`. Source13 использует `Text(AnnotatedString(label))` и `softWrap=false`, как уже применяемый TextMeasurer: drawing и semantics получают один сохранённый MultiParagraphLayoutCache. Размеры капсулы/pill,11sp/14sp, отступы, стекло, сетка, все native assertions и fontScale1.3 сохранены.

Updater выполнил реальную проверку/скачивание, но чтение сразу после нажатия Home→Menu вернуло null root. Поздний final-window.xml уже показывает правильный `home_settings`; до системного экрана разрешения это выполнение не дошло. Для точного перехода `update-settings-button` включено существующее восстановление свежего hierarchy: максимум3 чтения в прежних60s, удаление старого XML перед каждым чтением, без повторного нажатия Menu. Все selectors, actual install и preservation gates сохраняются.17 существующих updater tests PASS.

Native job Source12 занял1790s и ещё не завершил установку. В Source13 общий budget увеличен с30 до40минут, чтобы вместить оставшийся install/readback; сроки отдельных операций и критерии не изменены. Source13 требует нового полного build/native run. Подпись, production660→661 и публикация остаются следующими этапами.

### Source13: layout4/4 PASS; updater нажал вне видимой области

Source `64e453703410be700747e4cdc277a8c460a7d0a3`, tree `115754406b0469ee5f468bf3374c291e1ccabb0c`; [run47520202631/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47520202631). Build145674642131 SUCCESS, native145676911954 FAILURE. [Provenance и факты отказа](evidence/mouse661-source13-native-failure.json): native artifact15934445291,24,404,465B/SHA256 `81271caf29b9f5976fd5dda13198371074e1bff694433caa22767ccb32b37c28`, полный ZIP/CRC и363 member hashes проверены. Итоговая receipt: `failedStages=[update-button]`, `diagnosticsComplete=true`, `diagnosticFailures=[]`.

Все четыре layout-теста прошли (`OK (4 tests)`), включая прежние test01/test03 и owner test04 с Mouse3. Native receipt также подтверждает стекло, безопасные области, поиск на fixture, Пульт и Флэш. Эти результаты не превращают весь Source13 в принятый source.

Updater реально проверил и скачал fixture661→662: `actualSettingsCheck`, `actualSettingsDownload`, `verifiedReady` равны true. В `update-install-ready.xml` кнопка `update_install` имеет bounds `[42,2199][1038,2325]`, но её ScrollView заканчивается на y2242. Helper Source13 принимает непустые bounds без проверки clipping и вычисляет центр `(540,2262)`; y2262 на20px ниже видимой области. На фактически просмотренном `update-install-ready.png` виден только верхний край кнопки. Последующие `update-current-window.xml` и `final-window.xml` всё ещё показывают тот же экран Настроек; системное разрешение установки не подтверждено. Итоговая ошибка — `TimeoutExpired` при чтении hierarchy в ожидании следующего экрана, а доказанный предшествующий дефект — неверно выбранная точка нажатия обрезанного control.

Для Source14 подготовлено исправление проверки видимости цели в updater helper; независимый review завершён,19/19 focused helper tests PASS. Это локальные проверки; нужен новый полный source/native run. Actual install, сохранение данных, подписанный production660→661 и публичные bytes остаются обязательными. Source13 не принят, Android6.0.61 не опубликован; fixture/AVD не подтверждают физический телефон или телевизор.


### Source14: native glass завершён, отчёт использует другой верхний inset

Source `11c44c067d9ecd21edfafc4965f7567f87a62059`, tree `7c24d81e69d3e6c42e3109efd51050d30348be67`; [run47524191330/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47524191330). Build145686896817 SUCCESS, native145687916423 FAILURE. [Привязанные наблюдения](evidence/mouse661-source14-native-failure.json): native artifact15935206044,7,229,787B/SHA256 `8f7cf7e62bea0f028f02a207f29805c2be3cd6bc9c1209a0fd756d7c30679e30`, все91 member SHA/CRC проверены. Welcome3/avatar2 прошли, HomeGlassNativeTest завершён `OK (1 test)`. Затем строгий Python reader отказал: `Both protected edge sample rows and fixed fixture texture range must be explicit`. Остальные native группы, включая новый updater fix, в этом run не выполнялись.

В обеих темах записано topY7: producer использует statusBars.height63/8. Измеренная геометрия документа и неизменённый reader используют protected top128 с display cutout, поэтому требуют строку16. System dump подтверждает оба размера. Диагностическое чтение исходных PNG на y16 даёт top roughness0.2135416667(light)/0.2161458333(dark), при clear7.4375; fixture palette сохранена. Это не исправление исходного evidence и не приёмка failed run. На светлом PNG часы/системные значки также обрезаны по frame63; причина не приписывается приложению, будущие успешные source/signed screenshots требуют просмотра.

Source15 меняет только topY в native test producer: берёт его из уже измеренного native.browserInsets.top, то есть той же защищённой области. Pixel assertions, thresholds, native runner, строгие readers и продуктовый код сохранены. Нужен новый полный build/native run, затем подпись и production660→661.

Во время Source14 рабочий executor был заменён, прежний scratch стал недоступен. Удалённый source/run сохранён;28 подготовленных release-файлов восстановлены из сохранённых bytes. Полный Git tree `d29762f5da4551c7806211327ddfff027b815946` точно совпал с исходным; архивный commit `8e3c344243aeb0c2add7575c9d68633ff66201aa` сохраняет эти bytes с отключёнными pins. Старый local commit body/manifest не объявляются восстановленными; новая recovery-привязка документирует происхождение. Это не подписание и не публикация.


### Дополнение владельца: внешние углы40

После Mouse3 владелец прислал скриншот с выделенной общей капсулой976×120 и радиусом40 у всех четырёх углов. [Привязка изображения и точные значения](evidence/mouse661-room-capsule-radius40.json). Source16 использует `Home width * 40 / 1080` одновременно для clip и материала стекла; прежние внутренние30, отступы, размеры и48dp targets сохранены. Исходные FIG nodes/radius60 остаются неизменённой записью экспорта; позднее прямое указание владельца отдельно переопределяет внешний радиус. Два существующих outer-material fixtures получают40 вместо60, их assertions сохранены.

Source15 остаётся проверкой предыдущих исправлений, а финальный кандидат требует новой сборки и полного native run уже с этой правкой. Source16 ещё не подписан и не опубликован; native layout assertions сами по себе не измеряют радиус углов.


### Source15: стекло и layout прошли; первый viewport и последний Menu readback отказали

Source `c76fa87afa486022f9821482f7411a23c0ea7ecf`, tree `5025ddb1b4ccc1844169e8a8857a58dfe00fbc96`; [run47525573241/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47525573241). Build145691263786 SUCCESS, native145692449495 FAILURE. [Факты и member hashes](evidence/mouse661-source15-native-failure.json): native artifact15936566731,23,919,309B/SHA256 `6cc08bb7d94a6fd86f65ad64756b18224ba11405aadb1b706468f2b68cc01aec`; все343 файла/CRC проверены. `failedStages=[page-boundaries,update-button]`, диагностика полная. Строгая проверка glass теперь прошла с topY16/protectedTop128 в обеих темах; layout4/4, поиск на fixture, Пульт и Флэш прошли. Это не приёмка whole run.

Boundary test остановился на первом portrait-light-short до проверки геометрии: cases пусты, lastDom=null, geometry.unavailable=true. Исходное исключение geometry и failure PNG/XML не сохранены. Причина в продукте не установлена; поздний final-window относится уже к updater. Source16 добавляет только диагностику отказа до восстановления профиля, сохраняя критерии,30s и единственное открытие URL.

Updater реально установил fixture661→662 через Android UI: точные APK bytes, смена процесса и прежний UID подтверждены; профиль, окна, закладки, тема, язык, welcome и sentinel сохранены. После нажатия Menu новое чтение hierarchy16 вернуло null root. Поздний final-window содержит owned Settings `[42,1470,1038,1596]`; PNG просмотрен. Для этого одного перехода после установки включены существующие ограниченные свежие чтения внутри прежних60s, без повторного Menu/Install.19/19 host tests прошли. Подписанный production660→661 этим fixture не заменяется.

Source16 объединяет диагностические изменения с поздним указанием внешнего радиуса40; требуется полный новый source/native, затем production-подпись, проверка обновления и публикация.


### Source16: внешний радиус40 и updater подтверждены; первый URL не отправлен

Source `cf4b218b997af5ac28ae3d3bba84037e0b8314f5`, tree `b81102e319e11c692b1fc6252e4740f5542f8290`; [run47530302090/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47530302090). Build145705744503 SUCCESS, native145707781391 FAILURE только по page-boundaries. [Привязанные факты](evidence/mouse661-source16-native-failure.json): native artifact15937948860,25,293,293B/SHA256 `b62575ab88ca28a226e381b0d38fc341f71f7478546fabfbdca5d795f480f1b4`, все350 файлов/CRC проверены. Native job занял23m34s; общий timeout не причина.

Радиус40 внешней капсулы входит в production unsigned APK272,864,522B/SHA256 `cf4e5702b1c52e4478471f23a298956cae841fe7a73973d259ca30fa104af3a6`. Светлый/тёмный owner-grid PNG просмотрены; layout4/4 и glass прошли. Это визуальная сверка реальных PNG и исходного радиуса, не отдельное автоматическое пиксельное измерение40.

Updater теперь полностью PASSED: реальные Check/Download/Settings permission/Install/system confirmation, точная замена661→662, UID и семь проверок сохранения данных, повторное открытие Settings с6.0.62. Это успешный debug fixture; подписанный production660→661 ещё требуется.

Новая boundary-диагностика зафиксировала правильные Activity/profile/controller и точный URL в focused editor, но currentURL остаётся mouse://start, overview=true, сессии/browser нет, ошибок загрузки нет. Клавиатура открыта (imeBottom901); bar.bottom1499=2400−901, Open bounds `[775,1352,901,1478]`. XML/PNG просмотрены. Неудачная точка нажатия не записана; гонка с перемещением панели/кешем accessibility — обоснованный механизм, а не измеренная координата.

Source17 синхронизирует подготовку единственного Go tap: общий15s budget, точный focused URL, фактический IME, панель над клавиатурой и два одинаковых свежих измерения. Нажатие одно, direct controller navigation и повторная отправка не используются. Прежняя проверка viewport30s и все12 boundary cases сохраняются; нужен новый полный run, затем подписанная подготовка/публикация.
