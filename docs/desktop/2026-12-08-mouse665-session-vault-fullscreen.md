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

Приёмка: реальные native действия установленного пакета; сохранность четырёх живых страниц при входе/создании ID; локальный вход после рестарта/обновления и сетевых ошибок; явный logout; сохранение пароля без unlock и показ только с ключом; fullscreen с восстановлением. Для релиза — полный source/native, независимая чистая установка и обновление из действующей публичной версии, неизменные профили/данные, полный GET опубликованных bytes и проверка канала/сайта. CI не выдавать за проверку личного устройства владельца. Mac остаётся ad-hoc без Developer ID/notarization/Touch ID entitlement.

## Продолжение после зависания, 08.12.2026

Восстановлены локальные изменения и native65 gates; пользователь повторно поручил продолжить работу. Полный текущий код и подробная история сохранены в [Source2 задаче65](https://github.com/jeep-jim/OSMINOG/blob/41ecd86dd36af23acbac7bd625f2805fb7f10d1e/docs/desktop/2026-12-08-mouse665-session-vault-fullscreen.md). Поздний успешный refresh больше не заменяет новую сессию после login/recover/vault verification; три real-HTTP regressions сначала воспроизвели отказ, затем весь client suite41/41 PASS. Исправлены рабочий каталог gesture contracts и exact version65 native typing opt-in. Прежние активные worktree и отдельная Windows64 история сохранены.

Source1 `7068283bbc60f427b7de97e4fcb5bb4c4c987f06`, [47974845552/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47974845552) — FAILURE до Mac native: public readiness SUCCESS, старый native-input allowlist test FAIL. [Полные исходные два журнала и archive/member SHA](https://github.com/jeep-jim/OSMINOG/blob/41ecd86dd36af23acbac7bd625f2805fb7f10d1e/docs/desktop/evidence/mouse665-source1/evidence.json) сохранены. При исполнении обоих затронутых YAML steps также исправлены устаревшие fixture contexts/signatures и реальная регрессия обновления аватара другой машины: background/manual restore снова читает подписанное представление, а startupAccess остаётся полностью локальным. Локально весь retained step545/545, quick-panel265/265 и client41/41 PASS; это не установленная приёмка.

Source2 `41ecd86dd36af23acbac7bd625f2805fb7f10d1e`, [47975625105/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47975625105) — IN_PROGRESS. Tree `d1cde3d11fa86fcef8c0d1b360b6035799c0f2d8` точно совпадает с проверенным локальным61125386. Source1 whole failure не заменён результатами отдельных проверок. Publisher65 остаётся NOT_READY; public Mac64/Windows56 сохранены. После полного source/native успеха нужны проверенные архивы, отдельная fresh/upgrade приёмка и публикация Mac, затем Windows65.


**Source2 `41ecd86dd36af23acbac7bd625f2805fb7f10d1e`, [47975625105/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47975625105) — FAILURE.** Public readiness, retained/Mac65/material/quick-panel contracts и settings renderer PASS; room-tabs renderer timeout при drag после открытия101-й вкладки. Native SKIPPED, candidate отсутствует. [Исходный artifact SHA256,83 member hashes и raw failure](https://github.com/jeep-jim/OSMINOG/blob/65d4d45e2919c128d8ca195a9111d8f833bbfc28/docs/desktop/evidence/mouse665-source2/evidence.json). В icon-density CSS Close перекрывает центр заголовка при hover; следующий driver проверяет elementFromPoint и реальный trusted primary DOWN на неперекрытой области, сохраняя прежний реальный drag и проверки всех tab IDs/12 placements. Product handlers/CSS не менялись. Local20 room/header cases PASS; Chromium установленной проверки здесь нет.

**Source3 `65d4d45e2919c128d8ca195a9111d8f833bbfc28`, [47976590948/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47976590948) — IN_PROGRESS.** API tree `f5798e76c99dc52b0df74346db00bc1ad2b64745` совпал с проверенным local91fa04af. Следующий шаг: полный source/native, затем exact pin и независимый Mac publisher; Windows готовится отдельно и не публикуется раньше Mac.


### Source4: compressed header selection and drag target correction

Source2 `41ecd86dd36af23acbac7bd625f2805fb7f10d1e`, run `47975625105/1`, remains whole FAILURE before the installed Mac job. Root independently downloaded artifact `16131115112` in full (5607901 bytes, SHA256 `95749dbbd0b42c0a506c49d767156ea2028ebcc8baf7d4185ac99c19fea793da`), checked the ZIP CRC and inspected the room-header failure: real drag initiation timed out with no page errors. Its earlier account/vault/fullscreen/gesture contracts and rendered drawer scroll checks passed; these partial results do not accept a package.

Source3 `65d4d45e2919c128d8ca195a9111d8f833bbfc28`, run `47976590948/1`, preserves that failure and observes a trusted press in the remaining right-hand title area. Source4 also fixes the product cause: the former 20px close overlay covered the centre of a 28px favicon tab. In icon density, a 14x14 corner close now leaves the ordinary favicon centre available without changing tab width on hover. The renderer gate selects the 100th tab through its real centre, explicitly closes only the newly created 101st tab, and drags from that centre into the room while retaining Source3's trusted pointer-down ledger and the original tab IDs. No forced DOM event or model mutation initiates the drag.

Local preparation: JavaScript syntax and `git diff --check` passed. Actual renderer and installed-package acceptance remain pending the new whole source run; no publication or physical-input claim is made here. macOS publication still precedes Windows.

Activated source `5b69ea2cf97f09442115d27156c8681addcf3031`, tree `aa91b3dc966c67707fd208c9a95bee1a9c2c6c42`, run `47976891924/1`; parent Source3 retained by a non-forced compare-and-swap. The new whole run is IN_PROGRESS. Source3's separate run has not been cancelled or reused for acceptance.


### Source5: resolve the active tab palette inside its header

Source3 `65d4d45e2919c128d8ca195a9111d8f833bbfc28` / `47976590948/1` and Source4 `5b69ea2cf97f09442115d27156c8681addcf3031` / `47976891924/1` remain whole FAILURE at the raster gate. Both stopped before the installed Mac job. The exact failure is custom header color in rounded light mode: selected-top `[255,255,255,255]`, expected neighbour composite `[247,249,254,255]`. The CSS alias was computed at the root, before the toolbar's local palette override. Source5 scopes the aliases to the toolbar for ordinary/custom/square colors; the same existing 48-case actual-pixel gate and tolerance remain mandatory and unchanged.

Source4's complete room-header renderer check passed all 15 scenarios, including trusted favicon-centre selection/drag, the separate 14x14 corner close, 100 original tabs retained, and both themes' outside-card scroll/close checks. This remains partial renderer evidence, not an accepted installed package. Original Source3/4 artifact identities and exact failure logs are saved under the evidence directories in this commit. No earlier failure has been relabelled as success.

Source5 exact `8155100b59d1d48a002143a54ad10d1f9b5d4de8`, tree `9a08d7567c93088091f9c3b43a26c8b008e61cb9`, run `47977634229/1` ended in whole FAILURE. Public readiness and all renderer contracts succeeded; Mac packaging, ad-hoc signature and Flash checks succeeded. Installed avatar step11 failed with `Avatar native fixture timeout: 30 actual bundled avatar images`. The package inspection contains all30 images, and the raw application log records `Settings document is navigating` before the timeout. Later installed scenarios and candidate sealing were skipped. Full diagnostic artifact16132095571 was verified (123557 bytes; SHA-256 e98309e36b85bce8b647c2f693122d9c20b3a6047e280504bf3a9b93e141c843). A generation-bound startup readiness fix and independent native diagnostics are in preparation; no package/publication acceptance is claimed. The published feeds were read from release main `13ed6dddd0122a6454903eec72fc7d15dc5dc27a`: Mac64 blob `6561e1de4df71f6475c48090257de3bfc5c429f8` and Windows56 blob `073bdd823fab4dc37dcac312c6b11f9859506703` remain unchanged.


### Source6: committed-document startup readiness

Source6 `6de90d5c5363219bbc47a3ae526e0defa1a04847`, tree `5b45687423380ce5797492f686d1c2320ea20fa7`, [47980820302/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47980820302), is IN_PROGRESS. Its tree exactly matches the reviewed local preparation; the branch moved from Source5 through a non-forced compare-and-swap. All Source1–5 failed attempts remain unchanged.

Five deterministic regressions reproduced the Source5 startup failure before the fix: 22 existing overlay cases passed and all5 new cases failed with `Settings document is navigating`. The corrected handler waits for DOM readiness only for a trusted sender in the committed current document, checks the same sender and document generation again before opening, and cancels pending requests on navigation, renderer loss, main-frame load failure, explicit close or disposal. Direct calls and the outgoing document retain the navigation guard. A related overlay/geometry/avatar suite passed51/51; this is local verification, not installed acceptance.

The source workflow now also collects independent UI/notebook/document/owner/upgrade diagnostics after an avatar fixture failure. Every required test still fails the whole job; sealing and uploading a candidate require the default all-success condition. No continue-on-error is used. [Exact Source5 native failure](https://github.com/jeep-jim/OSMINOG/blob/6de90d5c5363219bbc47a3ae526e0defa1a04847/docs/desktop/evidence/mouse665-source5/evidence.json) and [complete renderer archive/member identities](https://github.com/jeep-jim/OSMINOG/blob/6de90d5c5363219bbc47a3ae526e0defa1a04847/docs/desktop/evidence/mouse665-source5/renderer-evidence.json) are preserved with the original bytes. Mac publisher pin remains NOT_READY; Windows65 stays local until the completed Mac65 publication.


### Source7: preserve local working rooms across a staged remote conflict

Concurrent Source6 `6de90d5c5363219bbc47a3ae526e0defa1a04847`, [47980820302/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47980820302), is retained in full. At this preparation checkpoint its public/renderer gates and installed avatar stage passed, and the remaining native run was still in progress. Its committed-document overlay queue, cancellation/revalidation guards, independent native diagnostics and full Source5 evidence are preserved. Source6 does not contain the additional cold-start protection below and is not the final publication anchor for this task.

A real pre/post workspace regression confirmed that a cached remote grid could replace an unchanged local room on the next launch, losing positions/pins even while the page IDs survived. Startup now preserves an established device's exact raw room bank, page rows, local document/auth-callback positions, active pane, pins, history/recovery and local layout preferences. A pristine workspace may still adopt cloud rooms; ordinary preferences and bookmarks still merge. Cached remote room changes remain pending. The sync baseline retains the previous local workspace observation and the imported cloud metadata observation, so genuine offline tab/bookmark edits still upload and an untouched local layout does not overwrite the other device. The pending-sync message no longer promises automatic replacement of rooms at restart.

All four new invariants fail against the exact Source5 startup algorithm and pass with the correction. The combined current sync, desktop, search-compatibility, overlay, account UI and staged-conflict producer checks pass113/113; independent owner reader18/18 and native entrypoint/fingerprint12/12 also pass locally. [Raw local checks and the old-algorithm negative control](evidence/mouse665-source7-local/evidence.json). Earlier local preparation used the smaller overlay change and passed91 tests; it was superseded by Source6's stronger queue. These local results do not accept an installed package.

The installed owner scenario now uses the production sync client to read the owned loopback service, submit a real revision-checked remote name/grid/pin conflict, and poll that conflict into the normal staged cache. It asserts that the four live pages, their process, drafts and room bank stay unchanged. The next real process starts while that service is denied and must retain the original rooms plus the staged cache. The independent reader binds the actual HTTP GET/PUT/revision ledger, unchanged live documents, exact cold rooms and cache; missing/conflicting receipts remain failures. This is a controlled remote-state fixture, not a claim of testing two physical computers. All native, signed-in64 upgrade, actual Update-button and independent fresh-install gates remain required before publication.


Source7 activated as `45eeabecee8d53d99688a0e5d354c6c6285691e4`, [47982313431/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47982313431), exact tree `c96832e12ad28e143e099dac55556851e69162b1`, parent Source6. The non-forced ref readback matched. Source6's avatar stage passed, but its independent UI stage then reported the historical660 all-solid-tab assumption, which is incompatible with the requested65 active fade; a version65 producer/reader adaptation is being reviewed, with the original diagnostics retained. Source7 and Source6 are not publication anchors while these gates remain open. Windows65 source verification may proceed in parallel; Windows publication still requires the completed Mac65 publication.

For the immediate live65 Nora, the existing room-surface guard correctly reports `opaque-fallback` with zero DOM cutouts while the native pages remain visible. The version65 native producer/reader must verify that honest fallback, live page identity/geometry/order, actual first frame and footer continuity; it must not claim a native Glass drawer or reintroduce the delayed snapshot hold. Actual native Glass on the top/bottom bars remains separately required. No new blur layer over WebContents is being introduced in this change.
