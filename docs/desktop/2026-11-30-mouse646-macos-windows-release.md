# Mouse 6.0.46 — macOS arm64 и Windows x64

**Опубликовано и проверено.** 30.11.2026 (UTC+7); времена ниже — UTC. [Mac Apple Silicon](https://mouse.black/downloads/Mouse-Browser-6.0.46-mac-arm64.dmg) и [Windows x64](https://mouse.black/downloads/Mouse-Browser-6.0.46-Windows-x64.exe). Linux остаётся6.0.42.

[Задание и история](2026-11-29-mouse646-account-flash-polish.md), [сводный native/source receipt](evidence/mouse646-public-release.json), [assets/feeds](evidence/mouse646-published-assets.json), [public downloads](evidence/mouse646-public-downloads.json), [сохранность45](evidence/mouse645-predecessor-preservation-after-mouse46.json).

## Изменения для пользователя

- Аккаунт: «Скопировать»/«Скачать .txt», отдельный ACK восстановления; pending recovery и безопасные черновики после hide/reopen, глазики паролей. Аватар над именем; редактор имени/фото в Mouse ID, слева summary.
- Настройки закрываются внешним нажатием; backdrop охватывает tabs/tray и native pages, внешний native press поглощается. Flash и библиотека не затемняют рабочее пространство.
- Flash сохраняет файл/форму/сессию при hide; файлы и папки выбираются отдельно. Default Downloads, зелёный прогресс/успех и полка; «Закрыть сессию» отдельно. Удаление истории сохраняет файлы; проверенный контакт не отменяет новое согласие.

## Источники и проверка содержимого

Product base и опубликованный Windows: `3b6971d74985c83369549c075ff7d1d8f0c7d432`, [PR232](https://github.com/jeep-jim/OSMINOG/pull/232), merge `e8f14d233b665b8449fc4e1ad7843f2340a9e550`. Source Mac46265460599 —16/16; Windows46265460878 —13/13+13/13; Flash46265455768 —6 jobs/RTC9+9 PASS.

Mac H: `ac28a51ccf8504d7788fe69679924fdd7ecd6869`, [PR233](https://github.com/jeep-jim/OSMINOG/pull/233), merge `42dabec6a2e70e394d478179a09b90f49f261751`. [Source46285912007](https://github.com/jeep-jim/OSMINOG/actions/runs/46285912007), attempt1/job141418379407: Mac15 arm64 и независимые16/16 групп PASS. [Flash H46285902606](https://github.com/jeep-jim/OSMINOG/actions/runs/46285902606):6 jobs и RTC9/9 обеих платформ PASS. Дополнительные Windows H primary/modern также SUCCESS; опубликованный Windows3b не заменён.

H меняет только2 CI smoke modules,2 regression files и branch trigger Flash. Divider ждёт прежний trusted pointerup в прежнем deadline; account ждёт реальный эффект редактирования в12s, без resend/DOM.value. Источник прежних отказов этим не установлен.

ZIP3b↔H PASS:659 entries,320 неизменных обычных файлов,321 каталог/14 symlinks; ASAR797 entries меняет только2 CI-модуля. Все3 `.node` точны. В executable меняются только64 байта производных SHA256; код, load commands и entitlements точны. Fresh publisher отдельно проверил полные inventories baseline DMG↔ZIP и установленного H DMG↔ZIP. [Protocol PR118](https://github.com/jeep-jim/OSMINOG-Releases/pull/118), merge `1212e36e9a4089048bff4a4c9d25c8afdc490e99`, связывает Mac H с base3b и фиксирует Windows3b; общего sourceSHA у пакетов нет.

## Пакеты и фактическая публикация

| Пакет | Байт | SHA256 |
| --- | ---: | --- |
| Mac H DMG |132906840|`3891072a05cebe2e571f669150dfb0911b039942ec80e8465372e562a56c89cb`|
| Mac H app ZIP |132951504|`199395bc69b7c826fdb548e6cb3a0ca0f9d46e888135dbf21886bc87a4dea0de`|
| Windows3b EXE |114883735|`28cd623f6d848f906940da88081ec26ced1d67a25520fb83fcc50158a42e4808`|

[Windows publisher46270981247](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46270981247), attempt1/job141372193802 — SUCCESS; feed `d45037bdf03b1ea4b8f279ac5582dbacd3464e5d` неизменен.

[Mac publisher46291156730](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46291156730), attempt1/job141435655086 — SUCCESS на [PR119](https://github.com/jeep-jim/OSMINOG-Releases/pull/119)/`5cf50384718efd3bf78131c84c02dd51a1fd097f`. Native/upgrade29.11,17:56:42–18:16:34; publish завершён18:24:40, channel18:25:44, job18:26:02. [Release462565158](https://github.com/jeep-jim/OSMINOG-Releases/releases/tag/quadro-macos-v6.0.46-arm64) опубликован18:24:39; feed `1fbc5e1d63e8f51f54e1f4355e9126c452713136`.

Fresh archive15323284356:121622371B, SHA256 `24ed7aa81ae64b9fa9836993ad8d92247dd97ddcf8c9d10ea6f15945477b8693`, CRC1149 entries PASS. Независимый replay: **16/16 readers,47 native markers PASS**; окружение связано с полным job log: macOS26.7.2/25G332, image `macos-26-arm64/20261123.0526.1`. Полные source trees, product payload, оба DMG inventory и3 Windows stream/seal receipts подтверждены отдельно.

Публичный gate завершён29.11 в18:30:19.920878UTC: полный DMG/EXE size/SHA256, HEAD/GET200, Range206/prefix,0 redirects. `/`, `/ru/`, `/en/`, catalog/JS совпадают; metadata стабильны при скачивании. Оба feed проверены по Git blob bytes; все4 Windows assets/feed прежние. Контроль45 сохранил9 asset metadata; полный повторный GET старых пакетов этим аудитом не выполнялся. Шесть raw public receipts сверены с release/feed; реальные updaters629/645 анонимно скачали46, текущий updater подтвердил current. Read-only Mouse ID/Flash HTTPS/STUN PASS перед publish/channel,0 созданных accounts/rooms/files.

## Шесть сохранённых отказов

| Run / attempt / job | Artifact | Зафиксированный отказ |
| --- | --- | --- |
|46270981212 /1/141372234567|15314228731|Mac15 Nora stage0 timeout.|
|46270981212 /2/141376374159|15314877798|Account PASS;20 median141.040833>73.057125ms.|
|46270981212 /3/141382298122|15315683490|Mac15 Nora stage0 timeout.|
|46270981212 /4/141394823567|15318000897|Account PASS;20 median105.110834>90.271292ms. Инициатор неизвестен.|
|46279321764 /1/141398306725|15318407407|Mac26: trusted pointerup не наблюдён; account/performance PASS.|
|46279321764 /2/141406571533|15319026839|Mac26: timeout имени на stage1; stage0 PASS.|

SHA/логи — в задании; все6FAIL сохранены. Nora diagnostic46277203658, trial b: pending shell capturePage при1500ms deadline; причина задержки неизвестна, trial a неPASS. Причина Mac15 performance failures также не установлена. H не меняет этот продуктовый код и не заявляет исправления Mac15.

Mac ad-hoc без notarization/TouchID entitlement; Windows unsigned. CI не доказывает физические ноутбуки владельца, WAN/TB или произвольный NAT. Flash directRTC без TURN/relay, receive требует hard links. ID1 не регистрировался; billing/18 столов не добавлены. Profiles/AppID/feed paths сохранены; АвтоЦена не затрагивалась. [История сайта](../website/2026-11-22-mouse-black-launch.md) сохранена.
