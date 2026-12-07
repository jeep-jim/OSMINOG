# Mouse6.0.64 — перенос функций Mac в Windows

## Поручение и порядок

07.12.2026 владелец явно поручил сначала исправить мигание/затемнение выбора аватара и опубликовать Mac64, затем перенести **всё реализованное для Mac** в Windows и опубликовать Windows. Это расширяет прежний Mac-only scope; старые запреты Windows из поручений47/58/59 не отменяют новое прямое поручение.

Порядок остаётся строгим: законченный Mac source/native/upgrade → Mac publication/public-byte/site acceptance → окончательная Windows parity и source/native/upgrade → fresh Windows publisher install → те же Windows bytes в канале и на сайте. Предварительная разработка и отдельные component CI Windows разрешены до Mac publication; они не являются публикацией или полной приёмкой. Linux, Android и TV не пересобираются этим поручением; их свежие каналы сохраняются.

Исходники: `jeep-jim/OSMINOG`, branch `mouse/windows-parity64`. Publisher: `jeep-jim/OSMINOG-Releases`, branch `mouse/publish64-windows-parity`. Windows должен содержать точный финальный опубликованный Mac64 source в истории. Source5 `c331c5e5e04416f0fabe3865a766c2d8e7155de0` использовался только для inventory. Восстановленный Windows worktree первоначально основан на Source6 `f6be014e5891b03bb8b282dcc9c5e70b60cb7f44`; затем перенесены Mac Source7 с avatar fix, Source8, Source9 и Source10. Merge `c019343c` содержит Source10 `ad7ff2db50e01422e0833ffd1154e4372b429dd9` с последним оформлением Downloads: имя снизу, один размер сверху слева рядом с checkbox. Это ещё не опубликованный Mac release anchor. После его окончательной проверки и публикации Windows source ancestor сверяется отдельно.

## Неизменяемый Windows predecessor

Проверенный опубликованный Windows56 — единственная опора production56→64:

| Поле | Значение |
|---|---|
| Версия | 6.0.56 |
| Package | `Mouse-Browser-6.0.56-Windows-x64.exe` |
| Tag | `mouse-windows-v6.0.56-x64` |
| Размер | 123386906 bytes |
| SHA-256 package | `baa29c268f0dbe51eea00318dfb4e0529e042a2eae4e6173e0d4f88013fafb3a` |
| Product source | `c258f519821f5d3240463145c27f5c893dbf83a2` |
| Source run/attempt | 46920857398/1 |
| Publisher | `4a2124bff14e0545bd1dd94a50027cc014919a80` |
| Installed `mouse-update.cjs` Git blob | `91ab363f926774825caf8055b2d3d81bf0d51264` |
| Installed `mouse-install-update.cjs` Git blob | `8ca34a6e68975ff4775f2e3e753e7b237a4142a9` |
| Installed `mouse-install-update.cjs` SHA-256 | `d1afe1107ae9de1e9ab104a6fb88011cae60b751ecdb9f136ebde2bf6b6100aa` |

Package digest и installed JS module digests — разные идентичности. Старые bytes и receipts не переписываются. Исторический Windows56 source имел успешный Windows subset при общем failed run; это исключение **не допускается** для Windows64: новый source run/attempt обязан завершиться целиком SUCCESS.

Сохраняются `black.mouse.browser.windows`, `Mouse Browser.exe`, `%APPDATA%/Mouse Browser`, Chromium partitions/cookies, локальные данные/история/вкладки/комнаты, ключи DPAPI/vault и канал `platforms/windows/mouse-x64/latest.json`. NSIS остаётся per-user, без elevation и удаления AppData при uninstall. Пользовательский бренд Mouse сохраняет историческую техническую identity. Не обещать Authenticode/Windows Hello: фактический результат подписи снимается с конкретного EXE.

## Полный объём parity

Таблица задаёт обязательную работу/проверку, а не утверждает выполненную Windows приёмку. Mac guards должны расширяться осмысленно; массовая замена `darwin` на `win32` недопустима.

| Область | Windows перенос и проверка |
|---|---|
| Упаковка и удаление Порта | `mouse664-windows-build.cjs` наследует полный финальный Mac64 runtime, исключает Mac .node и Port/Home Share runtime/resources. Проверять installed ASAR/file inventory и отсутствие активных UI/menu/IPC, не возвращать Порт ради старых56 gates. |
| Флэш и входящие | Перенести files-only inbox, запросы/согласия/grants, pause/resume и полученные файлы/Explorer. Сохранить direct RTC integrity/final hashes, profile boundaries и лимиты. Никакого Home Share/screen mirror. |
| Комнаты и вкладки | Перенести room tabs, overflow, переключение/закрытие/создание, геометрию и неперезагрузку живых страниц. Проверить actual User32 clicks и restarted profile. |
| Обзор комнат | Превью6×2, снимки собственных страниц, свободные слоты и создание новых окон комнаты; ни thumbnails, ни metadata не должны оживлять/перезагружать скрытые страницы. |
| Уведомления | Перенести счётчики и tray по сайтам/комнатам, late callbacks после privacy/profile switch должны отклоняться. |
| Тема и поверхности | Нейтральный светлый фон, Standard/Lavender, ручные поверхности/градиенты, пространственные края панелей, active-tab fade; explicit saved preferences и свои room names сохраняются. |
| Нативное стекло | Public Electron `setBackgroundMaterial` + read-only DWM собственного HWND. Effective только по фактическому composition/type readback; unsupported/reduced-transparency/high-contrast возвращают opaque. Mac adapter не менять. |
| Window controls | Оставить Windows minimize/maximize/close, DPI/multi-monitor и User32 semantics; не рисовать Mac traffic lights вместо штатных Windows команд. |
| HEX/clipboard/picker | Ручной HEX, copy/paste, system-wide user-initiated color SELECT/ESC; single-flight/context/close guards. Не объявлять outside-window поддержку Electron EyeDropper без actual native proof. |
| Редактор снимков64 | Выбор области, обрезка, undo/redo, текст/размер/цвет/перетаскивание, карандаш/палитра и сохранённые PNG. Windows capture сохраняет собственный desktopCapturer backend; нет ScreenCaptureKit/private API. |
| Архив | Переоткрытие/редактирование captures и текста, clipboard, safe local files, delete confirmation и restart. Не терять старые записи. |
| Блокнот | Notes/canvas/images/text/selection/перетаскивание/экспорт/сохранение/повторный запуск. Проверить Windows ACL/reparse/hardlink/file sharing и поздние callbacks, не менять account partition. |
| Документы | PDF/DOCX/XLSX/text/image viewers и реальные Explorer drops на shell/guest. Нужны trusted drop/file-list/host-opaque-record proofs; synthetic DOM drop не заменяет OS drag. |
| Изображения и миниатюры | Windows WIC byte-only decoder, header40MP/16384 и input/output32MiB bounds, EXIF1…8, sRGB, пропорции. При отсутствии системного HEIF codec — bounded libheif worker, RGB ICC/SDR NCLX→ICC и финальное преобразование WIC. TIFF/HEIC component bytes проверены на двух Windows runners; установленный Documents/preview gate ещё обязателен. HDR16/18 без системного decoder отклоняется с ошибкой. |
| Исправление раскладки | Сохранить per-character typing/selection/anchored suggestions и Windows input-language native adapter. Проверить physical key input, границы clipping/DPI и отсутствие потери текста. |
| Расширения | Новый layout/card/icons/buttons, scroll и установки/удаления через прежний Web Store manager с подтверждением. |
| UI61/62 | Connections, search suggestions, page themes только own HTTPS mouse.black, download activity, layout history, localization; не подменять custom labels. |
| Avatar picker | Перенести финальный Mac avatar fix и gate после freeze, проверить первое открытие и сохранённую коллекцию в светлой/тёмной темах без flicker/dim regression. |
| Retained Windows56 | Сохранить реальные controls, incognito, profile restart, DPAPI/ACL/vault migration/account/welcome, tabs/media/task/Flash/shortcut/capture и установщик. Retired Port assertions заменить removal proof, остальное не снимать молча. |
| Production upgrade | Обе независимые проверки published56→64: verified package replacement и настоящий Settings→Update→Download→Install с stock predecessor updater/installer, отдельными processes, raw lifecycle и profile readback. |

## Platform equivalents и ограничения

WIC (`IWICImagingFactory`, metadata query, color transform, bitmap scaler/flip rotator, PNG encoder) принимает только bounded Buffer, не paths. EXIF transforms используют документированную последовательность flip-before-rotation; буферизация уже уменьшенных pixels избегает квадратичного WIC access. PNG после sRGB transform помечается native sRGB chunk: PNG `SetColorContexts` принимает ICC profile, поэтому EXIF context туда не передаётся.

- [WIC metadata queries](https://learn.microsoft.com/en-us/windows/win32/wic/-wic-native-image-format-metadata-queries).
- [WIC flip/rotate semantics](https://learn.microsoft.com/en-us/windows/win32/api/wincodec/nn-wincodec-iwicbitmapfliprotator).
- [PNG color-context contract](https://learn.microsoft.com/en-us/windows/win32/api/wincodec/nf-wincodec-iwicbitmapframeencode-setcolorcontexts).
- [DWM backdrop Get/Set and supported build](https://learn.microsoft.com/en-us/windows/win32/api/dwmapi/ne-dwmapi-dwmwindowattribute).
- [DWM backdrop material types](https://learn.microsoft.com/en-us/windows/win32/api/dwmapi/ne-dwmapi-dwm_systembackdrop_type).

Native `windowMaterialState(Buffer)` проверяет pointer width, IsWindow и current-process PID до и после readback. Возвращает PID/HWND, actual composition HRESULT/value и backdrop HRESULT/type; иностранные окна отклоняются. System version — диагностическое поле, не доказательство стекла. Actual blur остаётся предметом native pixel proof.

First-paint64 использует только существующий `globalCapture.acquire(display)` screen backend и unscaled crop собственного client HWND. До и после читаются actual User32 PID/foreground/client rectangle и bounded Z-order; видимый uncloaked window выше Mouse с пересечением client отклоняется. Иностранные titles/content не читаются и не сохраняются. Цепочка ограничена512 окнами и одной секундой; loop/destroyed handle/потерянный owner — отказ. Основание: public [GetTopWindow](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-gettopwindow), [GetWindow](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getwindow), [DwmGetWindowAttribute](https://learn.microsoft.com/en-us/windows/win32/api/dwmapi/nf-dwmapi-dwmgetwindowattribute). PrintWindow/repaint fallback не используется; прежний Windows56 capture helper не меняется. Сохраняются четыре correction frames/6000ms, capture2000/3500ms и исходные pixel thresholds.

Windows HEIF codec нельзя предполагать установленным. Component workflow проверяет owned HEIC40499B/SHA256 `6511d48ef343ff0c29a17c75fee2886a3c5ca0a941cf870e9d64821493bee631` и paired PNG44687B/SHA256 `0d0ae03625aa9565ad0cc19601a85838a28783244911ef49519cdd8ef791f1d7`. Это generated fixtures из raw source4 `81dfeca514c1c12b948ae74a8aaac2f963ef92b4`/47751697787/1; тот run failed на отдельном notebook gate и не используется как release anchor. Probe2 показал отсутствие WIC HEIF на обоих runners при успешной native compilation. Поэтому добавлен bundled `libheif-js@1.23.7`: один ограниченный worker, FIFO и deadline, RGB ICC сохраняется; SDR NCLX преобразуется в matrix/TRC ICC перед WIC. HDR transfer16/18 без системного decoder отклоняется, не помечается ложным sRGB. Worker, decoder, profile builder, libheif и лицензии доступны обычными unpacked files; установка Store codec не требуется.

[Probe3 run47773803682/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47773803682), commit `04267d026b4118ebaac1c0cb76ff5a26b1dfc89e`: оба jobs SUCCESS, по12 PASS/0 FAIL/1 Linux-only SKIP. Проверены восемь TIFF orientations, HEIC180×320, RGB ICC и NCLX Display P3 по независимому LittleCMS reference, ограничения inputs/dimensions и HWND negatives. Root проверил полные ZIP и четыре log members. Это component acceptance; она не заменяет установленный Documents/preview, полный native run или публикацию.

## Frozen source/publisher contract

Source workflow `.github/workflows/mouse-windows-ui64.yml`, name `Mouse64 Windows x64 parity`:

| Job key | Name | Runner |
|---|---|---|
| public-readiness | Mouse64 public identity and file rendezvous readiness | ubuntu-24.04 |
| ui-contracts | Mouse64 Windows renderer and retained profile contracts | ubuntu-24.04 |
| mouse-windows-x64 | Mouse64 installed Windows x64 editing tools | windows-2022 |
| mouse-windows-x64-modern | Mouse64 installed Windows x64 modern runner | windows-latest |

Пять source artifacts: `mouse64-windows-x64-candidate`, `mouse64-windows-x64-verification-N`, `mouse64-windows-x64-modern-verification-N`, `mouse64-windows-ui-contracts-N`, `mouse64-windows-public-readiness-N`, где N — exact attempt. Primary собирает EXE; modern и fresh publisher ставят **те же bytes**, без rebuild.

Candidate содержит ровно три ordinary files: `Mouse-Browser-6.0.64-Windows-x64.exe`, `mouse-windows-build.json`, `SHA256SUMS.txt`. Manifest связывает actualInstalled/actual56Upgrade и `{path,sha256,size}` для `mouse64-native/summary.json` и `mouse64-native/upgrades/windows56/upgrade-acceptance.json`. `publicChannelDownloadVerified=false` и `freshPublisherInstallVerified=false` на source этапе. Signing fields — только по actual signature measurement.

Entry points:

```text
tools/mouse664-windows-native.py
tools/mouse664-windows-renderer-evidence.py
tools/mouse664-windows-upgrade-evidence.py
tools/mouse664-windows-verify.py
```

Native command одинаков для source и fresh publisher:

```text
python -B tools/mouse664-windows-native.py --package EXE --output PATH/mouse64-native
  --source-tree PATH/OSMINOG --source EXACT_PRODUCT_SHA --run SOURCE_RUN --attempt SOURCE_ATTEMPT
```

Portable mode добавляет `--verify-only`; API `verify(directory,package,source_tree,source,run,attempt,execution=None)`. Для source execution по умолчанию равен exact source tuple. Fresh publisher передаёт independently pinned execution явно; CLI использует все три `--execution-sha`, `--execution-run`, `--execution-attempt` вместе. При реальном запуске execution берётся из actual GitHub environment и проверяется по собственному repo/ref. Summary schema1/version6.0.64/platformwin32/archx64/statusPASS хранит **раздельные** product `source` и фактический `execution` (`sha`,`runId`,`attempt`, IDs — decimal strings), exact package/installed identity, scoped source hashes, phases, оба upgrades, полный raw inventory. Fresh execution принадлежит publisher SHA/run, product source остаётся Windows source. `physicalUserDeviceVerified=false`.

Upgrade API `verify(Path(directory),Path(package))` заново читает обе native цепочки и сравнивает вычисленный dict с `upgrade-acceptance.json`. Только после строгого raw verify вычисляются `status:'PASS'`, `passed:true`, `actual56Upgrade:true`, `physicalUserDeviceVerified:false`; scope обязательно Windows56→64. Canonical shared sentinel `mouse637-update-owner.txt` и legacy raw637 prefixes сохраняются намеренно: это независимые guard/lifecycle contracts, не версия приложения. Version allowlist только Windows56/64; updater/installer predecessor modules дополнительно закреплены отдельно.

Publisher `.github/workflows/publish-mouse664-windows.yml`, `tools/mouse664-windows-{pin,publish,site,publication-contract}` принадлежит root. Pin остаётся `NOT_READY` до проверенной публикации Mac64 и полного Windows source PASS. Перед CAS/readback заново читать Releases main/все channel leaves, сохранять свежий Android и опубликованный Mac anchor. После публикации нужны полные public asset bytes, release/feed readback, catalog/site cards и HEAD/Range.

## Текущее выполнение и ownership

После сбоя среды восстановлены точные10 WIC/native/test/fixture files из Git tree `fafbb955a540f6345be65b15a5b2d04baf1e38d0`, а также component workflow. Остальная подготовка выполнена заново и сохранена scoped WIP commits. `b5d66512` содержит source workflow, общий installed/portable envelope, candidate seal, notebook/tools/controls/input/security adapters, upgrade ABI и meaningful refusal tests. `6b91c303` сохраняет frozen native sampler helper/reader/tests; `09ba4a34` — HEIF/async product integration. Постоянная рабочая копия — `mouse64-windows` внутри текущего workspace; дорогой незакоммиченный код не хранить в /tmp или /dev/shm.

Documents/Explorer phase сохранён `7abeb22a7f571db5535ffa9e4cea493802a056ff`: public Shell32/UIAutomation/SendInput driver, actual opaque host records, nine input originals, five image formats, семь rendered PNG, room/navigation cancellation и portable reader. Actual native Windows Documents acceptance ещё не получена.

На этой стадии независимый Python Windows reader suite —37/37 PASS; он проверяет отказы/связность, не реальное native выполнение. Exact source UI Node command локально:422 tests,419 PASS,1 FAIL из-за отсутствующего `electron` dependency и2 Windows-only SKIP. В workflow перед этим обязателен locked `npm ci`; локальный общий результат не объявляется PASS. Полный installed workflow ещё не запускался. После независимого review passive first-paint adapter следующий обязательный шаг — весь source run на двух Windows runners. Не повышать candidate/publisher pin до READY по отдельному component или portable suite.

- release_path: build, native WIC/DWM, Windows installed envelope/sourceworkflow/package binding, native phase adapters,56→64 upgrades и эта taskdoc.
- room_tabs_failure: shared product/UI/host/preload platform gates, Windows material JS, renderer fixture runners/reader. Native test dispatch в main согласуется отдельно.
- source_review: Windows sampler backend/native SELECT/ESC, Documents/Explorer driver и reader; export/build-file edits согласуются с release_path.
- root: финальный Mac source/publication, Windows publisher/site, HEIF fallback, integration, remote refs и live channel preservation.

Local WIP commits только собственных файлов разрешены; staging чужих изменений не допускается. Root управляет remote refs. Новый полноценный Windows source/native run пока не завершён; native support и publication не объявлять по одним contract tests.

## Восстановление CI после лимита чата

Source `749a81d1bfad95beb55191fb0307e2b0b6f58357`, run47777559863/1 завершился FAILURE до создания jobs: в job-level env находились четыре выражения runner.temp, недоступные в этом контексте. Пути теперь определяются начальным шагом каждого соответствующего job через RUNNER_TEMP/GITHUB_ENV. Все четыре jobs, native runners, сроки, source/install/upgrade gates сохранены.

В Windows включён Mac Source11 `e5c7d8a927fc320db8ff89d9599f438f136f3d23`: полная компактная запись controls ledger и canonical32MiB bound только для общего notebook JSON, при прежнем8MiB capture ledger. Независимый Windows controls adapter также пишет компактный JSON без удаления полей. Stale packaging assertion исправлен на фактический HEIF worker/decoder/profile/libheif/licenses contract и включён в portable CI. Локально Windows reader37/37 и packaging2/2 PASS; это не installed acceptance. Final Mac anchor будет принят только после полного source/fresh/public/site PASS. Публикация Windows по-прежнему следует за Mac64; другие каналы и данные сохраняются.

Source2 `5aea9adc9329b2c5f38124815d3b0fe92c8d183a`, run47779970273/1: readiness и все девять renderer families SUCCESS; native job146498730688 остановился до build на retained contracts.54 отказа сводятся к двум подтверждённым причинам: Flash fixture вставлял hook по LF-only строке, а Windows checkout содержит CRLF; Windows private-file/profile проверки требовали `mouse-platform.node` до расположенного ниже шага его компиляции. Source3 делает только test fixture CRLF-aware (реальный renderer запускается для обоих переносов) и переносит неизменный полный native-preparation step перед contracts. Ни один test/scenario, ACL/vault constraint, native runner или publication gate не удалён. Source2 остаётся FAILURE, candidate отсутствует. Новый source run обязателен.

Оба Windows jobs дополнительно отключают automatic CRLF conversion до checkout: canonical sourceFiles hashes должны совпадать с Git/LF bytes у Linux publisher reader и Windows source/fresh runners. Это исправляет воспроизводимость исходников, а не нормализует или ослабляет сравнение хешей. Windows publisher использует тот же порядок.27/27 Flash tests включают фактический запуск fixture с LF и CRLF; compilation-step reorder независимо reviewed ACCEPT.

Source3 `087043b8e73849c3a59f7cd8656db8c4f84b285c`, [run47781479691/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47781479691): readiness/UI SUCCESS; native job146504463935 прошёл compilation, retained contracts, audit и NSIS build, затем FAILURE в начале actual56 Update-button. `mouse656-windows-verify.py:run_logged` вызывает настоящий welcome fixture и создаёт `Existing636 profile` во время установки predecessor. Следующий `mouse656-update-button.py:transition` повторно выполнял `profile.mkdir`, что дало FileExistsError. Modern job146506719451 SKIPPED; sealed candidate не создан, run не является release anchor. Полный failed-native ZIP16043098952 проверен:119808B/SHA256 `affd3cce0fd044c1f1892dab3ff546b95a640e90b1039769bd876019e6231343`,12 members, CRC/paths/all member hashes PASS. Raw renderer ZIP16042333510 (223 members) и отдельный exact-source portable readback PASS не заменяют failed whole run.

Source4 меняет только Windows-порядок owned profile initialization: после прежнего отказа для существующего/linked профиля создаёт новый каталог и оба56/64 welcome opt-ins перед installer; остальные платформы сохраняют прежний порядок. Повторное создание после installer убрано; sentinel, actual old writer, native Settings/Update и fresh new reader остаются обязательными. Regression запускает реальный retained `install/run_logged` и welcome fixture с ограниченным process stub: до правки воспроизводится тот же FileExistsError, после проходит real sentinel guards. Отдельный negative test подтверждает отказ до installer и неизменность существующих данных. Все38 Windows reader tests PASS; ни native input, ни Windows56→64 update, ни installed/public acceptance этим локальным тестом не заявлены. Следующий шаг — новый полный source run на двух Windows runners, затем независимое чтение всех пяти ZIP и fresh publisher после опубликованного Mac64.

Source4 `7a15fe1b33f0458cfa6e5824dae3fdd268539d36`, [run47783842728/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47783842728): readiness/UI SUCCESS, primary146511927419 FAILURE, modern146514838702 SKIPPED. Native compilation/contracts/audit/build прошли. Исходный mkdir отказ больше не воспроизведён: actual published56 profile WRITE PASS, четыре User32 trusted Settings→Update→Download→Install clicks и полный download/hash exact119621164B candidate завершены. Stock updater/installer bytes совпали с predecessor; старый процесс штатно завершился с exit0/exitSaved/quit. Через150s не найден stage/READY, новый process/startup не доказан. Причина установки/перезапуска неизвестна:20-member failure artifact не содержал helper stage и свежий profile startup log до cleanup. ZIP16042574666 полностью проверен:364205B/SHA256 `52090181f6a604bd76ff0e7c46c261f02781b185fa3c760b1c32438de79ad21d`; CRC/paths/all member hashes PASS. UI ZIP16043957537 (223 members) отдельно перечитан exact Source4 renderer reader:PASS; whole run остаётся FAILURE.

Source5 — только диагностический запуск, не доказанное исправление automatic relaunch. Windows64 wrapper после исходного failure и до owned cleanup вызывает существующий retained read-only collector: actual receipt→bounded actual plan, helper trace/stdout/stderr/result/READY и только новый startup tail, до32 HWND точного executable. Stage проверяется по canonical TEMP/TMP/system-temp, а не RUNNER_TEMP: фактический Source4 stage находился в OS temp на C:, профиль — в runner temp на D:. Каждый диагностический file read ограничен64KiB; symlink/reparse/non-ordinary/wrong-stage отклоняются. Диагностика не пишет READY/receipt, не перезапускает приложение и не заменяет исходное исключение. Прежние150s acknowledgement и360s child deadlines, оба published56 upgrade paths и все source/fresh gates сохранены. Восемь upgrade tests PASS, включая фактический collector на отдельном OS temp, свежий bounded tail, отказ для чужого stage и сохранение исходного failure при ошибке диагностики. Root и независимый review не нашли подтверждённого product fix; следующий raw run обязан раскрыть причину до публикации.

## Выполнение Source5

Диагностический source `e641cb19c4aaeeac9ef126291af0f305a5b2d4d9`, [run47787417571/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47787417571), активирован после root review и8/8 upgrade regression tests. Принятый Mac Source11 входит в его историю через merge Source2. На16:16 KRAT run выполняется; native/public acceptance не заявлена. Подготовленный publisher сохранён в OSMINOG-Releases `mouse/prepare64-windows-publisher`, checkpoint `762624b93db92a63140707c9b45e4ae121a760ce`; pin остаётся NOT_READY до полного Windows source и законченного Mac64 сайта.

Source5 `e641cb19c4aaeeac9ef126291af0f305a5b2d4d9`, [run47787417571/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47787417571): readiness/UI SUCCESS, primary146525299013 FAILURE, modern146528636257 SKIPPED. Failed native ZIP16046651938 полностью проверен:367722B/SHA256 `d2d4e9d73daf0e7863b5f099a5d608e25bdbd229e8b0c798cc1bd65bd79d7f3c`,21 members, CRC/ordinary paths/all member hashes PASS. Новый `mouse-windows-update-roundtrip-failure.json` содержит exact source/execution, actual old PID/plan и bounded helper/startup tails. Helper подтвердил SHA256 candidate119621198B (`2f3be85140e941a3bb0c32dd18fbd9c8da652a5ea525aaf54c8cd14c66798507`), штатный выход56, успешное завершение NSIS в09:22:33.207Z и запуск нового EXE в09:22:34.116Z. Приложение записало `MOUSE_READY 6.0.64` в09:22:34.797Z. Следующий CI-only `avatarSmoke.normal` завершился в09:22:49.847Z с `Avatar native fixture timeout: 30 actual bundled avatar images` до production acknowledge. stderr содержит отказ `mouse:settings-overlay`: `Settings document is navigating`. Следовательно, этот run доказывает завершённую установку и фактический запуск64; его отказ вызван обязательной нативной проверкой автоматического предложения аватара, а не подтверждённым сбоем NSIS или общего запуска. Whole run не принят; READY/candidate seal/modern runner отсутствуют. Причина Source4 без сохранённых startup данных по-прежнему не утверждается.

Подтверждённый product race: `browser.js` вызывает `promptAvatar()` во время renderer initialization. `settings-panel.js` потреблял одноразовый флаг до открытия, тогда как native overlay запрещает открытие до `did-finish-load`. Отклонённый ранний вызов закрывал picker и больше не повторял предложение в этом документе. В обычном приложении это пропущенное первое предложение; только активный CI avatar fixture превращает его в `STARTUP_FAILED` до acknowledgement. Source6 добавляет read-only `mouse:settings-ready` через sandboxed preload: первое предложение ждёт того же native `did-finish-load`, повторно проверяет sender frame/private/profile serial и лишь затем потребляет одноразовый флаг. Новая main navigation, renderer loss, failed main load или закрытие отклоняют ожидание; in-place/subframe navigation не отменяют текущий документ. Native open guard, corner reset, 30 настоящих PNG, User32 skip, профиль, installer/update bytes и прежние deadlines остаются без изменений.

Regression исполняет shipped settings prompt/picker вместе с настоящим native overlay controller и управляемыми DOM/window fixtures: до load нет profile read или surface mutation; после native load открываются30 элементов ровно один раз; отменённые/устаревшие/private ожидания не открывают picker и не изменяют pending profile. Отдельно проверены trusted sender при запросе и разрешении, закрытие handlers/listeners и sandbox bridge. С точным старым Source5 `settings-panel.js` тот же regression падает: profile read начинается до native load и предложение не проходит guard. С Source6 все56 focused tests PASS; suite добавлен в обязательный portable source job. Это локальная регрессия, не доказательство installed/native/public приёмки: новый полный source run на обоих Windows runners остаётся обязательным.

Mac64 prerequisite теперь завершён: source `e5c7d8a927fc320db8ff89d9599f438f136f3d23`, publisher `e7189de4f62763215ad0aa8458922505db39636a`, [run47783699273/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/47783699273), все пять jobs SUCCESS, release472043820; fresh native, GitHub полный DMG и сайт GET/HEAD/Range приняты независимо. Опубликованные Mac bytes неизменны; общий source fix входит только в новую Windows candidate. Windows publisher pin остаётся NOT_READY до его собственного полного source/fresh/public прохождения.

## Выполнение Source6

Root активировал `4053fc6ff6884c94374475e250d6240b07c4928d`, tree `2c06bfe21737d8bba04cc9cae1721e86914ac2c0`, [run47791587093/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47791587093). Два независимых review приняли исправление;56/56 focused tests PASS. После ограниченного углубления Git history команда `git merge-base --is-ancestor e5c7d8a927fc320db8ff89d9599f438f136f3d23 4053fc6ff6884c94374475e250d6240b07c4928d` вернула0, подтверждая включение опубликованного Mac Source11. Source run ещё выполняется; Windows64 не опубликован, pin NOT_READY. [Завершённая приёмка Mac64](evidence/mouse664-macos-publication.json) не заменяет Windows native/fresh/site gates.

## Выполнение Source7 — 07.12.2026

Source6 `4053fc6ff6884c94374475e250d6240b07c4928d`, [run47791587093/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47791587093): readiness/UI SUCCESS, primary146538417717 FAILURE, modern146540639726 SKIPPED. Exact-source renderer independently reread:223 archive members/190 PNG, PASS. Native ZIP16048062633 полностью проверен:376888B/SHA256 `3b5a1d3d5b7d97da8023a7d5c3de450c0207c59fd35e347d955a69a6aa01f28f`,36 ordinary members, CRC/all member hashes PASS. Candidate119620890B/SHA256 `de8a56f030b13e002b69746b4026c9281cd28343c9b91e84f82d730ff61ebad4`. Actual published56 Update-button полностью прошёл: old WRITE, четыре native clicks, production install/relaunch, exact64 READY, fresh READ и штатный cleanup; marker `MOUSE_664_WINDOWS_REAL_656_TO_664_UPDATE_BUTTON_PASS` записан в09:45:16 UTC. Это подтверждает прохождение прежнего avatar readiness отказа в данном пути; whole source всё ещё FAILURE.

Следующий отдельный replacement path завершился отказом в new64 READ. Raw `mouse-637-upgrade-read-app.log` содержит `MOUSE_READY 6.0.64`, затем assertion в `mouse-664-windows-avatar-smoke.cjs:19:118`: именно `win.webContents.isFocused()` вернул false. Проверка30 загруженных изображений уже завершилась; alive/visible/window-focused guards прошли. Внешний CDP profile probe начинал `MouseNative.browser('navigate')` сразу после renderer readiness, пока main process ещё выполнял native avatar skip. Совпадение двух controllers и потеря shell focus доказаны; непосредственная передача фокуса именно guest navigation остаётся выводом из порядка кода, а не отдельным OS trace. Нативный guard правильно остановил попытку ввода. Retained ordinary launch также использует свежий профиль и тот же ранний `MOUSE_READY` перед SW_MINIMIZE/second-instance/WM_CLOSE; этот конкретный caller требует того же упорядочивания. Остальные retained29→64/internal flags уже запускаются после awaited avatar normal; их gates не меняются.

Source7 меняет только два внешних fixture producers. Общий Windows56/64 profile probe перед любым guest navigation/model/save/quit читает фактические pending/dialog состояния. Если предложение ещё выполняется, ждёт успешный normal-avatar receipt точного PID, даже если pending/dialog успели закрыться до записи файла. Уже обработанный после Update-button профиль проходит без несуществующего нового receipt. Receipt проверяется по version/fixture/packaged/PID, неизменной profile identity/selector, одному настоящему User32 skip и trusted matching click; raw bytes копируются в evidence. Fresh ordinary launch ждёт тот же actual per-PID receipt внутри прежнего общего60s ожидания до любых native window controls. Оба producers только читают состояние: не выбирают/не пропускают аватар, не возвращают фокус, не повторяют ввод и не меняют production guard,30-image predicate, READY или lifecycle. Прежний100s profile-child budget и остальные source/fresh/public gates сохранены.

Все10 targeted upgrade regressions PASS. Проверены pending→closed до позднего receipt, previously handled profile без нового receipt, wrong PID/failed/untrusted/changed-profile refusal и отсутствие mutating CDP/native window controls до завершения. CJS regression использует настоящий readonly waiter и неизменный exported native focus guard; ordinary-launch regression выполняет настоящую функцию с управляемыми OS/process fixtures. Точная Source6 функция normal_launch воспроизводит отказ в преждевременном SW_MINIMIZE на том же тесте; после Source7 он проходит. Эти локальные fixtures не доказывают installed acceptance. Source6 failure сохранён; нужен новый полный source run на обоих Windows runners, затем независимое чтение всех пяти архивов и fresh publisher. Pin остаётся NOT_READY.

Source7: 3a77885d3773b0262bf62bc035b47304ab4a46bd, tree `6ba7a6dbfa7447875b9c29fe670149abbc798b44`, parent `4053fc6ff6884c94374475e250d6240b07c4928d`; [run47796114145/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47796114145) начат и ещё не завершён. Root и независимый reviewer проверили полный diff; Git tree API совпал с reviewed tree. Фактический `git merge-base --is-ancestor e5c7d8a927fc320db8ff89d9599f438f136f3d23 3a77885d3773b0262bf62bc035b47304ab4a46bd` завершился с кодом0. Изменены только два Windows fixture producers, их regression suite и документы; опубликованные Mac bytes неизменны. Все четыре source jobs, пять source archives, fresh Windows publisher и public/site gates ещё обязательны. Публикация Windows6.0.64 не заявлена.

## Source7: оба опубликованных56 upgrade пути PASS; отказ retained title

Source7 `3a77885d3773b0262bf62bc035b47304ab4a46bd`, [run47796114145/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47796114145): readiness/UI SUCCESS, primary146553887623 FAILURE, modern146557807764 SKIPPED. Renderer ZIP16049207266:27064148B/SHA256 `7235ebe7188457e50413314764ea65a42149092a5618de16d92a1fb64a5d4542`,223 members/190 PNG, exact-source reader PASS. Native ZIP16049247811 полностью проверен:10087674B/SHA256 `320e08c31b1d73db3e67223facae4770f61a0a907a17c8ff7c98cc5e66fd3eba`,155 ordinary members, CRC/all member hashes PASS.

Actual published56 Update-button завершён в10:12:37 UTC, replacement — в10:12:54 UTC: оба exact64 READ и штатный cleanup/nativeExitsVerified PASS. Неизменный upgrade reader независимо перечитал оба raw verdict и installer binding. Replacement PID5396 дождался настоящего trusted User32 avatar receipt; Update-button newRead PID3268 корректно прошёл ранее обработанный профиль без нового prompt receipt. Затем retained actual29→64 READ получил `MOUSE_660_AVATAR_PROMPT_NATIVE_PASS`, но остановился в `mouse-664-windows-retained-windows-smoke.cjs:322`: DOM `document.title` был `Дом Mouse`, fixture требовал `Mouse Browser`. Следующие HWND/visibility assertions ещё не выполнялись; оба56 upgrades уже завершились. Whole source остаётся FAILURE; modern и candidate seal не выполнены, publisher pin NOT_READY.

Source8 следует явному правилу имени Mouse в `desktop/AGENTS.md`: Windows locale.apply устанавливает точный title `Mouse`, initial shell HTML тоже содержит `Mouse`, retained assertion требует только `Mouse`. Darwin locale branch, функциональные Дом/Home, пользовательские имена/ID, исторические EXE/AppID/profile paths и опубликованные Mac bytes остаются прежними. Новый тест в уже обязательном `mouse-settings-ui.test.cjs` исполняет настоящий i18n для Windows ru→en→ru, проверяет title и сохранение функциональных О Доме/About Home и custom pane-title. Существующий двуплатформенный home/rooms test сохраняет darwin expectations и требует Mouse для win32.

После отключения локального executor patch проверен через точные GitHub source bytes и ограниченный V8 replay полного shipped i18n с существующим test DOM: старый код выдаёт Дом Mouse/Mouse Home, новый — Mouse во всех трёх переключениях; функциональные labels/custom names сохранены, darwin replay совпадает. Это не запуск Node suite и не installed acceptance. Все прежние source/fresh/public gates и сроки сохраняются; новый полный CI на обоих Windows runners обязателен.

## Выполнение Source8 — 07.12.2026

Source `5eac5a6fd8fe1d5698242c56af76f06ce6754346`, tree `bc37ee5bace62edbeb734269d5a1d90075c16cd1`, parent `3a77885d3773b0262bf62bc035b47304ab4a46bd`; [run47801461473/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47801461473) запущен. Семь файлов проверены root и независимым reviewer; все семь contents прочитаны обратно из созданного commit и точно совпали с reviewed patch до non-force обновления source branch. Четыре изменённых JS/CJS синтаксически скомпилированы в V8; root отдельно воспроизвёл полный shipped i18n на неизменном test DOM, включая ru→en→ru, функциональные Home и literal user title, с совпадением прежнего Darwin поведения.

Локальный executor отключился до Source8. Поэтому локальное выполнение Node suite, installed проверки и полная приёмка Source8 не заявляются; они остаются обязательными в запущенном CI. При сохранении этого ограничения готовится отдельный read-only hosted reviewer для независимой загрузки и полного чтения исходных ZIP/receipts по тем же неизменённым validators. Он не получает write permissions для releases/feeds и не разрешает READY до полного source/native/Mac acceptance. Windows publisher по-прежнему не запущен; опубликованный Mac64 и остальные каналы не меняются.

## Source8: оба56 upgrades и retained29 пройдены; geometry старого controls fixture

Source8 `5eac5a6fd8fe1d5698242c56af76f06ce6754346`, [run47801461473/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47801461473): readiness/UI SUCCESS, primary146571940027 FAILURE, modern146577055364 SKIPPED. Обязательные Node suites и все девять renderer families завершились успешно; это actual CI после прежнего V8-only review. Actual published56 Update-button завершён в10:44:50 UTC, replacement — в10:45:09 UTC. Retained actual29→64, новый DOM title Mouse, профиль/cookies и native-close restart прошли до `MOUSE_WINDOWS_X64_SMOKE_PASS`.

Следующий retained controls642 flow остановился на `consent-only-layout-correction`: actual OS capture `mouse-642-correction-offer.png` получил пять несовпадений из десяти live-page probes. Native ZIP16051288706 полностью скачан и проверен двумя независимыми читателями:18535246B/SHA256 `005d402df327c2b0530f2d7f34539c63e92a80907e6ecf7203fe715499ad6a5c`,239 ordinary members, CRC/all member hashes и extracted bytes/nlink1 PASS. Исходный PNG, полный display, shell-reference и actual native geometry сохранены в этом immutable artifact. Crop точно соответствует display offset(4,4),1200×820; native page x0/y74/w1200/h712. Все пять правых точек совпадают с исходными RGB; пять левых закрыты реальным окном предложения раскладки. Ошибка отображения координат/DPI в данном capture не обнаружена.

В старой owned page поле `#field` находится в верхнем header; новое field-anchored предложение открывается под ним и накрывает левую полосу на local y78–112. Это подтверждённый конфликт fixture geometry. Whole Source8 остаётся FAILURE, candidate seal/modern runner отсутствуют; ни локальный pixel review, ни отдельные завершённые фазы не принимают весь Windows source. Mac64 bytes и действующий Windows56 канал сохранены, publisher pin NOT_READY.

## Source9: owned correction field отделён от live capture regions

Изменён только Windows retained controls642 producer: `controlsPageHTML` устанавливает для единственного `#field` fixed left14px/bottom80px. Общий `pageHTML`, цветные регионы local y78–112, cookies/page identity и остальные поля сохранены. Production bubble, все10 RGB probes/tolerance3, actual OS capture/backend/crop, native input, retries/deadlines и весь source/fresh/public workflow byte-identical. Bottom80 также сохраняет нейтральное место native pointer parking на page bottom24.

Регрессия в уже обязательном `mouse-input-language.test.cjs` исполняет реальные shipped HTML producers в VM и настоящий `placeMouseInputBubble`. Измеренная Source8 геометрия воспроизводит исходное перекрытие. Восемь сочетаний actual1200×712 и минимального800×492 page viewport, field20/32px и popup172/220px проверяют полные обе цветные полосы,32px запас, границы поля и pointer parking. В самом тесном проверенном сочетании popup начинается на shell y224, полосы заканчиваются на y186: зазор38px. Это вычисленная регрессия по production placement и emitted CSS, не новая native acceptance. Root и отдельный reviewer проверили diff; локальный Node suite реально29/29 PASS. Изменённый producer обязан пройти новый полный installed run на обоих Windows runners; Source8 FAILURE и pin NOT_READY сохраняются до этой проверки.

Source9 `0db393cc61c379a179bc4d7894ff48eea442d761`, [run47807574879/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47807574879), запущен полным workflow на основе Source8. Все четыре изменённых файла перечитаны по commit SHA перед non-force CAS ветки. Workflow SHA256 `2591265e0028a32c9d0d1f6a72071b3e27df2433ce180d1777328527da73fa74` прежний; source roadmap7713B. На момент записи whole source ещё не завершён, candidate/modern/fresh/public gates остаются открытыми; Windows56 остаётся публичным каналом.
