# Mouse — универсальный локальный коннектор (этап 1, черновик)
Поручение владельца 22.12.2026. База Mac 6.0.148, fe5592dbb34a09e285830ea471709912e70b2db7. Не менять уже опубликованные байты или работу других чатов.

## Решение
- Сохранить личный ChatGPT-коннектор, прежний pairing, настройки области, режим подтверждения, сроки, стоп и профили. Никакой новой ретрансляции через REG.
- Одна нативная authorization boundary, отдельный локальный grant на каждый явно выбранный провайдер и каждую локальную сессию. MCP adapter берёт разрешения из неё, не принимает native IDs, токены, коды или привязки из tool args. По умолчанию чтение; управление — отдельное согласие. Отзыв/lock/logout/смена профиля прекращают доступ и выдачу старых результатов. Не переиспользовать grant личного сайта для внешнего процесса.
- Первый шаг: provider-neutral tool adapter (без listener, без IPC, без автоматического запуска). Следующий: официальный MCP SDK/stdio server, authenticated local transport к trusted shell, OS credential storage, same-user peer verification, revoke/cancel, no webContent access to the credential, no public inbound ports. Проверить lifecycle native grant, гонки/parallel calls, private/lock guards, stop, profile changes, expiry; затем packaged tests. Не использовать старый удалённый Agent Mouse runtime.
- Claude Desktop: отдельный .mcpb пакет. ChatGPT Desktop: plugin package с local stdio MCP; документация OpenAI требует approved partner и allowlist организации. ChatGPT web в окне Mouse пока продолжает существующий личный коннектор; не обещать browser install через desktop-only plugin. Не обещать любой тариф/платформу.
- Приветственное окно: реальный выбор провайдера только после готовности соответствующего транспорта; не показывать фальшивые switches. В дальнейшем ChatGPT (личный/официальный), Claude Desktop, статус/инструкции/ошибки, резервный вариант. На этапе 1 уточнён существующий личный путь и показана явная надпись «Настройки» рядом со switch. Активный scope, control, approval, duration и window count берутся из native grant; статус OCR/автодиалога — только из native frame counters/active state; раскрытие не выдаёт права. Не терять разрешения при смене patch-версии; в дальнейшем ввести version-neutral capability negotiation; не ослаблять native gates.
- OCR: в живом тесте из проекта «Маус тесты» доступен 19-window list, команда «Последний кадр разрешённых окон комнаты и текст OCR · 1 с» вернула PNG и координаты текста комнаты 3 дважды; второй PNG отличается от первого. Проверка движения курсора ещё не закрыта: команда дважды вернула «Наведите указатель на разрешённое окно». Текущий код cursorPosition проверяет фокус Mouse и попадание указателя в clip запрошенного окна; не доказывает сбой OCR и не следит за указателем во всех окнах одновременно. Не публиковать содержимое/скриншоты пользовательского экрана в Git. Проверить на exact installed version каждый кадр, скрытую комнату, cursor position changes, private exclusion, memory/resource limits, stop. Не отменять параллельную задачу OCR и не считать единичный кадр доказательством непрерывного наблюдения.

## Проверки этапа 1
- 5 новых UI tests PASS; 4 локальных adapter tests PASS (fixtures, не native transport).
- Полный существующий UI suite: 41 PASS, 8 FAIL, 3 SKIP до дополнительного successor-теста после; 8 исторических падений воспроизводятся на исходной 148. Не менять старые gates ради зелёного отчёта. Native Electron, физические Mac/Win/Linux и Android, packaging/release ещё не проверялись.
- Новая версия не назначена. Не сливать в production или загружать в каталог до integration, native tests и согласования publisher.

## OpenAI
Официальное описание local plugin: https://developers.openai.com/plugins/deploy/desktop-only
1. Верифицированный publisher (физическое лицо либо компания), организация OpenAI Platform и доступ к подаче.
2. Передать organization ID представителю OpenAI и попросить allowlist local MCP для Mouse. Подать заявку после подтверждения eligibility.
3. Подготовить рабочий локальный пакет, demo без личных данных, metadata, политики, positive/negative cases, clean desktop install.
4. Upload ZIP как draft, Skills only для approved local MCP. Review и публикация — отдельные действия; пользователь подтверждает юридические декларации.
Claude: https://www.anthropic.com/research/desktop-extensions

Путь для браузера, отдельное исследование: https://developers.openai.com/plugins/build/plugins — шаблон public HTTPS endpoint с пользовательским URL потенциально устраняет ручное создание custom connector, но не устраняет необходимость собственного доступного endpoint у пользователя. Secure MCP Tunnel не заменяет remote public submission. Не обещать этот режим до проверки и не добавлять постоянный трафик через REG.


## Этап 2 — локальный IPC и экспериментальный stdio
- Реализованы отдельные статические schemas, private Unix-domain socket (POSIX: не TCP), одноразовый файл rendezvous (0600), закрытый временный каталог (0700), случайный 256-битный токен, ограниченный протокол, один клиент и последовательные запросы. Авторизация нативного grant обязательна; транспорт не может выдавать разрешения. Разрыв соединения, Stop/abort и timeout прекращают выдачу результатов и закрывают grant; без автоматического повтора команд. Windows named pipe/ACL отдельно не реализован.
- Экспериментальный legacy MCP stdio JSON-RPC bridge поддерживает initialize/notifications/initialized/tools/list/tools/call/ping, версии 2024-11-05–2025-11-25; это не официальный SDK или готовый plugin. Перечень tools не открывает соединение. Только connect_mouse начинает первую попытку. Нужны официальный MCP SDK/актуальные протоколы, проверка supported clients и нативная интеграция grant/пользовательский setup. Не копировать файлы на пользовательские устройства до этих проверок.
- 4 adapter + 2 stdio fixture tests PASS; 6 реальных Unix socket тестов заблокированы EPERM listen в облачной песочнице, результат не считать PASS. Подготовлена изолированная CI проверка на Ubuntu/macOS (без публикации). Не заявлять Claude/ChatGPT совместимость без испытаний в реальных клиентах; OCR/курсор и full native access ещё открыты.
