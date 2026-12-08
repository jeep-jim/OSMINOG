# Перенос Windows64 в Mouse65: точная карта исходников

Это read-only карта зафиксированных Git-деревьев. Она не является принятием Windows64, Mac65, Windows65 или публикации. Код, активные worktrees, refs и CI не изменялись; тесты, native-сценарии, логи и архивы не запускались и не загружались.

## Основание и приоритет

По [roadmap b0ed8952](https://github.com/jeep-jim/OSMINOG/blob/b0ed895220c67070f215503a9466b6bf203f4ca8/MOUSE_BROWSER_ROADMAP.md) работа идёт в порядке Mac65 → Windows65; отдельный Windows64 не публикуется. Проверки Windows64 сохраняют собственный source scope и историю failures. Целевая ветка Mac65 `mouse/macos65-session-continuity` повторно прочитана в 2026-12-08T03:32:38.442Z: ref всё ещё указывает на Source5 ниже. Это снимок подвижной ветки, а не гарантия её будущего состояния.

| Сторона | Commit | Tree | Число entries / blobs |
|---|---|---|---|
| Общая Mac64 база | `e5c7d8a927fc320db8ff89d9599f438f136f3d23` | `4c7f251d9329f6ccaef18e512536d6662107d1ae` | 3154 / 2860 |
| Windows64 Source35 | `43de3ed40471356d8f10238249dc535978d53611` | `7a9fb3c510bc9360c569c1e8d9a7d6c3315c75a7` | 3337 / 3037 |
| Mac65 Source5 | `8155100b59d1d48a002143a54ad10d1f9b5d4de8` | `9a08d7567c93088091f9c3b43a26c8b008e61cb9` | 3246 / 2947 |

GitHub compare API подтвердил merge-base **e5c7d8a…**, Windows ahead35/behind0 и Mac65 ahead7/behind0. Между Windows35 и Mac65: diverged, ahead7/behind35. Это не линейный набор из35 cherry-picks поверх e5: Windows merge `5aea9adc…` имеет родителей `749a81d1…` и `e5c7d8a…`. Полный список commits/parents сохранён в `closed-inventory.json`.

## Закрытый перечень изменений

API compare для Windows вернул300 файлов — предельную выдачу, поэтому она не использовалась как полный список. Три recursive Git tree ответа имеют `truncated:false`. Изменение определяется сравнением type/mode/blob SHA всех путей, кроме directory entries.

| Набор | Добавлено | Изменено | Удалено | Всего |
|---|---:|---:|---:|---:|
| Windows35 относительно базы | 177 | 128 | 0 | **305** |
| Mac65 Source5 относительно базы | 87 | 71 | 0 | **158** |

Объединение: **305 + 158 − 19 = 444 пути**. Только Windows —286, только Mac65 —139. Все19 общих путей имеют разные конечные blobs; одинаковых конечных вариантов нет. Полные path/status/mode/blob/size записи находятся в `closed-inventory.json`, плоская таблица — в `changed-paths.tsv`.

| Группа по путям | Windows35 | Mac65 Source5 |
|---|---:|---:|
| Workflows | 2 | 3 |
| Docs / evidence | 18 | 17 |
| Desktop code/resources, кроме tests | 152 | 69 |
| Tests | 51 | 35 |
| Tools | 82 | 26 |
| Services / infra | 0 | 8 |

Категория desktop включает installed fixtures/adapters; все152 Windows paths нельзя называть изменениями production UI. Категории являются классификацией путей, а не свидетельством выполнения их кода.

## Реальные пересечения

Для19 общих файлов выполнен `git merge-file --diff3 -p` на независимых копиях точных blobs. Получено **10 конфликтующих файлов /18 блоков**; из них8 product-файлов/13блоков, плюс roadmap3 и renderer UI-check2. Результат объединения не сохранялся. Чистое текстовое объединение не устанавливает semantic/native совместимость. Точные конфликтные блоки находятся в `textual-overlap.json`.

| Путь | Конфликтных блоков | Требование при интеграции |
|---|---:|---|
| [MOUSE_BROWSER_ROADMAP.md](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/MOUSE_BROWSER_ROADMAP.md) ([Win64](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/MOUSE_BROWSER_ROADMAP.md)) | 3 | Сохранять историю failures отдельными доказательствами; текущий порядок брать из policy b0ed, не выбирать старую сторону конфликта. |
| [desktop/mouse-document-drop.test.cjs](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse-document-drop.test.cjs) ([Win64](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-document-drop.test.cjs)) | 0 | Сохранить обе платформы и новый no-preview route; чистое текстовое объединение само по себе не доказывает актуальность extracted функций. |
| [desktop/mouse-main.cjs](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse-main.cjs) ([Win64](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-main.cjs)) | 2 | Сохранить новые65 product services вместе с Windows native implementations; создать явную согласованную65 маршрутизацию producer/readers, не менять все64 literals массово. |
| [desktop/mouse-overlay-metadata.test.cjs](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse-overlay-metadata.test.cjs) ([Win64](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-overlay-metadata.test.cjs)) | 0 | Сохранить обе независимые регрессии. |
| [desktop/mouse-preload.cjs](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse-preload.cjs) ([Win64](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-preload.cjs)) | 0 | Сохранить обе группы APIs и frame/ownership ограничения. |
| [desktop/mouse-private.cjs](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse-private.cjs) ([Win64](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-private.cjs)) | 0 | Сохранить Windows clipping и65 fullscreen ownership; текстовая чистота не является native proof. |
| [desktop/mouse-room-surface.test.cjs](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse-room-surface.test.cjs) ([Win64](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-room-surface.test.cjs)) | 0 | Согласовать65 paint oracle с Windows platform fixture, сохранив strict native-paint and wrong-owner refusals. |
| [desktop/mouse/browser.js](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse/browser.js) ([Win64](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse/browser.js)) | 2 | Совместить новую65 модель header/grouping/live sidebar с реальной Windows room route. |
| [desktop/mouse/chrome-glass.css](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse/chrome-glass.css) ([Win64](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse/chrome-glass.css)) | 2 | Взять актуальный65 paint contract и сохранить Windows scope, не старый64 oracle. |
| [desktop/mouse/desktops.js](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse/desktops.js) ([Win64](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse/desktops.js)) | 1 | Совместить live ownership и Windows grid sizing. |
| [desktop/mouse/index.html](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse/index.html) ([Win64](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse/index.html)) | 0 | Сохранить title и новый script inclusion. |
| [desktop/mouse/mac-workspace-polish.css](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse/mac-workspace-polish.css) ([Win64](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse/mac-workspace-polish.css)) | 3 | Реальный конфликт paint/geometry: новый65 reader должен проверять65 contract, а не переименованный64 regex. |
| [desktop/mouse/mouse-613-ui.js](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse/mouse-613-ui.js) ([Win64](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse/mouse-613-ui.js)) | 1 | Сохранить65 fit/hit model и сделать Windows scope явным; старые геометрические результаты64 не переносятся. |
| [desktop/mouse/overlays.js](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse/overlays.js) ([Win64](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse/overlays.js)) | 1 | Сохранить обе категории preserve-pages. |
| [desktop/mouse/room-tabs.css](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse/room-tabs.css) ([Win64](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse/room-tabs.css)) | 1 | Применить65 layout/preview semantics в Windows scope, сохраняя реальные click/close/drag targets. |
| [desktop/mouse/room-tabs.js](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse/room-tabs.js) ([Win64](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse/room-tabs.js)) | 0 | Сохранить оба изменения; привязать новые preview sizes к соответствующему65 reader. |
| [desktop/mouse/settings-panel.js](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse/settings-panel.js) ([Win64](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse/settings-panel.js)) | 0 | Сохранить оба независимых свойства. |
| [tools/mouse-room-tabs-ui-check.cjs](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/tools/mouse-room-tabs-ui-check.cjs) ([Win64](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/tools/mouse-room-tabs-ui-check.cjs)) | 2 | Совместить Windows selection и65 complete fixture; сохранить unsupported-platform negative на действительно неподдержанной платформе. |
| [tools/mouse-settings-overlay-ui-check.cjs](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/tools/mouse-settings-overlay-ui-check.cjs) ([Win64](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/tools/mouse-settings-overlay-ui-check.cjs)) | 0 | Сохранить оба изменения и честный fixture/native boundary. |

### Главное различие active-tab paint

В [Windows64 reader](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/tools/mouse664-windows-retained-643-polish-acceptance.py) функция `windows_active_tab_paint` проверяет реальный renderer win32/6.0.64, прозрачный background, opacity1, titleWeight600, цвет80/20 root panel/text и точный downward fade от `calc(100% - 8px)` до `calc(100% - 1px)`. В [Source5 CSS](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse/mac-workspace-polish.css) и [его pixel fixture](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse-room-surface.test.cjs) selected tab использует фактический цвет соседних вкладок/локального header и fade от50%. Для custom header задаётся соответствующая65 поверхность. Переименование версии в старом regex создало бы конкретное противоречие новому продукту.

Второе существенное пересечение — новые65 grouped/dense headers, favicon hit/close/drag, `showClassic(id,{remember})`, live Nora и полные preview cards. Windows64 уже включает эти семейства интерфейсов для Windows, но его модель расположения/отбора частей header отличается от65. Поэтому нужны согласованные actual production routes и matched observers, а не выбор одной стороны конфликта. См. [desktop/mouse/browser.js](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse/browser.js), [desktop/mouse/mouse-613-ui.js](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse/mouse-613-ui.js), [tools/mouse-room-tabs-ui-check.cjs](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/tools/mouse-room-tabs-ui-check.cjs).

## Явные границы версии и парные readers

Проверены все **242 Windows-changed `.cjs/.js/.py/.yml` файла**; каждый использованный локальный source принят только при совпадении Git blob SHA с43de. Три несовпавшие локальные копии заменены независимым чтением точного Git blob в analysis-каталоге. В135 файлах найдено412 literal occurrences `6.0.64`; полный список строк в `version64-scan.json`. Это инвентаризация литералов: не каждый literal является guard, и массовая замена не выполнялась.

### entrypoints

Main retainedSmoke selects dedicated Windows adapters only for app6.0.64. The map has30 desktop targets and32 tool adapters plus a dedicated upgrade reader.

A Windows65 executable would not select these routes merely because their files exist. Bind actual app/renderer65 and paired65 adapter manifests while keeping historical64 paths immutable.

Источники: [desktop/mouse-main.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-main.cjs), [desktop/mouse-664-windows-retained-dispatch.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-664-windows-retained-dispatch.cjs), [tools/mouse664-windows-retained-adapters.json](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/tools/mouse664-windows-retained-adapters.json).

### ui-owner-guards

Current room route/footer/native-theme/search/library/update contracts explicitly require win32/6.0.64; several shared fixtures deliberately retain older branches outside that scope.

Review the actual65 UI and its producer/reader pair before opting it in. Missing/foreign renderer may not fall back to a historical route.

Источники: [desktop/mouse-664-windows-retained-room-route.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-664-windows-retained-room-route.cjs), [desktop/mouse-664-windows-retained-footer.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-664-windows-retained-footer.cjs), [desktop/mouse-664-windows-native-theme.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-664-windows-native-theme.cjs), [desktop/mouse-625-search-smoke.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-625-search-smoke.cjs), [desktop/mouse-637-library-actions-smoke.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-637-library-actions-smoke.cjs), [desktop/mouse-637-update-ui-smoke.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-637-update-ui-smoke.cjs).

### paint

Windows64 active tab reader requires actual renderer64, opacity1/title600, exact80/20 root panel/text and downward last8px→last1px fade. Mac65 Source5 CSS and pixel fixture require midpoint50% and actual neighboring/header palette.

This is a concrete semantic incompatibility with a literal version bump. New65 paint checks must derive from actual65 CSS/owned surface, retaining exact identity and pixel tolerances.

Источники: [tools/mouse664-windows-retained-643-polish-acceptance.py](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/tools/mouse664-windows-retained-643-polish-acceptance.py), [desktop/mouse/mac-workspace-polish.css](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse/mac-workspace-polish.css), [desktop/mouse/chrome-glass.css](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse/chrome-glass.css), [desktop/mouse-room-surface.test.cjs](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse-room-surface.test.cjs).

### kernel-process-lifetime

GetProcessTimes receipt and Node/Python producer-reader opt-in use ownerScope win32/6.0.64. Current profiles accept published56/current64; identities include canonical FILETIME string, PID, SID, executable/profile/sentinel and completed lifecycle.

Keep actual kernel instance identities, held-handle input/exit, six-instance uniqueness and same-user/profile binding; add reviewed65 scope and current target without reaccepting older failed receipts.

Источники: [tools/mouse-637-update-window.py](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/tools/mouse-637-update-window.py), [tools/mouse664-windows-profile-upgrade.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/tools/mouse664-windows-profile-upgrade.cjs), [tools/mouse664-windows-update-button.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/tools/mouse664-windows-update-button.cjs), [tools/mouse664-windows-upgrade-evidence.py](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/tools/mouse664-windows-upgrade-evidence.py).

### package-and-retired-runtime

Windows build/common/native readers fix version, EXE name, source inventory and ASAR file hash mappings; lookup boundary normalization differs from canonical inventory key naming.

Keep normalized native ASAR lookup and slash-normalized retired predicate while preserving canonical source/hash keys. Add65 package/owned sources, do not weaken missing/retired-file checks.

Источники: [desktop/mouse664-windows-build.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse664-windows-build.cjs), [tools/mouse664-windows-common.py](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/tools/mouse664-windows-common.py), [tools/mouse664-windows-avatar-evidence.py](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/tools/mouse664-windows-avatar-evidence.py), [tools/test_mouse664_windows_package.py](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/tools/test_mouse664_windows_package.py).

### logical-key-and-modal-receipts

Source32/33 current Notebook/Tools producers and readers retain real key and accept KeyA OR logical a/A with unchanged native/modifier/focus/selection gates. Source35 helper emits enabled:true only after actual IsWindowEnabled filtering.

Carry these corrections to actual65 callers and paired readers; versioned65 copies in a local draft cannot be assumed to include them. A separate agent is auditing that local draft.

Источники: [desktop/mouse-664-windows-notebook-smoke.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-664-windows-notebook-smoke.cjs), [desktop/mouse-664-windows-tools-smoke.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-664-windows-tools-smoke.cjs), [tools/mouse664-windows-notebook-evidence.py](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/tools/mouse664-windows-notebook-evidence.py), [tools/mouse664-windows-controls-evidence.py](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/tools/mouse664-windows-controls-evidence.py), [tools/mouse664-windows-retained.py](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/tools/mouse664-windows-retained.py).

### native-workflow

The exact Windows64 workflow builds one6.0.64 NSIS candidate on windows-2022 and gives the same EXE to windows-latest; Linux contracts/renderer and public readiness are separate jobs. Output source/run/attempt and five artifacts are64-specific.

Coordinate with existing Windows65 work, then use a separately reviewed65 workflow/build/readers and fresh receipts; never relabel64 source/native/fresh/public acceptance.

Источники: [.github/workflows/mouse-windows-ui64.yml](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/.github/workflows/mouse-windows-ui64.yml), [tools/mouse664-windows-native.py](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/tools/mouse664-windows-native.py), [tools/mouse664-windows-verify.py](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/tools/mouse664-windows-verify.py).

### new65-native-semantics

Mac65 adds owner/session continuity, local password save, signed-in account upgrade, HTML fullscreen and native gestures/readers. Its installed evidence enforces Darwin/arm64 and macOS capture/input.

Reuse product semantics and relevant portable contracts, but implement/review actual Windows65 native producers, original Windows sources and independent readers. Mac65 proof is not Windows65 proof; product already contains some cross-platform fullscreen routes.

Источники: [tools/mouse665-owner-evidence.py](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/tools/mouse665-owner-evidence.py), [tools/mouse665-fullscreen-evidence.py](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/tools/mouse665-fullscreen-evidence.py), [tools/mouse665-macos-native.py](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/tools/mouse665-macos-native.py), [.github/workflows/mouse-macos-ui65.yml](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/.github/workflows/mouse-macos-ui65.yml), [desktop/mouse-main.cjs](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse-main.cjs).

## Изменения без общего текстового файла

Отсутствие пересечения не означает, что изменения можно потерять. Полные Windows-only и Mac65-only пути уже есть в закрытом перечне. Ниже перечислены конкретные группы для сохранения при интеграции.

### Windows native implementation and package resources

Keep Windows application/NSIS/profile identities, native addon packaging and exact HEIF dependency/license/resource inclusion while adding65 product modules.

Пути: [desktop/mouse-native/platform-windows.cc](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-native/platform-windows.cc), [desktop/mouse-native/color-sampler-windows.cc](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-native/color-sampler-windows.cc), [desktop/mouse-native/image-decoder-windows.cc](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-native/image-decoder-windows.cc), [desktop/mouse-native/window-material-windows.cc](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-native/window-material-windows.cc), [desktop/mouse-native/native-win/binding.gyp](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-native/native-win/binding.gyp), [desktop/mouse-windows-chrome-material.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-windows-chrome-material.cjs), [desktop/mouse-windows-image-codec.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-windows-image-codec.cjs), [desktop/mouse-heif-worker.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-heif-worker.cjs), [desktop/mouse-heif-decode.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-heif-decode.cjs), [desktop/mouse-heif-color-profile.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-heif-color-profile.cjs), [desktop/package.json](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/package.json), [desktop/package-lock.json](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/package-lock.json).

### Shared production corrections outside textual overlaps

These paths differ only on Windows relative to the common base; do not lose platform enablement, stationary observer writes, Windows labels, native document/capture and current room behavior while taking the Mac65 branch.

Пути: [desktop/mouse/chrome-icons-ui.js](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse/chrome-icons-ui.js), [desktop/mouse/notebook.js](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse/notebook.js), [desktop/mouse/appearance.js](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse/appearance.js), [desktop/mouse/room-surface.js](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse/room-surface.js), [desktop/mouse/browsing.js](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse/browsing.js), [desktop/mouse/start.js](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse/start.js), [desktop/mouse-local-captures.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-local-captures.cjs), [desktop/mouse-documents.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-documents.cjs), [desktop/mouse-document-drop.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-document-drop.cjs), [desktop/mouse-input-language.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-input-language.cjs).

### Retained fixtures adapted to actual64 UI

Retain real native routes, original deadlines, owning page/layout references, exact current menus/palettes/paint and failure observability. Re-evaluate predicates whose product behavior65 changes; carry matched mandatory regressions.

Пути: [desktop/mouse-625-search-smoke.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-625-search-smoke.cjs), [desktop/mouse-628-ui-smoke.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-628-ui-smoke.cjs), [desktop/mouse-630-feedback-smoke.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-630-feedback-smoke.cjs), [desktop/mouse-631-smoke-helpers.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-631-smoke-helpers.cjs), [desktop/mouse-632-controls-smoke.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-632-controls-smoke.cjs), [desktop/mouse-632-media-smoke.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-632-media-smoke.cjs), [desktop/mouse-633-context-smoke.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-633-context-smoke.cjs), [desktop/mouse-634-chrome-reference.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-634-chrome-reference.cjs), [desktop/mouse-634-focused-chrome-smoke.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-634-focused-chrome-smoke.cjs), [desktop/mouse-635-library-smoke.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-635-library-smoke.cjs), [desktop/mouse-637-library-actions-smoke.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-637-library-actions-smoke.cjs), [desktop/mouse-637-update-ui-smoke.cjs](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse-637-update-ui-smoke.cjs).

### Windows65 new product work from the Mac side

These Mac65-changed paths are not changed in Windows35; integration must preserve their actual65 product semantics and pair them with Windows native ownership/input/capture contracts. Absence of a textual conflict is not semantic acceptance.

Пути: [desktop/mouse-html-fullscreen.cjs](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse-html-fullscreen.cjs), [desktop/mouse-password-device-store.cjs](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse-password-device-store.cjs), [desktop/mouse-password-account.cjs](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse-password-account.cjs), [desktop/mouse-password-manager.cjs](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse-password-manager.cjs), [desktop/mouse-password-vault.cjs](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse-password-vault.cjs), [desktop/mouse-account-client.cjs](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse-account-client.cjs), [desktop/mouse-profile-context.cjs](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse-profile-context.cjs), [desktop/mouse-desktop-previews.cjs](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse-desktop-previews.cjs), [desktop/mouse-gesture.cjs](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse-gesture.cjs), [desktop/mouse-gesture-feedback.cjs](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse-gesture-feedback.cjs), [desktop/mouse/desktop-gesture-feedback.js](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse/desktop-gesture-feedback.js).

## Build и доказательства новой версии

Windows64 [dedicated builder](https://github.com/jeep-jim/OSMINOG/blob/43de3ed40471356d8f10238249dc535978d53611/desktop/mouse664-windows-build.cjs) наследует shared runtime64, но сохраняет Windows application/product/profile/NSIS identity, удаляет Mac native binaries и добавляет Windows native и HEIF resources. [Mac65 builder](https://github.com/jeep-jim/OSMINOG/blob/8155100b59d1d48a002143a54ad10d1f9b5d4de8/desktop/mouse665-build.cjs) добавляет65 modules и extraMetadata.version6.0.65 поверх Mac64. Root package.json в обоих деревьях остаётся6.0.59: версия пакета определяется dedicated builder. Windows package/lock содержит libheif-js1.23.7; exact Mac65 target этого Windows-only дополнения не содержит.

Windows64 workflow строит один NSIS на windows-2022; windows-latest получает тот же EXE. Public-readiness, Linux portable/renderer contracts, primary/modern native proofs, canonical source inventories и оба Windows56 upgrade/replacement сценария связаны с source/run/attempt и именами64. Mac65 добавляет account/session/password/fullscreen/gesture доказательства с macOS native backend и Darwin/arm64 identity. Ни набор64 receipts, ни Mac65 receipts не является новым Windows65 доказательством. Все эти границы остаются предметом отдельного65 source/native/fresh/public результата; здесь ни один из них не объявлен PASS.

## Уже существующая локальная работа Windows65

При предыдущем read-only поиске доступных source copies обнаружен `/tmp/mouse65-windows-release`. Это действующий Git worktree, а не созданный данной проверкой каталог. Его владелец/исполнитель не установлен по имени пути. Каталог не изменялся.

Снимок 2026-12-08T03:29:23.556813+00:00:

- Branch `fix/mouse65-windows-release`, HEAD `38068d0bd79b5bfc488f769181c5cd66f3e4b588`, parent `823e0a9e62e6e1d552e5e65d5d5a39228397d006`. HEAD одинаков до/после чтения.
- Common Git directory `/workspace/scratch/14a9143b77c0/OSMINOG/.git`; shallow repository; upstream не задан.
- 130 untracked paths и1 modified tracked path (`desktop/mouse-665-windows-gesture-smoke.cjs`); staged diff пуст.
- Уже есть committed Windows65 owner/account/fullscreen/gesture/input работа. Среди untracked — `.github/workflows/mouse-windows-ui65.yml`, `desktop/mouse665-windows-build.cjs`, dedicated65 retained producer/reader mapping и tests.
- Прочитанный workflow указывает branch `mouse/windows65-session-continuity`, dedicated65 native/build readers и EXE6.0.65; это содержимое локального draft, не подтверждённая активация. Builder наследует Windows64 builder и добавляет65 runtime files.

Локальный `git merge-base` к815 вернул отсутствие результата, но репозиторий shallow=true. Из этого нельзя выводить отсутствие общего предка. Надёжная ancestry-карта выше относится к полной API-истории e5/43de/815, а не к этому draft. Полный read-only status, last8commits, tracked tree diff и исходные прочитанные build/workflow/adapters bytes сохранены в `local-draft-inventory.json`.

Отсутствие Windows65 remote ref в отдельной проверке refs не означает отсутствие работы. Перед новым портом/веткой/публикацией нужно согласовать уже существующий draft с его действующим исполнителем; эта проверка дублирующую реализацию не начинает. Release-agent отдельно сверяет в draft четыре поздних исправления32–35; результат той проверки не подменён предположением в этой карте.

## Проверяемые пределы результата

- Закрытость path inventory, merge-base, точные blobs и19 пересечений проверены.
-242 changed code files закрыты exact-blob literal scan; semantics отдельно разобраны для перечисленных integration boundaries, а не объявлены исчерпывающим аудитом всего продукта.
- READ-only textual merge analysis не запускал build/tests/native и не сохранял merged source.
- Никакие source refs, активные worktrees, workflow/spec/pin, публикация или policy docs не изменялись.
- Actual branch freshness ограничена временем ref readback;65 target может измениться после него. Windows64 и Mac65 PASS/acceptance не перенесены на65.
- Machine-readable полный разбор: `migration-impact.json`; сведения о первичных источниках и112 immutable source links содержатся в нём. Manifest перечисляет точные размеры/SHA256 всех отчётных артефактов.
