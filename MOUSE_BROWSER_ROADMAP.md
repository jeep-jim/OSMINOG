# Mouse — рабочая сводка

30.11.2026, KRAT. **Mouse 6.0.46 опубликован и проверен для Mac arm64 и Windows x64; публичные пакеты, каналы и полные файлы сайта — PASS. Linux остаётся 6.0.42.** Сводка ≤8000 UTF-8 байт.

## Постоянные решения

- Код: `jeep-jim/OSMINOG`, выпуски: `jeep-jim/OSMINOG-Releases`. Публиковать после нативных проверок, сохранности профилей, Mouse ID/Flash и проверки публичных HTTPS-файлов.
- Установленное приложение — **Mouse**, домен `mouse.black`. Сохранять AppID, partitions, cookies, вкладки, столы, update paths и прежние пакеты. Mac сохраняет `Trader OS`; Windows — `Mouse Browser`, AppID `black.mouse.browser.windows`, внутренний `Mouse Browser.exe` и прежний feed. Маскот/очки/Dock без просьбы не менять.
- Tile Search, Agent Mouse/Local MCP/терминал/модельные подключения и Wallet/Web3 удалены. Сайты ИИ-панели остаются.
- АвтоЦену, её доступы, runtime и файлы не трогать. Инфраструктура только `osminog` и `/opt/osminog`; admin-исключение закрыто.
- [Desktop-правила](desktop/AGENTS.md). История — в Git, большие прежние журналы целиком не загружать.

## Опоры продукта и ограничения

Сетка до12 окон плюс AI-окно; пять рабочих столов; локальное автосохранение текста/скриншотов; управление фильтрами; Flash с прямой передачей бесплатно до100GB. Capture opt-in/default off, пауза private/lock. Оплата/entitlements и18 столов не реализованы. Клиент не назначает себе платный тариф. Сайт/цены этим поручением не менять.

Mouse ID необязателен: пароль, отдельный код восстановления, подписанный аккаунт/устройство, pinned issuer, OS-encrypted storage. ID1 зарезервирован; не регистрировать автоматически. Пароль не сохранять. Mac ad-hoc без DeveloperID/notarization и TouchID entitlement; Windows unsigned preview. Защиту ОС/sandbox не отключать.

Sync до2MiB: столы, сетки, обычные URL, закладки, тема и разрешённые настройки. Исключены файлы/captures/history/downloads/cookies/пароли/auth callbacks. Проверка credentials до окна; аккаунтам отдельные профили, logout открывает чистого гостя. Локальные данные сохраняются отдельно. Remote state применяется явно/при перезапуске с сохранением живых форм.

Flash: sandboxed native view, явное согласие/grants, encrypted signaling, STUN/directRTC, bounded streaming и resume, лимит100000000000B. Payload через сервер не идёт, TURN отсутствует; закрытый NAT может не соединиться. Приём требует hard links. Скрытие панели не равно выходу из сессии; private/account boundary сохраняют защиту. Контакты не дают автоматического согласия.

## Выпуск 6.0.46 завершён

[Итог и файлы](docs/desktop/2026-11-30-mouse646-release-completion.md), [машинные доказательства](docs/desktop/evidence/mouse646-release-completion.json), [публичные загрузки](docs/desktop/evidence/mouse646-public-downloads.json). [Исходная задача](docs/desktop/2026-11-29-mouse646-account-flash-polish.md), [прогресс и история отказов](docs/desktop/evidence/mouse646-publication-progress.json).

- Mouse ID: Copy/TXT в Downloads с подтверждением; hide/reopen сохраняет pending recovery и безопасные черновики, подтверждение сохранения отдельно. Глазики паролей; аватар над именем; редактор имени/фото в основной карточке, слева результат.
- Настройки: outside click, размытие всего окна с tabs/tray/native pages. Flash и Library без затемнения.
- Flash: hide сохраняет файлы/форму/сессию; файлы и папки отдельно; Downloads, зелёный прогресс/успех, общая полка; закрытие сессии, удаление истории без файлов и контакты после обмена.
- Windows и продуктовая база: `3b6971d74985c83369549c075ff7d1d8f0c7d432`, [PR232](https://github.com/jeep-jim/OSMINOG/pull/232). [Publisher46270981247](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46270981247), attempt1/job141372193802 — SUCCESS. Опубликованные Windows байты сохранены.
- Mac H: `ac28a51ccf8504d7788fe69679924fdd7ecd6869`, [PR233](https://github.com/jeep-jim/OSMINOG/pull/233), merge `42dabec6a2e70e394d478179a09b90f49f261751`. Source46285912007 — PASS (1092 raw/79 markers); Flash46285902606 — 6/6 jobs, RTC9/9. Продуктовые байты совпали с базой; разрешены два CI-модуля и проверенные производные данные целостности/подписи. Source платформ различается.
- [Mac publisher46291156730](https://github.com/jeep-jim/OSMINOG-Releases/actions/runs/46291156730), attempt1/job141435655086, `5cf50384718efd3bf78131c84c02dd51a1fd097f` — SUCCESS. Свежая macOS26.7.2: 47/47 native markers, account/UI 91 raw (14 процессов/2 устройства), updater/profile/Keychain/performance 182 raw. Полный Keychain scope45→46, восстановление и выход процессов подтверждены; прежние пороги сохранены.
- Публичные Mac/Windows46, обновления45→46 и29→46 — PASS. Feed commit `1fbc5e1d63e8f51f54e1f4355e9126c452713136` изменил только Mac-канал. Полные DMG/EXE сайта: HEAD/GET200, Range206, size/SHA256 PASS; проверка завершена29.11 в18:32:32UTC. Linux — только прежние метаданные.
- Шесть прежних Mac failures сохранены; причины Nora/performance задержек не объявлены исправленными. Резервная47 не опубликована. Далее — обновление владельцем и отзыв. Его физические ноутбуки удалённо не проверялись; на45 он уже подтвердил передачу Windows→Mac.

## Предыдущий выпуск45

[Полный отчёт45](docs/desktop/2026-11-29-mouse645-macos-windows-release.md), [машинные результаты](docs/desktop/evidence/mouse645-public-release.json), [публичные файлы](docs/desktop/evidence/mouse645-public-downloads.json). Source `457566a0c8776f9f8d745d6321fc8add4004a5a5`; Mac/Windows publisher и public downloads PASS. Эти опубликованные пакеты служат точной базой проверки обновления46; прежние файлы сохраняются.
