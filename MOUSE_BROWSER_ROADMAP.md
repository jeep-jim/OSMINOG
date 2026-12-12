# Mouse — рабочая сводка

**13.12. Приоритет Win65.** [Сверка 4f034066](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/49011729717) → выпуск. До конца сверок сохранить каналы, включая Mac84. Linux после тестов Mac и Windows.

13.12. [Голосовые](docs/desktop/2026-12-13-telegram-voice.md) Роли по беседам, голос у аватарок позже. Запись WebK и ответ проверены локально. Далее «Избранное» в Mouse, без отправки клиентам.

**13.12. [Mac84](docs/desktop/2026-12-13-mouse84-ai-switches.md)** Свитчи и ПКМ, «Оркестрация», права. ae5909f5c833692935475f5368928f171288e8b8/49007158547 → 19e0a865491c1713a72884c2ca110ca80c733fc2/49008592015. 83→84 OK, сайт и кнопка. Тест DeepSeek открыт.

**12.12. [Перевод страниц](docs/desktop/2026-12-12-google-page-translation.md)** ПКМ, авто. Google запросил CAPTCHA. [Mac83 c3941f2c опубликован](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/48993646839). Установки [Win65 bc84f63d](https://github.com/jeep-jim/OSMINOG/actions/runs/48992136132). [Вход в ChatGPT](docs/desktop/2026-12-12-chatgpt-sign-in.md) и [автоответы](docs/desktop/2026-12-12-mac81-windows65-telegram.md).

**12.12.** [Mac81](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/48976319024) · [отправка Mac80](docs/desktop/2026-12-12-mac80-telegram-send.md) · [диалоги Mac79](docs/desktop/2026-12-12-mac79-telegram.md).

[Mac78](docs/desktop/2026-12-12-mac78-permissions.md) права, расширения.

[Mac77](docs/desktop/2026-12-12-mac77-direct-chatgpt.md) ChatGPT, @Mouse.

[Mac76](docs/desktop/2026-12-12-mac76-session-consent.md) сеанс в 13-м окне. [Настройки75](docs/desktop/2026-12-12-mac75-home-switch.md). [Win65](docs/desktop/2026-12-12-win65-home-previews.md) 0f2996b8/48831444113 обе установки.

[Выпуск](docs/desktop/2026-12-11-link-capture.md) · [иконка](docs/desktop/2026-12-11-macos-system-icon.md) · [Как устроено](docs/desktop/2026-12-11-adblock-disclosure.md) в Mac68.

10.12 KRAT. **65: вход/страницы/пароли сохранить; fullscreen/вкладки/превью/жесты/Дом; температуры раздельно; блокнот без счётчика; «+» граница; свайп в свою комнату; плагины постоянно, Google Переводчик default; Mac→Windows.** [Задача65](docs/desktop/2026-12-08-mouse665-session-vault-fullscreen.md). Windows64 не публиковать.

- [Mac65 опубликован](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/48516148711). [Аудит сайта](docs/website/2026-11-22-mouse-black-launch.md).

**64.** [Mac: изменения/проверки](docs/desktop/2026-12-07-macos-colors-capture-extensions.md), [audit](docs/desktop/evidence/mouse664-macos-publication.json), [Windows: перенос/история](docs/desktop/2026-12-07-windows64-parity.md).

Windows65: [Разбор](docs/desktop/2026-12-10-mouse665-publication-followup.md), [P/R/Q/T](docs/desktop/2026-12-10-windows65-site-accent-release-notes.md).

[Mac63](docs/desktop/2026-12-07-macos-input-correction-stability.md).

## Android68 TEST

**6.0.68 через «Обновить».** [Цвет настроек](docs/desktop/2026-12-11-android68-settings.md), [проверки](docs/desktop/evidence/mouse668-test-update-publication.json). Код 457342092a8aedd74d0f924004e9976ca800dcc2, выпуск 48719596818. API36: обе темы/upgrade 6.0.67 PASS; физ. телефон не проверен.

## Релиз60

[Задача60](docs/desktop/2026-12-04-mouse660-port-removal-glass-ui.md): Mac/Android6.0.60, code660; fixture661. Source `9641b69d560d044e3833b3259818e9432f78d31a`, [база поиска/глазика — PR241](https://github.com/jeep-jim/OSMINOG/pull/241). Удалены desktop Порт/Android показ; TV/files-only Flash сохранены. Source21/подпись/сайт/профиль PASS CI/AVD; failures в задаче; физ. тест открыт.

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

[Mac84 сайт PASS](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/49008592015/job/150745279823); Win56/Linux42 OK; DNS.

## Правила

Код/CI `jeep-jim/OSMINOG`; каналы `jeep-jim/OSMINOG-Releases`; сайт `mouse.black`. АвтоЦена/доступы/runtime/файлы запрещены. Свои `osminog`, `/opt/osminog`; без root/sudo/старых исключений. [Правила](desktop/AGENTS.md); новое поручение важнее истории.

Бренд Mouse; Дом → комнаты → окна. Сохранять custom names/IDs, профили, partitions/cookies, signers/packages/AppIDs/update paths. Тех. Mac `Trader OS`/Windows `Mouse Browser` не переименовывать. Agent/Local MCP/терминал/модели/TileSearch/Wallet/Web3 удалены; сайты ИИ остаются. Маскот/очки/Dock без поручения не менять.

Flash: encrypted signaling/STUN/direct RTC без TURN/file relay; 100000000000B/передача, не облачная квота. NAT/firewall не универсальны; скорость по замерам. Mouse ID необязателен; пароль аккаунта не сохранять; vault локальный. Sync≤2MiB: layout/комнаты/обычные URL/закладки/вид, без файлов/captures/history/downloads/cookies/паролей/auth callbacks. Раздельные профили; logout — чистый гость; формы сохранять. Capture opt-in/default off, private/lock guards.

Mac ad-hoc без Developer ID/notarization/Touch ID entitlement. Защита ОС/sandbox обязательна. VIDAA-сайт/Store/CSP не возвращать. TV APK Android/Google TV; DLNA поддерживаемые прямые media URL. Hisense физ. не проверен. История/FAILURE в Git/задачах.
