# Mouse 6.0.61 — Android, Дом по Figma и безопасные края

## Поручение и исходники

05.12.2026 KRAT владелец попросил продолжить **только Android** после проверки опубликованного6.0.60. Входные материалы: `Mouse.fig`, скриншот сломанного Флэша `image(20261205-040850).webp`, большой макет/границы `image(20261205-044211).webp`. Сайт АвтоЦена на скриншоте — пример страницы; его код, доступы, runtime и публикация не относятся к задаче.

Продуктовая база: `jeep-jim/OSMINOG`, source `9641b69d560d044e3833b3259818e9432f78d31a`, tree `0abe0279e48b0051ea3b5454fcdd07ce617ed28f`. Новая ветка `mouse/android61-figma-home`; Android6.0.61/code661; isolated debug updater662/6.0.62. Свежий documentation main при начале работы: `31487f951b06783ae70ced36b88c31e5cb72b02c`, потомок завершённого60 документационного SHA4ecfc38. Текущие опубликованные Mac/Android6.0.60 bytes не заменяются.

Figma URL прочитан с приложенного изображения и подтверждён авторизованным read-only доступом: [Mouse, node1045:12](https://www.figma.com/design/DcVFeyqbf7HTDyMbS4PyPT/margeleT?node-id=1045-12). SHA256 загруженного `.fig`: `05787a859842ca75c73c9763c8f43e96bec7f5e5da71b9211b220d7616551914`; ZIP CRC проверены. Доступ к слоям теперь есть, прежнее ограничение задачи60 не переносится на61. Онлайн-документ не редактировался.

## Изменения

- **Флэш.** Android `mobile.css`: sticky переключатель режимов заменён обычным потоком; строка Mouse ID переносится целиком при нехватке места. У завершённой передачи текст/размер/папка занимают полную строку, действия следующую. Shared desktop CSS/JS, encrypted signaling, consent/grants, integrity/resume и Downloads не меняются.
- **Дом.** Оригинальный Figma vector833:1153 экспортирован в SVG и PNG3x, без перерисовки, перекрашивания или изменения пропорций90:65. «Дом» всегда над иконкой; «Пульт» и «Свет» под своими иконками. Все10 исходных статических иконок размещены локально, [точная provenance](../../desktop/home-android/design/figma-assets.json). Inter из официального Google Fonts упакован локально с OFL; чтение сети для шрифта не требуется.
- **Комнаты.** Только выбранная плашка показывает имя/«Комната N», остальные — номера; accessibility сохраняет полные имена. Существующие IDs и custom names не переписываются. Стрелки переключают существующие комнаты, в том числе восстановленные сверх текущего лимита создания5; выбранная подпись прокручивается в видимость.
- **Окна.** Максимум12 страниц в сетке3×4. Пока страниц меньше12, первый свободный слот — «Окно»; при12 страницах все12 плиток заняты страницами. Создание также доступно из поиска/меню. Существующие страницы сверх12 не закрываются: нижняя стрелка открывает полупрозрачный список строк с favicon и названием. Источник — текущая комната/режим; приватные и обычные окна не смешиваются. Заголовок и favicon размещены над живым превью, настройки — справа от поиска.
- **Края страницы.** Внешний Gecko host сохраняет полный/IME-resized размер для проверенного recovery21. Внутренняя surface получает реальные status/cutout/side insets. Native dynamic toolbar уменьшает document viewport до начала32dp fade над адресной строкой. Surface продолжает рисоваться под стеклом. Первый и последний DOM control остаются в clear viewport. В полноэкранном режиме browser insets отключены.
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
