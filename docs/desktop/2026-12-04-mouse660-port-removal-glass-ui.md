# Mouse 6.0.60 — удаление Порта и стеклянный интерфейс

## Решение владельца 04.12.2026

После собственной проверки владелец сообщил о неудачном подключении телевизора через Порт и сильных задержках показа экрана между двумя устройствами. Его новое прямое поручение отменяет добавление Порта/Home Share в59. Прежние CI/AVD результаты59 остаются историей; они не подтверждали приёмку на его физических устройствах.

**Текущий объём:** Mac и Android. На десктопе полностью убрать функцию Порт. На Android убрать показ экрана/Дома, оставить отдельный раздел ТВ в Доме. Передача файлов Флэш, Mouse ID, локальные данные и обычные скриншоты сохраняются. Windows/Linux/iOS и TV APK этим поручением не выпускаются.

## Требования к интерфейсу

### Mac

- У квадратной сетки под верхней шапкой — настоящий зазор общего фона, без нарисованной линии.
- Поверхность неактивных верхних вкладок в сетке имеет прозрачность50%; активная вкладка сохраняет своё оформление. Не снижать непрозрачность текста вместе с фоном.
- Скруглённый режим снова имеет верхний отступ и скруглённые вкладки. Не применять к нему правила квадратной сетки.
- Обычные значки верхней и нижней панелей не имеют постоянных подложек, включая пользовательский цвет панели. Норка не получает квадрат при наведении/раскрытии.
- Вернуть T+ и приглушённые красную, жёлтую и зелёную кнопки окна с полным цветом при наведении/фокусе.
- Компактную подложку кнопки новой вкладки восстановить: владелец отдельно назвал её удаление ошибкой.

### Android

- В открытой странице нет постоянного верхнего меню Дома, кнопок «Смотреть на ТВ» и «Пульт».
- Страница занимает весь экран и продолжается под плавающей нижней адресной строкой. Верхний и нижний системные края не образуют белую/системную полосу.
- Низ страницы: AD/перечёркнутый AD с прежним меню блокировщика; стеклянная строка с favicon, адресом и крестиком; отдельная круглая стеклянная кнопка количества окон текущей комнаты.
- Кнопка количества открывает снизу обзор окон комнаты. Управление Домом становится доступным в этом обзоре, а не поверх обычной страницы.
- Во встроенных названиях использовать «Комната», сохранив пользовательские имена и идентификаторы.
- Светлая и тёмная темы используют размытие под стеклом. Обычная прозрачность без размытия не считается выполнением требования. Окна разрешений/выбора файлов Android принадлежат ОС; приложение оформляет собственные окна и панели.
- Размытие не должно возвращать тяжёлый показ экрана: ограниченная область, один запрос в работе, остановка в фоне, проверка текущего документа/профиля и сохранение FLAG_SECURE/private guards. Если ОС запрещает чтение защищённой поверхности, использовать читаемую непрозрачную поверхность без утечки пикселей.

## Макет и границы подтверждения

Визуальный образец — изображения владельца, включая Figma-экран со страницей, нижней строкой и светлой/тёмной сеткой. Попытки Figma create_session и get_design_context получили отказ в доступе; чтение слоёв Figma не подтверждено. Не выдавать реализацию по приложенным изображениям за проверку доступного Figma-файла.

## Технический контракт удаления

- Удалить активные desktop UI/menu/IPC/renderer/native точки входа Порта и Home Share. Новые пакеты не содержат Port runtime/viewer, home-share capture и соответствующие preload/страницы.
- Общий Флэш использует только назначение `files`, публикует только эту capability, отклоняет запросы/сигнальные предложения показа и не предлагает открыть удалённый Порт. Старые несовместимые входящие запросы не принимаются автоматически.
- Сохраняются signed identity, подтверждение кода/согласие, file grants, integrity, resumable transfers, server policy и история Downloads. Wire-контракт файловv1 не менять.
- Android не содержит активного провайдера/службы/панели показа экрана и их разрешений. Отдельные существующие TV pairing/remote/URL действия остаются в разделе ТВ.
- Не удалять пользовательские профили, комнаты/окна, настройки, сертификаты, записи Флэша, package IDs, подписи или опубликованные59 пакеты.
- Подготовленные12 поисковых вариантов и глазик пароля из кандидата `2c30456617a6473ce8f395cae0b1ec8a3f35d867` сохраняются. Новые8 поисковых ID остаются локальными при совместимом syncv1.

## База и выпуск

Публичная база: Mac/Android6.0.59, source `ee6a2de3dac61a6409a2b97aea9a6e386331fb60`; Android APK SHA256 `e150fc6ea3d6b983444237f0c328f8224dd70db6f6aa8eb878f033ce19b4ad2c`; Mac DMG SHA256 `3e723c573a8811f3b4736da5b2c81e7c7e2cd35e110f2b15a0c9fa818ff1ff56`. Не менять эти bytes.

Рабочая база60 — подготовленный source `2c30456617a6473ce8f395cae0b1ec8a3f35d867`, product branch `mouse/ui60-port-retirement`. Новый номер6.0.60/code660; тестовый updater661 отделён от production. Порядок публикации: подготовить и проверить новый Android APK → выпустить/проверить Mac → опубликовать те же подготовленные Android bytes. Сайт без$3 из PR240 не откатывать. TV1.0.1/Windows6.0.56/Linux6.0.42 сохранять.

## Проверки и текущий статус

**Последний результат, 05.12 KRAT:** Source10 `710c0e80556f755de15256826d93063414deddb9` отправлен в обе CI. На18:13UTC Mac47394471400/1 получил macos-26 runner и собирает пакет после двух успешных предварительных jobs; Android47394471467/1 выполняет compile/unit/lint. Исправления отрисовки после IME и контраста системных значков ещё не подтверждены native. Source9 wholeFAIL и реальные чёрные901px сохранены ниже. Подпись/публикация60 не начаты; нижеследующие промежуточные статусы — история.

Реализация и проверка продолжаются. Публичного60 выпуска пока нет. Коммит, Node/JVM тест или сборка сами по себе не означают установленную проверку.

Source1 `ad8b98c3725d4ad777041e062d5b6e14ac676f8d`, tree `440319496c8d3dd8bad6beb042d0bdd773db7bdb`: 103 записанных файла, 18 удалений и 2614 остальных blobs сверены с подготовленным деревом. Mac run47367676159/1 завершился FAILURE до нативной сборки: две search integration проверки пытались загрузить настоящий Electron из транзитивного context-menu. Readiness SUCCESS. Полный ZIP contracts15857222110 проверен: 7060B, SHA256 `08e5f40f2be1dd94cf4b7f19e0063df747a2fd3e2885e3baebec96494683e8b9`.

Source2 `80345f286ea7a47d500606119828e4c0b0979e4d`, tree `ec4a09483129e35898f01d40572b0e843e46a5b4`: изменён только test fixture; настоящий context-menu исполняется с явным заменителем нативного API. Локально 35/35 PASS без пропуска. Mac [47368021283](https://github.com/jeep-jim/OSMINOG/actions/runs/47368021283) завершился FAILURE в реальном Chromium: старый driver ожидал border1px (фактически0px), Порт и отсутствие подложки новой вкладки. Полный ZIP15858436179/48279B/SHA256 `cd6cfc6019e424841fa293daa97a553999fcdda29456cd33ad3b1d14eecfd9e4` прочитан, failure.png просмотрен. Android [47368021302](https://github.com/jeep-jim/OSMINOG/actions/runs/47368021302) FAILURE до Gradle: старый тест ожидал генератор59 и Home Share assets.

Source3 `257b99eef104749287752f220b5861f450e9cb28` обновил проверку provenance: files-only60/schema3, точный список удалённых assets, неизменность file transport/crypto и отказ при изменении baseline. Новые целевые проверки3/3 PASS; полный старый тест локально ограничен отсутствующим trust.cjs в частичной копии, без ослабления проверки. Android47368530138 прошёл предварительные шаги и начал Gradle; новая попытка заменяет его. Mac47368530231 сохраняется как история на старом UI driver.

Source4 `2bb9a6ed5c8944cae0766a0a3d560ea97b213439`, tree `909494f9fa41b6030fe64d55e01a52982e7e1cdd`: реальный UI driver проверяет square/rounded, 0px border и настоящий отступ, alpha50%, отсутствие фонов/Порта, T+/норку/новую вкладку/traffic lights; версия660. Синтаксис PASS. Между Source1 и4 изменены только три тестовых файла; остальные2714 blobs совпадают. Mac [47368910391](https://github.com/jeep-jim/OSMINOG/actions/runs/47368910391) FAILURE: старый test Proxy автоматически создавал onHomeShare после удаления свойства; до этого проверки светлой square геометрии/иконок/норки/T+/traffic lights прошли. ZIP15858231856/47275B/SHA256 `af85e6bb7d28148567c27cc1dd2c3574868bea84a2c306997e6c08005a5e6b5e` полностью проверен. Android [47368910390](https://github.com/jeep-jim/OSMINOG/actions/runs/47368910390) FAILURE в compileDebugKotlin: HomePrompts.kt:102 передавал AlertDialog.Builder вместо Dialog. Единственная Kotlin-диагностика в полном job145166369475 log; native skipped, build artifacts отсутствуют.

Source5 `5cdd1e2aa216f7d3c621b936d3cf8fd3616a975b`, tree `09f1ef4e2fd03e89bcc71fdf7a392bc7853077d2`: шесть файлов проверены по base/new blob hashes, остальные не изменились. Добавлен .create() для ChoicePrompt; явный SecureOn у account/password/private sheet; native test читает FLAG_SECURE у отдельного dialog window и требует свежий blur frame каждой темы. Оба source/publisher reader требуют эти данные. UI fixture исключает шесть retired API до generic on-event Proxy; VM проверяет отсутствие и сохранность subscribe/unsubscribe. Kotlin parser3/3, glass reader4/4 и JS syntax PASS локально; это не typecheck/native acceptance.

Mac Source5 [47370461522](https://github.com/jeep-jim/OSMINOG/actions/runs/47370461522): readiness и полный Chromium renderer/contracts SUCCESS, установленный macOS job145177176785 пока queued. Полный contracts ZIP15858798340/4728913B/SHA256 `4ed626eed0a16a1f7b88f437ef9b8686d2009073d06ecebfd06ecd92c39f4bd7` сверен с API; root прочитал summary и просмотрел light-rounded/dark-square. Обе темы и оба режима подтверждают border0, gap1px в square, inactive alpha0.50196/text opacity1, rounded tabs9px/inset4px, T+, new-tab28px/radius10px, прозрачный hover норки, traffic lights opacity0.55. Это Chromium, не installed Mac. Android Source5 [47370461471](https://github.com/jeep-jim/OSMINOG/actions/runs/47370461471) FAILURE: основной Kotlin компилировался, instrumentation содержала неиспользуемый retired viewer helper; native skipped.

Source6 `f5b3dfe8785bcd916ebefa1af73e4ae54a2c8364`, tree `c93cf24ead0400c541200f8480736b37354fdfa6`: только два тестовых файла. FlashNativeInteropTest удаляет пять неиспользуемых viewer helpers, все шесть действующих @Test и used homeReturnObservation byte-identical. Mac UI driver получает timeout30s и progress checkpoints; утверждения сохранены. Production bytes совпадают с Source5. Mac [47372327035](https://github.com/jeep-jim/OSMINOG/actions/runs/47372327035): renderer/readiness SUCCESS; native job145179710416 queued без назначенного runner. Android [47372326852](https://github.com/jeep-jim/OSMINOG/actions/runs/47372326852) FAILURE в lintDebug:4 ошибки; первая enforceNavigationBarContrast в обычном values/styles.xml требует API29 при min26. Полный log145178208862 прочитан, исправление продолжается. Native skipped; принятого APK нет. Подпись/обновление и опубликованные60 bytes пока не подтверждены.

Source6 Android: полный build-reports ZIP15857894720/94229B/SHA256 `c9de65de3e93cd62baf8f603782c833e6d4daa7ac709d354d0b77f0c0a1f8cb4` проверен; SARIF содержит ровно4 errors NewApi: enforceNavigationBarContrast/enforceStatusBarContrast в двух темах, строки9/10/21/22. Source7 `de5486b9afa7e59c8d35a9cadd55f95fb0021ad2`, tree `89df144a591edbfff47212351c49ec5a66fe8d01`: общий набор атрибутов вынесен в две base themes, прежние публичные HomeTheme/HomeThemeDark сохранены. Только API29 contrast attrs находятся в values-v29, explicit inheritance сохраняет прежние resolved values. Без suppression/minSdk bump; XML и наследование проверены, остальные2716 blobs совпадают с6. Mac [47373407260](https://github.com/jeep-jim/OSMINOG/actions/runs/47373407260) и Android [47373407172](https://github.com/jeep-jim/OSMINOG/actions/runs/47373407172) выполняются. macos-26 совпадает с labels прошлых успешных59 native jobs; текущая очередь без runner сама по себе не подтверждает ошибку сборки.

Source7 Android build job145182039698 завершён SUCCESS. Root проверил полный build-reports ZIP15861530839/95040B/SHA256 `b7a79c7158f40b5b7a34887754780200fdcb1ded558c27d6f6ff00d544b17e8c`:27 JUnit tests/7 suites,0 failures/errors/skipped; SARIF0 errors. Unsigned ZIP15861410852/270903702B/SHA256 `6a46de945dce98a8b623c1622d672725129d1c1953254c07c9cd688cba331e0d` полностью скачан и сверен. Пять members/raw build+manifest/badging и692 APK entries проверены неизменёнными publisher readers; APK272253990B/SHA256 `38cc7bbcabcb0fe15738aa3505540709e01129929dda329e59ae20ed4c722c51`, package black.mouse.home/code660, старые screen components/assets/DEX отсутствуют, avatars payload сохранён. Это ещё unsigned source build, не подписанный выпуск/native PASS. Native job145187569420 начал API35 AVD в16:25:51UTC.

Mac5 native job145177176785 завершился cancelled до выполнения шагов, whole run FAILURE. GitHub UI сообщает failed hosted-runner acquisition и capacity constraints macOS arm64. Это инфраструктурный отказ до сборки, не найденная ошибка продукта; старые результаты сохраняются. Mac7 job145183054706 получил runner, build DMG/ZIP и проверка arm64/signature прошли; выполняется direct Flash; следующие этапы — установленные avatar/UI/upgrade gates. Ручного rerun/смены runner/ослабления проверок не было.

Mac Source7 завершился whole FAILURE на отдельном Update-button driver. До этого installed-native60, file direct RTC/resume/hash, avatar selection/relaunch и actual59→60 package replacement/profile preservation — PASS. Root проверил полный verification ZIP15860579272/2948066B/SHA256 `5cfa5719a62a8cee84c93b333ac609a23a01cecdae94728e5cbf9287a4237c76`/81 members, прочитал native/upgrade/update raw JSON и просмотрел installed light-rounded/dark-square screenshots. Проверенный новым native gate DMG134298113B/SHA256 `7aeed6fd1a947532eb51f00ee2fad6825a99901f2ef42ebb61268c04f1c25153` остаётся unaccepted failure bytes, не кандидатом для публикации.

Первая ошибка updater: `predecessor exits maximized mode: false`, stage predecessor-startup, nativeInputs/captures/fixtureRequests пусты. Действительный старый59 window1024×675 при workArea1024×677 и min800×600 после unmaximize сохранял те же bounds/maximized=true. Driver ждал false до разрешения setBounds с inset, поэтому до кнопки обновления не дошёл. Последующий cleanup отказался подтверждать owned-process exit; отказ сохраняется, gates не отключены. Исправление порядка подготовки окна и диагностики cleanup продолжается. Android7 native не отменён: нужны его независимые результаты до следующего source.

Для следующего source подготовлен и root-проверен только двухфайловый Mac driver delta: staged tree `fadbce82b64485a3275fd3874e40b5731d1b233d`, остальные2716 blobs неизменны. Сначала задаётся нормальный frame с8px inset, затем прежние строгие native max/fullscreen/min-size/viewport/PID/target checks. Driver blob `292d75646f20de213dacbc79c670ea2d68956006`, test blob `88c251c3b8c9bbd60e216cb7dd190b1ff594975c`. Локально10/10 PASS без skips; regression по записанному59 frame падает на оригинальном Source7 и проходит после исправления. Python updater и shared keychain guard неизменны. Commit/ref ещё не создан: ожидается полный результат Android7 перед следующим общим кандидатом.

Android Source7 завершился whole FAILURE: layout и glass. Полный native ZIP15863805658/14724744B/SHA256 `129ae6c49cf7dddfa785447d06d4977628b9c326e1fa9ba49a6370f6de7711b3` сверен; raw receipt/logs прочитаны, layout failure PNG и native light reference просмотрены. Welcome3/avatar2/home6/credentials3/web-files2/TV3/icons3/update-policy3/Flash durability3/process restart2/direct6/update-button1 прошли; debug660→661 updater с сохранением Home не заменяет production59→60. Layout:2/3 PASS, third-group keyboard/narrow PASS, отказ test02 на home_room_1: повторный focusSearch>0 при remount открывал клавиатуру и скрывал room header. Glass instrumentation process crashed из-за необработанного SocketTimeoutException в HTTP test fixture; завершённых pixel/security доказательств пока нет.

Source8 `b8406a36904c617a92c508948fa7590b8c223c01`, tree `cda55881b747445cc2c78c70cc53630688fd4be0`: ровно5 файлов, остальные2713 blobs идентичны7. К двум Mac driver/test файлам добавлены HomeScreen/HomeOverview с одноразовым подтверждаемым запросом фокуса и HomeGlassNativeTest с IOException handler отдельного HTTP client. Layout test не менялся; весь glass @Test body byte-identical, pixel/fresh-theme/private/FLAG_SECURE gates сохранены. Kotlin parser3/3 без синтаксических ошибок; полный compile/native всё ещё обязателен. Root просмотрел exact diff, сверил все base/new blobs и tree/ref. Mac [47379327015](https://github.com/jeep-jim/OSMINOG/actions/runs/47379327015) и Android [47379326996](https://github.com/jeep-jim/OSMINOG/actions/runs/47379326996) attempt1 выполняются. Подпись/публикация не начаты.

Новый publisher60 подготовлен отдельно:33 новых пути, старые59 не изменены, 150/150 локальных проверок. Prepare-only subset118/118 PASS. Root проверил свежую Releases mainb958e22, все5123 прежних blobs и31 подготовленный путь; два publish workflow будут добавлены только с готовыми соответствующими pins. Staged tree `87cefe64be73d4c382a21a25ad49002b79f30941` ещё не привязан к commit/ref; все pins NOT_READY, подпись/публикация не запускались.

Перед выпуском нужны:

1. Files-only runtime/preload/IPC, отклонение старых screen-purpose сигналов, отсутствие Port в содержимом пакета; сохранённые file-transfer/account/privacy проверки.
2. Установленный Mac: обе темы и оба режима окон, действительные отступы/цвета/hover, действия кнопок, поиск/пароль, Флэш и повторный запуск с историей загрузок.
3. Android: обе темы, домашний обзор и открытая страница, системные края, стеклянная строка/AD/favicon/счётчик, раскрытие обзора, keyboard/back; отсутствие показа экрана; сохранность отдельного ТВ и Флэша.
4. Новые signers/packages соответствуют публичным59; обновление59→60 сохраняет профиль. Android test661 не попадает в релиз.
5. Whole-run SUCCESS и полные evidence ZIP/member hashes; после публикации полный публичный GET с hash/size, карточки, HEAD/Range и неизменность остальных каналов.

Физическая приёмка новых пакетов владельцем ещё не выполнена. Не обещать отсутствие задержек на всех телефонах или совместимость с его телевизором по эмулятору.

## Сохранённые следующие задачи

Mouse Control/ID1, редактор стран→категорий→партнёрских сайтов/иконок, серверные метрики, экономика Сыра и18комнат остаются в [отдельной задаче](2026-12-04-mouse-control-countries-search.md). Текущий срочный интерфейсный выпуск не объявляет эти серверные функции реализованными.

### Source8: фактический отказ Mac Update-button

Mac47379327015/1 завершился whole FAILURE; native job145204542526. DMG/ZIP, architecture/signature, direct Flash/resume/hash, avatar choice/relaunch, installed60 native UI/Port absence/profile restart и actual published59→60 package/profile replacement — PASS. Update-button остановился до первого клика: `native update target #settings-button: false`. Размер/положение старого59 окна теперь подтверждены: (8,39,1008,661), max/fullscreen=false, min800×600, renderer1008×661, stable PID/window. Первоначальный геометрический барьер7 пройден; полный updater не принят.

Root сверил полный native proof ZIP15864496017:2969766B/SHA256 `efbab0042b0d24a08c93b42db5eabac03582701f40697488de33e518ef0fc506`,81 members, raw updater/profile/native records. `nativeInputs`, `captures`, `fixtureRequests` пусты. DMG134298174B/SHA256 `a7548db7dda395ff26508d5809798ac6beaf4948cc0421ea2dad5c055936f19c` — failed-run bytes, не допустимый кандидат. Большой failed build архив не нужен для приёмки и не скачивался.

Точный59 source показывает first-run avatar picker при pending profile; updater fixture не обрабатывает этот путь. Сам raw8 не сохранил hit reason/dialog snapshot, поэтому picker пока не утверждается причиной именно этого кадра. Готовится наблюдаемый native cancel только для реально открытого first-run picker, отдельное доказательство подготовки и failure diagnostics; четыре Update-button действия и оба штатных UI captures остаются обязательными. Python lifecycle/keychain guards не ослабляются.

Android8 build145202847980 SUCCESS: root проверил build-reports15863577043/94530B/SHA256 `48affe2019b494469d0a68e846855c1406ffa7c974e96b7eed091f338cfddcfc`,27tests/7suites,0failures/errors/skips, lint0errors. Unsigned15863828097:270901979B/SHA256 `de16cb9edb2133b9715d7b92a9bed1e9eb84404a37b1d3f8c06e9c8e90642944`; original build/APK/manifest/avatar readers PASS (5members/692APKentries). APK272253946B/SHA256 `40c7112f29efe34bcfc6e742f9fcf88fec36dd772b275d837010148a11c1e43d` остаётся unsigned build-only. Native145206778495 ещё выполняется и не отменён. Publisher33 paths заморожен NOT_READY; подпись и публикация60 не запускались.

### Source8: Android native — единственный отказ favicon fixture

Android47379326996/1 завершился whole FAILURE, native145206778495. Root сверил ZIP15865650159/14836945B/SHA256 `2c7f991d183cd7f44e781bb733030e64ed4cff5cd1a109ec14fea7a55332063b`, полностью проверил ZIP, прочитал raw receipt/layout/glass logs и просмотрел тёмный reference screenshot. Layout3/3 PASS: возврат в Дом, комнаты, формы, private boundary, реальный IME и узкий экран. Остальные завершённые группы welcome/avatar/Home/credentials/files/TV/icons/update policy/Flash durability+restart+direct/update fixture — PASS. Settings update остаётся debug660→661 fixture, не production59→60.

`failedStages=["glass"]`: до замера blur не появился bitmap favicon локальной страницы. Устранённый SocketTimeout crash не повторился. Подтверждён прямой mismatch: GlassPage использует HTTP127.0.0.1/icon.png, а неизменённые HomeController/HomeSiteIcons принимают только same-origin HTTPS и по умолчанию загружают /favicon.ico. Это не результат проверки самого blur: его pixel/theme/security этапы в8 не выполнены.

Готовится раздельное доказательство: настоящий HTTPS favicon через прежний bounded loader, собственные raw image/bitmap/native screen receipts; локальная HTTP contrast page — явный fallback и все прежние pixel/fresh-theme/private/FLAG_SECURE gates. HTTPS, same-origin, запрет redirect, bounded decode и private mode сохраняются. Реальные GET https://www.google.com/robots.txt и /favicon.ico проверены:200, без redirect; ICO5430B/SHA256 `6da5620880159634213e197fafca1dde0272153be3e4590818533fab8d040770`. Это только подготовка fixture, не native9 proof.

### Source9: подготовка Mac driver перед новым запуском

Четыре Mac CI/reader/test файла подготовлены и независимо проверены: Node17/17 и Python19/19 PASS, без skips. Root прочитал diff, сверил old/new bytes и Git blobs; staged tree `7eea9a187cf2638e8515ad38d241db24ea4c06c3` содержит ровно4 изменения относительно8, остальные2714 blobs идентичны. Commit/ref ещё не обновлены: ожидается согласованный Android favicon/HTTP fallback fixture и source/publisher consumers.

Новый driver наблюдает фактические profile.pending/отсутствие avatar и открытый modal picker, затем выполняет CGEvent Skip. Сравнивается digest полного публичного профиля, кроме единственного choicePending; отдельный preparation ledger/capture и независимый raw verifier не подменяют4 требуемых Update-button клика/2 captures. На failure сохраняются hit reason/geometry/open-dialog observations и compositor capture. Восемь прежних функций transport/identity/geometry byte-equivalent; Python updater/lifecycle/keychain helpers не менялись. Фактическое устранение native отказа ещё не подтверждено.

### Source9: единый кандидат отправлен

Source `243e66d7eded243a9bdee0e14b0c644250c8a971`, tree `92b3f0c6a9c37abbdfe7727f2fc2392ada76ee42`. Root сверил ровно7 source/test/reader changes, остальные2711 blobs идентичны8; production-файлы в9 не менялись. Новые whole-run [Mac47386241254](https://github.com/jeep-jim/OSMINOG/actions/runs/47386241254) и [Android47386240862](https://github.com/jeep-jim/OSMINOG/actions/runs/47386240862), attempt1, запущены на этом exact SHA.

Android9: отдельный HTTP fallback/real pixel glass + настоящий HTTPS favicon, соответствие raw ICO→cached ARGB и видимым пикселям обоих native PNG. Перед favicon screenshot — реальный frame-commit callback, API29 guard и ожидание вне Main; прежние .80 matching/36 channel tolerance сохраняются. Все прежние blur/fresh frame/viewport/private/password/search assertions сохранены; при failure только безопасная фазовая/числовая диагностика, screenshot только на известной гостевой fixture page до account UI и при non-private/non-secure/focused Activity. Parser1/0; matching source reader8/8 PASS, native9 PENDING.

Publisher повторно зафиксирован после узкой ревизии двух файлов glass-reader/test: полный suite154/154 PASS, остальные31 из33 blobs прежние, все pins NOT_READY. Новый mapSHA256 `135fd0e17217c03c8150b146532916e80599edabedfd70a58b5cf2eef562757d`; исходный map0359375 и snapshot сохранены. Root проверил новую prepare-only tree `d7f99b4c9e0dd9d5deaed39bc36f18e7a8b695a5`: ровно2 изменения к предыдущей tree87cefe6, остальные5152 blobs идентичны. Commit/ref ещё нет. Подпись/публикация60 не запускались. Локальные review helpers используют новую проверенную33-file manifest, но READY разрешён только после новых actual source/native результатов.


### Source9: завершённые отказы и найденная обрезка после IME

Mac47386241254/1 whole FAILURE: native145228613076 cancelled в17:39:23UTC, после15м02с ожидания; steps=[], runner_id=0, runner_name пуст. Два ранних jobs SUCCESS. Публичные annotations: hosted runner не выделен после повторных попыток; internal error correlation380dcdb5-0b97-445d-9478-cb16b99c4abc и notice о capacity macOS arm64. Нативного пакета/доказательств9 нет. Повтор9 не запускался: после Android результата требуется новый общий source. Отдельный ограниченный helper для полного rerun подготовлен только локально, NOT_EXECUTED; он не меняет source или gates.

Android47386240862/1 build145227212367 SUCCESS:27tests/7suites,0failures/errors/skips; lint0errors. Root проверил unsigned ZIP15867257356/270901980B/SHA256 `af3b114ea30f97588195e3e3630853bc3c6f5013030ef5c078f897f88ffd2575`; APK272253946B/SHA256 `40c7112f29efe34bcfc6e742f9fcf88fec36dd772b275d837010148a11c1e43d` идентичен8. Это unsigned build-only, не принятый выпуск.

Native145229484439 whole FAILURE в17:41:32UTC. Root полностью сверил ZIP15868158891/15943061B/SHA256 `cff27772c0c4984501fc7194c667f545d96d24200a395a584d52a58114462619`,249members; прочитал raw glass failure и instrumentation trace, просмотрел фактические PNG. Единственный завершённый отказ группы — glass: UiAutomator StaleObjectException при searchChoice/scroll. До него обе темы прошли PixelCopy roughness21.127937→0.359364,29568sample pixels, новые frames6→12 и14→16; настоящий HTTPS favicon5430B и decoded32×32 совпал с native867/867цветных pixels в каждой теме. Все6PNG и rawICO/ARGB сохранены. Password eye/background/secure-dialog этап ещё не достигнут; whole acceptance остаётся false.

Визуальная проверка выявила дополнительный blocker, который прежние bounds/PixelCopy метрики не исключали: в обоих HTTP page PNG изображение заканчивается послеy1498, далее доy2399 находится чёрная область вне плавающих контролов. Её901px совпадают с сохранённой высотой IME. При этом Android view bounds1080×2400 и PixelCopy нижней полосы содержат красно-синие пиксели. HTTPS robots.txt заполняет весь экран; белые system status icons на белой странице при dark app theme также плохо читаются. Совпадение размеров не считается доказательством точной причины.

Подготовка следующего source: проверить обновление native SurfaceView/Compose отрисовки только при реальной смене размеров, сохранив session/focus/IME поведение форм; bounded re-query stale search objects, все12 choices по-прежнему обязательны; actual screen PNG должны подтверждать нижнюю часть страницы и системный край, а не только buffer/bounds. Дополнительные owned-fixture viewport/holder/clip наблюдения числовые; никаких снимков account/private/FLAG_SECURE. Glass переносится ближе к началу полного прогона, все остальные группы обязательны для SUCCESS. Эти изменения ещё не приняты нативно и не разрешают публикацию.

### Source10: compositor и системные края — кандидат в CI

Source `710c0e80556f755de15256826d93063414deddb9`, tree `a2b114bdab527519e5dd0df58b27b5a82ccaa374`, parent243e66d. Root сверил ровно5 изменённых путей/2713 идентичных leaf blobs и readback ref. Actual [Mac47394471400/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47394471400) и [Android47394471467/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47394471467) используют этот exact SHA. На18:13UTC оба in_progress: Mac native145257909697 получил runner1000056892, два предварительных jobs SUCCESS; Android build145256195809 компилирует реальное приложение.

HomeGeckoView инвалидирует host/child SurfaceView только после реального изменения размеров, записав новые размеры до следующего кадра; session/IME/focus/forms сохраняются. Это проверяемый кандидат исправления обрезки, не установленная причина или подтверждённый native результат. HomeGlass сохраняет bounded bottom blur384×192/200ms; два edge samples64×8 не чаще1000ms адаптируют system icon ink к публичной странице. При уходе в Дом/приватный режим/фон восстанавливается applyAppearance. Общий AtomicBoolean остаётся занят до фактического callback, включая coroutine cancellation; bitmap ownership и monotonic clocks переживают restart. Блокировки account/private/focus/FLAG_SECURE сохранены.

Native test сохраняет исходную short DOM/IME последовательность; реальные frame commit/SurfaceView holder/viewport/clip observations, три нижних pixel bands и пространственный цвет+blur самой капсулы обязательны. Обе темы, HTTP/HTTPS контраст системных значков, переход в Дом и прекращение sampling проверяются отдельно. Re-query только для StaleObjectException ограничен deadline/scroll/retry budget; все12 search choices обязательны. Existing favicon/private/password remask/Activity+dialog FLAG_SECURE gates сохраняются. Glass выполняется раньше; остальные15 групп и весь finally/false receipt остаются обязательны для whole SUCCESS.

Локально: Kotlin PSI3files/0errors (не Android compile); isolated capture JVM10cases PASS; source reader16/16 PASS; publisher overlay161/161 PASS без skips. Независимый stdlib PNG decoder проверяет CRC/размеры/deflate bounds/actual colors/blur. Root воспроизвёл отказ обоих настоящих Source9 PNG на нижней полосеy1680. Это не native10 proof.

Publisher canonical33-file manifest повторно зафиксирован: SHA256 `060d7ce168a9f44e37d5e15f4a384ca43f34f0df0c8f0996b5d3afa89cf2f4b8`, map `3e24c6e2bcde5e9468590b64dc5444293d021bf1300c4a621618822c0b6372d7`; два glass reader/test файла изменены,31 прежние; Source9 snapshot сохранён. Root сверил prepare-only tree `dfe5892408cef2bee15e86218eb85822fb0775ab`: ровно2 изменения/5152 прежних leaf blobs. Все pins NOT_READY, publish workflows отсутствуют в staged tree, commit/ref не созданы. Canonical Source10 commit/tree chains и117-file Mac export сверены; READY разрешён только после whole SUCCESS обеих платформ на этом SHA.
