# Mouse 6.0.61 — Android, Дом по Figma и безопасные края

## Текущий статус

**Android6.0.61/code661 опубликован06.12.2026 как public prerelease. Source17, подписанный Prepare3, Publication1 и original final review приняты.** Продуктовый source `d63693a888a6fbbf08028ba05af4a2cd4cda4cfb`, [run47533931518/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47533931518) — whole-run SUCCESS. Локальные reviews source18/R2 и source19/R3 проверяют тот же source, run, attempt и архивы; нового CI приложения за этими именами нет.

Prepare1/run47538099114 и Prepare2/run47541244515 завершились FAILURE и сохранены ниже. Prepare3 — publisher `7fcf1c7640c6f91e85d3bd22f5fb8bbeec083da2`, [run47545701373/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/47545701373), sourcePrefix `source19` — **whole-run SUCCESS, original review PASS**. Signed job завершён06.12.2026 в00:31:51 KRAT (05.12.2026 17:31:51 UTC). Publisher `ff5f30195d96ef5d008f54cc8d6de92d7786f109`, [run47548895310/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/47548895310) завершён **whole-run SUCCESS,3/3 jobs**. Public release470525081 опубликован06.12.2026 в00:43:08 KRAT, `prerelease=true`. Независимый original final review подтвердил public bytes/feed/site **PASS**; принят05.12.2026 в17:51:53.366081 UTC (06.12.2026 00:51:53.366081 KRAT). Последовательность фактов и ограничения приведены в разделах «Принятый Source17 и локальные reviews», «Подписанная подготовка» и «Публикация» в конце документа.

## Поручение и исходники

05.12.2026 KRAT владелец попросил продолжить **только Android** после проверки опубликованного6.0.60. Входные материалы: `Mouse.fig`, скриншот сломанного Флэша `image(20261205-040850).webp`, большой макет/границы `image(20261205-044211).webp`. Сайт АвтоЦена на скриншоте — пример страницы; его код, доступы, runtime и публикация не относятся к задаче.

Продуктовая база: `jeep-jim/OSMINOG`, source `9641b69d560d044e3833b3259818e9432f78d31a`, tree `0abe0279e48b0051ea3b5454fcdd07ce617ed28f`. Новая ветка `mouse/android61-figma-home`; Android6.0.61/code661; isolated debug updater662/6.0.62. Свежий documentation main при начале работы: `31487f951b06783ae70ced36b88c31e5cb72b02c`, потомок завершённого60 документационного SHA4ecfc38. Исторические опубликованные bytes Mac/Android6.0.60 сохраняются; текущий Android6.0.61 указан в итоговом разделе.

Figma URL прочитан с приложенного изображения и подтверждён авторизованным read-only доступом: [Mouse, node1045:12](https://www.figma.com/design/DcVFeyqbf7HTDyMbS4PyPT/margeleT?node-id=1045-12). SHA256 загруженного `.fig`: `05787a859842ca75c73c9763c8f43e96bec7f5e5da71b9211b220d7616551914`; ZIP CRC проверены. Доступ к слоям теперь есть, прежнее ограничение задачи60 не переносится на61. Онлайн-документ не редактировался.

## Изменения

- **Флэш.** Android `mobile.css`: sticky переключатель режимов заменён обычным потоком; строка Mouse ID переносится целиком при нехватке места. У завершённой передачи текст/размер/папка занимают полную строку, действия следующую. Shared desktop CSS/JS, encrypted signaling, consent/grants, integrity/resume и Downloads не меняются.
- **Дом.** Оригинальный Figma vector833:1153 экспортирован в SVG и PNG3x, без перерисовки, перекрашивания или изменения пропорций90:65. «Дом» всегда над иконкой; «Пульт» и «Свет» под своими иконками. Все10 исходных статических иконок размещены локально, [точная provenance](../../desktop/home-android/design/figma-assets.json). Inter из официального Google Fonts упакован локально с OFL; чтение сети для шрифта не требуется.
- **Комнаты.** Только выбранная плашка показывает «Комната N», остальные — номера. Полные собственные имена остаются в управлении комнатами и accessibility; metadata не переписывается. Существующие IDs и custom names не переписываются. Стрелки переключают существующие комнаты, в том числе восстановленные сверх текущего лимита создания5; выбранная подпись прокручивается в видимость.
- **Окна.** Максимум12 страниц в сетке3×4. Пока страниц меньше12, первый свободный слот — «Окно»; при12 страницах все12 плиток заняты страницами. Создание также доступно из поиска/меню. Существующие страницы сверх12 не закрываются: нижняя стрелка открывает полупрозрачный список строк с favicon и названием. Источник — текущая комната/режим; приватные и обычные окна не смешиваются. Заголовок и favicon размещены над живым превью, настройки — справа от поиска.
- **Края страницы.** Внешний Gecko host сохраняет полный/IME-resized размер для проверенного recovery21. Внутренняя Surface физически совпадает с clear document viewport: от реальных status/cutout/side insets до начала32dp fade над адресной строкой. Dynamic toolbar отключён: постоянная панель не должна увеличивать scroll range. Настоящая последняя строка страницы продолжается в защищённую область и размывается прежним progressive blur. Первый/последний DOM controls, поворот и IME приняты полным Source17; точные12 native cases и provenance приведены ниже. В полноэкранном режиме browser insets отключены.
- **Blur.** Ограниченные PixelCopy полосы самой Gecko Surface, три степени настоящего blur, без перехвата ввода. Верхняя полоска заканчивается у начала документа; нижняя начинается перед адресной панелью. Лимиты384×192 +384×96, один запрос одновременно, ≤5 циклов/с; samples для contrast≤1/с. Profile/document/window/lifecycle/private/FLAG_SECURE guards сохранены. Никаких захвата полного экрана, записи на диск или отправки этих transient изображений.

- **Финальная шапка Mouse3 и углы.** Из доступного Mouse3(1).fig перенесены дополнительные отступы и материал общей капсулы/пяти комнат. [Экспорт](evidence/mouse661-figma-header-v3-extraction.json) и [позднее уточнение владельца](evidence/mouse661-room-capsule-radius40.json) разделены: внешняя капсула976×120 использует r40, внутренние комнаты r30. Масштаб `W/1080`; clip и материал получают одинаковый внешний радиус. White10%, blur/преломление/блик используют только собственный статический фон Home; эквивалентность Figma GLASS shader не заявляется. Исходный FIG с r60 не переписан.
- **Поиск и Пульт.** Все12 оригинальных search icons и11 адаптеров подсказок вошли в принятый Source17. Yahoo! JAPAN — самостоятельный ручной поиск без удалённых подсказок и подмены другим провайдером. Native fixture проверяет UI/IME/race/dispatch; это не гарантия текущей доступности каждого внешнего сервиса. Текст телефонного Пульта и соответствующие native contrast checks проверены в обеих темах; TV APK этим поручением не выпускается.

## Приёмка

Новый workflow: [mouse-android-home61.yml](../../.github/workflows/mouse-android-home61.yml). Существующий public package `black.mouse.home`, updater route и signer сохраняются.

1. Chrome renderer gate сначала воспроизводит **обе ошибки** на точном CSS60 Git blob `d4731f3ab00c27263dcd57d0d3265cb3921f09f2`, затем проверяет8 комбинаций ширины/увеличения текста/темы на исправлении. Skip при отсутствии браузера запрещён; raw JSON/log сохраняются.
2. Обычная Android compilation/lint/JVM и retained Flash/vault/search/TV guards. Новая геометрия требует4 HomeLayoutNativeTest, включая оригинальную норку, подписи, arrow round-trip,12 плиток и3 overflow rows с настоящим выбором окна. Existing360dp/fontScale1.3 и IME проверки сохраняются.
3. HomeGlassNativeTest сохраняет password/mode-clear/security/HTTPS favicon/search assertions. Новая schema61 отдельно измеряет native Surface, live DOM viewport и actual screenshot pixels до/внутри progressive blur. Независимый Python reader отказывает при неверных bounds, чёрной нижней области, solid/tinted substitute и непроверяемых метриках.
4. HomePageBoundaryNativeTest:12 реальных native случаев portrait/landscape × light/dark × short/long/fixed. Первые/последние/закреплённые DOM controls нажимаются через native accessibility; свои HTTP fixtures докладывают реальные click counters, viewport и scroll. Два portrait-long случая повторяют IME/open/close, сохранение session и действующее последнее нажатие.
5. Перед релизом: подписанный candidate661, actual production660→661 сохранение профиля, строгий source/byte/signer seal. Затем те же bytes в новом release, только Android feed и собственный сайт; Mac60/Windows/Linux/TV leaves сохраняются.

## История реализации и отказов Source1–16

Все ожидания «нужен новый run», «ещё не принято», «доступ ожидается» и технические кандидаты в этом разделе отражают состояние **соответствующего исторического этапа**. Они сохранены вместе с исходными failures, метриками, ограничениями и evidence. Текущий принятый source — Source17 в отдельном разделе ниже; он не превращает прежние FAILURE в SUCCESS. Повторно полученные Mouse2(1)/Mouse3(1) не означают, что первоначальные недоступные вложения были прочитаны.

### Проверено до первого CI

- Оригинальные10 PNG/SVG совпали с экспортом Figma по полным SHA256; исходная норка просмотрена. Значения light gradient перенесены из исходных stop floats.
- 25 focused JVM cases: recovery21(12), insets5, blur3, progressive5 — PASS; recovery21 state machine сохранена.
- Package6 + updater17 Python cases — PASS; обе новые61 реализации прошли независимый diff review; старые60 scripts неизменны.
- Flash bundle provenance и4 retained bridge cases — PASS. Локального настоящего Chromium и Android SDK/Compose runtime нет; эти проверки ожидают CI.
- Независимый review обнаружил ранний recycle временного MotionEvent до Gecko delayed replay. Исправлено владение копией; source-level review повторно прошёл. Изменение не объявлено проверенным на устройстве до CI.

**Исторический статус перед первым CI:** исходники были в работе; новый APK не был опубликован, фактические run IDs и результаты ещё ожидались. Последующие source/native/publisher результаты записаны в этой хронологии и текущих разделах ниже. Физические телефоны владельца в этой среде недоступны; их приёмка остаётся отдельной.

### Дополнения владельца во время работы

Скриншоты `image(20261205-052630).webp` и `image(20261205-052636).webp`: требуются оригинальные иконки каждого из12 поисковиков, подсказки выбранного поисковика над строкой ввода и клавиатурой. Скриншот `image(20261205-053546).webp`: обычный текст телефонного Пульта остаётся чёрным в тёмной теме; нужен корректный контраст в обеих темах. Это входит в тот же Android61, исходники остальных платформ не меняются.

Первый промежуточный source: `3b035f6aba4cbf7841a67adf684e7857e3c30062`, tree `972b28e90395068abf374b6ca76c741512367433`; [run47484262011](https://github.com/jeep-jim/OSMINOG/actions/runs/47484262011). Real Chromium Flash gate прошёл: исходные60 дефекты воспроизведены, новая вёрстка прошла8 сценариев. Compilation/native ещё выполняются; дополнения поиска/Пульта появятся в следующем source checkpoint до принятия/публикации.

### Source1: фактический отказ native glass

Build/lint/unit и package binding прошли. Native run47484262011/1, job145565363814: welcome3 + avatars2 PASS, glass остановился на реальных edge pixels. Artifact15917848573, ZIP5,762,595B/SHA256 `6bd534ed51f050f0bd8da9ec9b5ca2323bdd2cd1638bcc2f73c27f6e966b565f`, CRC/full SHA проверены. Исходная Surface была смещена на128px, но сохранила высоту2400px; document bottom2150px вместо address top2106−fade84=2022px. В capture под документом видна белая полоса. Геометрия/семплирование исправляются; этот source не принят и не публикуется. Оба реальных Home screenshots просмотрены: исходная норка/подписи/плитки перенесены, поле `My Home` в strip заменяется только в представлении на «Комната1» согласно прямому макету; собственное имя и metadata сохраняются.

### Историческая подготовка Source2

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

### Новый макет шапки — историческое ожидание доступа перед Source9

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

### Восстановление после обрыва чата — историческое ожидание Mouse3 перед Source12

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

В обеих темах записано topY7: producer использует statusBars.height63/8. Измеренная геометрия документа и неизменённый reader используют protected top128 с display cutout, поэтому требуют строку16. System dump подтверждает оба размера. Диагностическое чтение исходных PNG на y16 даёт top roughness0.2135416667(light)/0.2161458333(dark), при clear7.4375; fixture palette сохранена. Это не исправление исходного evidence и не приёмка failed run. В Source14 обрезание часов/системных значков было видно уже на штатном Android Launcher до установки Home: `boot-before-app.png`, SHA256 `5c032504ed309ab69e6412993596dc6d0b8305be3ea4c79b930987f3bd7506f1`. Оба `boot-window-0.xml`/`boot-window-1.xml` подтверждают `com.android.launcher3` и имеют SHA256 `9b925e795915b241fd407b28b0f91b6456b7401150244bd355806bc8ecf46353`; `boot-display-windows.txt`, SHA256 `7cac7633747980bb2af30b87d2632f1d99eba47c58792e3e58ea66b8d06fd854`, уже содержит statusBars `[0,0][1080,63]` и displayCutout `[0,0][1080,128]`. Эти кадры фиксируют состояние среды до приложения; системная причина не установлена. В просмотренных `home61-owner-grid-light.png` Source15 (SHA256 `78daaefd7c746d57bdf2c3266f01955c920710557fa524b04828bd226a2403fa`) и Source16 (SHA256 `1f7ba22c4fe4b51c9502cb7a5fbb5ad1b5531a19b2a2dfe9b728ecccdc74eebe`) часы полные. Это не обобщение на весь run: ранний Source16 `home61-page-light.png`, SHA256 `a2668b3d4bac671b9f8c525de22b45ec70a765c4876a7a99dc6cf18d69a4191b`, всё ещё показывает обрезание. Исправление SystemUI или продукта по этому различию не заявляется; Source14/15/16 сохраняют исходные FAILURE.

Источник Source14 — artifact15935206044/run47524191330; owner Source15 — artifact15936566731/run47525573241; owner/page Source16 — artifact15937948860/run47530302090. Все указанные PNG реально просмотрены. Baseline members привязаны к исходным member maps; отсутствие обрезания относится только к названным кадрам. Четыре конкретных page/owner PNG принятого Source17 просмотрены отдельно; их наблюдения и SHA приведены ниже. Это не устанавливает системную причину прежнего обрезания.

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

Source17 синхронизирует подготовку единственного Go tap: общий15s budget, точный focused URL, фактический IME, панель над клавиатурой и два одинаковых свежих измерения. Нажатие одно, direct controller navigation и повторная отправка не используются. Прежняя проверка viewport30s и все12 boundary cases сохраняются. На этом историческом этапе требовался новый полный run; его фактический итог записан в Source17 ниже. Подписанная подготовка/публикация рассматриваются отдельно.

## Принятый Source17 и локальные reviews

Продуктовый source `d63693a888a6fbbf08028ba05af4a2cd4cda4cfb`, tree `3ca2dc5d607cefa5342bc7b3b875eef8f9b65b8e`, ветка `mouse/android61-figma-home`; [run47533931518/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47533931518) — **whole-run SUCCESS**. Build job145717042380 и native job145718532919 завершились SUCCESS. Native завершён05.12.2026 в22:41:55 KRAT (15:41:55 UTC). Приняты12 page-boundary cases,4 layout tests и8 Flash renderer cases; также пройдены обязательные native группы source run. Debug updater661→662 остаётся отдельным fixture и не заменяет подписанное production660→661 обновление.

Native artifact15939782151:26578078B/SHA256 `5cad2a7e0a124eb5809b1fe1f4e7d6bab24d98e7591854a33572941f0da2c6e5`,373 members. Принятие связывает целый actual run/attempt, build/native artifacts и полный архив; визуальные наблюдения ниже не подменяют этот review.

| Локальный review | Bytes | SHA256 | Область |
|---|---:|---|---|
| `source17-complete-review.json` | 157456 | `b9a97e4f0152080874987b0a6aa7d517b13b756f8be5f093524a3be0da1437a4` | Первый принятый review Source17, восстановленный frozen scaffold R1. |
| `source18-complete-review.json` | 157440 | `ed22aaddef269fce194df7ec09adce31705d9c6d609a8bd3212ec45826d6a69e` | Повторный review тех же source/run/attempt/архивов под R2. |
| `source19-complete-review.json` | 157440 | `ebf239276bdc518364cf8e07e64d3496bfa08f15cb593f88ba9efbff5935b261` | Текущий принятый review тех же source/run/attempt/архивов под R3. |

Source18 и Source19 — локальные review prefixes, **не новые CI приложения**. Текущий source19 привязан к `release61-frozen-r3-manifest.json`,8645B/SHA256 `45a29031614ab2698ea2bc0edb8f436b74602c52fc118c149dcc0b200f7d997e`. Точные bindings manifests/reviews и принятая publication acceptance приведены в [итоговом evidence](evidence/mouse661-final-publication.json).

### Scoped визуальная проверка Source17

Из native artifact15939782151 реально просмотрены следующие PNG из `screens/home54-evidence/`, каждый1080×2400. Полные bytes/SHA сверены с member map. Наблюдения относятся только к этим кадрам AVD.

| Файл | Bytes | SHA256 | Наблюдение |
|---|---:|---|---|
| `home61-owner-grid-light.png` | 184407 | `71394463466e7bbdc3f29df44a38c46cf7b907d77c0e787cf1e78d85745d49e8` | Часы 3:18 и системные значки полные; подпись «Комната 1», пять кнопок комнат, 12 окон и нижняя панель видны целиком; пересечения соседних рамок не наблюдаются. |
| `home61-owner-grid-dark.png` | 193588 | `2930245c78eda2f81ebb7bcf1c856028ae7866e9d0e8a2580b6399684cf2c497` | Часы 3:18 и системные значки полные; подпись выбранной комнаты, 12 окон, наружная капсула и нижние элементы видны целиком. |
| `home61-page-light.png` | 175714 | `98685ded54a90c9b45bf947270b5db06e4370382366e39d758511e6301d318d2` | Часы 3:12 и системные значки полные; заголовок fixture, адресная панель и три системные кнопки навигации не обрезаны. |
| `home61-page-dark.png` | 174938 | `f78912df74432a0df55772eb699fa05e84b1d20e6f25afea0bdfebfa01592a3b` | Часы 3:12 и системные значки полные; адресная панель, её кнопки и системная навигация видны целиком. |

Видимый контур внешней капсулы согласован с реализацией r40; самостоятельное численное измерение радиуса по PNG не заявляется. Системная причина прежнего clipping не установлена. Эти четыре кадра не подтверждают все кадры run, физический телефон, физический Hisense/TV или signed preparation.

## Подписанная подготовка

### Prepare1 — FAILURE; отдельный frozen R2

Prepare1 publisher `6392e20ff98e3e4d36c97f053e1aaabad5a4d318`, [run47538099114/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/47538099114) — **whole-run FAILURE**. Исходный `verify_baseline_avatar_transition` отклонил `budgetSeconds=60.000000000000114` при неизменном условии `0 < budgetSeconds <= 60`; остальные части этого численного предиката истинны. `homeVisibleSeconds=10.992616098999974` (около10.9926с), то есть зафиксированный переход в Home укладывался в номинальные60с. Execution receipts сообщают о выполненном signed smoke и live upgrade методом `adb install -r` на изолированном AVD; это не заменяет отказ whole-run review и не означает принятую подготовку. Исходные evidence не изменены, публикации нет.

Точное failure evidence: [Prepare1 failure evidence](evidence/prepare1-deadline-failure-evidence.json), 3979B/SHA256 `f06f439345429d98c065b588f2a0a7cf38c52b653bb93d20ca946917a1720995`. Signed artifact15941256832:309132444B/SHA256 `e378a4666d5a32673146a990ed5837589736d37474fbe8d70711880837c4ad3b`,681 members.

Frozen R2: commit `c66ac42b58c110da1c70cf5682e6fd6afdec34b2`, tree `df860175d9d383b24853158942fd1255999d7e19`; `release61-frozen-r2-manifest.json`,8810B/SHA256 `73389abdea4a26c99ed2120579c50af3def6668032d883afc35a1448cc4bf9ac`. Только запись producer изменена на `min(60.0, end - started)`; все acceptance functions/live deadlines неизменны. Пять focused regression tests PASS. В workflow добавлен один push.path для producer; topology/gates сохранены. Это отдельная revision scaffold, а не переоценка отказных bytes Prepare1.

### Prepare2 — FAILURE; отдельный frozen R3

Prepare2 publisher `1c762c1e5312dca9debcc76d7cf4791f4e8d7f11`, [run47541244515/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/47541244515) — **whole-run FAILURE**. Preflight job145739768914 — SUCCESS; signed job145740005242 завершился FAILURE на production-upgrade шаге. Отдельный signed smoke receipt содержит `passed=true`; это не принятие whole run. Отказ `ValueError: Actual browser did not report preserved origin state: a` произошёл при начальном seed-a baseline660, до установки кандидата661 в upgrade-сценарии. Seal не выполнен.

До единственного Go свежий XML уже содержит только41 из ожидаемых57 ASCII-символов URL; после Go адрес тот же. Это точный префикс с отсутствующими последними16 символами. `failure-window.png` и XML показывают страницу «No fixture resource», а не прежний Home; IME на кадре закрыта. HTTP404 выведен из точного тела ответа неизменного fixture handler, а не из записанных response headers. `http.json` содержит `events=[]`; соответствующая unmatched-path ветка handler не пишет событие, поэтому пустой журнал не означает отсутствия запроса. Ответственный за потерю символов компонент не установлен. R2 budget record уже равен60.0; Home зафиксирован через13.280827816999818с. Старый численный отказ не повторился, но сохранение данных660→661 не принято.

Точное failure evidence: [Prepare2 failure evidence](evidence/prepare2-truncated-address-failure-evidence.json),6234B/SHA256 `014f6f0e7bac55661bc07fb37a4fca525b0f684eb924f87dfcc565d04567c97e`. Signed artifact15942531387:306590652B/SHA256 `be4be05534ccdc61508e227f7dda44a7424d3bc6b65b81adfb7a7b88b13a7bb9`,590 members; полный ZIP/member CRC проверен. Исходные JSON/XML/PNG и отказ не изменены.

Frozen R3: commit `e40145eff2e071db459daa37015f160b8b936de7`, tree `592c20bd21e1bda255e346955696a90f227ab948`; `release61-frozen-r3-manifest.json`,8645B/SHA256 `45a29031614ab2698ea2bc0edb8f436b74602c52fc118c149dcc0b200f7d997e`. Изменены только `tools/mouse661-android-upgrade.py` и существующий `tools/test_mouse661_android_contract.py`; набор scaffold остаётся28 файлов. Во frozen snapshot оба pins disabled; запуск Prepare3 — отдельная активация. R2 и его исходные evidence сохранены.

Новый producer `submit_fixture_url` проверяет уникальный принадлежащий приложению enabled/focused EditText перед Ctrl+A и вводом. Он отправляет заранее разбитый URL по4 ASCII-символа, каждую часть ровно один раз; следующая часть разрешена только после свежего exact accumulated-prefix readback. Перед единственным Go обязательны точный полный URL, owned/enabled/clickable Go внутри текущей адресной панели и две одинаковые свежие геометрии. Весь ввод и Go ограничены одним абсолютным бюджетом не более60с внутри прежних18мин. При mismatch/timeout ввод прекращается; повторов частей или Go нет. Сохраняются небольшие actual action ledger/XML. Для57 символов прямой успешный путь содержит15 частей и20 свежих чтений, без дополнительных успешных polling/captures.

Caller `open_url` заменяет только прежний ввод/Go на helper, затем вызывает прежний `check_page`. Reader functions, BrowserFixture, check_page60, HTTP/cookies/localStorage/preservation criteria и прежние deadlines неизменны; workflow не менялся относительноR2. Семь focused regression cases `FixtureUrlInput` — **7/7 PASS** (0.411с): exact chunks; truncated/mismatching prefix; foreign/focus ambiguity; deadline/one-Go refusal, включая фактическую форму41/57 (ожидается44 после11 частей, наблюдается41 — следующие части и Go запрещены). Полный набор и signed preparation этим локальным результатом не заменяются. На этапе freeze R3 Prepare3 ещё ожидал whole-run review; последующее фактическое принятие записано ниже.

### Prepare3 — whole-run SUCCESS, original review PASS

Publisher `7fcf1c7640c6f91e85d3bd22f5fb8bbeec083da2`, tree `b0ffc56ba1607888b1a90f34c2d25a261fa17bf1`; [run47545701373/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/47545701373), sourcePrefix `source19`, frozen R3. Оба actual jobs завершились SUCCESS: preflight145753718649 и signed145753928042. Signed job завершён05.12.2026 в17:31:51 UTC, то есть06.12.2026 в00:31:51 Asia/Krasnoyarsk. Это время завершения подготовки, не дата публикации.

Исходный строгий `prepare3-complete-review.json`:490640B/SHA256 `799b805f28c16c43645c650994659a48dc155f99ccf45e756fe10a96ca413b6a`, `wholePreparationPassed=true`. Review связал полный raw API run/jobs/artifacts, повторно выполнил исходные source/preparation provenance и signed acceptance readers, проверил signature/alignment/manifest/payload и sealed receipt. Исходные входы остались неизменными; исключённый unsigned member восстанавливался только в частной копии. Source19 review и R3 manifest не менялись.

Signed artifact15943953956 `mouse-home61-signed-preflight-1`:309283620B/SHA256 `bb8e6dd4a3d2ccbadc0eb7461ce687e881e404ea640a89c10ca6741c888d6a95`,760 файлов. Проверены полный ZIP/CRC, точные members и извлечённые bytes. Reviewed final pin:208176B/SHA256 `f9f407a412cf0e4bff752c8b76c17f7242faacb509511d92b38021f36306bc48`.

| Принятые подготовленные bytes | Значение |
|---|---|
| APK | `Mouse-Home-6.0.61-Android.apk`,272877814B |
| APK SHA256 | `96095953b6eae27f8b55b9de13e69b1cdf8c9413b05806ff075e930b31f7cd22` |
| Signer SHA256 | `d0f552cda0525bb67de53c8dabd5452f3ad84afe5f0bc2746d506f310f4497bf` |
| Исходный unsigned APK SHA256 | `cf4e5702b1c52e4478471f23a298956cae841fe7a73973d259ca30fa104af3a6` |
| Payload после подписи | Не изменён; принят исходным reader. |
| Fresh signed smoke | PASS; реально установлен signed APK, Home/явный welcome/avatar/process restart проверены. |
| Production660→661 | PASS; actual `adb install -r` точного signed APK на изолированном API36 AVD. Это не in-app updater. |
| Preservation | Приняты прежний UID/package/signer, два window IDs/URL, cookies, localStorage, bookmark, theme/language и завершённые welcome/avatar introduction; после границы проверка read-only. |

Signed smoke receipt `signed/receipt.json`:1290B/SHA256 `bb3e3cedcf7a46b9a02bc8cd13b69874e533cf540cd8f52d52a236460b759e4b`; production upgrade receipt `signed/upgrade60/receipt.json`:1978B/SHA256 `d75fe26842ad13926150e1fe520f14877e8c7eabddf523a8ac45c7560990a5ac`. Их flags приняты через исходный whole-run review, а не отдельно вместо него. Неизменный preparation review содержит `published=false`, `feedAdvanced=false`, `physicalPhoneVerified=false`, `physicalTvVerified=false`, `fullAcceptance=false`. Первые два flags фиксируют завершённую фазу подготовки до публикации; они не описывают последующий public release. Физическая/full acceptance по-прежнему не заявляется.

#### Реальные R3 input ledgers

Оба57-символьных URL baseline660 введены по15 заранее определённых частей (14×4 и1×1 символ) и проверены по20 свежим XML-наблюдениям на URL. Каждый из15 actual prefixes точен, editor owned/enabled/focused; до единственного Go полная строка подтверждена двумя свежими одинаковыми геометриями. По одному focus, Ctrl+A и Go, без повторного ввода частей. A завершён за48.252820532999976с, B за50.99484561300005с при неизменном budget60.0. Это фактические timings данного AVD, не обещание времени на телефоне.

`seed-input-a.json`:17365B/SHA256 `22234cb2a86902eff33cdc9b0bce7c61569cf28c3690732d9270a4cce348fade`; `seed-input-b.json`:17365B/SHA256 `7044d015b669da673cd9e070daf77b00f39fa3b033859ffd5d03e2cd9baf2877`, оба под `signed/upgrade60/`. Независимый read-only observation review сверил все40 raw XML/SHA, actual text/focus/ownership и финальную геометрию Go. Этот наблюдательный разбор не заменяет original acceptance review.

#### Scoped визуальная проверка подписанного Prepare3

[Наблюдательный отчёт](evidence/prepare3-signed-visual-review.json):10489B/SHA256 `a763ef6d39eb8250745087a9438722e2e63723b269997ec299e9df2fb82f8d6e`. Каждый из семи исходных PNG открыт отдельно; bytes/SHA сверены с map artifact15943953956. Все кадры1080×2400. Ниже — только наблюдения этих AVD кадров.

| Member | Bytes | SHA256 | Наблюдение |
|---|---:|---|---|
| `signed/01-signed-home.png` | 135581 | `72d15353621ceab377a2a42473fb4e50db9b5aefff35b289cf7af9fc2ac354c7` | Светлый Home overview: персонаж, полная подпись Room 1, кнопки комнат2–5,12 пустых слотов (первый Window), капсула и нижний поиск видны целиком. Часы, системные значки и навигация не обрезаны. |
| `signed/04-signed-restart.png` | 136132 | `7a711fe049008b8604b3a4352599b0558361b3bacbfd8a853f2fe3ad6b4e1797` | Светлый Home overview после перезапуска показывает того же видимого персонажа, Room 1 и пустую сетку. Часы, системные значки, капсула, поиск и навигация видны целиком. |
| `signed/upgrade60/old-windows.png` | 351903 | `fe756fc2ecf43e4f332799024308ce147f0dfd905d3eeb1f02aae3f065adafe0` | Тёмный список Windows содержит две карточки Upgrade55-A-03ce51db и Upgrade55-B-03ce51db; в обоих превью Seeded … OK, выделена B. Заголовки карточек сокращены многоточием. Часы, системные значки и навигация полные. |
| `signed/upgrade60/new-windows.png` | 317092 | `07a9c645e4f3e6251e7edcfb515fa14002d6d432bb6171adf21afa43f20b072f` | Тёмный список Windows содержит карточки A и B; выделена B, её превью показывает Restored Upgrade55-B-03ce51db OK. У A в этом кадре globe+127.0.0.1 вместо превью страницы; восстановленная страница A этим PNG не подтверждается. Заголовки карточек сокращены многоточием. Часы, системные значки и навигация полные. |
| `signed/upgrade60/old-appearance.png` | 347238 | `b2266433975eb1e67329c31f0a9793b5c2dbd3c70148fc236a18baa42fc681ea` | Settings показывает выбранные Dark и English, поиск Google и включённый Block ads and trackers. Эти видимые элементы, часы, системные значки и навигация не обрезаны. |
| `signed/upgrade60/new-appearance.png` | 448112 | `d0417d24d6306933fd4352cf82a3aa3dcdf258dde927589ab0239ad87a88c42e` | Settings показывает те же выбранные Dark и English, поиск Google и включённый Block ads and trackers. Эти видимые элементы, часы, системные значки и навигация не обрезаны. |
| `signed/upgrade60/new-restored-home.png` | 105313 | `e965bcba24fb739b8b76b0f60bd5d22919ecf6ef51475535bcfedc9e108c601c` | Несмотря на имя файла, это браузерная fixture B, а не Home overview. Видны Upgrade55-B-03ce51db и Restored Upgrade55-B-03ce51db OK; адресное поле показывает хвост URL. Часы, системные значки, нижние контролы и системная навигация полные. |

`new-restored-home.png` показывает **восстановленную браузерную fixture B**, а не Home overview. В `new-windows.png` восстановленная B видна, но A представлена globe/127.0.0.1 placeholder; этот кадр не доказывает восстановление страницы A. Полная data-preservation acceptance основана на исходных raw readers, а не на этом превью. Внешний контур согласован с реализацией r40; отдельное численное измерение радиуса по PNG не заявляется, исходный FIG r60 и поздний override различаются.

Часы/системные значки/навигация полные на семи перечисленных кадрах. Наблюдения не распространяются на все кадры run или физические телефоны/TV. Четыре scoped PNG отказного Prepare1 и диагностический Prepare2 failure-window остаются историческими наблюдениями, не заменяют результаты Prepare3 и не меняют прежние FAILURE.

## Публикация — принята06.12.2026 KRAT

Publisher `ff5f30195d96ef5d008f54cc8d6de92d7786f109`, tree `05b4fa92af468c28b557843ee7cde2b1bf751052`; [run47548895310/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/47548895310) — **whole-run SUCCESS**. Source19/Prepare3 bindings неизменны. Preflight145763783416, publisher145764054569 и website145765708201 завершились SUCCESS; последний website job завершён05.12.2026 в17:45:17 UTC, то есть06.12.2026 в00:45:17 KRAT.

Public [release470525081](https://github.com/jeep-jim/OSMINOG-Releases/releases/tag/mouse-home-android-v6.0.61), tag `mouse-home-android-v6.0.61`: `draft=false`, **`prerelease=true`**, target `ff5f30195d96ef5d008f54cc8d6de92d7786f109`. API `published_at=2026-12-05T17:43:08Z` преобразован в **06.12.2026 00:43:08 Asia/Krasnoyarsk**. Это дата public release, а не подготовки или окончания website job.

| Public asset | Asset ID | Bytes | SHA256 |
|---|---:|---:|---|
| [Mouse-Home-6.0.61-Android.apk](https://github.com/jeep-jim/OSMINOG-Releases/releases/download/mouse-home-android-v6.0.61/Mouse-Home-6.0.61-Android.apk) | 837613175 | 272877814 | `96095953b6eae27f8b55b9de13e69b1cdf8c9413b05806ff075e930b31f7cd22` |
| [mouse-home61-evidence.zip](https://github.com/jeep-jim/OSMINOG-Releases/releases/download/mouse-home-android-v6.0.61/mouse-home61-evidence.zip) | 837613715 | 37703154 | `6ec6814a33a9caff0c302c7b63668ba1cd2505bf6a117be69521ec12d60a81b8` |
| [SHA256SUMS.txt](https://github.com/jeep-jim/OSMINOG-Releases/releases/download/mouse-home-android-v6.0.61/SHA256SUMS.txt) | 837613628 | 272 | `e3d80571b26ae255ff1bdf9773753eff25b53736a1ec31fc9f782d530b15d60c` |
| [verification.json](https://github.com/jeep-jim/OSMINOG-Releases/releases/download/mouse-home-android-v6.0.61/verification.json) | 837613846 | 207684 | `c6582078aedc5cd719c7bc96f8e1ed5ebf62c9afb805bcecf945f3518db0f2f0` |

Публичный APK имеет те же272877814B/SHA256 `96095953b6eae27f8b55b9de13e69b1cdf8c9413b05806ff075e930b31f7cd22`, что принятый Prepare3; immutable verification сохраняет signer `d0f552cda0525bb67de53c8dabd5452f3ad84afe5f0bc2746d506f310f4497bf`. Publisher receipt фиксирует anonymous full GET всех четырёх assets и Android feed commit `666b3dd43fb14687b51d0bc63e4d8e7501b39f71`, expected parent `ebcfb80f0705cb03d8c39f350c3cdde8ad923a22`, единственный изменённый leaf `channels/mouse/home-android.json`. Original final review повторно принял anonymous full GET всех четырёх assets, точную подпись/payload и совпадение с Prepare3. Полные Git trees подтвердили сохранение всех остальных leaves; свежий `main` совпал с публикационным feed commit `666b3dd43fb14687b51d0bc63e4d8e7501b39f71`.

Publisher artifact15945026935:320274171B/SHA256 `9d78f11cbac71712ff239817df68866508bc53181760f1a50b151c4637d8cf6f`,389 members. Website artifact15945555422:155697B/SHA256 `1259dda0b89375b8d14d1027a55a8019577ec1a9de5b49d2acf7f96ea9eda9b2`,21 members. Оба полных ZIP/member maps/CRC проверены. Publisher receipt4205B/SHA256 `d35b5037fb297246a8e2ae6130911f139753f1648e329a137ed382aec574e4f0`; website CI receipt21071B/SHA256 `780399ae03e9a444df3481044c2c3efcda50437065bf076cab31463242000229`.

Website CI receipt сообщает `passed=true`: полный APK GET с того же домена без redirect, HEAD/prefix/suffix Range, RU/EN cards/catalog и сохранение optional/desktop metadata. Его `finishedAt=2026-12-05T17:45:14.548488Z` предшествует завершению всего workflow. Независимая проверка сайта отдельно повторена после завершения всего run, как зафиксировано ниже.

**Original final review — PASS.** `publish1-complete-review.json`:16157B/SHA256 `a52542c4f8de98a0de2969d20fb755892e95b97e9e59d9ce27950dada75c910a`, `reviewedAt=2026-12-05T17:51:53.366081Z`. Приняты весь actual run/attempt и3 jobs, source/preparation provenance replay, неизменный sealed preparation/original receipt, актуальная signature/payload, actual signed660→661, четыре anonymous full public GET и public evidence bundle762 members. Подтверждены единственный Android feed leaf, сохранность всех остальных leaves и точное совпадение текущего `main` с feed commit на момент review. Исходные review inputs/checkpoints не изменялись.

Свежий website receipt после whole run:20135B/SHA256 `eb51fe48814bbf6c2a809a1c4690a0f4e4e92e3e93c6b03416a02b732024a666`, `startedAt=2026-12-05T17:50:08.025914Z`, `finishedAt=2026-12-05T17:51:50.063973Z`, `passed=true`, `stage=complete`. Start позже завершения workflow17:45:17 UTC. Выполнен один полный GET272877814B с SHA256 `96095953b6eae27f8b55b9de13e69b1cdf8c9413b05806ff075e930b31f7cd22`, HEAD и prefix/suffix Range; тот же домен, без redirect. RU/EN cards и catalog указывают6.0.61 и точный APK. Metadata Mac6.0.60/Windows6.0.56/Linux6.0.42/AndroidTV1.0.1 совпала до/после; installers этих платформ не запрашивались. Log20529B/SHA256 `163b9670bfdbe8856d9a4bec160d2dd87ebac4bae3adf3c1d7aeaf8e6afc7d4d`. Это HTTP/content acceptance, не новая визуальная или физическая проверка сайта/устройства.

Полные bindings и phase-specific результаты — в [итоговом evidence](evidence/mouse661-final-publication.json). `published=true`, `feedAdvanced=true`; **`physicalPhoneVerified=false`, `physicalTvVerified=false`, `fullAcceptance=false`**. Public release остаётся prerelease. Подготовка, CI, публикация и независимый final review приняты в своих областях; прежние Source1–16 и Prepare1/2 FAILURE сохранены.

## Границы принятого результата

В этой задаче изменяется только Android. Mac/Windows/Linux/iOS/TV APK не выпускались по поручению61; опубликованные базовые bytes60 и остальные каналы сохраняются. Поиск:12 оригинальных icons/11 adapters, Yahoo! JAPAN остаётся ручным поиском без подмены. Fixture/исторические API-ответы не гарантируют текущую доступность поисковых сервисов. Профили/комнаты/окна/consent/Flash/privacy и прежние signers/packages/update paths остаются предметом исходных строгих gates.

Source/native CI и AVD не являются физической приёмкой телефона владельца или Hisense/TV: `physicalPhoneVerified=false`, `physicalTvVerified=false`; полный пользовательский physical acceptance не заявляется. Debug661→662 отделён от production660→661. Причина прежнего обрезания SystemUI не установлена; pixel-equivalent Figma/Android GLASS shader не заявляется. История всех отказов Source1–16 и Prepare1/2 сохранена.
