# Mouse Home55 — обратная связь после телефона

## Поручение владельца

После установки Home54 владелец сообщил: примерно 3 МБ передавались почти минуту; массивные непрозрачные верх/низ мешают ежедневному браузеру; неверный маленький логотип мыши вместо исходной головы. Требуется одна компактная стеклянная адресная строка сверху со всеми основными действиями/меню, внизу только Норка на прозрачном фоне; Норка — стандартная нижняя панель от краёв с умеренными верхними скруглениями. Нужны приветствие/выбор языка до браузера и прежний каталог72 языков, пока доступны реальные RU/EN переводы. Приоритет — интерфейс.

Поручено ускорить передачу и завершить ранее указанные недоделки: фоновый Флэш/восстановление, объединение с Port, взаимный добровольный показ Дома. Прежнее конкретное решение по PWA: общая модель ПК/мобильного учитывается сейчас, каталог сторонних разработчиков позже. Пароли/аккаунты/профили/инкогнито и обновление без потери данных сохраняются. TURN/media/file relay запрещены.

## Основание

Исходник Home54:5444a8c (публикационные записи), product0318f22. Свежий main d009687 объединён в рабочую ветку mouse/home-android55; конфликт deploy.sh был лишь переименованием локальной переменной, сохранён актуальный main. Исходный репозиторий/другие незавершённые деревья не изменяются. Package black.mouse.home, следующая версия6.0.55/code655; подписант прежнего APK должен остаться тем же.

## Кандидат

Код интерфейса, first-run, Port, Home sharing и updater собран в настоящем Android CI (17f5c364, run46710034479). Debug/release/AndroidTest APK, lint и JVM tests прошли; нативная приёмка и публикация этим не подтверждаются. Старые обязательные Home/credentials/web-files/directFlash/process-restart gates сохранены, добавлены welcome/геометрия/Port, продолжение передачи, видимые Gecko pixels и системная установка обновления.

Верхняя строка52dp; поле адреса48dp с навигацией, счётчиком окон и меню в этой же строке. Снизу нет резервируемой панели: только Норка64×48dp поверх страницы. Нижний лист занимает всю ширину, верхние углы16dp. Прозрачность и градиенты не требуют непрерывного захвата экрана. Использована исходная19×17 pixel-голова из desktop, а не иной маскот. Первый запуск явно предлагает русский/английский и необязательный MouseID; остальные70 языков сохранены в общем каталоге без выдуманных переводов.

Флэш использует ограниченный pipeline до4 файлов и убирает повторные1MiB JSON/Base64 преобразования с UI thread. Service держит runtime и foreground notification после закрытия Activity. Подтверждённые части хранятся по профилю; восстановление после смерти процесса требует нового приглашения и согласия. Показ Дома передаёт только разрешённые видимые обычные страницы с отдельным включением захвата у каждого владельца; ограничения640×960/128KiB/2fps и прямой RTC. Приватная граница останавливает сессию и очищает peer preview.

Превью окон только в ограниченной памяти, не пишутся в sync/disk; отдельная очистка при смене профиля/закрытии. Иконки запрашиваются у самого HTTPS-сайта, без стороннего favicon proxy. Port остаётся opt-in с существующими системными разрешениями; управление браузером ограничено реальным обычным WebView, собственные native аккаунт/vault/permission элементы и инкогнито исключены.


## Дополнение: обновление из настроек

Владелец явно потребовал кнопку обновления уже с этой версии. Путь Home55: публичный Android feed, скачивание в пределах ожидаемого размера, SHA-256, имя пакета, версия и прежний сертификат, затем системный установщик Android. Разрешение установки — через штатный экран Android. Для нативного перехода CI строит отдельный debug655→656 с тем же debug сертификатом; публичный APK остаётся655 и подписывается независимым publisher. Реальная установка и сохранность ещё ожидают нативной проверки.

## Проверки в ходе работы

| Снимок | Результат |
|---|---|
| d028fc99, run46687396715 | Kotlin ещё не запущен: static test искал CSP в прежнем FlashActivity, тогда как тот же connect-src находится в Service-owned FlashRuntime. Исправлен путь теста. |
| 9e46c188, run46687758189 | Все76 static tests PASS; Kotlin/Java compile PASS. Lint отказал API31 TelephonyCallback в Port при min26. API31 код изолирован в аннотированном nested helper; API26–30 сохраняют PhoneStateListener. Lint не отключался. Новые native tests ещё не выполнялись. |
| 74a9a185, run46696171345 | Все151 static tests и5 host updater tests PASS; Kotlin debug/release/AndroidTest compile и testDebugUnitTest PASS. Lint отказал единственный WrongConstant в FlashRuntime при takePersistableUriPermission. Нативная приёмка ещё не запускалась; исправление ограничивает сохранение фактически выданными read/write флагами, без отключения lint. |
| ac7f7fbb, Android run46698201166 | Build PASS:151 static,5 host,14 JVM tests,0 lint errors. Native FAIL: welcome геометрия, popup AX, Port web boundary, HomeShare второй выбранный документ, background Flash и updater UID reader. Credentials3/web-files2/icons3/update-policy3/durability3/process-checkpoint2 PASS; первые5 из6 Flash interop прошли, включая17 файлов и фактические Home pixels в обе стороны. |
| ac7f7fbb, Mac run46698201266 | Build/UI и настоящий updater52→55 PASS:4 native clicks, cookies/localStorage/bookmark/tab/theme сохранены,4 отдельных процесса. Общий run FAIL: независимый Android53 job остановился до эмулятора на618 jwt:expired при скачивании pinned scrcpy. Binding/publication отказали; эти байты не release candidate. Следующий снимок запрашивает свежий redirect с прежними обязательными SHA/size. |
| dd759008, Android run46703805385 | Build PASS:157 static и5 host updater tests; Kotlin debug/release/AndroidTest, unit tests и lint прошли. Native: welcome3/Home6/ordinary process restart/credentials3/web-files2/Port3/icons3/HomeShare3/update-policy3/durability3/Flash checkpoint restart2/Flash interop6 PASS. Единственный FAIL: host updater не распознал уже открытый Android Settings switch. Check/download/archive verification PASS; actual package install ещё не выполнен. |
| dd759008, Mac run46703805214 | Pinned scrcpy download/actual screen-off gates прошли. Native companion остановился на первом AX read после Scan QR: no-active-window; независимые failure XML/PNG уже показывают настоящий системный запрос камеры для Mouse Home. Следующий снимок ограничивает повторное чтение этим переходом: максимум3 новых запроса в прежние15с, без повторения Scan или permission tap. Перед Deny остаётся отдельная проверка без retry;34 host tests PASS. |

После code review подготовлены ещё два точечных исправления: Android WebView перехватывает data: URLs, поэтому разрешён только ограниченный JPEG subresource вместо общего403; API35 dumpsys использует appId, updater reader принимает ровно одно appId/userId и отвергает неоднозначность. Источник WebView: https://developer.android.com/reference/android/webkit/WebViewClient#shouldInterceptRequest(android.webkit.WebView,%20android.webkit.WebResourceRequest) . Формат appId независимо подтверждён настоящим signed54 API35 artifact (installed-package.txt).

Разбор native4: Норка фактически доходит до края [0,1790][1080,2274]; ошиблась проверка наружной Compose semantics до translation [0,0][1080,650]. Измеряется реальный дочерний лист, требования краёв/низа сохранены. Popup виден на PNG, но AX subtree пуст; выбранной GeckoSession даётся отдельный native host, сама session/формы остаются. `activate()` больше не делает видимому документу false→true сразу после loadUri. Port привязывает разрешение к identity настоящего attached HomeGeckoView, сохраняя viewport/private/password/native-overlay запреты; старая точная причина отказа не установлена. Для следующего прогона сохраняются подробные AX/frame diagnostics.

Background Flash: native `finish` прекращал Service до bridge reply и wire finish-ok. Service теперь удерживается до закрытия завершённой RTC-сессии с проверкой того же finished capability. Новая локальная bridge-команда включается только Android config; wire-протокол прежний. Следующий native прогон обязан подтвердить тот же32MiB/screen-off/final-ACK сценарий; таймаут120с и проверки SHA не ослаблены.

Native5 подтвердил32MiB background transfer: Activity уничтожена, экран выключен, получены33554432байта/SHA235340a0fd496c802dcab30e9f9962d377c913285b5c53ac90653f0f628ff2ea; sender complete после finish-ok, канал закрыт, уведомление снято. Перед закрытием Activity получены1770512 сетевых байт, передача ещё шла. Прямой readback остановки самой службы добавлен только в следующем тесте; отсутствие уведомления не подменяет это утверждение.

Native5 updater failure точно локализован: raw update-current-window.xml показывает com.android.settings, Mouse Home6.0.55, Install unknown apps и Allow from this source. API35 Compose сообщает единственную clickable/checkable строку как android.view.View с label-дочерним узлом; host и publisher ожидали только старые Switch/CompoundButton/CheckBox. Исправляется узкий selector настоящей страницы/приложения/строки и перехода checked=false→true, без координатного fallback. Production HomeUpdater уже открыл правильный системный экран.

Publisher отдельно читает32MiB background/observation и17-file timing JSON. Следующий native test сохраняет фактическое состояние уведомления и собственной службы из ActivityManager до закрытия Activity и после cleanup, а также каждый независимый SHA и timestamps соединения/протокола/позднего SAF-аудита. Старые JSON без этих полей не принимаются.44 publisher/site/production-upgrade tests и6 host updater tests PASS; actual signed54→55 требует финальный655. Отдельный пустой AVD сначала создаёт в настоящем54 два окна, bookmark, dark/en, HttpOnly cookie и localStorage; после остановки54 сервер становится только читающим. Установка точной подписанной55 поверх54 должна сохранить UID, окна/URL, закладку, тему, язык и оба origin storage. Кнопка обновления начиная55 проверяется отдельно через настоящий системный установщик655→656; тестовый656 не публикуется.

На native5 top status icons целые ещё до установки Home и во всех просмотренных темах; прежнее обрезание native4 не повторилось. Норка/окна/popup/RED→BLUE→RED и updater footer визуально проверены. Системные три navigation buttons в тёмной теме имеют слабый контраст; причина пока не установлена, приложение уже выставляет lightNavigationBars=false. Следующий native test сохраняет реальные Main/sheet appearance flags, contrast/background значения и dumpsys displays/SystemUI, а также actual address+IME capture; продуктовый padding или случайная смена цветов не добавлялись.

Source6 Android46710034479: build/lint/JVM/static и isolated656 PASS. Native остановился до установки приложения: через6с после sys.boot_completed resolver ещё возвращал com.android.sdksetup/.DefaultActivity. Raw boot-logcat подтверждает автоматический SDKSetup первого запуска; тесты приложения не выполнялись. Source7 ждёт только этот точный переход SDKSetup→Launcher внутри прежних120с, сохраняет исходный resolver/provisioning readback; неожиданный/неоднозначный HOME отклоняется. Настройки provisioning не записываются, setup не принимается, две прежние успешные UI-проверки Launcher обязательны. Пять host-тестов перехода/отказов/deadline PASS.

Source6 Mac46710034410: connection UI, companion build и настоящий native52→53/scrcpy PASS; Mac job142867432294 ещё ожидает runner. Scoped camera read retry подтвердился реальным нативным прогоном. Новая Android boot fixture не отменяет этот Mac run; публикация каждой платформы требует собственные точные source/run/attempt и полный успех всех её gates.

Настоящий замер native4:17 файлов,3340000байт; connection setup2061мс; accept→завершение протокола обеими сторонами3061мс. 3340000×1000/3061≈1091146байт/с (1.09MB/s); все размеры/SHA отдельно сверены после замера. Это Android WebView на API35 AVD↔Electron по directRTC, не физический телефон, не WAN и не controlled54 comparison. Первоначальная причина минутной задержки владельца по этим данным не установлена.

Повторный native5 замер того же объёма: setup1740мс; accept→protocol complete5186мс;3340000×1000/5186≈644041.65байт/с, receipt целая часть644041. Независимый SAF-аудит следует после таймера. Оба прогона сохранены, самый быстрый не выдаётся за гарантированную скорость на телефоне.

Локальный synthetic-тест17 файлов/3340000байт/RTT50мс: медиана транспорта1835.52→342.78мс (5.35×). Это fixture очереди без реального диска/телефона, а не обещание ускорения на устройстве владельца и не доказательство причины его минутной задержки. Следующий native gate измеряет отдельно соединение и передачу реальных файлов.

Для updater выбран OkHttp4.12.1 с исправлением доверия CA от22.10.2026, а не4.12.0. Официальный исходник проверен через GitHub API: https://github.com/lysine-dev/okhttp/commit/e4c28adfcfa0543a31c08b9e4e713b109d9cbde6 .
