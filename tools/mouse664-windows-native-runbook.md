# Windows64: полная нативная проверка и сохранение исходных результатов

Этот документ описывает существующий порядок проверки. Он не меняет код приложения, тестов, download helper, критерии приёмки или разрешения workflow.

## Один принимаемый запуск

[Source workflow](../.github/workflows/mouse-windows-ui64.yml) должен целиком завершить public-readiness, ui-contracts, Windows2022 и windows-latest. У принимаемого run должны быть ровно пять архивов: readiness, renderer, primary native, modern native и sealed candidate. Второй runner устанавливает тот же EXE, который прошёл первый; следующий publisher повторяет независимую установку и оба опубликованных56 upgrade пути.

[Закреплённый source reader](https://github.com/jeep-jim/OSMINOG-Releases/blob/60a65ec7bb814b1dea64f326b8e8414d87828fb0/tools/mouse664-windows-source-review.py) читает полный список artifacts run и связывает все jobs/archives с единственной attempt. Частичный успех не принимается, а failed evidence сохраняются.

## HTTP403 в Source10

Source `472200ddda2c834ef769993c529782233f555d41`, [run47811357841/1](https://github.com/jeep-jim/OSMINOG/actions/runs/47811357841), прошёл оба actual56 update пути, но retained baseline driver получил HTTP403 до скачивания и запуска сравниваемого пакета. Не сохранены response headers/body/final redirect URL; причина ответа не установлена.

Неизменный predecessor:

- [Mouse-Browser-6.0.56-Windows-x64.exe](https://github.com/jeep-jim/OSMINOG-Releases/releases/download/mouse-windows-v6.0.56-x64/Mouse-Browser-6.0.56-Windows-x64.exe).
- Размер:123386906 bytes.
- SHA256:`baa29c268f0dbe51eea00318dfb4e0529e042a2eae4e6173e0d4f88013fafb3a`.
- Полный повторный anonymous GET после failed run дал HTTP200 и те же size/hash. Это отдельная проверка публичного пакета, не baseline native acceptance.

## Новый полный запуск

Три архива failed attempt1 остаются историей. Повтор jobs внутри того же run добавил бы другую attempt в его общий artifact list. Поэтому для повторной полной проверки выбран новый push run с изменениями только Markdown; все исполняемые исходники и workflow сохранены. Путь tools/** уже входит в существующий push filter.

Четыре source jobs, пять архивов, обе actual56 upgrades, unchanged published baseline workload, retained/new native phases, независимые readers, fresh publisher и полные public GitHub/site GET остаются обязательными. Результаты разных attempts не смешиваются. Sealed candidate и READY pin создаются лишь после целого успешного source и независимого чтения всех его исходных доказательств.

Полная история, IDs и проверенные hashes находятся в [задаче Windows64](../docs/desktop/2026-12-07-windows64-parity.md).
