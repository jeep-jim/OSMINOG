# Android63: bounded retry для временного отказа dependency resolution

## Установленная причина

В [run48196790059/attempt1](https://github.com/jeep-jim/OSMINOG/actions/runs/48196790059) на исходнике `9c0a92add069ea9ebc531a9e3cb36a0d2ed472fd` x86_64 job147939156180 завершился до native compilation. Dependency preflight выполнялся 09.12.2026 с00:38:19 до00:38:48UTC. Maven Central вернул HTTP429 для implementation POM `org.jetbrains.kotlin:kotlin-serialization:2.4.10`. Gradle отключил этот repository до конца своего процесса; terminal summary содержит ошибку разрешения `org.mozilla.conventions.settings`, цепочку через `:conventions`/classpath и56 дополнительных причин с тем же отказом.

Прежний retry распознавал только точные plugin markers. Кроме этого, его parser limit2MiB был меньше исходного журнала2754928B. Оригинальная aggregate phase подтверждает одну попытку без backoff. Это не ошибка C++ compiler и не отсутствие Kotlin2.4.10: ARM64/ARMv7 в той же группе загрузили тот же POM из прежнего Central, прошли preflight с первой попытки без429 и начали compilation. Это наблюдение не гарантирует, что следующая сеть или retry обязательно сработает.

Оригинальные свидетельства:

| Исходник | Байты | SHA256 |
|---|---:|---|
| Full ABI evidence artifact16234223131, ZIP | 300403 | `472e2a4447b57c8a78f63bd595cb0d6f9e54784fc04e37bb6e38fec1098acfc8` |
| `dependency-preflight-attempt-1.log` | 2754928 | `5cbd2b71805d00b7fefdcc78789ee2b9933c006b95a051fcb5c931cb71cf7c48` |
| `phase-dependency-preflight-attempt-1.json` | 635 | `f64d303853c2216c8eef42bd5d9d55b7d642609f2735d7bb3749c2d2d8140e72` |
| Полный original job log147939156180 | 3520061 | `9dd98015b131faf532201efb8af35b2696cb88dee0a6b9bed12b1d98871f7fdf` |

API size/digest и CRC всех32 ZIP members проверены; извлечённые raw members не пересериализованы. У двух успешных ARM preflights `gradle-dependencies.json` совпадает побайтно:33546B, SHA256 `5960614c312693879a1d03c515779fef6a69cb98212082a008e555e8d914104d`,99 artifact entries, BuildID20261209003238. Endpoints и версии не менялись.

## Изменение

`produce.py` сохраняет точный marker classifier и добавляет распознавание обычного Gradle dependency-resolution429. Все причинные ветви terminal summary и все пронумерованные exception chains должны завершаться подтверждённым GET/HEAD429 к прежнему настроенному HTTPS repository. Поддерживаются штатные plugin/project/task/configuration/module/download wrappers, включая POM/module/JAR/AAR. Смешанные semantic/compiler/missing-module причины, неизвестные hosts, другие HTTP statuses, несовпадение resource/request URL, сигналы, незавершённый процесс и уже существующий dependency proof не разрешают retry.

Parser остаётся ограниченным:16MiB для log и64KiB для phase. Он сверяет исходные bytes/SHA256 с записями, уже сохранёнными в receipt, до разбора; изменение файла той же длины также обнаруживается. Сами исходные журналы не сокращаются и не переписываются.

Существующие900s на весь dependency preflight, максимум3 попытки, паузы60/120s и `--refresh-dependencies` повторных попыток сохранены. Повтор запускает ту же pinned Gradle задачу. Receipt называет результат `retryableDependencyFailure`; это разрешение повторить неуспешную фазу, а не успешный результат. Успех по-прежнему требует exit0, настоящего непустого dependency proof и дальнейших полных gates.

`build-checkpoint.py` обновляет только SHA256 связанного producer. Marker routing/init scripts, workflow, upstream commit/tree/patch, mozconfigs, native `-j1`,18000s deadline и упаковка побайтно сохранены. Не добавляются mirrors, repository fallback, версии или новые сборочные артефакты.

Официальная [документация Gradle о repository disabling](https://docs.gradle.org/current/userguide/dependency_graph_resolution.html) объясняет, почему неуспешный repository остаётся отключённым до конца одного Gradle процесса. Здесь сохраняется штатный отказ этой попытки; новый bounded процесс не меняет порядок источников.

## Проверка перед запуском

- Все13 focused retry tests прошли с исходными raw log/phase из artifact16234223131, включая весь2.75MiB log и57 exception chains.
- Отдельная проверка драйвера использует точный original failure первой попытки и явно синтетический success/proof второй: одна60s пауза, общий900s предел, exit0 без wrapperFailure, два неизменённых original evidence records. Это проверка управляющего кода, не реальное восстановление сети или production compilation.
- Negative cases охватывают semantic/mixed errors,404/500, неправильный host/URL, незавершённые и сигнальные exits, подмену SHA/bytes, скрытую неправильную причину и исчерпание общего времени.
- Все16 existing checkpoint tests прошли; `git diff --check` прошёл. Неизменённые14 Gradle routing scenarios не запускались повторно: прежняя проверка сохранена в соседнем [marker report](2026-12-09-android63-plugin-markers.md), оба ARM preflights дополнительно прошли в настоящем workflow.
- Независимый review подтвердил original9c0 implementation failure и originalb432 marker failure как retryable; успешные ARM evidence и изменённые отрицательные оригиналы как non-retryable.

Воспроизводимая команда после извлечения проверенного оригинального ZIP:

```sh
python3 -B tools/test_gecko_dependency_retry.py --original-evidence /absolute/path/to/extracted-evidence -v
python3 -B tools/test_gecko_build_checkpoint.py -q
```

Без `--original-evidence` два случая с внешними оригинальными bytes явно пропускаются, остальные выполняются. Оригинальные байты не встроены в исходники и не заменены synthetic fixture.

## Следующий gate

Нужен новый полный producer run после этого исправления: все5 jobs и оба финальных ZIP из одного source/run/attempt/BuildID. ARM outputs прежней неуспешной группы нельзя объединять с новым x86. Отмена оставшихся ARM jobs при replacement push не считается исходным compiler failure. Только после полного SUCCESS заполняются фактические app producer pin и workflow literal hash; затем app build/все24 native группы, подписанный APK, настоящий662→663 upgrade и публикация. Этот документ не подтверждает готовность APK, установленную проверку телефона или выпуск.
