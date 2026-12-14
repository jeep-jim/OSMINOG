# Mac93 — восстановление управления ChatGPT из 87

**Mac6.0.93 опубликован как prerelease. Source `fbc709cce0b5cdb36bde690216b129381e90d3ed`, [run49268539429/1](https://github.com/jeep-jim/OSMINOG/actions/runs/49268539429), завершён SUCCESS всех3 jobs. Publisher `99d4ef4ec50646962a35dd089d53adace3eb8f08`, [run49273388883/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/49273388883), завершён SUCCESS всех5 jobs. Полные source-архивы, независимая свежая Mac-установка, release/feed и публичные загрузки проверены.**

Итоговая запись подготовлена поверх документационного `main` `62d5c9ec6f8bf8c7b4736917496a817b84fef69f`; история опубликованного Mac92 и остальные платформы сохранены. [Точные доказательства и границы приёмки](evidence/mouse693-macos-publication.json).

## Поручение

Владелец потребовал вернуть рабочее управление Mouse через ChatGPT, использовавшееся в 6.0.87: из 13-го окна читать разрешённые окна и выполнять порученные действия. Независимые контроллеры других ИИ, API/Web/draft-пути и экспериментальная оркестрация отменены. Обычные сайты других ИИ остаются доступными окнами. Локальная голосовая грамматика не входит в изменение.

Исторический source87: `e8a42bdb0d55753b353fbe7a0da48e41adc98f5a`. Восстановление реализовано в `622fb82908d426300bcfdd817d6d0b99083751fa`, затем исправлены только готовность установленной проверки и изолированная Alice-страница. Первоначальная база переноса номера93 — `a3f19d60aba187c3d68afbfffe6e9e991131d88b`; ветка `mouse/chatgpt93-restore`. [Подробности восстановления и прежние неуспешные проверки](https://github.com/jeep-jim/OSMINOG/blob/fbc709cce0b5cdb36bde690216b129381e90d3ed/docs/desktop/2026-12-14-mouse92-chatgpt-restore.md).

## Почему новый номер

Параллельный чат опубликовал Mac92 со старой конфигурацией контроллеров: source `b4baa1637c06eee0fc47db5c9b9577e27e0de3cd`, source run `49256997237/1`, publisher `ae4ee86f80585cfcaa4fbb35cec4c36c99325b09`, [publisher run49262097815](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/49262097815). Публичный tag `quadro-macos-v6.0.92-arm64` появился 14.12.2026 в 17:26:46 KRAT. Тогда канал обновления был переведён на92. Этот пакет не содержит восстановления ChatGPT-only из наших последующих коммитов.

Опубликованные bytes92 сохраняются. Восстановление выпущено отдельным93 с проверкой настоящего92→93, включая сохранность авторизованного профиля и локального vault. Mac92 DMG:186358914B, SHA256 `0456360cf6a599076bb7a9fc5c7e77b6ba49cc94deb9c72d5819a02527475a8a`. Дополнительные проверки91/90 сохраняются. Windows90, Android68, Linux42, TV1.0.1 вне этого выпуска.

## Поведение и сохранность

- Единственный контроллер — родной маршрут ChatGPT/MCP из настоящего13-го окна с сформированным адресом беседы. Сохранены выбор области, шестизначный код, явное согласие на управление, срок сеанса и Stop.
- Старые API/Web/draft/provider события не создают отдельные контроллеры, даже при оставшихся настройках старого профиля. Формы альтернативных контроллеров удалены из интерфейса.
- Сохранены точная привязка к беседе, отказ чужому binding, private/lock guards, проверки текущего документа и отзыв разрешений. Установленный сценарий после pairing получает control handle, нажимает собственную кнопку ровно один раз и проверяет отказ чужому binding, повторному handle и действию после Stop. Для новой беседы обычное подтверждение владельца требуется по прежнему контракту.
- Control, гостевой просмотр, профили, cookies/partitions, пароли, комнаты, снимки и локальный голос сохраняются. Технические App IDs, имена профилей и адреса каналов не меняются.
- Версионные списки обновляются явно: новая версия должна включить тот же UI и те же проверки доступа, а установленная проверка93 должна исполнять новую ChatGPT-ветку.

## Проверки и статус

Локальные результаты восстановления до переноса номера: access45/45, отменённые web-маршруты9/9, UI50/50, интеграционная группа85/85, account/update77/77, Python135/135. Дополнительная полная группа access дала230/231: неизменённый reader87 continuation один раз вернул отказ; точная причина не зафиксирована. Изолированный повтор этого теста прошёл1/1 без изменения кода или тайм-аутов. Этот результат не обозначается как полный PASS231.

Run49262469383/1 для sourcea3 прошёл native ChatGPT pairing/session/Stop, Control, снимок/зашифрованный relay,90/91 replacement/update и signed-in/vault. Весь запуск49262469383/1 завершился SUCCESS, все3 jobs успешны. Его пакет92 не публикуется поверх уже выпущенного другого92; версия93 получает отдельную полную проверку.

Подготовка93: генератор проверил50 вспомогательных файлов; Python acceptance/evidence157/157 PASS, account/update/system78/78 PASS, Control/relay12/12 PASS. Повтор после изменения привязки исходников: acceptance4/4 и точный relay snapshot PASS. Шаблоны66 и сохранённые inputs92 не меняются.

Все source gates93 завершены успешно; точные source-архивы и пакеты приняты. Отдельный publisher повторил установленную проверку на свежем Mac, затем выпустил те же bytes; release/feed и полная публичная загрузка подтверждены, см. итог ниже.

Проверки используют изолированные страницы и учётные записи CI. Живые VK/Telegram/Figma, физический микрофон и ChatGPT Voice не заявляются проверенными. Сообщения реальным адресатам в рамках сборки не отправлялись.

## Первый source93 и исправление native version gate

[Run49266599114/1](https://github.com/jeep-jim/OSMINOG/actions/runs/49266599114), source `39a07603a6f297c3c313aacd67321aadf80d25a0`: public-readiness и identity-contracts SUCCESS; Mac пакет собран, но весь run FAILURE. Установленный native ChatGPT-сценарий прошёл pairing, получение control handle, отказ чужому binding, один click и отказ после Stop. Реальный runtime marker `MOUSE_693_CHATGPT_ONLY_OK` получен в17:42:39 KRAT.

Следующая проверка wheel остановилась с `Scroll probe requires a focused installed CI owner`. В `desktop/mouse-native/desktop-wheel-napi.h` списки `phaseOnly` и `modernPhaseWheel` заканчивались92; для версии93 второй предикат неизбежно false. Добавлена только93 в оба точных списка. Независимый просмотр остальных runtime version gates не нашёл других недостающих допусков93. Требования CI/disposable profile/точного флага/foreground/keyWindow и реальные события AppKit сохраняются. Первое изменение также сохраняет для93 прежнюю обработку физических scroll phases. Полный native wheel-сценарий затем прошёл в принятом source fbc/run49268539429/1; прежний failed run не используется как publication anchor. Из-за ранней остановки verification/editor архивы не созданы; это не успешный publication anchor.

Проверка исправления: весь `mouse-665-native-input.test.cjs`22/22 PASS без пропусков, включая новый отказ неподдержанной94 и сохранённые owner/focus условия. Этот набор добавлен перед упаковкой93 в source workflow.

## Принятый source93

Source [`fbc709cce0b5cdb36bde690216b129381e90d3ed`](https://github.com/jeep-jim/OSMINOG/commit/fbc709cce0b5cdb36bde690216b129381e90d3ed), прямой parent `39a07603a6f297c3c313aacd67321aadf80d25a0`, ветка `mouse/chatgpt93-restore`. [Run49268539429/1](https://github.com/jeep-jim/OSMINOG/actions/runs/49268539429) завершён SUCCESS14.12.2026 в18:06:12 KRAT (11:06:12 UTC); workflow `.github/workflows/mouse-macos-ui93.yml`.

| Job | Проверенный статус |
|---|---|
| [identity-contracts151580487355](https://github.com/jeep-jim/OSMINOG/actions/runs/49268539429/job/151580487355) | completed / success |
| [public-readiness151580487848](https://github.com/jeep-jim/OSMINOG/actions/runs/49268539429/job/151580487848) | completed / success |
| [mac-candidate151581063437](https://github.com/jeep-jim/OSMINOG/actions/runs/49268539429/job/151581063437) | completed / success |

Независимая приёмка проверила полные bytes четырёх архивов, размеры/SHA256 и привязку к этому source/run/attempt. Повторно приняты raw installed Home pairing/control/Stop, Control, room capture/relay, обычные92/91/90→93, Update-button, signed-in92→93 и локальный vault. В `room-swipe.json` имеются успешные markers ChatGPT-only, permissions/session, private/grid/gesture; `physicalUserDeviceVerified:false`. Это результат собственного установленного CI Mac.

| Source-архив | Artifact ID | Байты | SHA256 |
|---|---:|---:|---|
| `mouse93-macos-arm64-candidate-1` | 16741369466 | 372760304 | `5acbd5bf1f5668c842ac366068af7143f73d66e1a5d2aae57ab22fc87b563dea` |
| `mouse93-macos-arm64-verification-1` | 16743300585 | 3014894 | `c3ad1c0b7cd172707aa7d79b37a5fdf350ff8163d9a6954b269d12b65c80007f` |
| `mouse93-editor-1` | 16742367816 | 198919 | `20f73d6740e07162239e89214ca47915f33a347db2353005314353335d03e4f8` |
| `mouse93-public-readiness-1` | 16740994408 | 685 | `b543b2cc14f062b8723b174a89804097b6ed08a6908197a93e9d2091ada8db61` |

Установленный снимок93:12 native reads за149мс при бюджете2500мс; одно status/layout-обновление во время capture; все12 guards положительны. Полный PNG720×448/606608B и preview425×265/226651B переданы через actual installed transport и frozen Worker contract. Отдельно подтверждены вставка, одна отправка и отказ повтору. Это изолированная fixture, без вызова из живого пользовательского чата.

### Точные опубликованные пакеты

Опубликованные DMG, ZIP и `mouse-build.json` совпадают с принятым source candidate по размеру и SHA256. Исходный `SHA256SUMS` опубликован как `source-SHA256SUMS.txt`; отдельный публичный `SHA256SUMS.txt` охватывает release. Native/proof-архивы и пакет связаны независимой reader-проверкой.

| Файл | Байты | SHA256 |
|---|---:|---|
| `Mouse-Browser-6.0.93-mac-arm64.dmg` | 186352522 | `ac289f61d4de134cde7e0b30264418fd88efe69411ac402b0782b0bc365061b7` |
| `Mouse-Browser-6.0.93-mac-arm64.zip` | 186404667 | `fa837250a752467967a21e2e53e23178f3bbf19b9879e6c2c980fb363678b46f` |
| `SHA256SUMS` | 202 | `ac123bad6011f95b9b8c3d5df55ce038dd643250da6ad31b821a3f23b22a6ce9` |
| `mouse-build.json` | 2335 | `02f7b42c5fc81e3212e23bbbb4876f5a7fd6de316c396443cd30bdb63dfdb2d4` |

## Publisher93 — SUCCESS, публикация проверена

Ветка `mouse/publish93-macos-chatgpt`, commit [`99d4ef4ec50646962a35dd089d53adace3eb8f08`](https://github.com/jeep-jim/OSMINOG-Releases/commit/99d4ef4ec50646962a35dd089d53adace3eb8f08), [run49273388883/1](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/49273388883). Весь запуск завершён `completed/success`14.12.2026 в18:37:38 KRAT (11:37:38 UTC). Использованы принятые source bytes93; ранний failed39 и пакет другого92 не подменяют этот источник. [Итоговая независимая приёмка](evidence/mouse693-macos-publication.json) содержит точные execution bindings, архивы, receipts и ограничения.

| Проверка | Подтверждённый результат |
|---|---|
| Whole publisher run | SUCCESS всех5 jobs, run49273388883/1 |
| Независимая свежая Mac-установка | PASS; raw account/updater/Control/capture и92/91/90→93 проверены повторно, receipts отличаются от source |
| Release/tag, asset IDs и hashes | PASS; release481540216, `draft:false`, `prerelease:true`, tag указывает на99d4ef4 |
| Feed и сохранность остальных каналов | PASS; commit `f106e9da34fee55eca1cb253af22cb35dabae0bb`, изменён только Mac feed; все5 защищённых feeds/registry сохранены |
| Публичный сайт и установщики | PASS; root/RU/EN, каталог/script/feeds, анонимные полные GET, HEAD и Range Mac93 и сохранённого Windows90 |

| Publisher job | Итог API |
|---|---|
| [preflight151597180420](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/49273388883/job/151597180420) | completed / success |
| [prepare151597329130](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/49273388883/job/151597329130) | completed / success |
| [fresh-macos151597921126](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/49273388883/job/151597921126) | completed / success |
| [publish151606847617](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/49273388883/job/151606847617) | completed / success |
| [website151608781883](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/49273388883/job/151608781883) | completed / success |

Fresh native artifact `16744063739` (`mouse93-publisher-macos-1`):3283777B, SHA256 `7e1305e169963c2e8867f47ba2d353d9dd31b6b299c35bfcf8c7663365bea7ba`. Независимый reader повторно принял установленные account/vault, обычный updater, Control,91/90 upgrade и room capture/relay с новыми execution-bound receipts. Publication artifact `16743609723`:679728B, SHA256 `16e64c2a3fd06ee05dfef9be79c9fb128d745fb8833c4a7f878e621e6f9a2d22`; receipt SHA256 `016e767795cbe648e94e2416c23539f7c49ae35b223c2c268d1770345c0ee78f`.

### Release и канал обновления

[Release481540216](https://github.com/jeep-jim/OSMINOG-Releases/releases/tag/quadro-macos-v6.0.93-arm64) опубликован14.12.2026 в18:32:58 KRAT (11:32:58 UTC). Tag `quadro-macos-v6.0.93-arm64` и target указывают на publisher99d4ef4. [DMG asset879356564](https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.93-arm64/Mouse-Browser-6.0.93-mac-arm64.dmg):186352522B, SHA256 `ac289f61d4de134cde7e0b30264418fd88efe69411ac402b0782b0bc365061b7`. [ZIP asset879356110](https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.93-arm64/Mouse-Browser-6.0.93-mac-arm64.zip) совпадает с source pin выше. Все публичные release assets полностью загружены и сверены в publisher CI; метаданные независимо сопоставлены с receipt.

В `OSMINOG-Releases` [Mac feed](https://github.com/jeep-jim/OSMINOG-Releases/blob/f106e9da34fee55eca1cb253af22cb35dabae0bb/channels/mouse/macos-arm64.json) записан commit `f106e9da34fee55eca1cb253af22cb35dabae0bb`, parent `f0112e0465c85d6f9dd08ae73502e18a81e5fd3f`, tree `6562848af6d74a41780affa38464d42ba34d67e0`, blob `112b81e23b32f4ad1efa42b172e4574dcf7802cc`. Он содержит версию6.0.93 и точные размер/SHA256/URL DMG. Изменён только этот feed; пять защищённых feeds/registry и61 прежний release сохранены, включая уже опубликованный92.

### Публичный сайт и полные загрузки

Website artifact `16745732327` (`mouse93-website-1`):54694B, SHA256 `25cdc9610f037597773bab15ace08195c074613f65b45f4c66f6ed959f9ffb1c`. Независимая проверка приняла raw страницы [root](https://mouse.black/), [RU](https://mouse.black/ru/) и [EN](https://mouse.black/en/), видимые ссылки скачивания, каталог, download script и публичные feeds. Каталог/script/feeds до и после полных загрузок совпали. Website result SHA256 `0e4057d3877887274f348ffbe85e951661279e6c5c610c453085b707b9150463` связан с publication receipt выше.

Анонимный полный GET [Mac93 DMG на сайте](https://mouse.black/downloads/Mouse-Browser-6.0.93-mac-arm64.dmg) вернул186352522B с SHA256 `ac289f61d4de134cde7e0b30264418fd88efe69411ac402b0782b0bc365061b7` за9.647с. Сохранённый Windows90 EXE:168417900B, SHA256 `3cd4d36e31e8eb30216460fca3d3603489251e8acf683ccdd9cbbccc29aca0ed`,9.738с. Для обоих подтверждены HEAD, Range, тот же origin и отсутствие redirect. Полные загрузки выполнены website CI job151608781883; независимый аудит прочитал его raw-доказательства. Повторное прямое чтение каталога и script в18:38:42/47 KRAT подтвердило93 и тот же digest.

Опубликованный92 сохраняется: его [выпуск и аудит](2026-12-14-mouse92-home-header.md), Sites v5, шапка/PNG и прежние Control91 не переписываются этим документом. [Параллельный аудит сайта17:36](../website/2026-11-22-mouse-black-launch.md) остаётся в истории. Windows90, Android68, Linux42 и TV1.0.1 сохранены; новых выпусков этих платформ в поручении93 нет.

## Открытая физическая приёмка

Публичный Mac93 и канал готовы, но физический компьютер, микрофон/ChatGPT Voice, личный VK, живые Figma и переписка с клиентом не приняты этими CI receipts. `physicalUserDeviceVerified`, `physicalVoiceVerified` и `fullAcceptance` остаются false. Следующий шаг — обычное подтверждённое подключение владельца к восстановленному ChatGPT/MCP и проверка его реальных сценариев. Автоматическая выдача новой сессии или отправка реальному адресату в сборочную задачу не включались.
