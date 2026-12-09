# Mouse 6.0.65 — Source37: наблюдение завершения процессов

Продолжение авторизованного выпуска macOS arm64, затем Windows x64. Вечером 09.12.2026 владелец поручил закончить публикацию обеих версий за ночь. Публикация требует полного успешного source run и прежних publisher/site gates.

## Фактическая база Source36

Source `562be098748b3fa7879c83ce574ef44278f10748`, [run48316587656/attempt1](https://github.com/jeep-jim/OSMINOG/actions/runs/48316587656) завершился FAILURE. Public/renderer jobs успешны; у native148353555583 отказал только step18. UI/site accent12, notebook/controls14, Finder/documents16 и оба опубликованных64→65 upgrades20/21 прошли.

Точная ошибка owner summary: `Mac62 native: logout child process identity changed`. Внешнее начальное наблюдение подтвердило PID58481, ppid1 и полный путь установленного приложения. Guest helper завершил свой сценарий и записал code0/completed=true для того же PID. Последующее отсутствие PID не было подтверждено: termination receipt отсутствует. Строка ps, вызвавшая сравнение, не сохранялась, поэтому конкретную форму того ответа установить нельзя.

Nora в этом run прошла исходный предел: первый движущийся кадр141.5мс от trusted click при лимите150мс; browser autoplay сохранил300мс. Неизменённые независимые readers дополнительно приняли исходные account/password/fullscreen/gesture receipts и PNG. Это не превращает весь Source36 в SUCCESS и не подменяет недостающее process termination или ещё не выполненный workspace continuation.

Оригинальные архивы сохранены без изменения:

- owner diagnostics16295375526:4,013,142B, SHA256 `ce43e190290b6d636e78d61efab4a73d711e3f053cfddda361424cf9a4bdceae`;
- whole native16296000704:48,534,493B, SHA256 `6e44da7dd547813de9443844fe3563c5e4113bd2e4f404c3a89b1df1805c7a7d`.

## Исправление observer

Изменены только девять verification tools/tests. Новый `mouse665-process-observation.py` используется в owner guest termination и последующем workspace restore. Product runtime, Nora, workflows, packages, profiles, signer/update channels не изменены.

Каждый ps probe сохраняет ограниченные исходные stdout/stderr/returncode и время. Начальный ACK атомарно появляется только после проверки полного executable, PID и entry binding. Одним ps вызовом с фиксированными LC_ALL=C/TZ=UTC наблюдаются PID, PPID, UID, kernel lstart, state и comm. Исходный ACK и его hash остаются в памяти драйвера. Последующие probes связываются с тем же PID/UID/birth; другой живой executable и переиспользованный PID отклоняются.

Apple ps может выводить `<defunct>`, `<exiting>` или `(p_comm)` во время завершения. Соответствующее terminal состояние позволяет только продолжить ожидание. PASS по-прежнему требует последующего реального `ps returncode1` с пустым выводом. Native successful exit receipt отдельно обязателен. Независимые readers воспроизводят весь исходный журнал, проверяют его порядок, binding и окончательное отсутствие. Cleanup заново проверяет живую точную identity перед каждым сигналом; terminal/foreign/reused process не получает сигнал.

Сохранены прежние owner100 polls/50мс spacing/5с на ps, общий workspace360с и независимый предел отсутствия не позднее exit+10с. lstart имеет разрешение в одну секунду; защита от переиспользования PID с точностью до микросекунды не заявляется. Fingerprint включает helper и его тест.

Первичные основания: [Apple ps manual](https://github.com/apple-oss-distributions/adv_cmds/blob/main/ps/ps.1), [ps source](https://github.com/apple-oss-distributions/adv_cmds/blob/main/ps/ps.c), [print.c](https://github.com/apple-oss-distributions/adv_cmds/blob/main/ps/print.c). Pipe output уже имеет unlimited width, поэтому отсутствие `-ww` не объявляется причиной Source36. Проверка Apple/XNU source также подтвердила сохранение p_start для terminal/zombie; это review исходников, а не нативное выполнение нового observer.

## Проверка перед активацией

43/43 focused Python tests прошли за22.498с: process observation, owner evidence и workspace restore evidence. Проверены живой и terminal переходы к отсутствию, подменённая identity/birth, ошибки/неполные probes, незавершившийся процесс и ограничения cleanup. Diff check пройден. Независимый review подтвердил точные девять файлов; исходный patch51,973B имеет SHA256 `d2ea6b8cb4b1912209517f71ae9964f07e5e98f868ac513d03c93b018ffec20f` и дерево до этого документа `c888fcaa42277aaa78817823c1f2e68b3a4a7f29`.

Эти локальные проверки не заменяют новый полный native source run. Pins остаются NOT_READY до успешной сборки и проверки исходных архивов. Windows получает этот source настоящим Git parent перед своим окончательным выпуском.
