# Mouse65 — постоянный вход, сохранность живых страниц, пароли и fullscreen

## Прямое поручение владельца, 08.12.2026 KRAT

Исправить обе desktop-платформы и опубликовать **сначала macOS arm64, затем Windows x64**. Пользователь сообщил, что повторный запрос пароля Mouse ID и перезапуск браузера прервали работу четырёх чатов. На предоставленном снимке Mac6.0.64 показаны открытые комнаты и ошибки загрузки сайтов; фактическое удаление серверных чатов этим не подтверждено.

Требуемое поведение:

- Локальный вход Mouse ID сохраняется до явной команды «Выйти из аккаунта». Истечение сетевого токена, временная недоступность службы, обновление, запуск и открытие настроек не должны автоматически выводить из локального аккаунта или заставлять снова вводить пароль.
- Вход, создание Mouse ID и повторная авторизация не перезапускают браузер и не пересоздают открытые страницы. Живые WebContents, комнаты, формы, Chromium partitions и cookies сохраняются. Обновление восстанавливает существующую рабочую область.
- Сохранение паролей сайтов: предложение «Сохранить? Да/Нет» без дополнительного пароля/ключа. Ключ из 15 символов требуется для явного показа сохранённых секретов. Хранение остаётся локальным и зашифрованным; пароль Mouse ID не сохранять открытым текстом.
- HTML/video fullscreen и fullscreen Figma убирают все верхние/нижние панели Mouse. Выход восстанавливает прежний режим и геометрию без перезагрузки других страниц.

## Уточнение владельца в ходе работы

Активная вкладка имеет тот же базовый цвет, что соседние; примерно от середины заливка переходит к полной прозрачности снизу. Отдельную серую заливку активной вкладки убрать в светлой и тёмной темах.

В режиме одного окна верхняя полоса ведёт себя как в обычном браузере: показывает все вкладки, включая вновь открытые, без ограничения в12; при большом числе вкладки сжимаются до иконок, активная/новая остаётся доступна. Проверить13+ и100 вкладок. Только сетка комнаты сохраняет максимум12 одновременно видимых окон и нынешнее хранение остальных за комнатой. Смена режима/новая вкладка не перезагружает другие страницы.

В классическом режиме сначала идут размещённые в комнате вкладки, затем небольшой отступ и все вкладки за комнатой. Перетаскивание из верхней полосы в комнату сохраняется. В панели «За комнатой» при 10+ карточках нужен аккуратный вертикальный скролл: высота карточек и кнопки закрытия не должны сжиматься или обрезаться.

Во всех превью — в Доме, карточках за комнатой и при перетаскивании — показывать весь кадр с сохранением пропорций, без растягивания и обрезки. Улучшить разрешение и читаемость. Превью внешних вкладок использует последний кадр видимой страницы; не будить, не менять размер и не перезагружать скрытые чаты ради картинки.

При свайпе тачпадом между комнатами и прокрутке колеса в Доме показывать номер/имя текущей или целевой комнаты. Индикатор остаётся видимым во время удерживаемого жеста и плавно исчезает примерно за секунду после отпускания. При плавном перетягивании слегка показывать соседнюю комнату. Смена комнат должна идти без пауз; открытие Норки/Дома по нижней иконке начинает выезд сразу по нажатию, без предварительного ожидания снимков. Сохранить живые страницы, их размеры и порядок слоёв; для нового способа анимации нужны собственные native-проверки65, прежние64 результаты не переименовывать.

## Проверенная начальная база и границы

Опубликованный Mac64: source `e5c7d8a927fc320db8ff89d9599f438f136f3d23`, source run47779692131/1, publisher `e7189de4f62763215ad0aa8458922505db39636a`, run47783699273/1. Публичный Windows — 6.0.56. Mac64 immutable release и прежние каналы не переписывать.

В exact Mac64 коде `desktop/mouse-main.cjs` обработчик onActivate выбирает профиль и вызывает app.relaunch; клиент связывает startupAccess с сетевыми сроками токенов, а rejectSession пишет блокирующий fence. Это подтверждённые механизмы; точная цепочка событий на личном Mac пользователя без его локальных журналов не установлена.

Разделить долговременное локальное владение профилем и доступность сетевой синхронизации. Не подделывать серверную авторизацию и не восстанавливать отозванные права. При привязке текущего гостевого профиля не перемещать открытые базы, не менять app.userData/sessionData на лету и не объединять чужие account partitions. Явный logout сохраняет прежние данные и открывает отдельного чистого гостя.

Код и CI только OSMINOG; публикация OSMINOG-Releases и mouse.black. АвтоЦену и её доступы/runtime/файлы не трогать. Mac Trader OS/Windows Mouse Browser, packages/signers/AppIDs/update paths сохранять. Удалённые Agent/Port/Wallet/Web3 не возвращать. Android/Linux вне этого выпуска.

## Серверная часть: установлена и независимо проверена

Служба Mouse ID обновлена из source `9fdbe348c4dae889f26fcd107c74badefe4d00c4`: новые device sessions сохраняются до явного выхода/отзыва/recovery, каждый сетевой refresh по-прежнему требует свежего подписанного challenge устройства. Действительные старые семейства переходят при проверенном refresh; истёкшие/отозванные серверные права не восстанавливаются. Постоянное локальное владение профилем реализуется отдельно в desktop65.

Deployment [47966271535/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47966271535) прошёл service tests и выдал `MOUSE_665_IDENTITY_READY`, но whole run имеет **FAIL**: после установки на runner отсутствовал `rg`. Повторного развёртывания для исправления отчёта не выполняли. Независимый read-only verifier [47967357307/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47967357307), source `9b72adafbeb10fa4a0761f17a3c8a12df5550eb9`, имеет **SUCCESS**: реальный PID/arguments/executable, manifest и все50 файлов совпали с исходным reviewed bundle; pinned public HTTPS вернул `persistentDeviceSessions:1`, сайт/broker/STUN доступны. Issuer сохранён; исходный deployment не перезапустил broker/STUN и не изменил shared current. Верификатор не перезапускал службы и не изменял аккаунты. [Исходные receipts и привязки](evidence/mouse665-identity/evidence.json). Это подтверждение серверной части, не публикация Mac/Windows65.

## Состояние

**В работе; исправления и публикация65 ещё не приняты.** Разбор и реализация ведутся от exact Mac64 в отдельных рабочих ветках. Историю [Windows64](2026-12-07-windows64-parity.md), Source30 FAILURE и Source31 `a99d5985`/run47960471372/1 сохранять; отдельную публикацию Windows64 отложить. Новая Windows-сборка должна включить новые исправления после публикации Mac.

В Mac65 объединены постоянный локальный владелец профиля, привязка гостевого каталога при регистрации без замены живых страниц, отдельное восстановление сетевой сессии, сохранение паролей через защищённое хранилище ОС без запроса ключа, один ввод ключа на сеанс просмотра, Fullscreen API с восстановлением геометрии, полный классический ряд вкладок с разделением комнаты/внешних окон, градиент активной вкладки, прокрутка внешних карточек и пропорциональные превью. Это состояние исходников, ещё не приёмка установленного пакета.

Дополнительный реальный HTTP regression воспроизвёл потерю успешного ответа refresh, когда старый access token ещё не истёк по локальным часам. Клиент65 после401 делает один подписанный refresh и повтор запроса; сбой сети сохраняет защищённую сессию, окончательный отзыв сохраняет локальный профиль, явный logout отменяет восстановление. Все38 client cases прошли локально. Новые проверки покрывают также два одновременных запроса и холодный запуск после такого сбоя. Исходная проверка с несовпавшим кодом ошибки после окончательного отзыва была исправлена сохранением исходного AUTH_REQUIRED; отказ сервера не превращается в сообщение о неверном введённом пароле.

Норка65 использует существующий прозрачный shell поверх живых native views и начинает прежнюю300мс анимацию без ожидания захвата/декодирования страниц. Обновление thumbnails идёт после открытия. Mac-индикатор комнаты использует фазы обычной прокрутки AppKit, остаётся при удержании, исчезает через1000мс от native end/cancel, не продлевается инерцией. Соседнее превью берётся только из уже закодированного RAM-кэша. Локальные196 gesture/overlay/preview cases прошли; новые7 route checks отклоняют прежний код. Native Quartz/AppKit, OS pixels, фактическая задержка≤150мс до первого движения и сохранность восьми fixture pages остаются обязательными проверками установленного65. Posted Quartz events не являются проверкой физического тачпада владельца; lock fixture отправляет уведомление Electron, а не блокирует ОС.

Windows-перенос сохраняет Source32/33 и их отдельную историю. Для жестов сейчас предусмотрен обычный wheel fallback: подпись сохраняется при продолжающемся движении и исчезает после завершения потока событий; физическое удержание неподвижных пальцев не подтверждено. Chromium может синтезировать GestureScrollEnd по таймеру, поэтому его не выдаём за физическое отпускание. Экспериментальный Win11-only API не добавлен поверх Chromium. Немедленное открытие Норки и сохранность live views проверяются отдельно и не зависят от наличия физических scroll phases.

Подготовка publisher65 сохранена локально. Автоматическая проверка отклонила необязательный push черновой ветки `mouse/publish65-work-in-progress` в `OSMINOG-Releases`, не распознав разрешение на эту конкретную запись. Отказ не обходили другим API. Pin остаётся NOT_READY; финальная публикация ещё не запускалась. Следующий этап — полный Mac65 source/native run, затем конкретный reviewed pin, независимые fresh/upgrade проверки и публикация Mac; после неё Windows.

Приёмка: реальные native действия установленного пакета; сохранность четырёх живых страниц при входе/создании ID; локальный вход после рестарта/обновления и сетевых ошибок; явный logout; сохранение пароля без unlock и показ только с ключом; fullscreen с восстановлением. Для релиза — полный source/native, независимая чистая установка и обновление из действующей публичной версии, неизменные профили/данные, полный GET опубликованных bytes и проверка канала/сайта. CI не выдавать за проверку личного устройства владельца. Mac остаётся ad-hoc без Developer ID/notarization/Touch ID entitlement.

## Продолжение после зависания чата, 08.12.2026

Восстановлены сохранённые product/native изменения до `44f13f374099653e08673bfd218d5f13a0dfaed7`; прежние worktree и параллельная Windows64 работа сохранены. Перед первым source65 запуском исправлены три воспроизведённые проблемы:

- `fabf527b194105cdb43fb379f4d602dd4058caab`: два gesture contracts читали файлы из неверного cwd. Только соответствующий вызов переведён в desktop subshell. Полный новый YAML contracts step на базе44f с этой правкой:457/457 PASS и5 syntax checks; это не native acceptance.
- `b3357190085df002efc08c9d01087feeedbf26ca`: native typing65 выбирал переменную окружения63, хотя runner65 задаёт собственную665. Добавлена точная версия65, прежние CI/focus/flag guards сохранены. Regression сначала FAIL; затем9/9 относящихся к вводу cases PASS.
- `d448fbdb896d40e1247be97306535c77c5ea5f3a`: успешный старый refresh, задержанный до завершения нового login/recover/vault password verification, мог затереть новую сессию того же Mouse ID. Теперь ответ принимается только для прежнего семейства; старый ответ не меняет новые защищённые bytes или код восстановления. Все три real-loopback HTTP regressions воспроизвели исходный FAIL; после исправления весь client suite41/41 PASS, включая холодный запуск. Независимый review узкого изменения PASS; same-family unlock и прежние logout/account guards сохранены.

Проверка всех push/create triggers для `mouse/macos65-session-continuity` нашла только source workflow `mouse-macos-ui65.yml`: read-only repository permissions, сборка `--publish never`, без server deployment/изменения feed. Native/source и финальная публикация65 пока не подтверждены. Исторический отказ optional publisher WIP push выше не повторяли.

**Source1 `7068283bbc60f427b7de97e4fcb5bb4c4c987f06`, [47974845552/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47974845552) — FAILURE.** Его tree `b14f603824a6b8fef789c3c87385afae86841fd2` точно совпал с локально проверенным38ecaa14. Public readiness SUCCESS; первый retained contracts step FAIL: точный allowlist старого теста не учитывал три version65-only owner/fullscreen flags. Pointer contracts68/69; Mac native SKIPPED, candidate отсутствует. [Полный исходный artifact/member hash и оба raw журнала](evidence/mouse665-source1/evidence.json) сохранены, отказ не переименован в успех.

Перед следующим полным запуском исполнены оба затронутых YAML steps. В тестах обновлены точные Objective-C version predicates/allowlist с отрицательными проверками; document-close fixture использует актуальную сигнатуру showClassic с explicit no-preview маршрутом; обычные layout fixtures задают отсутствие HTML fullscreen. Продуктовые ограничения не ослаблены. Отдельный прежний real-HTTP avatar test выявил реальную регрессию: background/manual restore не получал новый аватар другой машины до истечения access token. В restore возвращён подписанный refresh при доступных tokens; startupAccess остаётся полностью локальным, офлайн/отзыв не меняет локального владельца. После этого весь retained step545/545, quick-panel step265/265 и client41/41 PASS локально. Эти результаты не заменяют native65.


**Source2 `41ecd86dd36af23acbac7bd625f2805fb7f10d1e`, [47975625105/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47975625105) — FAILURE.** Public readiness, retained migration, Mac65 contracts, material fixture, quick-panel и settings renderer прошли. Room-tabs renderer остановился на реальном pointer-drag после открытия101-й вкладки; uncaught page errors отсутствуют. В icon-density CSS кнопка Close занимает левую20px часть28px вкладки при hover, а прежний driver нажимал геометрический центр заголовка. [Исходный raw отказ,83 member hashes и привязка artifact](evidence/mouse665-source2/evidence.json) сохранены. Mac native SKIPPED, candidate отсутствует.

Следующий driver сначала проверяет через elementFromPoint неперекрытую область заголовка справа и фактический trusted primary pointerdown, затем выполняет прежние реальные mouse move/up. Все проверки101 вкладки,12 размещённых окон, DesktopBank и сохранности исходных tab IDs остаются. Product handlers/CSS не изменены. Синтаксис и20 room/header unit cases PASS локально; реальный Chromium/native результат будет определён новым CI. Локальная загрузка Chromium недоступна в текущей среде, поэтому её не подменяли отключением sandbox или синтетическим успехом.


### Source4: compressed header selection and drag target correction

Source2 `41ecd86dd36af23acbac7bd625f2805fb7f10d1e`, run `47975625105/1`, remains whole FAILURE before the installed Mac job. Root independently downloaded artifact `16131115112` in full (5607901 bytes, SHA256 `95749dbbd0b42c0a506c49d767156ea2028ebcc8baf7d4185ac99c19fea793da`), checked the ZIP CRC and inspected the room-header failure: real drag initiation timed out with no page errors. Its earlier account/vault/fullscreen/gesture contracts and rendered drawer scroll checks passed; these partial results do not accept a package.

Source3 `65d4d45e2919c128d8ca195a9111d8f833bbfc28`, run `47976590948/1`, preserves that failure and observes a trusted press in the remaining right-hand title area. Source4 also fixes the product cause: the former 20px close overlay covered the centre of a 28px favicon tab. In icon density, a 14x14 corner close now leaves the ordinary favicon centre available without changing tab width on hover. The renderer gate selects the 100th tab through its real centre, explicitly closes only the newly created 101st tab, and drags from that centre into the room while retaining Source3's trusted pointer-down ledger and the original tab IDs. No forced DOM event or model mutation initiates the drag.

Local preparation: JavaScript syntax and `git diff --check` passed. Actual renderer and installed-package acceptance remain pending the new whole source run; no publication or physical-input claim is made here. macOS publication still precedes Windows.


### Source5: resolve the active tab palette inside its header

Source3 `65d4d45e2919c128d8ca195a9111d8f833bbfc28` / `47976590948/1` and Source4 `5b69ea2cf97f09442115d27156c8681addcf3031` / `47976891924/1` remain whole FAILURE at the raster gate. Both stopped before the installed Mac job. The exact failure is custom header color in rounded light mode: selected-top `[255,255,255,255]`, expected neighbour composite `[247,249,254,255]`. The CSS alias was computed at the root, before the toolbar's local palette override. Source5 scopes the aliases to the toolbar for ordinary/custom/square colors; the same existing 48-case actual-pixel gate and tolerance remain mandatory and unchanged.

Source4's complete room-header renderer check passed all 15 scenarios, including trusted favicon-centre selection/drag, the separate 14x14 corner close, 100 original tabs retained, and both themes' outside-card scroll/close checks. This remains partial renderer evidence, not an accepted installed package. Original Source3/4 artifact identities and exact failure logs are saved under the evidence directories in this commit. No earlier failure has been relabelled as success.

### Source5 installed avatar failure

Source5 `8155100b59d1d48a002143a54ad10d1f9b5d4de8`, [47977634229/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47977634229), remains whole **FAILURE**. Public readiness and the entire contracts/renderer job succeeded, including the unchanged room-pixel gate. The Mac job passed core contracts, arm64 packaging, ad-hoc signature verification, and direct Flash/resume/hash checks. Its first installed avatar process then reported `Avatar native fixture timeout: 30 actual bundled avatar images`. Later native scenarios and candidate sealing were skipped; the unverified build is not a release candidate.

The complete diagnostic archive `16132095571` was downloaded and verified: 123557 bytes, SHA-256 `e98309e36b85bce8b647c2f693122d9c20b3a6047e280504bf3a9b93e141c843`. [All 11 member hashes and original avatar failure bytes](evidence/mouse665-source5/evidence.json) and [the job/artifact status](evidence/mouse665-source5/run-status.json) are preserved. The installed package inspection found all30 bundled avatar images; the raw log contains `Settings document is navigating` before the timeout. The exact startup ordering is being corrected and must pass a new installed run.

The next workflow continues the separate native UI/notebook/document/owner/upgrade drivers after an avatar test failure, so one failed independent fixture does not conceal later diagnostics. Each driver keeps its own installation/profile. The failing step and whole job remain failed; candidate sealing and upload still require the default all-success condition. No `continue-on-error` or weakened acceptance gate is introduced.

### Source6: wait for the committed shell document before the first overlay

The Source5 startup failure was reproduced in five deterministic regressions: the original overlay code passed22 existing cases and failed all5 new cases with `Settings document is navigating`. A trusted IPC request from the already committed current document now waits for DOM readiness. The request remains bound to its document generation and sender; navigation, renderer loss, a main-frame load failure, explicit close, or disposal cancels it. Subframe failure does not cancel the current document. The sender is checked again before the existing shell is raised. Requests from the outgoing document and direct calls during navigation retain the original refusal; live page objects and bounds remain unchanged.

Independent root review and the targeted overlay/geometry/avatar suite passed51/51 after the correction. JavaScript syntax and whitespace checks passed. This is local regression evidence; the corrected installed avatar flow and remaining native scenarios still require a new complete source run. The complete Source5 renderer ZIP (27574959 bytes, SHA-256 `4053a1cf9964eb16d3e8720e723d3a0e9fe748fb6252d7eb8b86d4f1133cfb82`) and all255 member identities were independently verified; the original [renderer receipt and raw pixel cases](evidence/mouse665-source5/renderer-evidence.json) are saved without changing Source5's whole FAILURE result.


### Source7: preserve local working rooms across a staged remote conflict

Concurrent Source6 `6de90d5c5363219bbc47a3ae526e0defa1a04847`, [47980820302/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47980820302), is retained in full. At this preparation checkpoint its public/renderer gates and installed avatar stage passed, and the remaining native run was still in progress. Its committed-document overlay queue, cancellation/revalidation guards, independent native diagnostics and full Source5 evidence are preserved. Source6 does not contain the additional cold-start protection below and is not the final publication anchor for this task.

A real pre/post workspace regression confirmed that a cached remote grid could replace an unchanged local room on the next launch, losing positions/pins even while the page IDs survived. Startup now preserves an established device's exact raw room bank, page rows, local document/auth-callback positions, active pane, pins, history/recovery and local layout preferences. A pristine workspace may still adopt cloud rooms; ordinary preferences and bookmarks still merge. Cached remote room changes remain pending. The sync baseline retains the previous local workspace observation and the imported cloud metadata observation, so genuine offline tab/bookmark edits still upload and an untouched local layout does not overwrite the other device. The pending-sync message no longer promises automatic replacement of rooms at restart.

All four new invariants fail against the exact Source5 startup algorithm and pass with the correction. The combined current sync, desktop, search-compatibility, overlay, account UI and staged-conflict producer checks pass113/113; independent owner reader18/18 and native entrypoint/fingerprint12/12 also pass locally. [Raw local checks and the old-algorithm negative control](evidence/mouse665-source7-local/evidence.json). Earlier local preparation used the smaller overlay change and passed91 tests; it was superseded by Source6's stronger queue. These local results do not accept an installed package.

The installed owner scenario now uses the production sync client to read the owned loopback service, submit a real revision-checked remote name/grid/pin conflict, and poll that conflict into the normal staged cache. It asserts that the four live pages, their process, drafts and room bank stay unchanged. The next real process starts while that service is denied and must retain the original rooms plus the staged cache. The independent reader binds the actual HTTP GET/PUT/revision ledger, unchanged live documents, exact cold rooms and cache; missing/conflicting receipts remain failures. This is a controlled remote-state fixture, not a claim of testing two physical computers. All native, signed-in64 upgrade, actual Update-button and independent fresh-install gates remain required before publication.
