# Mouse — рабочая сводка

03.12.2026 KRAT. **Последнее решение владельца: удалить подключение и управление телефоном с ПК. Порт59 — только ТВ, пульт и отправка ссылки; видео должно продолжаться с выключенным экраном телефона.** Старые Wi-Fi/USB/ADB/scrcpy, Accessibility/MediaProjection, телефон в комнате и автоокно Mac отменены. [Активная задача59 и доказательства](docs/desktop/2026-12-03-mouse59-tv-only-port.md). Windows/Linux/iOS вне scope.

## Постоянные решения

- Код `jeep-jim/OSMINOG`, выпуски `jeep-jim/OSMINOG-Releases`, сайт `mouse.black`. Бренд **Mouse** во всех языках; функциональное «Дом» сохраняется.
- Сохранять AppID/package/signer, partitions, cookies, окна, столы, профили, update paths и прежние пакеты. Mac — `Trader OS`, Windows — `Mouse Browser`. [Правила](desktop/AGENTS.md).
- Android launcher58: уменьшенный знак, glass-look градиент/блик, не true blur. Остальные маскот/очки/Dock без просьбы не менять.
- Tile Search, Agent Mouse/Local MCP/терминал/модельные подключения, Wallet/Web3 удалены; сайты ИИ-панели остаются.
- АвтоЦену, её доступы/runtime/файлы не трогать. Инфраструктура только `osminog`/`/opt/osminog`; admin-исключения закрыты.

## Текущая реализация59 — ещё не опубликована

Ветка `mouse/port59-tv-only`: Android/Mac6.0.59, native Mouse TV1.0.1. Опора опубликованный58 `f2a89f32`, TV1 `7b6d5cb4`. Реализованы удаление old phone Port, TV discovery/QR/local approval, encrypted pair/commands, собственный D-pad, явный URL handoff, независимое TV-воспроизведение и сохранность профилей. Home/Back управляют Mouse TV, не всей ОС. Cookies/пароли телефона не передаются.

Source5 **`cc2efb02238df2defbcd6026e08217778c69f17d`**, CI в работе: Android47138006097, Mac47138006085, TV47138006087, cross47138006110. Source4: Android47133875075 FULL SUCCESS; TV47133875186 —6/8 PASS, MP4/disconnect/reconnect/revoke прошли; Mac47133875278 — native welcome PASS, raw-ASAR fixture FAIL; cross47133875194 — scoped-storage fixture EACCES до пары/видео. Source5 исправляет наблюдаемые harness-ошибки, gates сохранены. Source1–4 история в задаче; Android3 native CANCELLED, не PASS.

До публикации: принятые installed phone/TV/Mac gates, actual58→59 и TV1→1.0.1 без потери данных, два установленных приложения с phone-screen-off, неизменные signers, immutable hashes и полные public bytes. **Mac первым, затем те же проверенные Android bytes и TV.** Fixture/AVD не физическая приёмка; `physicalPhoneVerified=false`, `physicalTVVerified=false`, `fullAcceptance=false`.

## TV-платформы

[Android TV1](docs/desktop/2026-12-03-mouse-tv.md) опубликован: `black.mouse.tv`1.0.0, Android8+, source7b6d5cb4, native/signed5/5, release/feed/site PASS; publisher upload FAIL сохранён, reconciliation SUCCESS. До принятого1.0.1 его bytes/feed сохраняются.

[VIDAA удалена по решению владельца](docs/desktop/2026-12-03-mouse-tv-vidaa.md): sourceb432c305/run47133843796 PASS, старые URL404. На сайте только прямая Android TV/Google TV APK-загрузка; Store/CSP отменены. Не возвращать selector/checker. APK не предназначен для Hisense VIDAAU7. Отдельный DLNA sender59 передаёт поддерживаемый **прямой media URL** обнаруженному AVTransport renderer; произвольная web-страница/универсальный пульт и физическая совместимость Hisense не подтверждены.

## Опубликованный58 — неизменная история

Source `f2a89f32f223e5033ab30336d608344054eedc31`. Android47080969317/1 и Mac47080969328/1 SUCCESS. Prep1 47084758395/1 FAIL на финальном metadata GET; Prep2 47087705691/1 SUCCESS, ZIP/407 members/raw57→58 проверены. Android production upgrade — signed install-r на API35 AVD, не in-app.

Mac47091607180/1 FAIL на readiness исходного52; attempt2 **5/5 SUCCESS**, release467645633/feed2e27e565/сайт PASS. Android47098759547/1 **3/3 SUCCESS**, release467663479/feed9feefe78/сайт PASS после Mac, те же signed bytes. [Полные public proof](docs/desktop/evidence/mouse658-android-macos-public-downloads.json), [история58](docs/desktop/2026-12-03-mouse-port-android-mac-recovery.md). Не объявлять его физический Порт принятым: владелец сообщил отказ и отменил функцию.

## Флэш и отложенные задачи

Flash сохраняется: grants, encrypted signaling, STUN/directRTC без TURN/file relay, streaming/resume, лимит100000000000B; приём требует hard links. Некоторые NAT/firewall не соединятся. В58 bounded polling/codec/stage timings при прежних wire/window4/fsync/hash/resume. Ускорение пользовательского3МБ файла не измерено; WAN-гарантии нет. Private/account guards сохраняются.

[Подсказки поиска](docs/desktop/2026-12-03-mouse-android-search-suggestions.md) обязательны после Порта;58/59 их не добавляют. Новые макеты отложены. [Автоокно Mac](docs/desktop/2026-12-03-mouse-port-phone-initiated-connection.md) **отменено**. [Первоначальное TV-ТЗ](docs/desktop/2026-12-03-mouse-port-tv-remote.md) продолжено задачей59.

## Общие опоры и история

До12 окон плюс AI-окно, пять столов. Capture opt-in/default off, пауза private/lock. Billing/18 столов не реализованы; цены не менять. Mouse ID необязателен, ID1 автоматически не регистрировать; пароль Mouse ID не хранить, vault сайтов локальный. Mac ad-hoc без DeveloperID/notarization/TouchID entitlement; защиту ОС/sandbox не отключать.

Sync ≤2MiB: сетки/столы/обычные URL/закладки/тема/настройки; без файлов/captures/history/downloads/cookies/паролей/auth callbacks. Credentials до окна, отдельные account profiles; logout — чистый гость. Живые формы сохранять, remote state применять явно/при перезапуске.

[Android57](docs/desktop/2026-12-03-mouse657-android-layout.md) опубликован; source/native/signed55→57/public PASS, исходные FAIL сохранены. Windows56/Linux42 и прежняя история — в [desktop/AGENTS.md](desktop/AGENTS.md)/Git; [iOS отдельно](docs/desktop/2026-12-01-mouse-port-ios-architecture.md). [Журнал сайта](docs/website/2026-11-22-mouse-black-launch.md).

Site 04.12: Mac59/Win56/Linux42 PASS (run47321634450); see website log. Scope: delivery only.
