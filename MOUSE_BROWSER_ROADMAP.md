# Mouse — рабочая сводка

**14.12. [Mac/Win90](docs/desktop/2026-12-14-mouse90-window13.md) — опубликованы на сайте и через «Обновить».** Решение: обычные свитчи и отдельная логика выдачи доступа удалены. Единственная «Оркестрация» — в 13-м окне: ИИ, собеседник, поручения и прогресс. Выбор не отправляет сообщений; запуск явный. ChatGPT root: сначала начать беседу; обычный Google: открыть режим ИИ.

Source Mac `122794300878394b1a8fcbdfb97f45c036af0160` / run `49192290454` **SUCCESS**.
Source Win `b910bd62e58cf374ce5088dc326446b12d542358` / run `49192301991` **SUCCESS**.
Native 89→90 и сохранение профиля **SUCCESS обеих ОС**. Живые внешние аккаунты не проверены.
Publisher Mac `3bcf6c1531eda1b5e603a48f63400d51d26e369a` / run `49194262346` **SUCCESS**.
Publisher Windows `d28af2844692957ba26c381554a3aac01a864563` / run `49196192094` **SUCCESS**.
Сайт обеих ОС90 с 09:15 KRAT; кнопки/полные файлы/SHA проверены в 09:19. Публичный reader 65/89→90 PASS; native 65→90 не выполнялся. Доказательства — в отчёте.

Наблюдение сайта 14.12 09:52 KRAT: Mac/Win90 и Linux42 по свежим feeds; внешний полный HTTPS-аудит 09:15:45, без redirects, SHA/размер PASS, каталог/кнопки 3/3. Собственный GET блокирован DNS. [Журнал](docs/website/2026-11-22-mouse-black-launch.md).

## Desktop: открытые задачи

- Проверить живые чаты, длинные ответы, снимки/PNG и Google AI Mode. [89](docs/desktop/2026-12-13-mouse89.md) содержит прежние точные SHA/run и проверки Win56/65→89; это не доказательство пути к 90.
- Проверить речь и системную иконку. [88](docs/desktop/2026-12-13-mouse88.md). [Голос](docs/desktop/voice-ru/README.md): 242 сценария/652 формы в тесте; план — Mouse и голос на 72 языках с учётом культуры. Linux позже.
- [Голосовые](docs/desktop/2026-12-13-telegram-voice.md): роли по чатам; голос у аватарок позже. WebK/ответ локально OK; далее «Избранное», без отправки клиентам.
- [Перевод](docs/desktop/2026-12-12-google-page-translation.md): Google запросил CAPTCHA. [ChatGPT](docs/desktop/2026-12-12-chatgpt-sign-in.md), [автоответы](docs/desktop/2026-12-12-mac81-windows65-telegram.md).
- **65 сохранять:** вход/страницы/пароли; fullscreen/вкладки/превью/жесты/Дом; температуры раздельно; блокнот без счётчика; «+» граница; свайп в свою комнату; плагины постоянно, Google Переводчик default; Mac→Windows. [Задача65](docs/desktop/2026-12-08-mouse665-session-vault-fullscreen.md). Windows64 не публиковать.

История: [87](docs/desktop/2026-12-13-mouse87.md), [86](docs/desktop/2026-12-13-mouse86.md), [Mac85](docs/desktop/2026-12-13-mouse85-voice-home.md), [Windows85](docs/desktop/2026-12-13-windows85.md). [Windows65 разбор](docs/desktop/2026-12-10-mouse665-publication-followup.md), [P/R/Q/T](docs/desktop/2026-12-10-windows65-site-accent-release-notes.md). Свитчи [84](docs/desktop/2026-12-13-mouse84-ai-switches.md) заменены решением 14.12.

## Android68 TEST

**6.0.68 через «Обновить».** [Цвет настроек](docs/desktop/2026-12-11-android68-settings.md), [проверки](docs/desktop/evidence/mouse668-test-update-publication.json). Код 457342092a8aedd74d0f924004e9976ca800dcc2, выпуск 48719596818. API36: обе темы/upgrade 6.0.67 PASS; физ. телефон не проверен.

## Релиз60

[Mac/Android60](docs/desktop/2026-12-04-mouse660-port-removal-glass-ui.md) Порт и показ удалены. TV и файлы Flash сохранены. Физический тест открыт.

## База59

Mac/Android59, TV1.0.1. [Проверки](docs/desktop/evidence/mouse659-final-publication.json). Предыдущие пакеты и другие каналы сохранять.

## Поручения

[Control, страны, поиск и экономика](docs/desktop/2026-12-04-mouse-control-countries-search.md).

- Сайт RU/EN: Дом/комнаты/окна; «Свобода действий» / «Freedom of action», run48321509403/1 SUCCESS. [Проверка](docs/website/2026-12-09-home-rooms-copy.md); [ранее без $3](docs/desktop/evidence/mouse-free-site-publication.json).
- 12 поисковиков: 4 + Baidu/Naver/Seznam/Cốc Cốc/Ecosia/Brave/Yahoo US/Yahoo JP. 8 ID локальные, syncv1 сохранён. Android: 11 адаптеров подсказок fixture PASS; YahooJP вручную; native preview открыт. Глазик входа/регистрации: пароль default hidden, курсор сохранён, remask в фоне, FLAG_SECURE.
- Control: вход из Дома desktop/mobile; owner role ID1. Права/отзыв/recovery/audit не готовы; ID1 авто не активировать.
- Новая вкладка: страна/категории/сайты; личные закладки/поиск сохранить.
- Экономика: 5 free/18 max, +1 комната/день; earned/purchased/admin Сыр отдельно, idempotency/day cap, рейтинг earned. Покупка сверх cap не решена; billing/18 комнат не работают.
- Метрики: факты/свежесть; нет данных — «—».

## Правила

Код/CI `jeep-jim/OSMINOG`; каналы `jeep-jim/OSMINOG-Releases`; сайт `mouse.black`. АвтоЦена/доступы/runtime/файлы запрещены. Свои `osminog`, `/opt/osminog`; без root/sudo/старых исключений. [Правила](desktop/AGENTS.md); новое поручение важнее истории.

Бренд Mouse; Дом → комнаты → окна. Сохранять custom names/IDs, профили, partitions/cookies, signers/packages/AppIDs/update paths. Тех. Mac `Trader OS`/Windows `Mouse Browser` не переименовывать. Agent/Local MCP/терминал/модели/TileSearch/Wallet/Web3 удалены; сайты ИИ остаются. Маскот/очки/Dock без поручения не менять.

Flash: encrypted signaling/STUN/direct RTC без TURN/file relay; 100000000000B/передача, не облачная квота. NAT/firewall не универсальны; скорость по замерам. Mouse ID необязателен; пароль аккаунта не сохранять; vault локальный. Sync≤2MiB: layout/комнаты/обычные URL/закладки/вид, без файлов/captures/history/downloads/cookies/паролей/auth callbacks. Раздельные профили; logout — чистый гость; формы сохранять. Capture opt-in/default off, private/lock guards.

Mac ad-hoc без Developer ID/notarization/Touch ID entitlement. Защита ОС/sandbox обязательна. VIDAA-сайт/Store/CSP не возвращать. TV APK Android/Google TV; DLNA поддерживаемые прямые media URL. Hisense физ. не проверен. История/FAILURE в Git/задачах.
