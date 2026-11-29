# Mouse — macOS Apple Silicon и Windows x64

Сначала [краткая сводка](../MOUSE_BROWSER_ROADMAP.md), затем текущая задача: [Mouse 6.0.46: аккаунт, настройки и Flash](../docs/desktop/2026-11-29-mouse646-account-flash-polish.md). [Опубликованный6.0.46: проверки и ограничения](../docs/desktop/2026-11-30-mouse646-macos-windows-release.md). [Опубликованный 6.0.44](../docs/desktop/2026-11-28-mouse644-filter-updates-page-themes.md) — для совместимости/релиза. История — в Git и адресных документах, не в больших журналах.

**Прямое поручение владельца 28.11.2026:** закончить Mouse 6.0.45 и выпустить macOS arm64 и Windows x64 с одинаковыми функциями. Linux пока не собирать и не публиковать. [Windows parity PR 230](https://github.com/jeep-jim/OSMINOG/pull/230) объединён; оба выпуска 6.0.45 опубликованы 29.11 после успешных нативных проверок и проверки Mouse ID/Flash HTTPS. [Точные результаты](../docs/desktop/2026-11-29-mouse645-macos-windows-release.md). Последующие публичные выпуски также требуют нативной приёмки и готовности служб; АвтоЦену не трогать.

**Выпуск6.0.46 завершён30.11.2026 (UTC+7):** Mac arm64 и Windows x64 опубликованы; source/native, свежие установленные пакеты, обновления, Mouse ID/Flash HTTPS/STUN, каналы и полные публичные загрузки проверены. Mac H содержит только проверенные CI-изменения относительно product base3b; опубликованный Windows3b неизменен. Linux остаётся6.0.42. Шесть прежних Mac-отказов и ограничения сохранены в текущей задаче; исправление их неизвестных причин не заявляется.

## Код и совместимость

- Имя установленного приложения: **Mouse**, без Browser/«Браузер»; домен `mouse.black`. Исходники: `mouse-main.cjs`, `mouse-preload.cjs`, `mouse-update.cjs`, `mouse-build.cjs`, `mouse/`. Проверка: `../.github/workflows/mouse-macos.yml`, `../tools/mouse-verify.py`; Windows — `../.github/workflows/mouse-windows.yml`, `../tools/mouse-windows-verify.py`.
- Сохранять профиль, App ID, Chromium partition, cookies, вкладки, столы и служебные ключи. Не менять действующие адреса обновления и опубликованные подписанные/хешированные пакеты без совместимого перехода. Переименование приложения не разрешает удаление/перенос пользовательских данных или других платформ.
- Норка — графический знак новой вкладки; команда и Cmd+T прежние. Маскот, очки, постоянная чёрная мышь на белом в Dock не меняются без прямой просьбы.
- Плиточный поиск и встроенный Agent Mouse отменены. Не возвращать Agent runtime/IPC/UI/настройки, Local MCP, терминал, исполнителя и модельные подключения ради старых тестов. Обычные сайты боковой ИИ-панели остаются. Файлы, drag/drop, скругления и установщик — самостоятельные функции браузера.
- Старые агентские столы переводить в обычные, сохраняя вкладки, содержимое, историю и профиль. Исторические журналы и пакеты не переписывать; в новых тестах проверять отсутствие агента. [Решение и доказательства](../docs/desktop/2026-11-22-mouse637-agent-removal.md).

## Проверка и пределы

Flash 45 должен работать на Mac и Windows через обычную боковую панель: sandboxed native view, согласие/grants, encrypted signaling, direct RTC без TURN/file relay. Лимит 100000000000 B на передачу. Resume/completion receipts не доказывают WAN/TB или две физические машины; читать exact receipts текущей задачи. Unsupported hard-link receive filesystem отклоняется до payload.

Mouse ID только из pinned signed certificate, связанного с device/name/avatar hash. ID 1 зарезервирован владельцу, реальная регистрация ещё не выполнена. Сервер HTTP/SQLite и ограниченные own-user services реализованы; public HTTPS подключён 28.11.2026 и проверен снаружи: [результат](../docs/desktop/2026-11-28-mouse645-https-activation.md). Bootstrap/issuer private key вне Git/логов. Не использовать доступы АвтоЦены или старые root-исключения.

Синхронизация строго по `mouse-sync-schema.cjs`: разрешённые сетки/столы/закладки/оформление/URL, максимум 2 MiB. Файлы, captures, history/downloads, cookies, пароли сайтов и auth callbacks не отправлять. Сохранять исходные локальные данные и раздельные account partitions; каждый logout выбирает нового чистого гостя. Проверять реальный login/logout/relaunch и второй независимый профиль.

Пароли в native storage не сохранять. Сессии защищены OS storage; Touch ID разрешать только при доступном entitlement-backed Keychain ACL. Текущая ad-hoc сборка биометрию не поддерживает; fake prompt/fallback запрещены. Recovery code реализован, почтовое восстановление и paid billing/18 столов пока нет.

Проверять реальные действия установленной macOS arm64- и Windows x64-сборки, обе темы, инкогнито, перезапуск, сохранение профилей и обновление из опубликованных версий. Windows хранит исходный профиль `Mouse Browser`, AppID `black.mouse.browser.windows`, канал `platforms/windows/mouse-x64/latest.json` и внутренний `Mouse Browser.exe`. Сохранять обязательные gates; готовность объявлять после проверки пакета, канала и публикации.

Mac — предварительная ad-hoc сборка без Developer ID/нотариализации. Не отключать защиту macOS или sandbox. Кошелёк и web3-провайдер удалены из Mouse; не возвращать их ради старых тестов, прежние пользовательские данные сохранять.
