# Mouse — рабочая сводка

22.12 [Выпуски Win149/Mac152](docs/desktop/2026-12-22-win149-mac152-publication.md): Win149 site SHA PASS 51084549144. Mac152 51071845405/2→51084842245 site size/SHA PASS; Connector0.1.0 keep. [Автоочистка#244](https://github.com/jeep-jim/OSMINOG/pull/244) PASS 50965177225; [MCP/UI#243](https://github.com/jeep-jim/OSMINOG/pull/243), OCR/cursor pending.

[Флэш Mac147 Win/Linux142 Android71 TEST](docs/desktop/2026-12-21-flash71.md)
[99](docs/desktop/2026-12-15-mouse99.md) · [98](docs/desktop/2026-12-15-mouse98.md)
**15.12. [Mac → Windows → Linux 6.0.95](docs/desktop/2026-12-15-mouse95-rooms.md)**. Вкладки за комнатой, перенос, F12. Проверки, SHA и ограничения по ссылке. ChatGPT/MCP — контроллер окна13. [93](docs/desktop/2026-12-14-mouse93-chatgpt-restore.md) · [92](docs/desktop/2026-12-14-mouse92-home-header.md)

**[Mac91 опубликован](docs/desktop/2026-12-14-mouse91-control.md).** [Инструкция](docs/desktop/2026-12-14-mouse91-guide.md), [доказательства](docs/desktop/evidence/mouse691-macos-publication.json), [аудит 13:26](docs/website/2026-11-22-mouse-black-launch.md). Source `1a23ba367a62e8ce5e03a1b6e80b10335a3606ab` / `49221671329/1`; publisher `850aaeb0d1f3df9b4c75df92f2e9c7a453072b19` / `49224562513/1` — SUCCESS, 5/5 jobs. Control91 server `49212126274` SUCCESS, verifier сохранён. Native90→91, профиль/vault, fullscreen, графики и guest/revoke PASS; native refresh не наблюдался, server-тесты PASS. Рабочие графики ID1 и микрофон+ChatGPT требуют проверки. **Windows90 сохранён:** [source/publisher и 89→90](docs/desktop/2026-12-14-mouse90-window13.md). Другие каналы и старые пакеты сохранять.

## Desktop: открытые задачи

- Проверить живые чаты, длинные ответы, снимки/PNG и Google AI Mode. [89](docs/desktop/2026-12-13-mouse89.md) содержит прежние точные SHA/run и проверки Win56/65→89; это не доказательство пути к 90.
- Проверить речь и системную иконку. [88](docs/desktop/2026-12-13-mouse88.md). [Голос](docs/desktop/voice-ru/README.md): 242 сценария/652 формы в тесте; план — Mouse и голос на 72 языках с учётом культуры. Linux позже.
- [Голосовые](docs/desktop/2026-12-13-telegram-voice.md): роли по чатам; голос у аватарок позже. WebK/ответ локально OK; далее «Избранное», без отправки клиентам.
- [Перевод](docs/desktop/2026-12-12-google-page-translation.md): Google запросил CAPTCHA. [ChatGPT](docs/desktop/2026-12-12-chatgpt-sign-in.md), [автоответы](docs/desktop/2026-12-12-mac81-windows65-telegram.md).
- **65 сохранять:** вход/страницы/пароли; fullscreen/вкладки/превью/жесты/Дом; температуры раздельно; блокнот без счётчика; «+» граница; свайп в свою комнату; плагины постоянно, Google Переводчик default; Mac→Windows. [Задача65](docs/desktop/2026-12-08-mouse665-session-vault-fullscreen.md). Windows64 не публиковать.

[История 65–87](https://github.com/jeep-jim/OSMINOG/blob/efc6f765c461babe87c251e68bc90d82b73e82f5/MOUSE_BROWSER_ROADMAP.md)

## Android74 TEST
674 Update✓ 52151273959 site✓52152348359; iOS guide52084304646

68 TEST

[Цвет настроек](docs/desktop/2026-12-11-android68-settings.md), [проверки](docs/desktop/evidence/mouse668-test-update-publication.json). 48719596818. API36: обе темы/upgrade 6.0.67 PASS; физ. телефон не проверен.

## Релиз60

[Mac/Android60](docs/desktop/2026-12-04-mouse660-port-removal-glass-ui.md) Порт и показ удалены. TV и файлы Flash сохранены. Физический тест открыт.

## База59

Mac/Android59, TV1.0.1. [Проверки](docs/desktop/evidence/mouse659-final-publication.json). Предыдущие пакеты и другие каналы сохранять.

## Поручения

[Control, страны, поиск и экономика](docs/desktop/2026-12-04-mouse-control-countries-search.md).

- Сайт RU/EN: Дом/комнаты/окна; «Свобода действий» / «Freedom of action», run48321509403/1 SUCCESS. [Проверка](docs/website/2026-12-09-home-rooms-copy.md); [ранее без $3](docs/desktop/evidence/mouse-free-site-publication.json).
- 12 поисковиков: 4 + Baidu/Naver/Seznam/Cốc Cốc/Ecosia/Brave/Yahoo US/Yahoo JP. 8 ID локальные, syncv1 сохранён. Android: 11 адаптеров подсказок fixture PASS; YahooJP вручную; native preview открыт. Глазик входа/регистрации: пароль default hidden, курсор сохранён, remask в фоне, FLAG_SECURE.
- Control91 Mac: ID1 и просмотр по ID доступны; мобильный вход/recovery отдельно. Рекомендации общие и по странам. Mouse, Control, голос и справку адаптировать для 72 языков и культур — план.
- Новая вкладка: страна/категории/сайты; личные закладки/поиск сохранить.
- Экономика: 5 free/18 max, +1 комната/день; earned/purchased/admin Сыр отдельно, idempotency/day cap, рейтинг earned. Покупка сверх cap не решена; billing/18 комнат не работают.
- Метрики: факты/свежесть; нет данных — «—».

## Правила

Код/CI `jeep-jim/OSMINOG`; каналы `jeep-jim/OSMINOG-Releases`; сайт `mouse.black`. АвтоЦена/доступы/runtime/файлы запрещены. Свои `osminog`, `/opt/osminog`; без root/sudo/старых исключений. [Правила](desktop/AGENTS.md); новое поручение важнее истории.

Бренд Mouse; Дом → комнаты → окна. Сохранять custom names/IDs, профили, partitions/cookies, signers/packages/AppIDs/update paths. Тех. Mac `Trader OS`/Windows `Mouse Browser` не переименовывать. Agent/Local MCP/терминал/модели/TileSearch/Wallet/Web3 удалены; сайты ИИ остаются. Маскот/очки/Dock без поручения не менять.

Flash: encrypted signaling/STUN/direct RTC без TURN/file relay; 100000000000B/передача, не облачная квота. NAT/firewall не универсальны; скорость по замерам. Mouse ID необязателен; пароль аккаунта не сохранять; vault локальный. Sync≤2MiB: layout/комнаты/обычные URL/закладки/вид, без файлов/captures/history/downloads/cookies/паролей/auth callbacks. Раздельные профили; logout — чистый гость; формы сохранять. Capture opt-in/default off, private/lock guards.

Mac ad-hoc без Developer ID/notarization/Touch ID entitlement. Защита ОС/sandbox обязательна. VIDAA-сайт/Store/CSP не возвращать. TV APK Android/Google TV; DLNA поддерживаемые прямые media URL. Hisense физ. не проверен. История в Git.
[167](docs/desktop/167.md)
TV102 52075787001
#250 Guide WIP;CI51893302812
iOS ZIP52076076184;i18n WIP
184 Mac/Win/Linux site SHA✓52485460740/52485402956/52484958336;curl6
