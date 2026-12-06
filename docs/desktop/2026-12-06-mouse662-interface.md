# Mouse Android 6.0.62 — исправления интерфейса по обратной связи владельца

## Поручение 06.12.2026

Продолжение опубликованного Android6.0.61. Только Android; исходная product-версия
`d63693a888a6fbbf08028ba05af4a2cd4cda4cfb`, рабочая ветка начинается от
`4731a2f34080372070e8a1ec4478cd845e2bd0bc`. Свежий main при старте:
`31487f951b06783ae70ced36b88c31e5cb72b02c`. Новая ветка `mouse/android62-interface`.

Последнее поручение прямо заменяет старое требование progressive edge blur:

- Страница продолжается за поиском/кнопками и до физических краёв экрана.
  У краёв только alpha-градиент в белый/цвет тёмного фона, без blur и растяжения строк.
- Стекло остаётся в поиске и двух боковых кнопках. Последние ссылки сайта должны
  прокручиваться выше поиска; зелёная линия — предел досягаемости подвала.
- Все пять комнат перелистываются горизонтальными свайпами. Стрелки — подсказки,
  не кнопки; сетка не сужается ради них. Края сетки, комнаты и боковых кнопок совпадают.
- Зазор под комнатами по FIG3 примерно45–48 единиц /1080 ширины. Outer radius40
  из последнего указания сохраняется; исходный FIG3 содержал60.
- Общий стиль стекла для комнат, окон и поиска; мягкая рамка, тёмное стекло в тёмной теме.
  Цвет верхних иконок/норки соответствует теме.
- Дефолтная пиксельная мышь без круга. Реальный выбранный аватар/фото — круглый.
- Логотипы поиска без квадратных подложек; в списке выбора разрешён круглый контейнер.
- Во всём собственном Android UI убрать затемнение/ripple при тапе. Фокус с клавиатуры
  и доступность сохранить. Разметку и действия сторонних сайтов не переоформлять.

Референсы: восемь предоставленных WebP и versioned
`desktop/home-android/design/figma-header-v3.md`. У масок на скриншоте70/1280 высоты,
цвет#FFFFFF, alpha100% на50% и0% на100%; это design units, не70dp.

## Реализация и проверка

### Дополнение владельца после восстановления чата

Владелец уточнил, что YouTube Shorts работают. Два новых кадра показывают резкую
границу и растянутую полосу под видео; номер установленной версии по этим кадрам
не определяется. Предыдущая модель62 полного сайта и alpha-краёв сохраняется.
Дополнительно в этот же выпуск поручено продолжение начатого воспроизведения
при смене окон/комнат, сворачивании и блокировке телефона, системное управление
медиа и переход из настроек Mouse в системные настройки батареи (телефон TECNO).

Исходники используют GeckoView161, не Android WebView и не Electron. В текущей
базе отсутствуют media delegate и Android foreground service для воспроизведения.
Это подтверждённые пропуски интеграции; точная причина конкретной остановки на
телефоне ещё не измерена. Не обходить пользовательскую паузу, autoplay policy
или ограничения источника. Проверка локального проигрывателя и snap-ленты в AVD
не является физической приёмкой YouTube/TECNO.

### Дополнение реализации: воспроизведение и вертикальное видео

`HomeMediaController` подключает штатные события/команды MediaSession пинованного
Gecko161 к непубличному Android `MediaPlaybackService`. Проигрыватель остаётся
в исходной странице; служба получает системный audio focus, показывает media
notification и передаёт pause/play/seek/next только существующей сессии. Параметр
`suspendMediaWhenInactive(false)` закреплён явно (это также исходное значение Gecko,
поэтому его отсутствие не называлось установленной причиной остановки).

Жизненный цикл Activity сообщает foreground/background, но сам не запускает
воспроизведение. Во время подтверждённого проигрывания используется partial wake
lock с конечным сроком60с и продлением30с; при паузе он освобождается. Короткий
переход между треками сохраняет уже запущенную службу до30с. Закрытие окна,
профиля/инкогнито и явный Stop очищают соответствующее владение. Приватные название,
исполнитель, альбом и изображения не передаются в системные метаданные. Кнопка
«Батарея и работа в фоне» открывает собственную системную карточку Mouse.

Новые native probes проверяют фактическое продвижение HTML audio при смене окна,
комнаты, Доме, Home/lock, системные pause/play и закрытие private. Отдельная локальная
вертикальная видеолента проверяет декодируемые движущиеся кадры, свайп/кнопку второго
ролика и отсутствие растяжения под поиском в обеих темах. Авторские `100dvh` и
`100lvh` проверяются отдельно: нельзя растянуть выбранный сайтом малый viewport
ради получения искусственно подходящего кадра. Старые boundary/accessibility gates
сохранены. Новая компиляция и нативный запуск ещё обязательны.

Основные первичные источники реализации:
[Android mediaPlayback](https://developer.android.com/develop/background-work/services/fgs/service-types#media),
[audio focus](https://developer.android.com/media/optimize/audio-focus),
[Gecko MediaSession](https://mozilla.github.io/geckoview/javadoc/mozilla-central/org/mozilla/geckoview/MediaSession.html),
[пинованный Gecko161 source](https://github.com/mozilla-firefox/firefox/tree/9c70d5d48c866afc2e581d6b7ff6de98a1371d99/mobile/android/geckoview/src/main/java/org/mozilla/geckoview).

В работе. Раздельные geometry/native проверки должны подтвердить полноразмерную
поверхность сайта, alpha-края, реальную двумерную подложку только под стеклянными
элементами и физическое нажатие на подвал после прокрутки. Старый61 blur PASS не
является доказательством нового контракта. Новая версия662, debug updater fixture663;
подписанное обновление публичного661→662 с сохранением профиля и подписи обязательно.

Никакие другие платформы/АвтоЦена не входят в поручение. До успешной новой сборки,
нативной проверки, подписанного upgrade и проверки опубликованных байтов выпуск
готовым не объявлять. CI/эмулятор не выдавать за физический телефон.

### Реализованная модель страницы

Физическая Surface остаётся полной высоты. Измеренная нижняя панель задаёт Gecko
expanded-toolbar viewport для fixed элементов. Isolated top-frame content script
добавляет только измеренное пространство у начала/конца документа, чтобы обычный
подвал доходил до области над поиском. `maxToolbar` сам по себе недостаточен:
пинованный Gecko161 считает normal-flow maxscroll по полной composition height
([сохранённый разбор61](evidence/mouse661-source6-gecko-scroll-range-review.json)).
Root-style observer восстанавливает этот отступ после изменений inline styles;
свои записи исключены из наблюдения, авторские значения сохраняются.

Нативный канал передаёт только три bounded integers: top/bottom/width. У content
script нет `nativeMessagingFromContent`, исходящего сообщения с данными страницы,
сетевого запроса или хранения URL. Проверки фильтра и изоляции канала проходят локально.
PixelCopy остаётся только у трёх стеклянных форм, максимум384×192 и5Hz; края —
обычная alpha-композиция без захвата. Контраст текста вычисляется из того же уже
размытого sample; private/secure frame не захватывается и использует прозрачную
тонировку темы с читаемым текстом.

### Source1 — ранняя компиляция

`50b546b74c81c9cc319dfe63871e14f0e23e1baa`, run47597444109/1: whole FAILURE.
Main Kotlin, debug unit tests и assembleDebug прошли; compilation androidTest
обнаружила две старые ссылки на edge-blur constant и отсутствующий аргумент
в failure diagnostics. Native ещё не выполнялся, публикации нет.
[Точный результат](evidence/mouse662-source1-compilation.json).

### Source2 — полный снимок для CI

Исправлены обе причины compilation FAILURE Source1. Подключены новые owner62 и
chrome62 независимые readers: реальные свайпы/тапы, геометрия,21 material frame,
исходные PNG/XML, удержанное нажатие и keyboard focus. Viewport и glass readers
проверяют новый контракт62, старые proof61 не принимаются.

Локальная проверка: source focused99/99 PASS; release refusal138/138 PASS;
Python AST, workflow YAML и diff whitespace PASS. Узкий peer review archive/receipt
wiring не обнаружил блокеров; source/release pure readers побайтово совпадают.
Это не native PASS. Release62 pins остаются disabled/templates до фактического
успеха нового полного source run и последующего signed661→662 gate.

### Source2 — сборка PASS, native FAILURE до HTTPS навигации

Source `7cfead1ed265e1141fab6fb4d23ef4a21972f1be`, run47598756856/1:
build145921856400 SUCCESS; native145924405335 FAILURE. Полные ZIP и member maps
проверены; [исходный отказ и отдельный HTTP review](evidence/mouse662-source2-native.json).
Unsigned APK6.0.62/code662 SHA `ab6b0768b37d3bf035e3664bece2ec0782bd7b2cc70dbdcc0f6af961691075fd`.

Реальные HTTP PNG обеих тем независимо подтвердили full surface, DOM padding,
три нижние полосы10/10, все alpha rows и двумерный фон капсул (green spread64).
Это только частичный результат: HTTPS/favicon и последующие группы не приняты.

Отказ: `verifyHttpsFavicon` не дождался страницы. На failure PNG осталась local
fixture, Google URL в focused editor, IME открыта. Причина сети/TLS/favicon не
установлена; координаты старого Go tap не записывались. В тестовом `address()`
обнаружен немедленный submit после фокуса без ожидания IME/актуальной геометрии.
Source3 исправляет этот observer протокол: один deadline, свежий owned editor,
точный URL, два стабильных наблюдения и один UI submit. Product и HTTPS gate
по этому отказу не ослабляются. Новые независимые UI группы выполняются все
до остановки при отказе; прежние required gates сохраняются.

Source3 focused checks:10/10 PASS (UI fail-stop/diagnostic cleanup), diff whitespace
PASS; независимый review input/private-state/closed deadline не обнаружил блокеров.
Реальный повторный native run ещё обязателен. В Source3 изменены тестовый observer,
порядок получения независимых UI-результатов и история; product-файлы не менялись.

Визуальный просмотр partial Source2 также подтвердил Home light/dark: capsule и
сетка x53…1029, первая плитка y486 при capsule bottom438 (gap48), интервалы38;
12-я плитка заканчивается y2000 до address bar y2106. Default mouse и Google без
подложек; dark background#25262C, свободные участки стекла#3B3C41. Эти кадры не
подтверждают ещё не выполненные свайпы, occupied tiles, held press и весь Source.

### Source3 — полные результаты независимых групп

Source `36739853620deea5582e96e62dabb317da213e21`, run47600830717/1:
build145928425675 SUCCESS; native145929580152 FAILURE. Все три ZIP полностью
проверены; [отказы и отдельный boundary review](evidence/mouse662-source3-native.json).
Unsigned APK побайтово совпадает с Source2. Отказы glass/layout/chrome сохранены;
диагностика полная, остальные обязательные retained gates ещё не выполнялись.

Boundary независимо PASS:12 сценариев/2 IME, actual full-height Surface, DOM padding,
настоящие first/footer/fixed taps и same-session restore. Home до отказа выполнил
14 свайпов/3 taps, сохранил шестую существующую комнату и21 обычное окно через private.
Это частичные результаты, не приёмка целого source.

Source4 меняет только три test observers:

- Glass прошёл HTTPS/favicon,4 contrast cases, каталог поиска и reveal/remask/security;
  остановился на mode-clear. After-switch record неполный:24 nodes, complete=false,
  toggleCount=0, renderedField.complete=false. Он не доказывает оставшийся пароль.
  Общий deadline5 s сохранён; снят внутренний1 s restart и повторный refresh после
  успешного API34+ clearCache. Все условия пустого input/layout, caret, masking и
  security остаются. Добавлены только числовые/boolean причины неполного обхода.
- Owner capture требовал фокус Activity при открытом overflow ModalBottomSheet.
  Теперь ровно этот capture проверяет фактический focused nonsecure DialogWindowProvider,
  принадлежащий тому же Activity, и owned overflow list. Остальные guards сохранены.
  Source3 не записал конкретный false operand; это не выдаётся за измеренный факт.
- Chrome observer читал State только внутри SideEffect и не подписывал composition
  на pressed updates. Теперь .value читается при composition; actual down/up, held,
  zero-pixel-change и release-click assertions, logos/avatar/focus остаются прежними.

Product, pure readers и release pins не меняются. Source4 должен пройти новый полный
native run, затем signed661→662 и проверку опубликованных байтов.

Source4 local readiness:26/26 glass refusal/orchestration tests PASS, whitespace
PASS, независимый peer трёх observer changes без блокеров. Source3 partial glass
independent review:10/10 узких проверок PASS (2 compositor, HTTPS/network/ARGB,
2 favicon PNG, contrast matrix и4 actual PNG/XML); failed whole record не подменялся.

### Source4 — UI-группы приняты отдельно; единственный отказ Chrome focus

Source `3b86c13b38072a55ac99b20e062393433ad9f00d`, run47603512395/1:
build145936869716 SUCCESS; native145938262300 FAILURE, failedStages=[chrome].
Полный native ZIP15968887537:13,211,959 B,215 members, SHA
`bc0379b46333848ed161f33c907f7019c8d8523ac3f3c38ffd1b8c538b8754a9`.
[Точный отказ, независимые UI readers и actual partial pixels](evidence/mouse662-source4-native.json).

Исходные frozen readers отдельно приняли Glass (включая mode-clear), retained
layout, owner design и boundary12/IME2. Все6 before/held PNG pairs имеют0 разных
пикселей. Light focus изменил28,524 пикселя; dark/plain-before побайтово совпал
с уже focused light-after. Отказ `Keyboard focus must remain visible` на тёмной
теме вызван сравнением с уже сфокусированным baseline; before раньше не проверялся
как unfocused. Whole Source4 не принят, остальные retained группы ещё не выполнены.

Source5 сбрасывает платформенный touch mode через официальный AndroidX test pattern
(resetInTouchMode на API33+, setInTouchMode(true) ниже), подтверждает Touch и отсутствие
фокуса перед baseline, дожидается завершения предыдущей индикации, затем выполняет
прежний Keyboard/requestFocus. Actual focus pairs и boolean диагностика сохраняются
до assertions. @After сбрасывает Keyboard при завершении/отказе. Product, schema,
46 обязательных PNG и pixel/click/focus predicates не меняются.

Короткий Chrome gate перенесён после welcome/avatar с немедленным fail-stop и полным
сбором диагностики при отказе. После его успеха glass/layout/boundary и все retained
gates остаются обязательными. AST19 функций самих этапов прежний; изменён только
порядок. Focused orchestrator/cleanup10/10 PASS, независимый peer без блокеров.


### Source5 — Chrome PASS, единственный отказ input deadline Boundary

Source `1da78a7e52e846021e73282d2fab2a427cd03c0b`, run47606356662/1:
build145945729094 SUCCESS; native145946879618 FAILURE, failedStages=[page-boundaries].
Native ZIP15970082053:12,554,674 B,246 members, SHA
`010b737d439e017a001357f90437f555b58522a066af58cd2aa1721696083d64`.
[Отказ и независимые частичные проверки](evidence/mouse662-source5-native.json).

Исходные frozen readers приняли Chrome46 PNG, Glass/mode-clear, retained layout
и owner design. Boundary закончил шесть portrait cases, но не весь набор12/IME2.
На первом landscape-light-short точный editor/IME/Open и два стабильных измерения
были готовы; общий15 s deadline закончился до единственного Go (tapAttempted=false).
Какой конкретно вызов потратил срок, прежняя диагностика не записала. Whole Source5
не принят. Unsigned APK побайтово совпадает с Source2/3/4.

Отдельный commit `09e7b7793861cbfbf2c8fe28af90b740603fdc70` меняет Boundary test helper: Configurator waitForIdleTimeout=0
внутри open(), прежнее значение обязательно возвращается finally. UIAutomator2.3.0
делает отдельный idle wait перед чтением/lookup/action, поэтому его default10 s
не был ограничен оставшимся временем внешнего deadline. Сам deadline15 s остаётся,
проверяются точный owned editor, focus/IME/bar/Go, два свежих стабильных измерения,
затем повторно actual Go bounds и owned context; submit выполняется один раз вне
retry/catch. Bounded phase timings фиксируют elapsed/remaining, actual tap attempt
отмечается только непосредственно перед click. Поздний результат не принимается.

Failure screenshot разрешён также для предыдущего точного URL, выданного этим же
локальным BoundaryPages fixture. Profile/account/private/focus/FLAG_SECURE guards
остаются. Все12 cases,2 IME и original readers неизменны; product, release pins и
правила полной приёмки не менялись. Требуется новый полный native run.

Observer readiness: независимые API/Kotlin и security/deadline reviews без блокеров;
diff whitespace PASS. Native/compile подтверждение — только новым фактическим CI.

При объединении с новым media source сохранены этот observer и полные Source5
доказательства. Одновременно включены фоновое воспроизведение, настройка батареи
и отдельные media/вертикальное-видео native проверки выше. Поэтому следующая
интегрированная сборка содержит и продуктовые изменения, и исправленный observer.

Локально перед новым source: package-reader11/11, playback/viewport-reader12/12,
cleanup9/9; Python AST, workflow YAML, whitespace и размер сводки PASS. Kotlin,
реальный APK и новые native сценарии должны быть приняты новым CI run.

### Фоновая страница: видимость Gecko и временное прерывание звука

Интегрированный source `91adb82074415b3d21e9ae887be21614e9099809` сохранил
observer `09e7b779` и добавил первый media bridge. Run47609359412/1,
build145955269774 SUCCESS: фактические compile/unit/lint/APK и прежние build gates.
Это ещё не полная native/signed приёмка и не доказательство физического YouTube.

При разборе pinned Gecko161 обнаружена отдельная граница: `setActive(false)`
переводит документ в hidden; сайт может самостоятельно вызвать pause на
visibilitychange, даже когда suspendMediaWhenInactive=false и FGS уже работает.
`MediaGeckoSession` перехватывает публичный виртуальный setActive и сохраняет
реально играющую страницу активной. Запрошенная видимость запоминается отдельно;
idle/paused/closed страницы возвращаются к обычному lifecycle. Surface/compositor
останавливаются собственным GeckoView lifecycle; focus не включается. JS-свойства
видимости, PIP и циклы принудительного play не используются.

Temporary audio-focus interruption сохраняет видимость ранее игравшей страницы,
не выставляя playing=true и не удерживая paused wake lock. Иначе вызванный сайтом
pause стирает внутреннее намерение Gecko продолжить после interrupt. Существующий
idle deadline ограничивает такое ожидание десятью минутами. Permanent focus loss,
ручная пауза/stop/close очищают его. Явная системная команда Play и разрешённый
focus resume получают не более пяти секунд ожидания фактического onPlay; timeout
не запускает плеер. Началом воспроизведения считается только callback движка.

Native audio fixture теперь сам вызывает pause при настоящем document.hidden.
Сохраняются сырые visibility/counter и advancing audio-clock probes, ручная пауза,
системное продолжение, natural next-track, private redaction/close. Добавляется
реальный AudioManager transient focus request/abandon с остановкой/продвижением
аудио, без подмены callbacks. Независимый release reader требует эти наблюдения.

Сохранение активности не разрешает фоновой странице открывать native UI:
новый initial-presentation guard требует resumed/focused Activity и видимый
GeckoView выбранной страницы. Прежние проверки session/epoch/profile для результата
диалога остаются; системный chooser не лишается права завершить уже начатый запрос.
Autoplay policy не заменяется этим интерактивным guard. Отдельный native тест
проверяет foreground/background/Home/другую вкладку и сохранение completion scope.

Основание API — [точный Gecko161 source JAR](https://maven.mozilla.org/maven2/org/mozilla/geckoview/geckoview/161.0.20261118180411/geckoview-161.0.20261118180411-sources.jar),
SHA256 `1bce143ea2e4283993369f7876ab694f063fdf7be744d6099d0070fac9c4b072`.
Новый retention и prompt guard ещё требуют compile/native проверки новым exact
source; успешный build91adb8 на них не переносится. Actual YouTube/TECNO остаются
отдельной физической проверкой, а fixture подтверждает описанное поведение движка.

### Source91adb8 — сохранённый частичный отказ Shorts

Run47609359412/1 отменён новым source b288891e; итог cancelled, sourceAccepted=false.
До отмены настоящий Shorts test упал на строке171: недостаточная вертикальная
неоднородность кадров возле нижних капсул. Продвижение media clock и DOM-высота
100lvh до этого условия прошли. Native ZIP15971136817 полностью проверен, но
Shorts PNG/failed.json и final receipt отсутствуют: общий diagnostics pull ещё
не начался при отмене. Тема, численные ranges и причина отказа не установлены.
[Точные логи, hashes и пределы](evidence/mouse662-source7-native-partial.json).

Старый media fixture прошёл пять переходов, native pause/resume и natural next-track;
его JSON отдельно проверен неизменным публичным reader source91adb8. Это не
доказательство нового pause-on-hidden, transient focus и prompt guards b288891e.
Следующий текущий run47610612370 должен сохранить штатные raw diagnostics; новый
полный source ещё не принят. Пороги визуальной проверки не ослаблялись.

### Source b288891e — полные native diagnostics и две адресные правки

Run47610612370/1: build145959214885 SUCCESS, native145960604157 FAILURE.
[Точные raw failures и pixel review](evidence/mouse662-source8-native.json).
failedStages=[shorts-viewport, media-playback], diagnosticsComplete=true. Prompt1,
glass1, layout4 и Boundary1 (все12 cases) прошли. Новый navigation observer09e7
таким образом проверен в настоящем native run; это не whole-source acceptance.

Shorts: light-moving-frame, один loadId, media time2.695977→8.351779s. Full surface
1080×2400, small viewport775 CSS px при DPR60/23; decoded video меняется до y2021.
С y2022 (=округлённый775×60/23) фактически остаётся RGB128. В полосе2114..2261
у x16/1063 четыре ranges55, temporal difference0. Значит декодер не заморожен,
но большие DOM bounds ещё не дают нарисованного видео внизу. Старый fixture
задавал html/body height100%/overflowhidden, меняя только feed на100lvh. В exact
Gecko161 hidden root ограничивает scrollable/composition bounds, а проценты
не расширяются вслед за lvh child. Причинность уточняется повторным native: из
fixture убраны только эти родительские ограничения; feed/dvh/lvh/snap и пороги
range≥60/temporal≥40 сохранены. Добавлены root/body rect и computed overflow.
Product viewport, геометрия стекла и независимый pixel reader не менялись.

Media дошёл до composite manual native Pause assertion после пяти переходов
и actual transient focus request/abandon. Конкретный false-term старый тест не
записал. По коду подтверждён gap: select(player);showOverview() в одном UI update
может поставить requestedVisible=true без последующего GeckoView attach/detach.
Теперь showOverview синхронно сообщает inactive; activate учитывает overview,
closePrivate сначала обновляет presentation. Само воспроизведение по-прежнему
удерживается отдельной media policy. Сохранён прежний Pause/hidden/clock predicate.
Добавлен failure-only dump latest/240 bounded own probes и native media state
перед cleanup; success evidence по-прежнему создаётся только после всех assertions.

После реального отказа stage runner сразу сохраняет incomplete receipt(passed=false)
и делает единственный30s pull уже созданных fixture captures. Ошибка диагностики
не заменяет исходный отказ; независимые UI groups и финальный cleanup сохранены.
Направленный cleanup suite11/11 PASS. JS fixture syntax и whitespace PASS; новую
продуктовую правку ещё должен подтвердить следующий exact compile/native run.

Общий native job budget поднят40→50min при неизменных per-operation deadlines.
Публичная source61 проходила2031s (33m51s); новый Source8 prefix до retained groups
занял1428s (23m48s) с добавленными video/media/focus/prompt groups. Лимит учитывает
полный набор проверок, не добавляет повторов и не смягчает условий приёмки.

### Уточнение владельца: остановка музыки после пяти минут блокировки

В этом чате владелец сообщил, что музыка прекращается примерно через5мин после
выключения экрана, и поручил исправить системную фоновую работу в том же Android62.
Изменения583e83e7, пришедшие в рабочую ветку при восстановлении задачи, сохраняются;
новые проверки и настройки добавляются поверх них, без замены предыдущих правок.

В текущем `mediaPlayback` service нет пятиминутного ограничения играющей сессии.
Partial CPU wake lock имеет60с timeout и продление каждые30с только при фактическом
playing; idle deadline10мин относится к паузе/прерыванию. Это проверка исходников,
а не установление причины на физическом TECNO. Обычная foreground-медиаслужба
соответствует [назначению Android mediaPlayback](https://developer.android.com/develop/background-work/services/fgs/service-types#media).
[Ограничения Doze](https://developer.android.com/training/monitoring-device-state/doze-standby)
и [зависящие от производителя ограничения](https://developer.android.com/develop/background-work/background-tasks/bg-work-restrictions)
не отменяются приложением молча.

Native fixture теперь воспроизводит настоящий600с WAV, отдаваемый кусками из
односекундного PCM-буфера. После перехода в фон AVD отключает эмулированную зарядку,
экран остаётся выключенным не менее360000мс. Примерно каждые30с записываются
актуальные JS sequence/media clock, та же открытая Gecko session, Android PLAYING,
флаг foreground service, фактический `WakeLock.isHeld`, состояние питания/экрана,
Doze и allowlist. Reader требует промежутки≤35с, свежесть probe≤5с и продвижение
аудио как минимум90% наблюдённого времени, без seek/reload/loop. Далее обязательны
прежние focus interruption, ручная Pause/Play, natural next-track, private cleanup.
Батарея восстанавливается в cleanup; whitelist и отключение Doze не используются.
Это локальный HTTP/AVD proof: физический TECNO, реальная сеть YouTube и forced Doze
не объявляются проверенными.

Раздел «Музыка в фоне» показывает текущий ответ Android об оптимизации батареи,
ограничении фоновой работы, энергосбережении и экономии ожидания; данные обновляются
при возвращении в приложение. Доступны собственная системная карточка Mouse и
стандартный список оптимизации батареи. Выбор «Без ограничений»/«Не оптимизировать»
производит пользователь в Android; дополнительных разрешений приложение не получает.

Activity stop явно сообщает скрытое состояние всем своим Gecko sessions; уже
играющая/временно прерванная сессия сохраняет своё отдельное media intent. Возвращение
Activity не запускает все вкладки и не отменяет ручную паузу. Диагностика583e83e7
с240 bounded собственными probe сохранена и дополнена состоянием питания/CPU lock.

Полный native job получает60мин вместо50мин: принятый61 занимал33м51с, новые видео,
media/focus/prompt и теперь6мин locked observation выполняются перед теми же retained
группами. Deadlines отдельных действий и все условия успеха сохранены. В live log
добавлены начало/итог/время каждой группы. Требуется новый полный exact-source run,
signed661→662 и проверка опубликованных bytes перед объявлением выпуска готовым.

### Source583e — отмена до нативных сценариев; сохранение имён кадров

Source `583e83e7bafbd463cb7efdcb241a59a6e660a6cb`, run47613841848/1:
build145969358181 SUCCESS, native145971134474 CANCELLED на подготовке AVD,
до запуска instrumentation. Native artifact и receipt отсутствуют; это не отказ
и не успех медиасценариев. [Точные terminal API/log результаты](evidence/mouse662-source9-cancelled.json).
Следующий source `a38592226749140ab1b6dd42be447dfea1164281` сохраняет эти правки
и добавляет описанное выше шестиминутное наблюдение.

Read-only review дополнения обнаружил перезапись переменной имени PNG при обходе
root/body в независимом Shorts reader. Входные PNG, SHA и pixel predicates уже
проверялись по правильным именам, но возвращаемый список ошибочно содержал `body`.
Внутренняя переменная переименована; существующий positive test теперь требует
точный упорядоченный список всех восьми файлов. До правки он воспроизвёл дефект,
после неё focused playback suite24/24 PASS. Продуктовый APK-код этой правкой не
изменяется; требуется полный новый source run с исправленным reader.

### Дополнение владельца: лёгкий плеер и прямой переход к источнику

06.12 владелец дополнительно поручил показать понятный источник музыки и лёгкое
управление при сёрфинге, в системной шторке и на экране блокировки. Возвращение
из медиауведомления должно открывать само играющее окно, без промежуточного Дома.
Это входит в тот же разрешённый к публикации Android6.0.62.

Контракт дополнения:

- В Mouse — компактная капсула существующего стекла, название и источник,
  pause/play, доступные самому сайту previous/next/seek, явная остановка.
  На текущей странице источника и в fullscreen она не дублирует её собственные
  controls; в другом окне/Доме показывает, откуда идёт звук.
- Капсула не меняет размер GeckoSurface. Фактический верх её bounds учитывается
  в запасе прокрутки, чтобы последние элементы сайта оставались достижимыми.
- Системная карточка использует MediaSession/MediaStyle и действительные
  capabilities. Её фон/геометрию рисует Android; прозрачное системное наложение
  и дополнительные overlay permissions не требуются.
- Нажатие на источник или системную карточку выбирает существующее окно и его
  комнату, не загружает URL повторно и не запускает поставленную на паузу музыку.
  Команда привязана к живой сессии; закрытый источник/старый процесс не воскресает.
- Приватные URL, названия и исполнители не раскрываются в системной карточке.
  Существующие lock/focus/playlist/cleanup и шестиминутные проверки сохраняются.

Системные ограничения оформления и команды подтверждены официальными Android
документами [Media controls](https://developer.android.com/media/implement/surfaces/mobile),
[MediaStyle](https://developer.android.com/reference/android/app/Notification.MediaStyle)
и [custom notifications](https://developer.android.com/develop/ui/views/notifications/custom-notification).

На момент дополнения source733f93bd, run47614898176/1: build145972758430 SUCCESS,
native145974414286 ещё выполняется. Sourcea385/run47614483032 отменён при новом
push733 до native. Проверенный unsigned ZIP15973172561 (271542780B,
SHA256165ae8e1523343907f49d27ea931865253c9426941e647f192c9976fe7f65e7b)
относится к733 и не доказывает новое дополнение. Для выпуска будет использован
полный успешный прогон окончательного source с плеером и новая подписанная
проверка661→662; общий успех и публикация пока не заявлены.

### Source733f — видео и длительный звук подтверждены; сбой перехода между треками

Source `733f93bd1a0db6f4dc517a1030bf6faf8e07cf83`, run47614898176/1:
build145972758430 SUCCESS, native145974414286 FAILURE. Единственный failedStage —
media-playback; диагностика полная, без ошибок сбора. [Raw evidence и независимые
частичные проверки](evidence/mouse662-source11-native.json). Остальные retained
группы после раннего UI batch не запускались; whole-source acceptance отсутствует.

Shorts прошёл обе темы, все восемь связанных по SHA кадров и настоящие swipe/tap.
Независимый reader пересчитал вертикальные ranges185/184/187/187 в светлой теме,
186/185/187/187 в тёмной и temporal RGB difference92.06644 в обеих при прежних
порогах60/40. Реальное видео продолжается под/вокруг нижних капсул без растяжения
строки. Авторский100dvh сохраняет свой серый фон ниже фактического края. Chrome,
prompt, glass, layout и все12 boundary cases также прошли отдельно.

Long-lock запись содержит13 фактических наблюдений за360445мс: media time
9.343124→369.826312с, прирост360.483188с. Интервалы30033–30039мс, максимальный
возраст probe278мс; все наблюдения подтверждают одну открытую Gecko session,
PLAYING, foreground service, удержанный CPU wake lock, питание от эмулированной
батареи и выключенный экран. Doze и battery exemption оставались false. Это
локальный HTTP/AVD результат, не физический телефон или реальная сеть YouTube.

Полный media test дошёл через focus interruption и ручные Pause/Play до очереди,
но упал на natural next-track. Сырые probes показывают track0/t600/endedEvents1,
затем track1/t0/paused=true/hidden=true, hiddenPauseEvents2. При отказе та же сессия
открыта, Android playback stateSTOPPED, CPU lock освобождён; foreground service
ещё жив в своём ограниченном grace. Немедленное снятие активности при engine
pause/stop/deactivate между треками вызывает настоящий pause-on-hidden страницы.

Исправление добавляет только короткое пятисекундное удержание видимости после
ранее подтверждённого воспроизведения на переходе между треками. Оно не выставляет
playing, не удерживает CPU wake lock и не вызывает play; повторные callbacks не
продлевают срок. Явные Pause/Stop, отключение наушников, закрытие и permanent focus
loss снимают его сразу. Новый actual onPlay заменяет ожидание воспроизведением;
по истечении срока активность снимается. Прежний native fixture, шесть минут,
ручная пауза, автоматический следующий трек и все пороги сохраняются; нужен новый
полный source run и затем подписанное661→662 обновление.

### Дополнение владельца — управление источником при сёрфинге

В ту же62 включён компактный стеклянный плеер над поиском: название, host и
заголовок исходного окна, Pause/Play, Stop и поддерживаемые сайтом Previous/Next.
Он виден на другой странице и в Доме; на самом источнике, при клавиатуре,
fullscreen, открытой панели или несовпадающем private-режиме скрыт. Кнопки48dp,
минимальная высота без перемотки64dp; один прежний bounded glass sampler, без фонового таймера,
сетевой обложки и разрешения overlay. Полная Gecko surface сохранена; safe inset
для настоящего подвала учитывает измеренный верх плеера и прежний зазор32dp.

Нажатие источника выбирает ту же живую session/комнату/окно без Дома, URL reload
или autoplay. Android MediaSession и MediaStyle используют тот же source-bound
immutable PendingIntent; native seek/transport зависят от реальных возможностей
сайта. SystemUI оформляет шторку/экран блокировки, собственное стекло рисуется в
Mouse. После закрытия источника или смены процесса старый intent не создаёт окно
и не запускает звук; private metadata не раскрывается в уведомлении.

Принят incoming44 handoff policy без дублирующего state machine; новый snapshot
различает настоящее playing, focus interruption и короткое ожидание next-track.
В последнем случае системное состояние BUFFERING, CPU lock не удерживается,
кнопка Pause отменяет ожидание; прежний audio focus сохраняется только в пределах
одного пятисекундного срока. Новое focus loss отменяет его немедленно.

Native gate расширен реальными PNG/XML плеера на другой странице/в Доме/на
паузе/после resume, настоящим footer scroll/tap, возвратом на тот же document
и отправкой notification contentIntent после unlock. Этот последний вызов
проверяет PendingIntent, не выдаётся за физический tap SystemUI. После закрытия
источника тот же intent должен быть инертным. Десять оригинальных PNG/XML
проверяются source и release readers по размерам, SHA256, hierarchy, геометрии,
идентичности document/session и последовательности real media probes. Прежние
шесть минут, focus, natural playlist, private cleanup и signed661→662 обязательны.
Локальная Kotlin2.4.21 компиляция чистой логики и28 JUnit tests пройдены; полная
Android/Gecko компиляция и новый native run ещё требуются перед публикацией.

### Завершение плеера: перемотка, читаемость стекла и отдельный срок службы

Source `c72d67ac7188f5b8db1d426d5776661d117652a0`, run47618884577/1:
build145985232954 SUCCESS; native145987813988 на момент этой записи ещё выполняется.
Source44f/run47618128735 отменён новым push после успешного build145982862949;
его native145984826869 отменён до harness и не создал native artifact. Это не
результат приёмки handoff. Оба запуска сохраняются в истории.

В окончательный исходный кандидат включены следующие исправления поверх c72:

- Под существующим рядом плеера — одна дорожка перемотки4dp с ручкой12dp и
  областью управления48dp. Она появляется только при поддержке seek и конечной
  положительной длительности. Жест меняет локальную позицию; ровно одна команда
  уходит живому источнику при завершении жеста/keyboard/accessibility commit.
  Фонового таймера, перезапуска, извлечения URL или второго плеера нет.
- Плеер и адрес выбирают цвет текста по своим областям одного существующего
  размытого кадра. Подпись источника использует полный цвет текста. Чистые тесты
  проверяют противоположные чёрную/белую области, обратный порядок, дробное
  масштабирование и отказ от непокрытого sample;4/4 JUnit PASS.
- Пока реальные bounds ещё не получены, панель с перемоткой учитывается как112dp;
  далее запас страницы вычисляется по фактическому верху плеера. Сетка Дома
  остаётся в своей прокручиваемой области над панелью. GeckoSurface не уменьшается.
- Истечение пятисекундного ожидания следующего трека освобождает видимость,
  сохраняя отдельный ограниченный grace медиаслужбы. Уже запланированный demote
  не продлевается; handoff не удерживает CPU lock. Явные Pause/Stop и очистка
  владельца по-прежнему отменяют ожидание сразу.

Native proof выполняет один настоящий ACTION_SET_PROGRESS на видимом Slider,
сохраняет его реальный range/actions и независимо наблюдает скачок часов
HTMLAudioElement к30/90с. Требуются тот же document/source/session, свежие probes,
не менее8с перемотки сверх обычного продвижения и все10 оригинальных PNG/XML.
Прежний HTML fixture,6мин lock, focus, natural playlist, private cleanup,
footer/source/notification return и пределы проверки не изменены.

Matching release readers опубликованы в `6fe7dc932dc4758bccbaa468a16dae46210dc092`,
tree `80ffa94a25d07d77ae5cd7f5ebfa82ddb3238655`: source-focused34/34,
release-focused48/48, полный release suite190/190 PASS. Заморожены928 файлов
reader/workflow. Оба pin по-прежнему выключены; фактические disabled preflight
run47620333913/1 и47620333946/1 SUCCESS, signing/publication/site SKIPPED.
Новый source ещё должен пройти полную Android/native проверку; после неё нужны
подписанное обновление661→662, независимая проверка exact bytes и публикация.
Физический телефон и сетевое воспроизведение YouTube здесь не проверялись.

### Начальные команды Gecko и время жизни capabilities

Проверен именно Gecko161 из зависимости проекта, revision
`9c70d5d48c866afc2e581d6b7ff6de98a1371d99`. Его
[MediaController](https://github.com/mozilla-firefox/firefox/blob/9c70d5d48c866afc2e581d6b7ff6de98a1371d99/dom/media/mediacontrol/MediaController.cpp)
начинает с встроенных Play/Pause/Stop/Seek/Focus; `supportedkeyschange` возникает
только при изменении набора. [GeckoViewMediaControl](https://github.com/mozilla-firefox/firefox/blob/9c70d5d48c866afc2e581d6b7ff6de98a1371d99/mobile/android/modules/geckoview/GeckoViewMediaControl.sys.mjs)
передаёт Features только по этому событию, а публичный
[MediaSession.java](https://github.com/mozilla-firefox/firefox/blob/9c70d5d48c866afc2e581d6b7ff6de98a1371d99/mobile/android/geckoview/src/main/java/org/mozilla/geckoview/MediaSession.java)
не имеет getter/request для начального snapshot. Поэтому отсутствие callback
нельзя трактовать как подтверждённый NONE у обычного audio без custom handlers.

До первого отчёта используется только подтверждённый встроенный набор этого
движка. Любой реальный onFeatures, включая0/NONE, заменяет его целиком.
Next/Previous/SkipAd без отчёта не включаются. Cache принадлежит конкретной
owned GeckoSession, принимает её отчёты до activation/после deactivation и не
сбрасывает неизменившиеся команды при паузе или переходе между треками. Новая
session получает новый cache. Сам callback не объявляет playing и не вызывает
play; команды остаются привязаны к живому источнику.

Engine снимает custom actions при разрушении/деактивации document media session
и сообщает изменившийся набор. Metadata/position имеют отдельное повторное
уведомление при activation; их guards здесь сохранены. Длительность для Slider
по-прежнему берётся из фактического PositionState, без значений из fixture.
Для различия unknown/report NONE, точной замены, позднего/раннего report и
новой owned session пройдены6 pure Kotlin/JUnit tests. Это исправление по
проверенным исходникам; его фактическая работа также должна пройти неизменённый
native audio fixture в окончательном source run.

### Sourcec72: фактический отказ доступности кнопок, до длительного звука

Run47618884577/1 завершён: build145985232954 SUCCESS,
native145987813988 FAILURE. Единственный failed early stage — media-playback;
Shorts, prompt, glass, layout и boundaries прошли. [Точные API/raw bindings](evidence/mouse662-source13-native.json).
Native ZIP15975368004:25424213B, SHA256
`5b0fd58b91d469538a8193aef9b870b3f183c24242dd3c066eb48d636b275437`;
проверены все369 членов. JUnit24.96с, wrapper27.522с.

Отказ — объединённая проверка enabled/clickable для source/toggle/stop на первой
карточке другого окна, после успешной проверки title/host. Аудио в тот момент
действительно шло:8.014479с из600, paused=false, visible, AndroidPLAYING,
foreground и CPU lock действуют. Шесть UI boolean отдельно не были записаны;
конкретную выключенную кнопку измеренно назвать нельзя. Source review выше
подтвердил разрыв initial capabilities, влияющий на canPause/toggle, и устранил
его. В следующем прогоне assertion печатает все шесть значений, а failure record
содержит реальные feature mask/duration/position для точной диагностики.

В c72 не достигнуты6мин lock, focus, natural handoff, private cleanup и retained
группы; player PNG/XML ещё не созданы. Приёмка предыдущего733 по отдельным
сценариям не заменяет новый полный прогон исправленного кандидата.

### Точная диагностика до cleanup и ранняя остановка при отказе медиа

Дополнительно к входящему bd6476 native test сохраняет каждый enabled/clickable
и реальные capabilities до assertion, называет конкретный отказавший control,
пишет исходные failure PNG/XML до @After и обходит не более84 action nodes.
Диагностические операции независимы; исходное исключение остаётся фатальным.
Stale failure captures удаляются перед запуском. Условия принятия не ослаблены.

Harness останавливается сразу после fatal media gate, сохранив checkpoint и
окончательную диагностику. В source13 остальные UI-проверки после уже известного
отказа заняли ещё11мин; теперь при таком отказе они не задерживают исправление.
Успешный run обязан пройти все прежние группы в том же порядке; обязательные
source/release readers, шесть минут и playlist handoff сохраняются. Проверка
cleanup11/11 пройдена, независимый review не обнаружил пути к false success.

### Текущая позиция на видимом ползунке

В pinned HTMLMediaElement позиция сообщается при play/pause, seek и изменении
rate, а не на каждом timeupdate. Поэтому исходный Slider только с positionMs
мог застывать между callbacks. Отображаемая позиция теперь вычисляется из
настоящих positionMs, positionUpdatedAtMs и playbackRate, ограничивается
реальной duration и не двигается при паузе. Состояние playback не меняется.

Обновление1Гц существует только внутри видимой строки seek при playing и
Activity STARTED. При скрытии строки, остановке Activity или паузе coroutine
отменяется. Drag preview имеет приоритет; одна команда seek при завершении
сохранена. Новых PixelCopy, сетевых запросов или фоновых часов нет.

Чистая функция скомпилирована Kotlin2.4.21;4/4 JUnit PASS для скорости, паузы,
границ длительности, больших значений и некорректных параметров. После одного
реального native seek тест читает настоящий SeekBar дважды с интервалом не
менее1.2с, требует движения и соответствия независимым HTMLAudioElement probes
той же session. Сырые наблюдения записываются в seek.positionObservations.
Reader/schema6fe7dc не меняются; новый assertion обязан пройти в полном native
тесте. Независимый review UI/native выполнен; фактический новый CI ещё требуется.

### Source15 — фактический seek принят, отказ live readback и свайпа Shorts

Source `c1e60a2b7f745a73f1409b746f965f02ee4646ba`, run47622670995/1:
build145997062131 SUCCESS, native145999606009 FAILURE. Build/package/Flash
проверены отдельно; это не приёмка полного кандидата. Native ZIP15977260498:
16629867B, SHA256 `2c992e23ab7731a39fc85bb13e12f02591fbaee74804aa62aed262d7474345c3`.
Проверены CRC/SHA256 всех329 членов и совпадение извлечённых файлов.
[API, raw bindings и измерения](evidence/mouse662-source15-native.json).

Welcome/avatars/chrome прошли. Shorts отказал на `light-swipe`: один жест
от1800 до600 на Surface2400px закончился на первом играющем ролике. До него
зафиксированы движущиеся кадры и полный размер Surface. Длина жеста1200px
равна половине фактической карточки. Touch slop и скорость отпускания в этом
архиве не записаны; конкретную траекторию APZ по нему восстановить нельзя.
Следующий native test использует один жест1500px, дальше середины карточки,
и сохраняет ограниченные реальные touch/scroll observations. Второй ролик,
его время, нажатие, пиксели и обе темы остаются обязательными.

Media отказал через45.82с wrapper/40.778с JUnit на проверке соответствия
видимого RangeInfo фактическому audio clock с допуском1500мс. Source/toggle/stop
измеренно enabled/clickable; features575, canSeek=true. Единственный настоящий
seek достиг источника: probe15.316604с →90с за350мс, затем93.902582с;
paused=false, тот же document, AndroidPLAYING, foreground и CPU lock действуют.
Следующая проверка продвижения ручки ещё не началась;6мин lock, focus, handoff,
notification/private gates не достигнуты. После fatal media остальные UI и
retained группы не запускались, исходный отказ сохранён.

В обоих XML — до seek и в failure — bounds дочернего thumb одинаковы:
`[56,1953][182,2079]`. В более позднем live nodeState того же failure JSON они
уже `[175,1953][301,2079]`; PNG также показывает сдвинутую ручку. Таким образом,
старую геометрию hierarchy видно непосредственно. Значения RangeInfo в момент
assertion, rate, position timestamp и lifecycle тогда не записывались: stale
range остаётся выводом по связанным наблюдениям, застывший UI не установлен.

Следующее исправление ограничено наблюдателем: перед каждым live range read
вызывается штатный [AccessibilityNodeInfo.refresh](https://developer.android.com/reference/android/view/accessibility/AccessibilityNodeInfo#refresh()),
обязательны успешный результат и прежние package/tag. До assertion сохраняются
последние32 реальных считывания range/stateDescription, timestamps, controller/
NowPlaying и lifecycle; failure PNG/XML по-прежнему снимаются до cleanup.
Порог1500мс, сроки3/5с, единственная seek-команда и все прежние media gates не
меняются. Производственный плеер и его часы в этом исправлении не изменены.

Входящий release reader `aa910a38a2bdc9e627320385f972628616125412` добавляет
независимую строгую проверку двух `positionObservations`; она сохранена при
объединении с новым Shorts reader. Успешный native proof сохраняет прежнюю форму
этих наблюдений. Полный новый source/native и signed661→662 ещё обязательны;
ни source15, ни этот локальный исправленный тест не разрешают включать pins.

### Source16 — native media PASS, отказ независимого reader на paused XML

Source `0aa0913ec573ff83ed7075291b7196515dc19fce`, run47625000506/1:
build146004353489 SUCCESS; native146005551917 FAILURE. Оригинальный ZIP15977951346:
19804333B, SHA256 `71aae34d127cff1d9dc075d1ca8a1ccae8cd14944badc639badf1f2cd4d28889`.
Все296 членов проверены по CRC/SHA256 и сопоставлены с извлечёнными bytes.
[API, исходные captures и точные результаты](evidence/mouse662-source16-native.json).

Shorts прошёл native1test79.593с и host reader; полная группа115.237с. Media
native1test также прошёл —453.719с. Новый fresh range readback наблюдал90093→91094мс
за1303мс при независимом audio90→91.252333с. Один seek и допуски сохранены.
Звук при выключенном экране наблюдался360568мс в13 samples, батарея отключена
от питания эмулятора; реальный CPU lock удерживался. После этого прошли focus,
системные и собственные Pause/Play, открытие источника, stale intent и private
cleanup. Естественный handoff: track0/597с →track1/1.613604с после настоящего
ended event, при выключенном экране и той же session.

Whole media gate не принят. После JUnit независимый reader16dd262 отказал на
`home62-media-player-paused.xml`: в исходном XML toggle всё ещё подписан `Pause`,
тогда как его PNG показывает треугольник Play, raw JSON содержит `playing=false`
и живой `toggleText=Play`; audio действительно удерживал паузу2966мс. Other,
Home и resumed XML содержат правильный Pause. Original proof и captures не
изменялись. Отдельный диагностический обход400 исходных predicates обнаружил
только этот отказ; его возвращаемый verdict отброшен, это не путь к приёмке.

Исправлен только сборщик native evidence. Публичный
[UiAutomation.clearCache](https://developer.android.com/reference/android/app/UiAutomation#clearCache())
доступен с API34; native gate использует эмулятор API36. Перед чтением player nodes и
dumpWindowHierarchy cache очищается с обязательным `true`. Сразу после capture
bounded XmlPullParser проверяет оригинальные package/tag, наличие одной player/
toggle, enabled/clickable и подпись для фактического состояния. При расхождении
тест завершается ошибкой и сохраняет диагностику; XML не переписывается и capture
не подменяется. Производственный UI/звук, readers, один seek,6мин и все остальные
пороги остаются прежними.

Из-за fatal host media gate prompt/glass/layout/boundaries и retained группы
этого run не запускались. Full source остаётся FAILURE, pins выключены. Нужны
новый полный successful native run и signed661→662 с проверкой exact bytes;
локальный emulator fixture не подтверждает физический TECNO, YouTube/streaming,
forced Doze или tap в SystemUI.


### Source17 — новые media/UI gates PASS; два отказа оставшихся проверок

Source `f79d890a3cce4283ad25a46c9f60996929c27f03`, run47627282140/1:
build146011524083 SUCCESS; native146013106687 FAILURE. Полный исходный ZIP15980086029:
64173726B, SHA256 `0bfc3e0bdd389cfeaf14fd1f2bf585cf440e1dc3ab31657c621c87fa144ed845`.
Проверены963 члена, CRC/SHA256 и82250064 распакованных байта.
[API, receipt, исходные файлы и точные измерения](evidence/mouse662-source17-native.json).

Прошли18 из20 запущенных host-групп, включая все новые media/Shorts/chrome,
prompt/glass/layout/12 boundary cases/search. Media: native1test447.579с,
вся группа466.429с; неизменённый строгий reader принял доказательства. Lock:
360658мс,13 samples, реальный audio clock продвинулся на360.630458с; экран
выключен, эмулятор на батарее, foreground service и CPU lock удерживались.
Paused XML теперь содержит Play, resumed —Pause, согласованно с PNG и actual
playback. Прошли focus, системные и собственные Pause/Play, один seek и два
живых range readback, открытие той же вкладки без Дома/перезагрузки, source-bound
notification intent, stale/private cleanup и полный Surface с доступным подвалом.
Естественный handoff: track0/597с →track1/1.66125с после ended event при screenOff.
Shorts: native1test50.234с, host80.172с; обе темы и8 original captures приняты.

`home` отказал только в `test02RealFilterCancellation`: ожидаемые0 сетевых
запросов `/ads/custom_ads.js`, фактически1; остальные5 тестов группы прошли.
[Upstream commit4130df1](https://github.com/easylist/easylist/commit/4130df197b53f7f8a72037e12214287b926de3e4)
удалил правило05.12.2026 в23:57:46UTC, до этого CI. Отдельное воспроизведение
production matcher/adapter с bundled и фактически загруженными official lists
version202612060902 подтвердило: старый URL блокируется bundled, но разрешён
текущими; `/ads/slideup.js` блокируется обоими наборами, site exception разрешает
оба. Точные активные subscription/cache bytes и SHA внутри source17 CI не
сохранены: это подтверждённое воспроизведение устаревшей зависимости fixture,
а не установленный exact SHA применённого в CI списка. Изменён только URL
native/Node fixture и формулировка active policy. Нулевые реальные запросы,
media, исключение сайта, повторное включение и Activity recreation сохранены;
8/8 focused Node tests PASS. Production filter не изменён.

`update-button` отказал на `HomeUpdateNativeTest.kt:186`: явный expected662
для candidate, тогда как реальный feed/descriptor содержит663/6.0.63. Installed
package и пройденные BuildConfig assertions подтверждают baseline662/6.0.62.
Исправлена одна строка expected candidate на663;19/19 существующих host updater
tests PASS. Остальные native/fixture/feed/after-install/Settings ожидания уже
согласованы с662→663. В этом run успел завершиться только GET feed; APK ещё
не скачивался, system install и сохранность после обновления не проверялись.

Отдельный process-restart не запускался: он по-прежнему зависит от успешной
Home-группы. Whole source17 остаётся FAILURE; исходные proofs не переписывались,
pins выключены, публичная версия61. Следующий полный source/native должен
пройти обе исправленные проверки и retained gates, затем обязателен signed661→662.
API36 emulator/local audio не подтверждает физический TECNO, YouTube/remote
streaming, forced Doze или реальный tap в шторке SystemUI.

### Source18 — медиасессия и UI PASS, недостаточный интервал двух Shorts observations

Source `aadfe6220c8a35186db7867027091d09db33fa7f`, run47632130571/1:
build146026858325 SUCCESS; native146028286334 FAILURE. ZIP15981531962:
20630860B, SHA256 `0b8c4c6ea38b633122e5a319fb06c32c719057221eb6a3d2a574859e9b52d749`.
Проверены CRC/SHA256 всех377 членов и27936475 распакованных байт.
[API, original proof и точные измерения](evidence/mouse662-source18-native.json).

Прошли8 из9 запущенных UI-групп: welcome, avatars, chrome, media, prompt,
glass, layout и12 boundaries. Независимый повтор frozen media reader16dd262
также принимает исходный media proof и10 original PNG/XML; lock360508мс.
Shorts остановился до свайпа, второго ролика и тёмной темы. Retained группы,
включая исправленные filter/update tests, ещё не запускались.

В `light-moving-frame` сохранены first5.250с/seq43, advanced8.083с/seq56,
затем last8.969217с/seq61. Один loadId/index0, paused=false, readyState4.
Разница первых двух2.833с меньше обязательных3; последующее продвижение
ещё0.886217с подтверждает продолжающееся воспроизведение. Два original PNG
проверены независимо: lower-band ranges185/184/187/187, temporal difference
92.06644144 при прежних порогах60/40. Runtime pause/freeze этим отказом не установлен.

Первое ожидание проверяло фазу до `capture()`, тогда как DOM сохранялся после
получения геометрии и PNG. Второе ожидание разрешало любое время6.5..9.5с,
включая8.083, хотя фактически сохранённый first уже5.250. Оно теперь дополнительно
требует3с относительно сохранённого first. Конечный assert3с, диапазон6.5..9.5,
20-секундные deadlines,60/40 pixels, asset, JS и один настоящий swipe сохранены.
В capture добавлены только четыре пассивные monotonic timestamps; нет повторных
captures, seek или перезапуска видео. Frozen readers допускают диагностическое
поле без изменений. По старому proof точная задержка capture и вся история
промежуточных циклов не восстанавливаются.

Production APK остался побайтно тем же, что source17: SHA256
`02a122af1bba46a94718368d55883162b42bd0c6e404d766544aa9620195e9c1`.
Whole source18 остаётся FAILURE, pins выключены, публичная база61. Следующий
полный native и подписанный661→662 обязательны; физический YouTube не заявлен.


### Интеграция параллельного A2 — дополнительные capture guards и retained диагностика

Предыдущий раздел Source18 сохранён из параллельного коммита
`a2e33569e185ea8a92199b1dd49bcb42bf60fba0` как история узкой коррекции relative wait
и пассивных timestamps. [Его отдельный отчёт](evidence/mouse662-source18-native-peer.json)
сохранён побайтно. [Основной расширенный отчёт](evidence/mouse662-source18-native.json)
содержит исходные bindings, media metrics и текущий более строгий follow-up.
Утверждение прежнего узкого предложения о неизменных readers относится только
к нему; интегрированная версия добавляет host reader phase guards.

Relative wait≥captured first+3с и пассивные timestamps A2 сохранены. Дополнительно
готовность реального кадра проверяется после native geometry, непосредственно
перед единственным screenshot; DOM читается сразу после него, до последующей
main-thread/file/decode работы. Native и host reader требуют first в[0.6,6),
advanced в[6.5,12), без wrap, и прежнюю разницу≥3с.10/10 focused Shorts tests PASS,
включая отказ исходных5.25→8.083 и принятие точной границы5.25→8.25. Pixel60/40,
asset/JS, один swipe, второй ролик, tap и обе темы остаются обязательными.
Задержка отдельных capture операций в исходном failed proof не измерена;
новые timestamps не восстанавливают её задним числом.

Убран только post-UI early abort, который в source18 оставил12 retained-групп
без запуска. Независимые Search/Home/updater и остальные группы теперь дают
результат в том же run даже при UI-ошибке; прежняя ошибка сохраняется в finalFAIL.
Chrome/media early abort, зависимость process-restart от успешного Home, порядок,
сроки и final `assert not failures` перед `passed=True` не изменены.12/12 cleanup
tests PASS: новый regression исполняет actual scheduler+gate со stub operations,
проверяя продолжение, обязательный finalFAIL и прежние зависимости.

Полный обязательный локальный release-reader suite —195/195 PASS. Это не новый
native запуск: source18 остаётся FAILURE,8/9 групп прошли,12 retained не достигнуты;
исправления filter/updater из source17 ещё требуют native подтверждения. Pins
выключены. Нужны новый полный source/native, signed661→662 и отдельная публикация.


### Source19 отменён; Source20 CI PASS, независимая визуальная приёмка не завершена

Source19 `a2e33569`/run47635923220/1: build SUCCESS, native CANCELLED после
поступления следующей версии. Его частичный native ZIP содержит28 members,
без итогового receipt; source19 не принят. Причина cancellation отдельно не
установлена. Исходные API/ZIP и member ledger сохранены в рабочей коллекции.

Source20 `c364366ad724350ac1f5bb6abefd3fff0fd48c6f`/run47636618415/1:
build146041203774 и native146043124790 SUCCESS. Все21 stages completed=true,
failedStages=[]; native41м28с. Полный ZIP15983593987:35760192B,
SHA256 `1df6d05bafde68003fed201d67d817beffdb1845c3e716b5a47f24ff7f3e4e2f`,
525 members, CRC/SHA/extraction/API bindings проверены. Замороженный fa3c801
reader также принял raw suite;195 release refusal tests прошли.

Однако независимый просмотр originals обнаружил расхождение PNG/DOM.
[Точный отчёт и bindings](evidence/mouse662-source20-independent-review.json).
Light-first ещё показывает Use full viewport и authored dvh gray:99.8739264%
RGB-пикселей области[0,128,1080,2310) совпадают с dvh, включая gray128 при
y2150/2200 на x16/1063. Связанный DOM уже lvh. Общий band range144/146 и
разница55.91554 проходят старый predicate из-за цветных верхних36 строк,
но не подтверждают полное видео во всей полосе. Dark-next PNG фиксирует
промежуточное положение control2, тогда как DOM уже описывает settled card.

Это установленный недостаток capture/readiness и полноты pixel predicate,
не доказательство дефекта production viewport. Advanced кадры обеих тем и
пара dark first/advanced показывают настоящее видео под капсулами. Media
прошло360500мс lock с продвижением360.497417с; Home/process-restart и реальное
fixture обновление662→663 с UID/данными прошли. Это не signed production661→662.
Production APK по-прежнему SHA02a122af…95e9c1; physical/YouTube/forcedDoze claims
не делаются. Автоматический PASS сохранён как факт, но signing approval=false
до исправления синхронизации и проверки реально нарисованной области. Pins
по этому source не активированы; подготовка и публикация ещё не выполнялись.


### Исправление capture/readiness после независимого отказа Source20

Меняются только native Shorts test, его независимый reader и адресные regression
cases. Production viewport/media runtime и сам12-секундный VP8 asset неизменны.
После перехода в100lvh и после настоящих swipe+tap второй карточки observer ждёт
следующий наблюдаемый естественный цикл. Новых play/seek/reload нет; каждый wait
сохраняет20-секундный deadline. Baseline — отдельный JSON snapshot, не ссылка
на изменяемые frame fields. First/advanced должны оставаться в одном цикле и
продвинуть currentTime и RVFC mediaTime минимум на3с. Один основной PNG на state;
ошибочный PNG сохраняется, повторного подбора подходящего снимка нет.

RVFC сохраняет selected-frame mediaTime/presentedFrames/cycle и время наблюдения.
Он не является Android presentation fence. Реальное изображение отдельно проверяют
пиксели: каждая строка обеих боковых полос first/advanced/next должна иметь chroma>24
(весь допустимый диапазон authoredgray128±12); прежние range60/temporal40 сохранены.
Чёрная рамка и белые внутренние точки Card control должны находиться на измеренном
DOM-прямоугольнике. Next требует конечного snap<=1px и прежнего video rect<=1.5px.
Сохраняются before/after probes и capture timings; stale/несогласованные данные
вызывают отказ, а не переписываются.

Новые helpers отдельно проверены на16 originals: все8 Source17 и6 корректных
Source20 проходят; light-first Source20 отклоняется за gray/control, dark-next
за control geometry. Регрессионный partial-gray пример сначала сохраняет успех
старых60/40, затем получает отказ нового построчного predicate. Focused suite:
42 tests,62.876s,OK (один запуск); Python AST/diff и синтаксис реального inlineJS
через node --check PASS. Независимый review frozen тройки не обнаружил blockers.
Новая компиляция и реальный полный native ещё обязательны. Source20 не принимается
для подписи по прежнему automated PASS; raw evidence и manual отказ не переписаны.


### Source21 —20/21 PASS, установлена ошибка счётчика кадров теста

Source `10fca2d8c4542390387c0fe83019175a5d43b156`, run47643416927/1:
build146062732262 SUCCESS, native146064432870 FAILURE за50м51с. Единственный
отказ —shorts-viewport; остальные20 групп прошли, диагностика полная. Полный
native ZIP15986719630:33764792B, SHA256
`e896855a8e537eb50e1241eb1c05c6b37801c87d5d6d57e703c0c0c089a18ac3`;
587 members, CRC/SHA/API/extraction bindings проверены. [Точный отчёт](evidence/mouse662-source21-native.json).

Ошибка возникла до первого основного full-height PNG: observer ожидал сброса
RVFC mediaTime после естественного повторения. В actual raw baseline HTMLtime
4.455473/rawPTS4.417/frames54/cycle0; последний probe HTMLtime3.569973/rawPTS27.5/
frames331/cycle0. Исходный predicate отвергает raw>=12, а счётчик ждёт паденияPTS,
которого на этом пути Gecko нет. Между probes представлены277 кадров, rawPTS
продвинулся23.083с; это не установленное зависание видео. Diagnostic PNG уже
содержит full-height видео: minchroma68/77 на148 строках обеих боковых полос,
Card control blackMax0/whiteMin255. Этот diagnostic не заменяет отсутствующие
first/advanced/next и тёмную тему, source21 остаётся FAILURE.

Цепочка в официальном Gecko revision `9c70d5d48c866afc2e581d6b7ff6de98a1371d99`
подтверждает накопительный RVFC timestamp: [очередь корректирует mTime](https://github.com/mozilla-firefox/firefox/blob/9c70d5d48c866afc2e581d6b7ff6de98a1371d99/dom/media/MediaQueue.h#L73-L89),
[RVFC возвращает этот timestamp](https://github.com/mozilla-firefox/firefox/blob/9c70d5d48c866afc2e581d6b7ff6de98a1371d99/dom/media/mediaelement/HTMLVideoElement.cpp#L886-L890),
а [HTML playback clock нормализуется отдельно](https://github.com/mozilla-firefox/firefox/blob/9c70d5d48c866afc2e581d6b7ff6de98a1371d99/dom/media/MediaDecoderStateMachine.cpp#L4853-L4892).
Для неизменного video-only fixture ffprobe:144frames/12fps; lastPTS11.917+
frameDuration0.083=12.000, containerDuration12.000. Поэтому27.5%12=3.5 и
разница с HTMLtime равна0.069973с. Равенство decoded/HTML duration для произвольных
медиа не заявляется.

Коррекция сохраняет исходный frame.mediaTime, добавляя фактическую duration,
явно вычисленные phaseTime/cycle и их независимую проверку. Native/host требуют
монотонный rawPTS, прежние≥3с по HTML/phase/raw, один цикл для first/advanced и
ровно следующий цикл после layout/tap.20с deadlines, все pixel60/40/whole-band/
control guards, один основной PNG, обе темы и настоящий swipe сохраняются.
В source CI дополнительно исполняется извлечённый actual JS observer на четырёх
сохранённых raw точках source21 и отдельно обозначенных synthetic loop boundaries.
Production runtime и APK не изменяются. Локальная проверка и новый полный native
ещё обязательны; pins выключены.

Независимая проверка media source21:13 locked samples за360498мс, audio105.767020
→466.454666 (+360.687646с), maxprobeage280мс. Focus/системные controls/мини-плеер,
seek/source returns, Home/process restart и fixture662→663 прошли по своим raw
данным. Это не production661→662, не SystemUI tap, не Doze/remote streaming/
физический YouTube. Production unsigned SHA остаётся02a122af…95e9c1.


Source22 local readiness: независимый frozen-code review PASS;43 focused tests
за62.651с,OK,exit0. Actual extracted-JS CLI PASS,exit0:4 originals source21 и2
явно synthetic boundary observations,6 invalid cases refused. Каждый запуск
выполнен один раз. CLI output1700B/SHA9e602be344ffc43543445e8436cd311d468ace896dae1a5b62adbcf6ad7139a4;
suite output143B/SHAb490641fe0f087f97ec223cf6bc11e8cb152907ea7d9835a4da13dc5fb79f64b.
Это не новый native PASS; source21 FAILURE и его originals сохранены.


### Source22 — Shorts/media приняты отдельно, три отказа retained UI

Source `63af1244521a901dd308fa69061047ea545f2d01`, run47650007166/1:
build146083637252 SUCCESS; native146085671124 FAILURE,12:41:05–13:28:59UTC
(47м54с),18/21 групп PASS. Native artifact15989219118:60745261B/SHA256
`4d03b810892e8f8479c043c65e0d03a9e2e538f2f3796cf8b6779450e64e84af`;
925 members/77628754 expanded bytes, API size/digest, CRC, каждый member SHA и
распакованные bytes проверены. [Общий отказ и исходные bindings](evidence/mouse662-source22-native.json).
Этот source не принят для подписания; результаты отдельных групп этого не меняют.

[Независимый Shorts review](evidence/mouse662-source22-shorts.json) подтвердил
все8 primary PNG и frozen reader: JUnit1/105.947с, wrapper138.692с. В обеих темах
first/advanced/next содержат видео под капсулами; по148 строкам каждой из двух
боковых полос minchroma68/77, gray samples0. В first→advanced HTML clock вырос
на5.728306/5.827999с, rawPTS на5.75/5.917с в одном цикле; meanRGBdifference
92.06644144. Оба next —Card control2 с измеренной рамкой[270,728,810,864],
snap920/920, один swipe, loads1. Authored dvh gray area остаётся содержимым
fixture. Это реальные оригинальные изображения эмулятора, не проверка YouTube
на физическом телефоне.

[Media/Home/updater review](evidence/mouse662-source22-media.json):13 locked
наблюдений за360659мс, audio105.210208→465.963437 (+360.753229с), maxprobeage238мс;
одни session/load/track, screenOff/PLAYING/FGS/wake. Focus/native/app pause не
продвигают clock, продолжение продвигает; seek к90с и live slider согласованы.
Четыре source return сохраняют window/room/session и loads1; handoff работает
при выключенном экране. Home6 и restart PASS. Debug662→663 сохраняет UID10150,
7 окон/1 комнату/закладки/профиль/настройки и заменяет процесс10472→11200;
actual installed APK совпал с candidate. Это не production661→662, не физический
TECNO/YouTube/Doze и не тап по системной карточке.

Три точных отказа:

- Glass после обеих тем, четырёх contrast cases и12 search selections остановился
  на account-password. `HomeNativeNavigation.action(home_menu)` после первого
  отсутствующего header ждал только page window counter, хотя actual overview
  уже открыт. Observer теперь в том же deadline повторно проверяет requested
  header, затем реальную кнопку окна; максимум один drawer click.
- Layout отказал в `@Before` перед телом narrow/keyboard test: новый guest не был
  принят условием home_grid за15с. Старый TestWatcher снимал уже восстановленный
  профиль после `@After`; его кадр не объясняет отказ нового гостя. Теперь setup
  сохраняет собственный failure до cleanup и bounded80 trace. Те же15с начинаются
  после прежнего avatar Skip; готовность проверяет actual profile/prefs/controller/
  overview/focus/visible grid. Capture требует собственного пустого public guest,
  unlocked/ready account, non-secure app window и повторной проверки владения.
  При setup failure поздний legacy TestWatcher capture пропускается; восстановленный
  original profile не снимается через этот путь. Body-failure поведение прежнее.
- Boundaries прошёл11 cases, но первый tap12-го landscape-dark-fixed не дал нового
  DOM click. Native/DOM bounds[159,79,2243,214] совпали; Activity/profile/URL/session
  и focus были правильными, IME отсутствовала. Event-driven report остался sequence14.
  Причина недоставки input/click/report не установлена. Теперь единственный физический
  `device.click` записывает координаты/actual boolean/времена; отдельный passive
  `/input` heartbeat и до12 trusted pointer/click events дают диагностику. Accepted
  `/report`, все12 cases, geometry/IME и exact+1 guards сохранены.

Layout readiness и Boundary tap временно отключают отдельные implicit idle waits
в своих ограниченных по времени участках, с восстановлением прежнего Configurator
в finally. [Семантика официального API](https://developer.android.com/reference/androidx/test/uiautomator/Configurator#setWaitForIdleTimeout(long)).
Это устранение неявного дополнительного ожидания, а не установленная общая причина
трёх отказов. Production runtime, APK, Shorts/media producers и release readers
не менялись. Новые test-only правки ещё требуют компиляции и полного CI.

Actual embedded Boundary JavaScript разобран `node --check` один раз: exit0,
Nodev24.22.3, script3187B/SHA256
`75b5ffbfeb6413bcf1bd1ea65af71eedf46bdd1a890ca3649d9ad90580b2814c`.
Это только проверка синтаксиса; Android/native результат ещё не получен.
Pins выключены. Следом — полный новый source/native, независимые raw/PNG reviews,
затем signed661→662 и публикация тех же проверенных bytes.

Три exact test-файла прошли root и независимый static review; найденный обход
setup-capture исправлен до замораживания. Локальной Android-компиляции не было;
новый полный CI остаётся обязательным.


### Source24 — ограничение implicit idle в общей native navigation

Входящий Source23 `a014f41502d238a8d34c2b7d275e508eb0df0014` сохранён целиком:
его header loop с приоритетом прямой кнопки и recycle, Layout readiness/trace,
pre-cleanup diagnostics, Boundary input diagnostics и история Source22 не заменены.
При review run47656949899/1 ещё был in_progress (build); его завершение или отмена
здесь не заявляется. Source22 остаётся FAILURE18/21, pins выключены.

В точных sources UiAutomator2.3.0 (`sources.jar`94344B,
SHA256 `e2073bbf776baf17ffe232e2eb38a158d93a4d5911eff48a1a5bb9025f8d005a`)
`UiDevice.getWindowRoots` и чтение свойств UiObject2 вызывают no-argument
waitForIdle с default10000ms. Входящий Layout отключал это ожидание только
после optional avatar Skip: общий await2500ms и Glass header lookup оставались
вне scope. Поэтому само наблюдение может закончиться после своего deadline;
точная длительность каждого такого ожидания в Source22 не записана.

Добавлен только private scope общего HomeNativeNavigation: сохранить текущий
Configurator timeout, установить0L на predicate/действующий navigation body,
восстановить исходное значение в finally. Вложенные scopes сохраняют0 до выхода
из внешнего. Все семь явных waitForIdle(1000), Compose settle, deadlines2500/15000,
проверка времени после predicate, taps/scrolls и incoming диагностика неизменны.
Глобальная постоянная настройка не меняется. Production и release reader прежние.

Точный итоговый Kotlin-файл10559B/SHA256
`379df6b99cf2c0ff9878443e887bd30e0cb60160dab12edd71082fc557ea9c35`
один раз скомпилирован Kotlin2.4.21 с малыми host API/clock doubles:
8/8 JUnit PASS за0.044s. Проверены исходный avatar deadline, отсутствие/опоздание
наблюдения, восстановление настройки после exception/timeout, поздний Home header,
его приоритет и единственный drawer tap с сохранённым explicit idle1000ms.
Result2315B/SHA256 `1026cb0791965eef93ff5f9888a8e89db5bf14997d5092c113ddb6dc36759acd`.
Root и независимый static review точного diff/pinned API не нашли блокеров.
Это actual-source host regression, не Android SDK/emulator/native acceptance.
Нужен новый полный source/native с raw reviews, затем signed661→662 и публикация;
новый release full gate или успешная публикация этим дополнением не заявляются.

### Source24 — завершён FAILURE19/21; Source25 — точечные наблюдения

Source24 `8846898c168c58d54d40e84e39d8bbf9659b588b`,
[run47657606046/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47657606046):
build146107556842 SUCCESS, native146109662981 FAILURE. Все21 группы выполнены;
отказали только Shorts и TV. Source23 run47656949899 отменён до native.
[Исходные архивы, hash bindings и scoped review](evidence/mouse662-source24-native.json).
Native ZIP48532171B/SHA256
`41603d8ab405aa429d2702d3f9f5c3bb6211657e74588103fcfd2a8ce95f00f2`,831 members:
полностью скачан, сверены digest/size/CRC и все исходные members.

Независимо повторены media/retained layout/owner/glass/12 boundary readers.
Media:13 locked observations за360543ms, audio104.875166→465.487416s,
продвижение360.612250s; pause/focus/player controls и возвраты приняты в AVD.
Это scoped PASS, не принятие failed source и не физический TECNO/YouTube.

Shorts: первый dark-dvh PNG ещё серый с Start; следующие диагностические bytes
уже содержат видео. В исходном capture761ms actual time1.570849s, RVFC0.75s:
gap0.820849s превышает прежний0.5s. Отказ сохраняется. Source25 после реального
Start сохраняет первый fresh baseline и ждёт ровно следующий естественный
12s цикл внутри прежнего20s deadline; затем один PNG и прежние pixel/freshness
проверки. Дополнительных seek/play/retry или ослабления reader нет.

TV: отказал STARTED→STOPPED0..3999ms; точное failed elapsed не было сохранено.
Pinned UiAutomator2.3.0 pressHome вызывает implicit idle до10000ms перед HOME.
Source25 выключает только это ожидание на второй timed HOME, восстанавливая
исходную настройку в finally. Lifecycle/socket/3999ms/approval/URL/reconnect
gates прежние; timing JSON пишется до assertions/cleanup. Единственная причина
старого отказа не установлена. Production TV и старый test между22/24 идентичны;
Source22 прошёл тот же interruption за2144ms.

Runner выполняет Shorts и TV до длительных групп и останавливается при их
отказе с исходной диагностикой. Успешный source по-прежнему требует все21 группы.
Actual scheduler/cleanup regression12/12 PASS, включая оба новых early failures,
retained UI failure, полный порядок21 и сохранение исходных ошибок. Exact
embedded JS observer regression PASS; Kotlin diff/static review и whitespace
check PASS. Локальная Android-компиляция не заявляется: обязательны новый полный
CI/native, независимые raw/PNG review, signed661→662 и публикация. Production,
reader thresholds, ключ/пакет/каналы не изменены, release pins выключены.
