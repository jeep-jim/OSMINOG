# Mouse — рабочая сводка

04.12.2026 KRAT. **Mac/Android6.0.59, TV1.0.1 ещё не опубликованы. Дом → комнаты → окна. Флэш — файлы; отдельный Порт — показ Дома, на Android также ТВ/пульт.** Последнее решение заменяет удаление Порта. [Задача/решения/точные доказательства](docs/desktop/2026-12-04-mouse59-tv-controls.md). Windows/Linux/iOS вне выпуска.

## Обязательное в текущей сборке59

- **Порт:** перенести Home Share из Флэша; большое отдельное окно/полный экран. После подключения только просмотр, свой/чужой Дом, режим и завершение. Список недавних собеседников и повторное соединение без пересылки приглашения. Android: «Телевизор» или «Показать Дом». Старые USB/ADB/companion/desktop-TV discovery не возвращать.
- **Соединение:** Mouse ID → запрос → согласие и сверка одинакового кода обоими. Длинное приглашение резервное. Два явных отказа разных адресатов подряд включают code-only24ч, серверный учёт общий для аккаунта/устройств/Флэша/Порта. Timeout/offline не отказ; согласие сбрасывает цепочку, но не действующий24ч запрет.
- **Скорость:** ускорить подготовку/RTC/IO/показ, не копить старые кадры; bounded память, SHA/fsync/resume/согласие сохранить. Измерять, не обещать неизмеренную WAN/физическую скорость.
- **Флэш:** после получения «Открыть папку»; подтверждённые файлы в общей Downloads Mac/Android, открыть файл/папку и история после рестарта. Восстановление истории не повторяет payload.
- **Mac:** кнопки macOS/разные expand/restore; панели температуры/текста/языка без подложки/resize, закрытие снаружи. Инструменты прозрачны до hover; grid tabs gap1px, верх0, низ1px. MingCute как Android, Flash=USB.
- **Дом:** комнаты/окна/«История окон»; custom names/IDs сохранить. Цвет drawer точно стыкуется с верхним рядом footer. «Стекло» в Общих/независимые верх-низ, все верхние вкладки полупрозрачны, текст/значки непрозрачны. Native материал/fallback reduce transparency; локальные prefs, старый sync wire.
- **ТВ:** курсор/тачпад/аэромышь/пульт, отправка URL/возврат в Дом. ТВ играет само при PIN-lock телефона, не MediaProjection. HID — штатное сопряжение совместимых устройств, cookies/пароли не передавать.

## Состояние

Ветка `mouse/home-avatar-collection`, входящая105efc5 сохранена, main/site прежние. [Коллекция/проверки](docs/desktop/2026-12-04-mouse-avatar-collection.md):30 персонажей,28 общих; Лев/Тая за второй ключ одного Mouse ID. Выбор/пропуск/смена, своё фото; маскот исключён, «Сыр» не вводится.

Сервис6f20/47278585518 SUCCESS142/142, public avatarPresets=1. Sourcebb25: Mac47291618585 avatar/restart/Glass/Port fullscreen PASS, Flash pointer ниже workArea FAIL. Следующий source ограничивает constructor frame экраном; late resize причина неизвестна. Android47291618622 native42/43: avatar/private/popup PASS, после Flash не найден home_menu; причина неизвестна, добавляется диагностика. TV47291618698 SUCCESS8/8; cross47291618640 SUCCESS: secure PIN-lock/TV video/unlock/pause/play. Publisher reviewcdd0bd2e, pins неактивны. История отказов, включая непринятый088cbb13 observer, сохранена в задаче. Новый общий CI обязателен.

До публикации: installed Mac/phone/TV,58→59/TV1→2, secure phone lock/TV playback, профили/signers/immutable hashes/public bytes. **Mac → TV → те же sealed Android bytes.** AVD не физическая приёмка: `physicalPhoneVerified=false`, `physicalTVVerified=false`, `fullAcceptance=false`.

## Постоянные правила

Код `jeep-jim/OSMINOG`, выпуск `jeep-jim/OSMINOG-Releases`, `mouse.black`. Бренд Mouse; сохранять AppID/packages/signers/partitions/cookies/окна/комнаты/профили/update paths и прежние пакеты. Технические Mac `Trader OS`/Windows `Mouse Browser` не менять. [Инструкции](desktop/AGENTS.md).

АвтоЦену/её доступы/runtime/файлы не трогать; только `osminog`/`/opt/osminog`, admin-исключения закрыты. Agent/Local MCP/терминал/модели, Tile Search/Wallet/Web3 удалены; сайты ИИ остаются. Маскот/очки/Dock отдельно не менять; Android launcher58 glass-look, не true blur.

Flash: encrypted signaling/STUN/directRTC без TURN/file relay;100000000000B, grants/integrity/resume, desktop receive требует hard links. Не все NAT/firewall доступны. Mouse ID необязателен; ID1 не регистрировать, пароль аккаунта не хранить, vault локален. Mac ad-hoc без DeveloperID/notarization/TouchID; sandbox/защиту ОС не отключать.

До12 окон плюс AI, пять комнат; billing/18 комнат не реализованы. Capture opt-in, private/lock guards. Sync≤2MiB: layout/комнаты/URL/закладки/вид; без файлов/captures/history/downloads/cookies/паролей/auth callbacks. Account profiles раздельны, logout чистый гость, живые формы сохранить.

## Опоры/отложенное

[Mac/Android58](docs/desktop/2026-12-03-mouse-port-android-mac-recovery.md) опубликованы: sourcef2a89f32, [public bytes/upgrade](docs/desktop/evidence/mouse658-android-macos-public-downloads.json). Mac47091607180/2 SUCCESS; Android47098759547/1 SUCCESS, те же prep2 bytes. Physical не принят. Windows56/Linux42 сохранены.
[TV1](docs/desktop/2026-12-03-mouse-tv.md) black.mouse.tv1.0.0 опубликован; его bytes/feed сохранить до принятого1.0.1. [VIDAA удалена](docs/desktop/2026-12-03-mouse-tv-vidaa.md), b432c305/run47133843796; старые URL404, сайт/Store/CSP не возвращать. APK только Android/Google TV. DLNA — прямой media URL, не сайт.

[Подсказки поиска](docs/desktop/2026-12-03-mouse-android-search-suggestions.md) следующими; новые макеты отложены. [Старое автоокно Mac](docs/desktop/2026-12-03-mouse-port-phone-initiated-connection.md) не возвращать. Прочая история в desktop/AGENTS.md/Git; [iOS отдельно](docs/desktop/2026-12-01-mouse-port-ios-architecture.md), [сайт](docs/website/2026-11-22-mouse-black-launch.md).
